const express = require("express");
const router = express.Router();
const Booking = require("../models/booking");
const PayoutRequest = require("../models/PayoutRequest");
const User = require("../models/user");
const Service = require("../models/service");
const Helper = require("../models/Helper");
const { isSuperAdminUser, requireUser, requireSuperAdmin, authenticate } = require("../middleware/auth");
const {
    ESCROW_HOLD_MS,
    MIN_PAYOUT_AMOUNT,
    roundCurrency,
    calculateCommissionAndNet,
    calculateEligibleOnlineNet,
    validateBankDetails
} = require("../utils/pricing");

// Evaluate booking commission, online withdrawable eligibility, and 48h escrow status
const evaluateBookingEscrow = (booking) => {
    const isCompleted = booking.status === 'completed';
    const method = booking.paymentMethod || 'CASH_AFTER_SERVICE';
    const { isInquiry, total, commission, netEarning } = calculateCommissionAndNet(
        booking.totalAmount,
        booking.bookingType,
        method
    );

    const completedAt = booking.completedAt || booking.updatedAt || booking.createdAt || new Date();
    const escrowReleaseDate = booking.escrowReleaseDate
        ? new Date(booking.escrowReleaseDate)
        : new Date(new Date(completedAt).getTime() + ESCROW_HOLD_MS);
    const isMatured = isCompleted && Date.now() >= escrowReleaseDate.getTime();

    // Only verified online platform collections are eligible for bank payout from the platform
    const eligibleOnlineNet = calculateEligibleOnlineNet(booking);
    const alreadyReleased = Math.max(0, roundCurrency(booking.payoutReleasedAmount || 0));
    const remainingEligible = Math.max(0, roundCurrency(eligibleOnlineNet - alreadyReleased));

    let payoutStatus = booking.payoutStatus || (isCompleted ? (isMatured ? 'available' : 'in_escrow') : 'unsettled');
    if (isCompleted && eligibleOnlineNet > 0 && remainingEligible <= 0) {
        payoutStatus = booking.payoutStatus === 'payout_requested' ? 'payout_requested' : 'paid';
    } else if (isCompleted && (payoutStatus === 'unsettled' || payoutStatus === 'in_escrow')) {
        payoutStatus = isMatured ? 'available' : 'in_escrow';
    } else if (isCompleted && payoutStatus === 'payout_requested' && remainingEligible > 0) {
        payoutStatus = isMatured ? 'available' : 'in_escrow';
    }

    return {
        isCompleted,
        isInquiry,
        total,
        commission,
        netEarning,
        eligibleOnlineNet,
        alreadyReleased,
        remainingEligible,
        completedAt,
        escrowReleaseDate,
        isMatured,
        payoutStatus
    };
};

// Resolve caller's effective vendor User document (works for both users and helpers)
const resolveEffectiveVendor = async (req) => {
    const authUserId = req.user ? req.user._id.toString() : req.helper?.vendorId?.toString();
    if (!authUserId) return { user: null, effectiveUserId: null };

    let user = await User.findById(authUserId);
    let effectiveUserId = authUserId;
    if (!user && req.helper?.vendorId) {
        user = await User.findById(req.helper.vendorId);
        effectiveUserId = req.helper.vendorId.toString();
    }
    return { user, effectiveUserId };
};

