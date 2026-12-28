const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();
const Helper = require("../models/Helper");
const Booking = require("../models/booking");
const User = require("../models/user");
const { getJwtSecret } = require("../middleware/auth");

// Middleware to authenticate helper
const authenticateHelper = async (req, res, next) => {
    try {
        const token = req.header('Authorization')?.replace('Bearer ', '');
        
        if (!token) {
            return res.status(401).json({ 
                success: false,
                message: 'No token provided' 
            });
        }

        const decoded = jwt.verify(token, getJwtSecret());
        const helper = await Helper.findById(decoded.helperId);
        
        if (!helper) {
            return res.status(401).json({ 
                success: false,
                message: 'Invalid token' 
            });
        }

        req.helper = helper;
        next();
    } catch (error) {
        console.error('Auth middleware error:', error);
        res.status(401).json({ 
            success: false,
            message: 'Token is not valid' 
        });
    }
};

router.get('/check-code/:code', async (req, res) => {
    try {
        const { code } = req.params;
        
        console.log('Checking code:', code);
        
        if (!code || code.length < 4 || code.length > 8) {
            return res.json({
                exists: false,
                message: 'Invalid code length'
            });
        }

        const existingHelper = await Helper.findOne({ 
            code: code.toUpperCase().trim() 
        });
        
        console.log('Code exists:', !!existingHelper);
        
        res.json({
            exists: !!existingHelper,
            code: code
        });
    } catch (error) {
        console.error('Error checking code:', error);
        res.status(500).json({
            exists: false,
            error: 'Server error'
        });
    }
});
// Helper Login Route
router.get('/check-by-email', async (req, res) => {
    try {
        const { email } = req.query;
        if (!email) {
            return res.status(400).json({ success: false, isHelper: false, message: 'Email is required' });
        }

        const normalizedEmail = email.toLowerCase().trim();
        const helper = await Helper.findOne({
            email: { $regex: new RegExp(`^${normalizedEmail}$`, 'i') },
            isActive: true
        }).select('_id name email phone code isConnected vendorId');

        if (!helper) {
            return res.json({ success: true, isHelper: false });
        }

        let vendorInfo = null;
        if (helper.vendorId) {
            const vendorUser = await User.findById(helper.vendorId).select('name email phone companyName serviceType');
            if (vendorUser) {
                vendorInfo = {
                    _id: vendorUser._id,
                    name: vendorUser.name,
                    email: vendorUser.email,
                    phone: vendorUser.phone,
                    companyName: vendorUser.companyName || vendorUser.name
                };
            }
        }

        res.json({
            success: true,
            isHelper: true,
            helper: {
                _id: helper._id,
                name: helper.name,
                email: helper.email,
                phone: helper.phone,
                code: helper.code,
                isConnected: helper.isConnected,
                vendor: vendorInfo
            }
        });
    } catch (error) {
        console.error('Error checking helper by email:', error);
        res.status(500).json({ success: false, isHelper: false, message: 'Server error' });
    }
});

