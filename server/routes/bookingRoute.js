const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const moment = require("moment");
const Booking = require("../models/booking");
const Service = require("../models/service");
const User = require("../models/user");  // Import User model for role checks
const Helper = require("../models/Helper");  // Import Helper model if needed
const admin = require('../firebase-admin'); // Path to your firebase-admin.js


// Function to send push notification to users
// Function to send push notification to users
async function sendPushNotification(userIds, bookingData) {
    try {
        // Get all FCM tokens for these users
        const users = await User.find({ _id: { $in: userIds } });
        const tokens = users.flatMap(user => user.fcmTokens || []);
        
        if (tokens.length === 0) {
            console.log('⚠️ No FCM tokens found for users:', userIds);
            return;
        }
        
        // Remove duplicates
        const uniqueTokens = [...new Set(tokens)];
        
        console.log(`📤 Sending push to ${uniqueTokens.length} devices`);
        
        // Prepare notification payload - CORRECT FORMAT
        const isAuto = !bookingData.bookingType || 
                       bookingData.bookingType === 'Automatic Booking' || 
                       (typeof bookingData.bookingType === 'string' && bookingData.bookingType.toLowerCase().includes('auto'));

        const webpushNotification = {
            icon: '/icon-192.png',
            badge: '/icon-192.png',
            vibrate: isAuto ? [] : [200, 100, 200]
        };

        if (!isAuto) {
            webpushNotification.sound = 'default';
            webpushNotification.requireInteraction = true;
        }

        const payload = {
            notification: {
                title: '📢 New Booking!',
                body: `${bookingData.service} - ₹${bookingData.totalAmount || 0}`
            },
            webpush: {
                notification: webpushNotification,
                fcmOptions: {
                    link: '/admin'
                }
            },
            data: {
                bookingId: bookingData._id.toString(),
                type: 'new_booking',
                bookingType: bookingData.bookingType || 'Automatic Booking',
                click_action: 'OPEN_ADMIN_PANEL'
            }
        };
        
        // Send to all tokens
        const promises = uniqueTokens.map(token => 
            admin.messaging().send({
                token: token,
                ...payload
            }).catch(err => {
                console.log('❌ Failed to send to token:', err.message);
                // If token is invalid, remove it
                if (err.code === 'messaging/registration-token-not-registered') {
                    User.updateMany(
                        { fcmTokens: token },
                        { $pull: { fcmTokens: token } }
                    ).exec();
                }
            })
        );
        
        await Promise.all(promises);
        console.log(`✅ Push notifications sent successfully`);
        
    } catch (error) {
        console.error('❌ Error sending push notifications:', error);
    }
}