// 1. Get Admin / Vendor Earnings, Balances & Payout History (READ-ONLY — no DB mutation)
router.get("/admin-earnings", authenticate, async (req, res) => {
    try {
        const { user, effectiveUserId } = await resolveEffectiveVendor(req);
        if (!user || !effectiveUserId) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const isSuperAdmin = isSuperAdminUser(user);
        const targetVendorId = (isSuperAdmin && req.query.vendorId) ? String(req.query.vendorId) : effectiveUserId;

        let filter = {};
        if (!isSuperAdmin || req.query.vendorId) {
            const vendorServices = await Service.find({
                $or: [{ vendorId: targetVendorId }, { userid: targetVendorId }]
            }).select('_id');
            const serviceIds = vendorServices.map(s => s._id.toString());
            filter = {
                $or: [
                    { serviceid: { $in: serviceIds } },
                    { vendorId: targetVendorId }
                ]
            };
        }

        const allBookings = await Booking.find(filter).sort({ createdAt: -1 }).lean();

        let grossRevenue = 0;
        let totalCommissionDeducted = 0;
        let inEscrowBalance = 0;
        let availableBalance = 0;
        let paidOutBalance = 0;
        let requestedBalance = 0;

        const paymentStats = {
            totalBookingsCount: allBookings.length,
            totalGrossAmount: 0,
            totalPlatformCharges: 0,
            totalNetEarnings: 0,
            newBookingsCount: 0,
            cashCount: 0,
            cashTotalAmount: 0,
            onlineCount: 0,
            onlineTotalAmount: 0,
            onlineCollected: 0,
            partialCount: 0,
            partialTotalAmount: 0,
            partialAdvanceCollected: 0,
            partialCashRemaining: 0,
            inquiryCount: 0
        };

        const allProcessedBookings = [];
        const completedBookings = [];

        for (const booking of allBookings) {
            const total = Number(booking.totalAmount) || 0;
            const advance = Number(booking.advancePaidAmount) || 0;
            const remaining = Number(booking.remainingCashAmount) || 0;
            const method = booking.paymentMethod || 'CASH_AFTER_SERVICE';
            const evalData = evaluateBookingEscrow(booking);
            const isNew = ['booked', 'pending', 'confirmed', 'assigned', 'in-progress'].includes(booking.status);

            if (isNew) paymentStats.newBookingsCount++;
            paymentStats.totalGrossAmount += evalData.total;

            if (evalData.isInquiry) {
                paymentStats.inquiryCount++;
            } else if (method === 'FULL_ONLINE') {
                paymentStats.onlineCount++;
                paymentStats.onlineTotalAmount += total;
                paymentStats.onlineCollected += (booking.paymentStatus === 'paid' ? (advance || total) : advance);
            } else if (method === 'PARTIAL_30_70') {
                paymentStats.partialCount++;
                paymentStats.partialTotalAmount += total;
                paymentStats.partialAdvanceCollected += advance;
                paymentStats.partialCashRemaining += remaining;
            } else {
                paymentStats.cashCount++;
                paymentStats.cashTotalAmount += total;
            }

            paymentStats.totalPlatformCharges += evalData.commission;
            paymentStats.totalNetEarnings += evalData.netEarning;

            const bookingItem = {
                _id: booking._id,
                service: booking.service,
                customerName: booking.name,
                customerPhone: booking.phone,
                bookingType: booking.bookingType,
                status: booking.status,
                paymentMethod: method,
                paymentStatus: booking.paymentStatus || (evalData.isInquiry ? 'not_applicable' : 'unpaid'),
                totalAmount: evalData.total,
                advancePaidAmount: advance,
                remainingCashAmount: remaining,
                razorpayPaymentId: booking.razorpayPaymentId,
                razorpayOrderId: booking.razorpayOrderId,
                platformCommission: evalData.commission,
                adminNetEarning: evalData.netEarning,
                eligibleOnlineNet: evalData.eligibleOnlineNet,
                payoutReleasedAmount: evalData.alreadyReleased,
                remainingEligible: evalData.remainingEligible,
                createdAt: booking.createdAt,
                completedAt: booking.completedAt || booking.updatedAt,
                payoutStatus: evalData.payoutStatus,
                payoutRequestId: booking.payoutRequestId
            };

            allProcessedBookings.push(bookingItem);

            if (booking.status === 'completed') {
                grossRevenue += evalData.total;
                totalCommissionDeducted += evalData.commission;

                // Only platform-collected online earnings contribute to escrow/available payout balances
                if (evalData.eligibleOnlineNet > 0) {
                    if (evalData.isMatured) {
                        availableBalance += evalData.remainingEligible;
                    } else {
                        inEscrowBalance += evalData.remainingEligible;
                    }
                }

                completedBookings.push({
                    ...bookingItem,
                    completedAt: evalData.completedAt,
                    escrowReleaseDate: evalData.escrowReleaseDate,
                    isMatured: evalData.isMatured
                });
            }
        }

        paymentStats.totalPlatformCharges = roundCurrency(paymentStats.totalPlatformCharges);
        paymentStats.totalNetEarnings = roundCurrency(paymentStats.totalNetEarnings);

        // Fetch Payout Requests for the effective vendor (not raw helper/query id)
        const payoutRequests = await PayoutRequest.find({ vendorId: targetVendorId })
            .sort({ createdAt: -1 })
            .lean();

        for (const reqDoc of payoutRequests) {
            if (reqDoc.status === 'pending') {
                requestedBalance += Number(reqDoc.amount) || 0;
            } else if (reqDoc.status === 'approved') {
                paidOutBalance += Number(reqDoc.amount) || 0;
            }
        }

        res.json({
            success: true,
            balances: {
                grossRevenue: roundCurrency(grossRevenue),
                totalCommissionDeducted: roundCurrency(totalCommissionDeducted),
                netEarnings: Math.max(0, roundCurrency(grossRevenue - totalCommissionDeducted)),
                inEscrowBalance: roundCurrency(inEscrowBalance),
                availableBalance: roundCurrency(availableBalance),
                requestedBalance: roundCurrency(requestedBalance),
                paidOutBalance: roundCurrency(paidOutBalance)
            },
            paymentStats,
            allBookings: allProcessedBookings,
            bankDetails: user.bankDetails || {},
            payoutRequests,
            completedBookings
        });
    } catch (error) {
        console.error("Error fetching admin earnings:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 2. Submit a Payout Request (exact partial-withdrawal tracking + online-only + ₹100 min)
router.post("/request", requireUser, async (req, res) => {
    try {
        const { payoutMethod, bankDetails } = req.body;
        const amount = roundCurrency(req.body.amount);

        if (!Number.isFinite(amount) || amount < MIN_PAYOUT_AMOUNT) {
            return res.status(400).json({
                success: false,
                message: `Minimum withdrawal amount is ₹${MIN_PAYOUT_AMOUNT}.`
            });
        }

        const method = payoutMethod === 'UPI' ? 'UPI' : 'BANK_TRANSFER';
        const { user, effectiveUserId } = await resolveEffectiveVendor(req);
        if (!user || !effectiveUserId) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const candidateBankDetails = bankDetails && typeof bankDetails === 'object'
            ? { ...(user.bankDetails || {}), ...bankDetails }
            : (user.bankDetails || {});

        const bankCheck = validateBankDetails(candidateBankDetails, method);
        if (!bankCheck.valid) {
            return res.status(400).json({
                success: false,
                message: bankCheck.errors.join(' ')
            });
        }

        const vendorServices = await Service.find({
            $or: [{ vendorId: effectiveUserId }, { userid: effectiveUserId }]
        }).select('_id');
        const serviceIds = vendorServices.map(s => s._id.toString());

        const completedBookings = await Booking.find({
            $or: [
                { serviceid: { $in: serviceIds } },
                { vendorId: effectiveUserId }
            ],
            status: 'completed',
            paymentMethod: { $in: ['FULL_ONLINE', 'PARTIAL_30_70'] },
            paymentStatus: { $in: ['paid', 'partial_paid'] }
        }).sort({ completedAt: 1 });

        const eligibleBookings = completedBookings
            .map((booking) => ({ booking, evalData: evaluateBookingEscrow(booking) }))
            .filter(({ evalData }) => evalData.isMatured && evalData.remainingEligible > 0);

        const totalAvailable = roundCurrency(
            eligibleBookings.reduce((sum, item) => sum + item.evalData.remainingEligible, 0)
        );

        if (amount > totalAvailable) {
            return res.status(400).json({
                success: false,
                message: `Requested amount (₹${amount.toFixed(2)}) exceeds available withdrawable online balance (₹${totalAvailable.toFixed(2)}). Cash-on-service and inquiry bookings are settled directly and cannot be withdrawn.`
            });
        }

        // Allocate exact rupees per booking so partial withdrawals keep remaining balance available
        let remainingToAllocate = amount;
        const allocations = [];
        const selectedBookingIds = [];
        const bookingUpdates = [];

        for (const { booking, evalData } of eligibleBookings) {
            if (remainingToAllocate <= 0) break;
            const take = roundCurrency(Math.min(evalData.remainingEligible, remainingToAllocate));
            if (take <= 0) continue;

            const newReleased = roundCurrency(evalData.alreadyReleased + take);
            const fullyAllocated = newReleased >= evalData.eligibleOnlineNet;

            allocations.push({ bookingId: booking._id, amount: take });
            selectedBookingIds.push(booking._id);
            bookingUpdates.push({
                booking,
                newReleased,
                fullyAllocated
            });

            remainingToAllocate = roundCurrency(remainingToAllocate - take);
        }

        if (bankDetails && typeof bankDetails === 'object') {
            user.bankDetails = bankCheck.normalized;
            await user.save();
        }

        const newRequest = new PayoutRequest({
            vendorId: effectiveUserId,
            vendorName: user.name,
            vendorEmail: user.email,
            vendorPhone: user.phone || '',
            companyName: user.companyName || user.name,
            amount,
            bookingIds: selectedBookingIds,
            allocations,
            status: 'pending',
            payoutMethod: method,
            bankDetails: bankCheck.normalized
        });

        await newRequest.save();

        await Promise.all(
            bookingUpdates.map(({ booking, newReleased, fullyAllocated }) => {
                booking.payoutReleasedAmount = newReleased;
                booking.payoutRequestId = newRequest._id;
                booking.payoutStatus = fullyAllocated ? 'payout_requested' : 'available';
                return booking.save();
            })
        );

        res.status(201).json({
            success: true,
            message: "Payout request submitted successfully! SuperAdmin will review and transfer the funds.",
            payoutRequest: newRequest
        });
    } catch (error) {
        console.error("Error creating payout request:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 3. Save or update Admin Bank / UPI Details (strict validation)
router.post("/update-bank-details", requireUser, async (req, res) => {
    try {
        const { bankDetails } = req.body;
        if (!bankDetails || typeof bankDetails !== 'object') {
            return res.status(400).json({ success: false, message: "Bank details are required" });
        }

        const validation = validateBankDetails(bankDetails);
        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.errors.join(' ')
            });
        }

        const { user } = await resolveEffectiveVendor(req);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        user.bankDetails = validation.normalized;
        await user.save();

        res.json({
            success: true,
            message: "Bank details saved successfully",
            bankDetails: user.bankDetails
        });
    } catch (error) {
        console.error("Error updating bank details:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 4. Get All Payout Requests (SuperAdmin View)
router.get("/all-requests", requireSuperAdmin, async (req, res) => {
    try {
        const { status } = req.query;

        let filter = {};
        if (status && status !== 'all') {
            filter.status = status;
        }

        const requests = await PayoutRequest.find(filter)
            .populate('vendorId', 'name email phone companyName bankDetails')
            .populate('bookingIds', 'service totalAmount bookingType paymentMethod')
            .sort({ createdAt: -1 });

        const all = await PayoutRequest.find().select('status amount').lean();
        const stats = {
            totalRequests: all.length,
            pendingCount: all.filter(r => r.status === 'pending').length,
            pendingAmount: roundCurrency(all.filter(r => r.status === 'pending').reduce((sum, r) => sum + r.amount, 0)),
            approvedCount: all.filter(r => r.status === 'approved').length,
            approvedAmount: roundCurrency(all.filter(r => r.status === 'approved').reduce((sum, r) => sum + r.amount, 0))
        };

        res.json({
            success: true,
            stats,
            requests
        });
    } catch (error) {
        console.error("Error fetching all payout requests:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 5. Approve & Confirm Payment Transfer (SuperAdmin — pending only)
router.post("/approve", requireSuperAdmin, async (req, res) => {
    try {
        const { requestId, transactionRef, transferNotes } = req.body;
        const superAdminId = req.user._id;
        if (!requestId || !transactionRef || !String(transactionRef).trim()) {
            return res.status(400).json({ success: false, message: "Request ID and Bank Transaction Ref / UTR are required" });
        }

        const payoutRequest = await PayoutRequest.findById(requestId);
        if (!payoutRequest) {
            return res.status(404).json({ success: false, message: "Payout request not found" });
        }

        if (payoutRequest.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: `Cannot approve a payout request that is already "${payoutRequest.status}".`
            });
        }

        payoutRequest.status = 'approved';
        payoutRequest.transactionRef = String(transactionRef).trim();
        payoutRequest.transferNotes = transferNotes || '';
        payoutRequest.approvedBy = superAdminId;
        payoutRequest.approvedAt = new Date();
        await payoutRequest.save();

        // Update booking statuses accurately for both full and partial allocations
        if (Array.isArray(payoutRequest.allocations) && payoutRequest.allocations.length > 0) {
            await Promise.all(
                payoutRequest.allocations.map(async (alloc) => {
                    const booking = await Booking.findById(alloc.bookingId);
                    if (!booking) return;
                    const eligible = calculateEligibleOnlineNet(booking);
                    const released = roundCurrency(booking.payoutReleasedAmount || 0);
                    booking.payoutStatus = released >= eligible ? 'paid' : 'available';
                    await booking.save();
                })
            );
        } else if (payoutRequest.bookingIds && payoutRequest.bookingIds.length > 0) {
            await Booking.updateMany(
                { _id: { $in: payoutRequest.bookingIds } },
                { payoutStatus: 'paid' }
            );
        }

        res.json({
            success: true,
            message: `Payout of ₹${payoutRequest.amount} marked as transferred with UTR: ${payoutRequest.transactionRef}`,
            payoutRequest
        });
    } catch (error) {
        console.error("Error approving payout:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 6. Reject Payout Request (SuperAdmin — pending only, prevents double-payout!)
router.post("/reject", requireSuperAdmin, async (req, res) => {
    try {
        const { requestId, rejectedReason } = req.body;
        if (!requestId) {
            return res.status(400).json({ success: false, message: "Request ID is required" });
        }

        const payoutRequest = await PayoutRequest.findById(requestId);
        if (!payoutRequest) {
            return res.status(404).json({ success: false, message: "Payout request not found" });
        }

        if (payoutRequest.status !== 'pending') {
            return res.status(400).json({
                success: false,
                message: `Cannot reject a payout request that is already "${payoutRequest.status}".`
            });
        }

        payoutRequest.status = 'rejected';
        payoutRequest.rejectedReason = rejectedReason || 'Bank account details invalid or unverified';
        payoutRequest.rejectedAt = new Date();
        await payoutRequest.save();

        // Revert only the exact allocated amount back to available balance
        if (Array.isArray(payoutRequest.allocations) && payoutRequest.allocations.length > 0) {
            await Promise.all(
                payoutRequest.allocations.map(async (alloc) => {
                    const booking = await Booking.findById(alloc.bookingId);
                    if (!booking) return;
                    const currentReleased = roundCurrency(booking.payoutReleasedAmount || 0);
                    booking.payoutReleasedAmount = Math.max(0, roundCurrency(currentReleased - (Number(alloc.amount) || 0)));
                    booking.payoutStatus = 'available';
                    if (String(booking.payoutRequestId) === String(payoutRequest._id)) {
                        booking.payoutRequestId = null;
                    }
                    await booking.save();
                })
            );
        } else if (payoutRequest.bookingIds && payoutRequest.bookingIds.length > 0) {
            await Booking.updateMany(
                { _id: { $in: payoutRequest.bookingIds } },
                {
                    payoutStatus: 'available',
                    payoutRequestId: null
                }
            );
        }

        res.json({
            success: true,
            message: "Payout request rejected. Funds returned to available balance.",
            payoutRequest
        });
    } catch (error) {
        console.error("Error rejecting payout:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// 7. Test Endpoint: Instant Release All Escrow to Available (SuperAdmin only)
router.post("/instant-release-all", requireSuperAdmin, async (req, res) => {
    try {
        const result = await Booking.updateMany(
            {
                status: 'completed',
                paymentMethod: { $in: ['FULL_ONLINE', 'PARTIAL_30_70'] },
                paymentStatus: { $in: ['paid', 'partial_paid'] },
                payoutStatus: { $nin: ['paid', 'payout_requested'] }
            },
            {
                $set: {
                    payoutStatus: 'available',
                    escrowReleaseDate: new Date()
                }
            }
        );

        res.json({
            success: true,
            message: `Instant release successful! ${result.modifiedCount || 0} online-paid bookings converted to available balance.`,
            modifiedCount: result.modifiedCount
        });
    } catch (error) {
        console.error("Error in instant-release-all:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