// Helper Login Route
router.post('/login', async (req, res) => {
    try {
        const { code, email } = req.body;
        
        if (!code) {
            return res.status(400).json({
                success: false,
                message: 'Code is required'
            });
        }

        const cleanCode = code.toString().trim().toUpperCase();

        const helper = await Helper.findOne({ 
            code: cleanCode, 
            isActive: true 
        }).select('-password');
        
        if (!helper) {
            return res.status(400).json({
                success: false,
                message: 'Invalid code or helper not found'
            });
        }

        // If email is provided, verify this code belongs to that email
        if (email) {
            const normalizedEmail = email.toLowerCase().trim();
            if (helper.email.toLowerCase().trim() !== normalizedEmail) {
                return res.status(403).json({
                    success: false,
                    message: `This unique code does not belong to your account (${email})`
                });
            }
        }

        // Fetch vendor/admin user details
        let vendorInfo = null;
        if (helper.vendorId) {
            const vendorUser = await User.findById(helper.vendorId).select('name email phone companyName serviceType');
            if (vendorUser) {
                vendorInfo = {
                    _id: vendorUser._id,
                    name: vendorUser.name,
                    email: vendorUser.email,
                    phone: vendorUser.phone,
                    companyName: vendorUser.companyName || vendorUser.name
                };
            }
        }

        // Connect helper with admin / vendor
        helper.isConnected = true;
        helper.lastSeen = new Date();
        await helper.save();

        const token = jwt.sign(
            { helperId: helper._id, code: helper.code },
            getJwtSecret(),
            { expiresIn: '7d' }
        );

        res.json({
            success: true,
            message: 'Connected with admin/vendor successfully',
            helper: {
                _id: helper._id,
                name: helper.name,
                code: helper.code,
                phone: helper.phone,
                email: helper.email,
                isConnected: true,
                vendor: vendorInfo
            },
            token
        });
    } catch (error) {
        console.error('Helper login error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});


// Check for new works assigned to helper
router.get('/check-new-works', authenticateHelper, async (req, res) => {
    try {
        const helperId = req.helper._id;
        const { lastId, lastCheckedTime } = req.query;
        
        let filter = { 
            assignedHelpers: { $in: [helperId] },
            status: { $in: ['assigned', 'booked'] }  // Show newly assigned or booked works
        };
        
        // Prefer timestamp filtering when provided by frontend polling
        if (lastCheckedTime && lastCheckedTime !== 'null' && lastCheckedTime !== 'undefined' && lastCheckedTime !== '') {
            const parsedTime = parseInt(lastCheckedTime, 10);
            if (!isNaN(parsedTime)) {
                filter.createdAt = { $gt: new Date(parsedTime) };
            }
        } else if (lastId && lastId !== 'null' && lastId !== 'undefined' && lastId !== '') {
            filter._id = { $gt: lastId };
        }
        
        const works = await Booking.find(filter)
            .populate('serviceid', 'name rentperday')
            .sort({ createdAt: -1 })
            .limit(10);
        
        console.log(`Found ${works.length} new works for helper ${helperId}`);
        
        res.json({ success: true, works });
    } catch (error) {
        console.error('Error checking new works:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// Get helper's assigned works
router.get('/assigned-works', authenticateHelper, async (req, res) => {
    try {
        console.log('Fetching assigned works for helper:', req.helper._id);
        
        // Find bookings where this helper is assigned
        const bookings = await Booking.find({
            assignedHelpers: { $in: [req.helper._id] }
        })
        .populate('jobCompletedBy', 'name phone email photo')
        .populate('claimedBy', 'name phone email photo')
        .sort({ createdAt: -1 });

        console.log(`Found ${bookings.length} bookings for helper ${req.helper._id}`);

        // Transform bookings to match the frontend expected format
        const works = bookings.map(booking => {
            // Convert to plain object
            const bookingObj = booking.toObject ? booking.toObject() : booking;
            
            // Format scheduled date
            let scheduledDate = bookingObj.createdAt;
            if (bookingObj.selectedDates && bookingObj.selectedDates.length > 0) {
                scheduledDate = bookingObj.selectedDates[0];
            } else if (bookingObj.fromDate) {
                scheduledDate = bookingObj.fromDate;
            }

            // Format address based on location type
            let address = 'Address not provided';
            if (bookingObj.locationType === 'Simple' && bookingObj.address) {
                address = bookingObj.address;
            } else if (bookingObj.locationType === 'Rental') {
                address = `Pickup: ${bookingObj.pickupAddress || 'N/A'} → Drop: ${bookingObj.dropAddress || 'N/A'}`;
                if (bookingObj.returnTrip) {
                    address += ' (Round Trip)';
                }
            }

            const claimedId = bookingObj.claimedBy ? (bookingObj.claimedBy._id || bookingObj.claimedBy).toString() : null;
            const isClaimedByMe = claimedId === req.helper._id.toString();

            return {
                _id: bookingObj._id,
                bookingId: bookingObj._id,
                customerName: bookingObj.name || 'N/A',
                customerPhone: bookingObj.phone || 'N/A',
                serviceType: bookingObj.service || 'Service',
                category: bookingObj.bookingType || 'General',
                address: address,
                scheduledDate: scheduledDate,
                status: bookingObj.status || 'assigned',
                price: bookingObj.totalAmount || 0,
                duration: bookingObj.daysCount ? `${bookingObj.daysCount} days` : 
                         (bookingObj.slots?.length ? `${bookingObj.slots.length} slots` : 'N/A'),
                specialInstructions: bookingObj.description || '',
                locationType: bookingObj.locationType,
                pickupAddress: bookingObj.pickupAddress,
                dropAddress: bookingObj.dropAddress,
                selectedDates: bookingObj.selectedDates || [],
                slots: bookingObj.slots || [],
                optionalInputs: bookingObj.optionalInputs || [],
                extraInputs: bookingObj.extraInputs || [],
                totalAmount: bookingObj.totalAmount,
                unit: bookingObj.unit,
                customUnit: bookingObj.customUnit,
                quantity: bookingObj.quantity || 1,
                daysCount: bookingObj.daysCount || 1,
                returnTrip: bookingObj.returnTrip || false,
                time: bookingObj.time,
                description: bookingObj.description,
                claimedBy: bookingObj.claimedBy,
                isClaimed: !!bookingObj.claimedBy,
                isClaimedByMe: isClaimedByMe,
                jobCompletedBy: bookingObj.jobCompletedBy,
                assignedHelpers: bookingObj.assignedHelpers,
                paymentMethod: bookingObj.paymentMethod || 'CASH_AFTER_SERVICE',
                paymentStatus: bookingObj.paymentStatus || 'unpaid',
                advancePaidAmount: bookingObj.advancePaidAmount || 0,
                remainingCashAmount: bookingObj.remainingCashAmount || 0
            };
        });

        res.json({
            success: true,
            works: works
        });

    } catch (error) {
        console.error('Error fetching assigned works:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error fetching works: ' + error.message,
            works: [] 
        });
    }
});
// Get Helper Status
router.get('/status', authenticateHelper, async (req, res) => {
    try {
        res.json({
            success: true,
            isConnected: req.helper.isConnected,
            lastSeen: req.helper.lastSeen
        });
    } catch (error) {
        console.error('Error checking status:', error);
        res.status(500).json({
            success: false,
            message: 'Error checking status'
        });
    }
});

// Toggle Connection Status
router.post('/toggle-connection', authenticateHelper, async (req, res) => {
    try {
        const { isConnected } = req.body;
        
        await Helper.findByIdAndUpdate(req.helper._id, {
            isConnected: isConnected,
            lastSeen: new Date()
        });

        res.json({
            success: true,
            message: `Status updated to ${isConnected ? 'online' : 'offline'}`,
            isConnected: isConnected
        });
    } catch (error) {
        console.error('Error updating connection status:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating status'
        });
    }
});

// Cancel Work
router.post('/cancel-work', authenticateHelper, async (req, res) => {
    try {
        const { workId, reason } = req.body;
        
        if (!workId) {
            return res.status(400).json({
                success: false,
                message: 'Work ID is required'
            });
        }

        const booking = await Booking.findOne({
            _id: workId,
            assignedHelpers: req.helper._id
        });

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: 'Work not found or not assigned to you'
            });
        }

        if (booking.status === 'completed' || booking.status === 'cancelled') {
            return res.status(400).json({
                success: false,
                message: `Cannot cancel a ${booking.status} work`
            });
        }

        // Update booking status
        await Booking.findByIdAndUpdate(workId, {
            status: 'cancelled',
            cancellationReason: reason || 'Cancelled by helper',
            cancelledAt: new Date(),
            cancelledBy: 'helper'
        });

        res.json({
            success: true,
            message: 'Work cancelled successfully'
        });
    } catch (error) {
        console.error('Error cancelling work:', error);
        res.status(500).json({
            success: false,
            message: 'Error cancelling work'
        });
    }
});

// Get Helper Profile
router.get('/profile', authenticateHelper, async (req, res) => {
    try {
        const helper = await Helper.findById(req.helper._id)
            .select('-password')
            .populate('vendorId', 'name phone email');

        res.json({
            success: true,
            helper
        });
    } catch (error) {
        console.error('Error fetching profile:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching profile'
        });
    }
});

// Update Helper Profile
router.put('/profile', authenticateHelper, async (req, res) => {
    try {
        const { name, phone, address, skills, availability } = req.body;
        
        const updatedHelper = await Helper.findByIdAndUpdate(
            req.helper._id,
            {
                name,
                phone,
                address,
                skills: typeof skills === 'string' ? skills.split(',').map(skill => skill.trim()) : skills,
                availability
            },
            { new: true }
        ).select('-password');

        res.json({
            success: true,
            message: 'Profile updated successfully',
            helper: updatedHelper
        });
    } catch (error) {
        console.error('Error updating profile:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating profile'
        });
    }
});

// Helper accepts/claims a job - first one to click gets to do the service!
router.post('/accept-job', authenticateHelper, async (req, res) => {
    try {
        const { bookingId } = req.body;
        const helperId = req.helper._id;

        if (!bookingId) {
            return res.status(400).json({ success: false, message: 'Booking ID is required' });
        }

        const booking = await Booking.findById(bookingId);
        if (!booking) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        // Check if helper is assigned to this service
        const isAssigned = booking.assignedHelpers && booking.assignedHelpers.some(
            h => (h._id || h).toString() === helperId.toString()
        );
        if (!isAssigned) {
            return res.status(403).json({ success: false, message: 'You are not assigned to this service' });
        }

        // Check if another helper already claimed/accepted it
        if (booking.claimedBy && booking.claimedBy.toString() !== helperId.toString()) {
            return res.status(409).json({ 
                success: false, 
                message: 'This service was already accepted by another helper.' 
            });
        }

        // First click takes it!
        booking.claimedBy = helperId;
        booking.jobCompletedBy = helperId; // Helper performing this service
        booking.assignedHelpers = [helperId]; // Exclusively assigned to this helper
        booking.status = 'in-progress';
        await booking.save();

        res.json({
            success: true,
            message: 'You have accepted this job! You are assigned to perform this service.',
            booking
        });
    } catch (error) {
        console.error('Error accepting job:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Update work status
router.put('/update-status', authenticateHelper, async (req, res) => {
    try {
        const { bookingId, status } = req.body;
        
        if (!bookingId || !status) {
            return res.status(400).json({ 
                success: false, 
                message: 'Booking ID and status are required' 
            });
        }

        // Verify the helper is assigned to this booking
        const booking = await Booking.findOne({
            _id: bookingId,
            assignedHelpers: { $in: [req.helper._id] }
        });

        if (!booking) {
            return res.status(403).json({ 
                success: false, 
                message: 'You are not assigned to this booking' 
            });
        }

        // Update the status
        booking.status = status;
        if (status === 'completed') {
            booking.jobCompletedBy = req.helper._id;
            const now = new Date();
            booking.completedAt = now;
            // Immediate maturity for testing (bypasses 2-day hold so payout can be tested right away)
            booking.escrowReleaseDate = now;

            // Platform Commission: Flat ₹200 for Inquiry bookings, 5% of total for standard bookings
            const total = Number(booking.totalAmount) || 0;
            const isInquiry = booking.bookingType === 'Inquari Booking' || booking.bookingType === 'inquiry';
            let commission = 0;
            if (isInquiry) {
                commission = 200;
            } else {
                commission = Math.round(total * 0.05 * 100) / 100;
            }
            booking.platformCommission = commission;
            booking.adminNetEarning = Math.max(0, total - commission);
            if (booking.payoutStatus !== 'paid' && booking.payoutStatus !== 'payout_requested') {
                booking.payoutStatus = 'available';
            }
        } else if (status === 'in-progress' && !booking.claimedBy) {
            booking.claimedBy = req.helper._id;
            booking.jobCompletedBy = req.helper._id;
            booking.assignedHelpers = [req.helper._id];
        }
        await booking.save();

        res.json({ 
            success: true, 
            message: `Work status updated to ${status}`,
            booking 
        });
    } catch (error) {
        console.error('Error updating work status:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error updating status: ' + error.message 
        });
    }
});


module.exports = router;