router.post("/bookservice", async (req, res) => {
    try {
        const {
            serviceid,
            totalAmount,
            userid,
            name,
            phone,
            description,
            service,
            unit,
            customUnit,
            isCountable,
            isMerged,
            mergedUnit,
            quantity,
            fromDate,
            toDate,
            daysCount,
            selectedDates,
            slots,
            time,
            locationType,
            address,
            pickupAddress,
            dropAddress,
            returnTrip,
            bookingType,
            optionalInputs,
            extraInputs,
            rentperday,
            selectedServiceArea,
            paymentMethod,
            paymentStatus,
            advancePaidAmount,
            remainingCashAmount,
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature
        } = req.body;

        // Validate required fields
        if (!serviceid || !userid || !name || !phone || !description || !service) {
            return res.status(400).json({ message: "Missing required fields" });
        }

        if (bookingType !== 'Inquari Booking' && !totalAmount && totalAmount !== 0) {
            return res.status(400).json({ message: "Total amount is required for regular bookings" });
        }

        const serviceData = await Service.findById(serviceid);
        if (!serviceData) {
            return res.status(404).json({ message: "Service not found" });
        }

        const vendorId = serviceData.vendorId || serviceData.userid || null;
        
        if (!vendorId) {
            console.warn(`Service ${serviceid} has no vendorId assigned`);
        }

        // Get the selected date (use first date if multiple dates selected)
        let selectedDateStr = null;
        if (selectedDates && selectedDates.length > 0) {
            selectedDateStr = moment(selectedDates[0]).format('YYYY-MM-DD');
        } else if (fromDate) {
            selectedDateStr = moment(fromDate).format('YYYY-MM-DD');
        }

        // ============================================
        // ✅ CHECK MAX QUANTITY PER DAY (Inventory Limit)
        // ============================================
        const allowedMaxQuantity = (req.body.selectedUnit && req.body.selectedUnit.maxQuantityPerDay)
            || (serviceData.pricingUnits && req.body.selectedUnitIndex !== undefined && serviceData.pricingUnits[req.body.selectedUnitIndex]?.maxQuantityPerDay)
            || serviceData.maxQuantityPerDay;

        if (allowedMaxQuantity && selectedDateStr) {
            // Find all confirmed bookings for this service on this date
            const existingBookingsForDate = await Booking.find({
                serviceid: serviceid,
                selectedDates: selectedDateStr,
                status: { $in: ['booked', 'pending', 'confirmed', 'assigned', 'inquiry'] }
            });
            
            // Calculate total quantity already booked for this date
            let totalBookedQuantity = 0;
            
            for (const booking of existingBookingsForDate) {
                // Skip inquiry bookings as they're not confirmed
                if (booking.status === 'inquiry') continue;
                
                // Add main service quantity
                totalBookedQuantity += (booking.quantity || 1);
                
                // Add optional input quantities if they affect inventory
                if (booking.optionalInputs && booking.optionalInputs.length > 0) {
                    for (const opt of booking.optionalInputs) {
                        if (opt.isCountable !== false) {
                            totalBookedQuantity += (opt.count || 0);
                        }
                    }
                }
            }
            
            // Check if adding this booking would exceed the limit
            const requestedQuantity = quantity || 1;
            const newTotal = totalBookedQuantity + requestedQuantity;
            
            if (newTotal > allowedMaxQuantity) {
                const remaining = allowedMaxQuantity - totalBookedQuantity;
                return res.status(400).json({ 
                    message: `Sorry, only ${remaining > 0 ? remaining : 0} ${serviceData.name} remaining for ${selectedDateStr}. Please reduce your quantity or choose another date.`,
                    remainingQuantity: remaining > 0 ? remaining : 0,
                    totalBooked: totalBookedQuantity,
                    requestedQuantity: requestedQuantity,
                    maxQuantityPerDay: allowedMaxQuantity,
                    limitType: 'maxQuantityPerDay'
                });
            }
        } else if (allowedMaxQuantity && (quantity || 1) > allowedMaxQuantity) {
            return res.status(400).json({
                message: `Maximum allowed quantity for this service is ${allowedMaxQuantity}.`,
                remainingQuantity: allowedMaxQuantity,
                totalBooked: 0,
                requestedQuantity: quantity || 1,
                maxQuantityPerDay: allowedMaxQuantity,
                limitType: 'maxQuantityPerDay'
            });
        }

        // ============================================
        // ✅ CHECK OPTIONAL ADD-ONS MAX QUANTITY
        // ============================================
        if (serviceData.optionalInputs && req.body.optionalInputs && Array.isArray(req.body.optionalInputs)) {
            for (const reqOpt of req.body.optionalInputs) {
                const optDef = serviceData.optionalInputs.find(o => o.name === reqOpt.name);
                if (optDef && optDef.maxcount && (reqOpt.count || 0) > optDef.maxcount) {
                    return res.status(400).json({
                        message: `Sorry, the maximum allowed quantity for "${optDef.name}" is ${optDef.maxcount}.`,
                        limitType: 'optionalInputMaxCount'
                    });
                }
            }
        }

        // ============================================
        // ✅ CHECK MAX USERS PER DAY (User Capacity Limit)
        // ============================================
        if (serviceData.maxUsersPerDay && selectedDateStr) {
            // Find all confirmed bookings for this date
            const existingBookingsForDate = await Booking.find({
                serviceid: serviceid,
                selectedDates: selectedDateStr,
                status: { $in: ['booked', 'pending', 'confirmed', 'assigned'] }
            });
            
            // Get unique user IDs from confirmed bookings
            const uniqueUserIds = new Set();
            for (const booking of existingBookingsForDate) {
                if (booking.userid) {
                    uniqueUserIds.add(booking.userid.toString());
                }
            }
            
            // Check if current user has already booked for this date
            const currentUserId = userid.toString();
            const hasUserAlreadyBooked = uniqueUserIds.has(currentUserId);
            
            // If user hasn't booked yet, check if adding them would exceed the limit
            if (!hasUserAlreadyBooked) {
                if (uniqueUserIds.size + 1 > serviceData.maxUsersPerDay) {
                    return res.status(400).json({ 
                        message: `Sorry, maximum ${serviceData.maxUsersPerDay} different users can book this service per day. ${uniqueUserIds.size} user(s) already booked. Please choose another date.`,
                        currentUsersCount: uniqueUserIds.size,
                        maxUsersPerDay: serviceData.maxUsersPerDay,
                        limitType: 'maxUsersPerDay'
                    });
                }
            }
        }

        // ============================================
        // ✅ CHECK TIME SLOT AVAILABILITY (if applicable)
        // ============================================
        if (selectedDateStr && bookingType !== 'Inquari Booking') {
            // Check if this specific time slot is already booked
            const timeSlotBookings = await Booking.find({
                serviceid: serviceid,
                selectedDates: selectedDateStr,
                slots: { $elemMatch: { slot: time } },
                status: { $in: ['booked', 'pending', 'confirmed', 'assigned'] }
            });
            
            if (timeSlotBookings.length > 0 && time) {
                return res.status(400).json({ 
                    message: `Sorry, the time slot "${time}" on ${selectedDateStr} is already booked. Please select another time slot.`,
                    limitType: 'timeSlot'
                });
            }
        }

        // Determine assigned helpers and alert settings from service
        const serviceAssignedHelpers = (!serviceData.useOwn && serviceData.assignedHelpers && serviceData.assignedHelpers.length > 0)
            ? serviceData.assignedHelpers
            : [];

        // Create booking data
        const bookingData = {
            serviceid,
            totalAmount: bookingType === 'Inquari Booking' ? 0 : totalAmount,
            userid,
            vendorId: vendorId,
            name,
            phone,
            description,
            service,
            unit: unit || serviceData.unit,
            customUnit: customUnit || serviceData.customUnit,
            isMerged: isMerged !== undefined ? isMerged : (serviceData.isMerged || false),
            mergedUnit: mergedUnit || serviceData.mergedUnit || 'per day',
            isCountable: isCountable !== undefined ? isCountable : serviceData.isCountable,
            quantity: (isCountable === false || (isCountable === undefined && serviceData.isCountable === false)) ? 1 : (quantity || 1),
            daysCount: daysCount || 1,
            rentperday: rentperday || serviceData.rentperday,
            fromDate: fromDate ? new Date(fromDate) : null,
            toDate: toDate ? new Date(toDate) : null,
            selectedDates: selectedDates || (selectedDateStr ? [selectedDateStr] : []),
            slots: slots || (time ? [{ date: selectedDateStr, slot: time }] : []),
            time: time || 'N/A',
            locationType: locationType || 'Simple',
            bookingType: bookingType || 'Automatic Booking',
            optionalInputs: optionalInputs || [],
            extraInputs: extraInputs || [],
            status: bookingType === 'Inquari Booking' ? "inquiry" : (serviceAssignedHelpers.length > 0 ? "assigned" : "booked"),
            assignedHelpers: serviceAssignedHelpers,
            useOwn: !!serviceData.useOwn,
            alertIfNoOneAccepts: !!serviceData.alertIfNoOneAccepts,
            paymentMethod: bookingType === 'Inquari Booking' ? 'N/A' : (paymentMethod || 'CASH_AFTER_SERVICE'),
            paymentStatus: bookingType === 'Inquari Booking' ? 'not_applicable' : (paymentStatus || 'unpaid'),
            advancePaidAmount: advancePaidAmount || 0,
            remainingCashAmount: remainingCashAmount != null ? remainingCashAmount : (bookingType === 'Inquari Booking' ? 0 : (totalAmount || 0)),
            razorpayOrderId: razorpayOrderId || null,
            razorpayPaymentId: razorpayPaymentId || null,
            razorpaySignature: razorpaySignature || null,
            ...(selectedServiceArea && typeof selectedServiceArea === 'object' ? {
                selectedServiceArea: {
                    city: selectedServiceArea.city || '',
                    state: selectedServiceArea.state || '',
                    district: selectedServiceArea.district || '',
                    pincode: selectedServiceArea.pincode != null ? String(selectedServiceArea.pincode) : '',
                    extraPrice: parseFloat(selectedServiceArea.extraPrice) || 0
                }
            } : {})
        };

        // Add location data
        if (locationType === 'Simple' && address) {
            bookingData.address = address;
        } else if (locationType === 'Rental') {
            bookingData.pickupAddress = pickupAddress;
            bookingData.dropAddress = dropAddress;
            bookingData.returnTrip = returnTrip || false;
        }

        // Calculate platform commission and admin net earning on arrival
        const bType = String(bookingType || 'Automatic Booking');
        const isInquiry = bType === 'Inquari Booking' || bType === 'inquiry' || bType.toLowerCase().includes('inqu');
        let grossAmount = Number(totalAmount) || 0;
        if (isInquiry && grossAmount === 0 && (rentperday || serviceData.rentperday)) {
            grossAmount = Number(rentperday || serviceData.rentperday);
            bookingData.totalAmount = grossAmount;
        }

        // Platform charges: Flat ₹200 for Inquiry bookings, 5% for Automatic or Manual bookings
        let commission = 0;
        if (isInquiry) {
            commission = 200;
        } else {
            commission = Math.round(grossAmount * 0.05 * 100) / 100;
        }
        const netEarning = Math.max(0, Math.round((grossAmount - commission) * 100) / 100);

        bookingData.platformCommission = commission;
        bookingData.adminNetEarning = netEarning;

        // Save booking
        const newBooking = new Booking(bookingData);
        await newBooking.save();

        console.log(`✅ Booking created: ${newBooking._id} for vendor: ${vendorId} (Type: ${bookingType})`);

        // Notify assigned helpers if any
        if (serviceAssignedHelpers.length > 0) {
            try {
                await sendPushNotificationToHelpers(serviceAssignedHelpers, {
                    _id: newBooking._id,
                    service: newBooking.service,
                    totalAmount: newBooking.totalAmount,
                    customerName: newBooking.name,
                    customerPhone: newBooking.phone
                });
            } catch (helperNotifErr) {
                console.error("Error sending push notification to assigned helpers:", helperNotifErr);
            }
        }

        // ============================================
        // ✅ UPDATE UNAVAILABLE DATES (ONLY FOR TIME SLOTS, NOT FULL DAYS)
        // ============================================
        // We should ONLY mark time slots as unavailable, NOT full days
        // The quantity and user limits will automatically prevent overbooking
        if (selectedDateStr && time && bookingType !== 'Inquari Booking') {
            let unavailableDates = serviceData.unavailableDates || [];
            
            const existingDateIndex = unavailableDates.findIndex(d => 
                moment(d.date).format('YYYY-MM-DD') === selectedDateStr
            );

            if (existingDateIndex >= 0) {
                // Add time slot to existing date
                if (!unavailableDates[existingDateIndex].slots.includes(time)) {
                    unavailableDates[existingDateIndex].slots.push(time);
                }
                // IMPORTANT: DO NOT set fullDay = true
            } else {
                // Create new date entry with only this time slot
                unavailableDates.push({
                    date: new Date(selectedDateStr),
                    slots: [time],
                    fullDay: false  // Always false - we only block specific time slots
                });
            }

            await Service.findByIdAndUpdate(serviceid, {
                unavailableDates: unavailableDates
            });
        }

        // Send push notifications
        const adminUsers = await User.find({ 
            $or: [
                { role: 'admin' },
                { isAdmin: true },
                { role: 'superadmin' },
                { email: 'himanshufa875@gmail.com' }
            ]
        });

        const vendorUser = await User.findById(vendorId);
        const usersToNotify = [...adminUsers];
        if (vendorUser && !usersToNotify.some(u => u._id.equals(vendorUser._id))) {
            usersToNotify.push(vendorUser);
        }

        if (usersToNotify.length > 0) {
            await sendPushNotification(
                usersToNotify.map(u => u._id),
                newBooking
            );
        }

        res.status(201).json({
            message: bookingType === 'Inquari Booking' ? "Inquiry submitted successfully" : "Service booked successfully",
            booking: newBooking
        });

    } catch (error) {
        console.error("Booking error:", error);
        res.status(500).json({
            message: "Failed to process booking",
            error: error.message
        });
    }
});
// Cancel booking
router.post("/cancelbooking", async (req, res) => {
    try {
        const { bookingid, serviceid } = req.body;

        const booking = await Booking.findById(bookingid);
        if (!booking) {
            return res.status(404).json({ message: "Booking not found" });
        }

        const s = String(booking.status || '').trim().toLowerCase();
        if (s === 'in-progress' || s === 'in_progress' || s === 'inprogress' || s === 'completed') {
            return res.status(400).json({ message: "Cannot cancel a booking that is in progress or completed." });
        }
        if (s === 'cancelled') {
            return res.status(400).json({ message: "Booking is already cancelled." });
        }

        // Update service availability
        if (booking.fromDate) {
            const service = await Service.findById(serviceid);
            if (service) {
                const dateStr = moment(booking.fromDate).format('YYYY-MM-DD');
                let unavailableDates = service.unavailableDates || [];
                
                const dateIndex = unavailableDates.findIndex(d => 
                    moment(d.date).format('YYYY-MM-DD') === dateStr
                );

                if (dateIndex >= 0) {
                    if (booking.time) {
                        // Remove time slot
                        unavailableDates[dateIndex].slots = unavailableDates[dateIndex].slots.filter(
                            slot => slot !== booking.time
                        );
                        
                        if (unavailableDates[dateIndex].slots.length === 0) {
                            unavailableDates.splice(dateIndex, 1);
                        }
                    } else {
                        // Remove full day
                        unavailableDates.splice(dateIndex, 1);
                    }

                    await Service.findByIdAndUpdate(serviceid, {
                        unavailableDates: unavailableDates
                    });
                }
            }
        }

        await Booking.findByIdAndUpdate(bookingid, {
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelledBy: 'user'
        });
        res.json({ message: "Booking cancelled successfully" });

    } catch (error) {
        res.status(500).json({
            message: "Failed to cancel booking",
            error: error.message
        });
    }
});
// bookingRoute.js - Corrected version
// Update the getallbookings endpoint to properly populate assignedHelpers
router.get("/getallbookings", async (req, res) => {
    try {
        const { userid } = req.query;
        if (!userid) return res.status(400).json({ message: "User ID required" });

        let user = await User.findById(userid);
        if (!user) {
            const helper = await Helper.findById(userid);
            if (helper && helper.vendorId) {
                user = await User.findById(helper.vendorId);
            }
        }
        if (!user) return res.status(404).json({ message: "User not found" });

        // Check roles
        const isSuperAdmin = user?.email === 'himanshufa875@gmail.com' && (user?.role === 'superadmin' || user?.isAdmin);
        const isAdmin = user?.role === 'admin' || user?.isAdmin;
        const isVendor = user?.role === 'vendor' || user?.isVendor;

        let filter = {};

        if (isSuperAdmin) {
            // Super admins see all bookings
            filter = {};
        } else if (isAdmin || isVendor) {
            // Regular admins/vendors see only bookings for services they own
            const vendorServices = await Service.find({ vendorId: userid }).select('_id');
            const serviceIds = vendorServices.map(service => service._id);
            
            filter = { 
                $or: [
                    { serviceid: { $in: serviceIds } },
                    { vendorId: userid }
                ]
            };
        } else {
            return res.status(403).json({ message: "Access denied" });
        }

        const bookings = await Booking.find(filter)
            .populate('userid', 'name email phone')
            .populate('serviceid', 'name rentperday category vendorId alertIfNoOneAccepts')
            .populate({
                path: 'assignedHelpers',
                select: 'name phone email skills experience photo description isConnected'
            })
            .populate({
                path: 'jobCompletedBy',
                select: 'name phone email skills experience photo'
            })
            .populate({
                path: 'claimedBy',
                select: 'name phone email skills experience photo'
            })
            .sort({ createdAt: -1 });
            
        console.log(`Found ${bookings.length} bookings for user ${userid}`);
        res.json(bookings);
        
    } catch (error) {
        console.error("Get bookings error:", error);
        res.status(500).json({ message: error.message });
    }
});

// Update booking status - Only allow if vendor owns the booking
// Update booking status - More robust version
router.post("/updatestatus", async (req, res) => {
    try {
        const { bookingId, status, userId } = req.body;
        const queryUserId = req.query.userid;
        
        // Get userId from either body or query
        const effectiveUserId = userId || queryUserId;
        
        if (!bookingId || !status) {
            return res.status(400).json({ 
                message: "Booking ID and status are required" 
            });
        }

        if (!effectiveUserId) {
            return res.status(400).json({ 
                message: "User ID is required" 
            });
        }

        console.log('Updating booking:', { bookingId, status, effectiveUserId }); // Debug log

        // Find the booking
        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ 
                message: "Booking not found" 
            });
        }

        // Find the user
        const user = await User.findById(effectiveUserId);
        if (!user) {
            return res.status(404).json({ 
                message: "User not found" 
            });
        }

        // Check permissions
        const isSuperAdmin = user?.email === 'himanshufa875@gmail.com' && 
                            (user?.role === 'superadmin' || user?.isAdmin);
        const isAdmin = user?.role === 'admin' || user?.isAdmin;

        // Allow if super admin OR if user owns the booking's service (is the vendor)
        if (!isSuperAdmin && !isAdmin) {
            // For vendors, check if they own the service
            const service = await Service.findById(booking.serviceid);
            if (!service || service.userid.toString() !== effectiveUserId) {
                return res.status(403).json({ 
                    message: "Access denied: You can only manage your own bookings" 
                });
            }
        }

        // Update the booking status
        booking.status = status;

        // Platform Commission: Flat ₹200 for Inquiry bookings, 5% of total for standard bookings
        const bType = String(booking.bookingType || '');
        const isInquiry = bType === 'Inquari Booking' || bType === 'inquiry' || bType.toLowerCase().includes('inqu');
        let total = Number(booking.totalAmount) || 0;
        if (isInquiry && total === 0 && booking.rentperday) {
            total = Number(booking.rentperday);
            booking.totalAmount = total;
        }

        let commission = 0;
        if (isInquiry) {
            commission = 200;
        } else {
            commission = Math.round(total * 0.05 * 100) / 100;
        }
        booking.platformCommission = commission;
        booking.adminNetEarning = Math.max(0, Math.round((total - commission) * 100) / 100);

        if (status === 'completed') {
            const now = new Date();
            booking.completedAt = now;
            // Immediate maturity for testing (bypasses 2-day hold so payout can be tested right away)
            booking.escrowReleaseDate = now;

            if (booking.payoutStatus !== 'paid' && booking.payoutStatus !== 'payout_requested') {
                booking.payoutStatus = 'available';
            }
        }
        await booking.save();
        
        console.log('Booking updated successfully:', booking);
        
        res.json({ 
            message: `Booking status updated to ${status}`, 
            booking 
        });
    } catch (error) {
        console.error("Update status error:", error);
        res.status(500).json({ 
            message: "Failed to update booking status", 
            error: error.message 
        });
    }
});

async function sendPushNotificationToHelpers(helperIds, bookingData) {
    try {
        // Only notify helpers who are currently online (isConnected: true) so offline helpers are not alerted
        const helpers = await Helper.find({ _id: { $in: helperIds }, isConnected: true });
        const tokens = helpers.flatMap(helper => helper.fcmTokens || []);
        
        if (tokens.length === 0) {
            console.log('⚠️ No FCM tokens found for helpers');
            return;
        }
        
        const uniqueTokens = [...new Set(tokens)];
        
        const payload = {
            notification: {
                title: '📢 New Work Assigned!',
                body: `${bookingData.service} - Customer: ${bookingData.customerName}`
            },
            webpush: {
                notification: {
                    icon: '/icon-192.png',
                    badge: '/icon-192.png',
                    vibrate: [200, 100, 200],
                    sound: 'default',
                    requireInteraction: true
                },
                fcmOptions: {
                    link: '/helperlogin'
                }
            },
            data: {
                bookingId: bookingData._id.toString(),
                type: 'new_work_assigned',
                customerName: bookingData.customerName,
                customerPhone: bookingData.customerPhone
            }
        };
        
        const promises = uniqueTokens.map(token => 
            admin.messaging().send({ token, ...payload }).catch(err => {
                console.log('❌ Failed to send to helper:', err.message);
                // If token is invalid, remove it
                if (err.code === 'messaging/registration-token-not-registered') {
                    Helper.updateMany(
                        { fcmTokens: token },
                        { $pull: { fcmTokens: token } }
                    ).exec();
                }
            })
        );
        
        await Promise.all(promises);
        console.log(`✅ Push notifications sent to ${uniqueTokens.length} helpers`);
    } catch (error) {
        console.error('❌ Error sending to helpers:', error);
    }
}

// Assign helpers to booking
router.post("/assign-helpers", async (req, res) => {
    try {
        const { bookingId, helperIds } = req.body;
        console.log('Assigning helpers:', { bookingId, helperIds });

        if (!bookingId || !helperIds || helperIds.length === 0) {
            return res.status(400).json({ message: "Booking ID and helper IDs are required" });
        }

        // Fetch the booking
        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ message: "Booking not found" });
        }

        // Get the service to find the vendor ID
        const service = await Service.findById(booking.serviceid);
        if (!service) {
            return res.status(404).json({ message: "Service not found for this booking" });
        }

        // Get the vendor ID from the service
        const serviceVendorId = service.vendorId || service.userid;

        if (!serviceVendorId) {
            return res.status(400).json({ 
                message: "Could not determine vendor for this service" 
            });
        }

        // Fetch helpers and check if they belong to the vendor
        const helpers = await Helper.find({ _id: { $in: helperIds } });
        
        // Check if helpers belong to the vendor
        const invalidHelpers = helpers.filter(h => {
            const helperVendorId = h.vendorId ? h.vendorId.toString() : null;
            const serviceVendorIdStr = serviceVendorId.toString();
            return !helperVendorId || helperVendorId !== serviceVendorIdStr;
        });
        
        if (invalidHelpers.length > 0) {
            return res.status(403).json({ 
                message: "Some helpers do not belong to the service's vendor",
                invalidHelpers: invalidHelpers.map(h => h.name)
            });
        }

        // Update the booking with assigned helpers and status
        const updatedBooking = await Booking.findByIdAndUpdate(
            bookingId, 
            { 
                assignedHelpers: helperIds, 
                status: 'assigned' 
            },
            { new: true }
        ).populate({
            path: 'assignedHelpers',
            select: 'name phone email skills experience photo description'
        });
        
        console.log('Helpers assigned successfully to booking:', bookingId);
        
        // ============================================
        // ✅ SEND PUSH NOTIFICATIONS TO HELPERS
        // ============================================
        if (helpers && helpers.length > 0) {
            const helperIdList = helpers.map(h => h._id);
            
            // Send push notification to each helper
            await sendPushNotificationToHelpers(helperIdList, {
                _id: bookingId,
                service: service.name,
                totalAmount: booking.totalAmount,
                customerName: booking.name,
                customerPhone: booking.phone
            });
        }
        // ============================================
        
        res.json({ 
            message: "Helpers assigned successfully", 
            booking: updatedBooking,
            helpers: helpers
        });
        
    } catch (error) {
        console.error("Error assigning helpers:", error);
        res.status(500).json({ message: "Failed to assign helpers: " + error.message });
    }
});
// Get user bookings
// Get user bookings - FIXED to populate assignedHelpers
// bookingRoute.js - Update the getuserbookings endpoint
router.post("/getuserbookings", async (req, res) => {
    try {
        const { userid } = req.body;
        
        if (!userid) {
            return res.status(400).json({ message: "User ID is required" });
        }

        const bookings = await Booking.find({ userid: userid })
            .populate({
                path: 'assignedHelpers',
                select: 'name phone email skills experience photo description'
            })
            .populate({
                path: 'serviceid',
                select: 'name rentperday unit customUnit category imageurls'
            })
            .sort({ createdAt: -1 });
            
        // Transform bookings to ensure all fields are present
        const transformedBookings = bookings.map(booking => {
            const bookingObj = booking.toObject();
            
            // Ensure service name is available
            if (bookingObj.serviceid && !bookingObj.service) {
                bookingObj.service = bookingObj.serviceid.name;
            }
            
            // Ensure dates are properly formatted
            if (bookingObj.selectedDates && bookingObj.selectedDates.length > 0) {
                bookingObj.fromdate = bookingObj.selectedDates[0];
                bookingObj.todate = bookingObj.selectedDates[bookingObj.selectedDates.length - 1];
            }
            
            // Ensure time slots are properly formatted
            if (bookingObj.slots && bookingObj.slots.length > 0) {
                bookingObj.time = bookingObj.slots.map(slot => 
                    typeof slot === 'object' ? slot.slot : slot
                ).join(', ');
            }
            
            return bookingObj;
        });
        
        console.log(`Found ${transformedBookings.length} bookings for user ${userid}`);
        res.json(transformedBookings);
    } catch (error) {
        console.error("Error fetching user bookings:", error);
        res.status(500).json({ message: error.message });
    }
});
// Get helper's work
// Get helper's work with complete booking details
router.get('/helper-work', async (req, res) => {
    try {
        const helperId = req.query.helperId;
        if (!helperId) {
            return res.status(400).json({ 
                success: false, 
                message: 'Helper ID required' 
            });
        }

        console.log('Fetching work for helper:', helperId);

        // Find all bookings where this helper is assigned
        const bookings = await Booking.find({
            assignedHelpers: { $in: [helperId] }
        })
        .sort({ createdAt: -1 });

        console.log(`Found ${bookings.length} bookings for helper ${helperId}`);

        // Transform bookings to include all necessary fields
        const enhancedBookings = bookings.map(booking => {
            // Convert to plain object
            const bookingObj = booking.toObject ? booking.toObject() : booking;
            
            // Format dates
            const scheduledDate = bookingObj.selectedDates && bookingObj.selectedDates.length > 0 
                ? bookingObj.selectedDates[0] 
                : bookingObj.fromDate || bookingObj.createdAt;

            return {
                _id: bookingObj._id,
                bookingId: bookingObj._id,
                customerName: bookingObj.name || 'N/A',
                customerPhone: bookingObj.phone || 'N/A',
                serviceType: bookingObj.service || 'Service',
                category: bookingObj.bookingType || 'General',
                address: bookingObj.locationType === 'Simple' 
                    ? bookingObj.address 
                    : `${bookingObj.pickupAddress || ''} → ${bookingObj.dropAddress || ''}`,
                scheduledDate: scheduledDate,
                status: bookingObj.status || 'assigned',
                price: bookingObj.totalAmount || 0,
                duration: bookingObj.daysCount ? `${bookingObj.daysCount} days` : 'N/A',
                specialInstructions: bookingObj.description || '',
                locationType: bookingObj.locationType,
                pickupAddress: bookingObj.pickupAddress,
                dropAddress: bookingObj.dropAddress,
                selectedDates: bookingObj.selectedDates,
                slots: bookingObj.slots,
                optionalInputs: bookingObj.optionalInputs,
                extraInputs: bookingObj.extraInputs,
                totalAmount: bookingObj.totalAmount,
                unit: bookingObj.unit,
                customUnit: bookingObj.customUnit,
                quantity: bookingObj.quantity,
                daysCount: bookingObj.daysCount
            };
        });

        res.status(200).json({
            success: true,
            count: enhancedBookings.length,
            works: enhancedBookings
        });
    } catch (error) {
        console.error("Error in helper-work endpoint:", error);
        res.status(500).json({ 
            success: false, 
            message: error.message,
            works: [] 
        });
    }
});

// Update booking status (helper)
router.put('/update-status', async (req, res) => {
    try {
        const { bookingId, status } = req.body;
        const booking = await Booking.findByIdAndUpdate(
            bookingId,
            { status },
            { new: true }
        );
        res.json({ success: true, booking });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// bookingRoute.js - Fix the dashboard endpoint
router.get("/dashboard", async (req, res) => {
    try {
        const { userid } = req.query;
        
        if (!userid) {
            return res.status(400).json({ message: "User ID required" });
        }

        let user = await User.findById(userid);
        if (!user) {
            const helper = await Helper.findById(userid);
            if (helper && helper.vendorId) {
                user = await User.findById(helper.vendorId);
            }
        }
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const isSuperAdmin = user?.email === 'himanshufa875@gmail.com' && 
                            (user?.role === 'superadmin' || user?.isAdmin);
        const isAdmin = user?.role === 'admin' || user?.isAdmin;
        const isVendor = user?.role === 'vendor' || user?.isVendor;

        let bookingFilter = {};
        let serviceFilter = {};

        if (isSuperAdmin) {
            // Super admin sees everything
            bookingFilter = {};
            serviceFilter = {};
        } else if (isAdmin || isVendor) {
            // Regular admin/vendor sees only their own data
            bookingFilter = { vendorId: userid };
            serviceFilter = { vendorId: userid };
        } else {
            return res.status(403).json({ message: "Access denied" });
        }

        // Get counts based on filters
        const totalBookings = await Booking.countDocuments(bookingFilter);
        const totalServices = await Service.countDocuments(serviceFilter);
        
        // For regular admins, these should be 0 or based on their scope
        let totalUsers = 0;
        let totalVendors = 0;
        
        if (isSuperAdmin) {
            totalUsers = await User.countDocuments({});
            totalVendors = await User.countDocuments({ 
                $or: [{ role: 'admin' }, { role: 'vendor' }, { isAdmin: true }] 
            });
        }
        
        // Calculate revenue from their own bookings
        const revenueResult = await Booking.aggregate([
            { $match: bookingFilter },
            { $group: { _id: null, total: { $sum: "$totalAmount" } } }
        ]);
        const revenue = revenueResult[0]?.total || 0;

        // Get recent bookings (filtered)
        const recentBookings = await Booking.find(bookingFilter)
            .sort({ createdAt: -1 })
            .limit(5)
            .select('_id service totalAmount status createdAt');

        // Return in the expected format
        res.json({ 
            stats: {
                totalBookings,
                totalServices,
                totalUsers,
                totalVendors,
                revenue,
                recentBookings
            }
        });

    } catch (error) {
        console.error("Dashboard error:", error);
        res.status(500).json({ 
            message: "Failed to load dashboard data", 
            error: error.message 
        });
    }
});

router.get("/check-new", async (req, res) => {
    try {
        const { userid, lastCheckedTime } = req.query;
        
        if (!userid) {
            return res.status(400).json({ message: "User ID required" });
        }

        let user = await User.findById(userid);
        if (!user) {
            const helper = await Helper.findById(userid);
            if (helper && helper.vendorId) {
                user = await User.findById(helper.vendorId);
            }
        }
        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        const isSuperAdmin = user?.email === 'himanshufa875@gmail.com' && 
                            (user?.role === 'superadmin' || user?.isAdmin);
        const isAdmin = user?.role === 'admin' || user?.isAdmin;
        const isVendor = user?.role === 'vendor' || user?.isVendor;

        let filter = {};

        // Build filter based on user role
        if (isSuperAdmin) {
            filter = {};
        } else if (isAdmin || isVendor) {
            const vendorServices = await Service.find({ vendorId: userid }).select('_id');
            const serviceIds = vendorServices.map(service => service._id);
            filter = {
                $or: [
                    { serviceid: { $in: serviceIds } },
                    { vendorId: userid }
                ]
            };
        } else {
            return res.status(403).json({ message: "Access denied" });
        }

        // ✅ Use timestamp-based filtering instead of ID-based
        if (lastCheckedTime && lastCheckedTime !== '' && lastCheckedTime !== 'null' && lastCheckedTime !== 'undefined') {
            const lastCheckedDate = new Date(parseInt(lastCheckedTime));
            filter.createdAt = { $gt: lastCheckedDate };
        }

        // Only get bookings with status 'booked', 'pending', 'inquiry', or 'assigned' (not confirmed/rejected yet)
        filter.status = { $in: ['booked', 'pending', 'inquiry', 'assigned'] };

        const newBookings = await Booking.find(filter)
            .populate('serviceid', 'name rentperday category vendorId alertIfNoOneAccepts')
            .populate('assignedHelpers', 'name phone email')
            .populate('jobCompletedBy', 'name phone email')
            .populate('claimedBy', 'name phone email')
            .sort({ createdAt: -1 })
            .limit(20);

        console.log(`Found ${newBookings.length} new bookings since ${lastCheckedTime} for user ${userid}`);

        res.json(newBookings);

    } catch (error) {
        console.error("Check new bookings error:", error);
        res.status(500).json({ 
            message: "Failed to check new bookings", 
            error: error.message 
        });
    }
});

router.get("/check-status", async (req, res) => {
    try {
        const { bookingIds } = req.query;
        if (!bookingIds) return res.json({ activeIds: [] });
        
        const ids = bookingIds.split(',');
        const activeBookings = await Booking.find({
            _id: { $in: ids },
            status: { $in: ['booked', 'pending', 'inquiry'] }
        }).select('_id');
        
        const activeIds = activeBookings.map(b => b._id.toString());
        res.json({ activeIds });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});
module.exports = router;