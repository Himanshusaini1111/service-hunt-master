const express = require("express");
const multer = require("multer");
const path = require("path");
const router = express.Router();
const Vendor = require("../models/vendor");
const Service = require("../models/service");
const Helper = require("../models/Helper");
const User = require("../models/user");
const Booking = require("../models/booking");
const Pathner = require("../models/pathner");
const { isSuperAdminUser, isAdminOrVendorUser, requireUser, requireSuperAdmin, authenticate } = require("../middleware/auth");

const twilio = require('twilio')(process.env.TWILIO_SID, process.env.TWILIO_AUTH_TOKEN);

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, "uploads/");
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + path.extname(file.originalname));
    },
});

const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
        cb(null, true);
    } else {
        cb(new Error('Only image files and PDF documents are allowed'), false);
    }
};

const upload = multer({ 
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter 
});

const generateUniqueCode = async () => {
    let code;
    do {
        code = Math.floor(10000 + Math.random() * 90000).toString();
    } while (await Helper.findOne({ code }));
    return code;
};
// Get vendor profile by user ID
// In your vendor.js routes file
// In vendor.js routes - Update the profile endpoint
router.get("/profile/:userId", authenticate, async (req, res) => {
    try {
        const { userId } = req.params;

        const callerIsSuperAdmin = req.user && isSuperAdminUser(req.user);
        const callerId = req.user ? req.user._id.toString() : req.helper?._id?.toString();
        const callerVendorId = req.user ? req.user._id.toString() : req.helper?.vendorId?.toString();

        if (!callerIsSuperAdmin && userId !== callerId && userId !== callerVendorId) {
            return res.status(403).json({ message: "Access denied: You can only view your own vendor profile." });
        }
        
        console.log('Fetching vendor profile for userId:', userId);

        let effectiveUserId = userId;
        const directUser = await User.findById(userId).select('-password');
        if (!directUser) {
            const helperDoc = await Helper.findById(userId);
            if (helperDoc && helperDoc.vendorId) {
                effectiveUserId = helperDoc.vendorId;
            }
        }
        
        // First try to find in Vendor collection with proper userId linking
        let vendor = await Vendor.findOne({ userId: effectiveUserId });
        
        if (vendor) {
            console.log('Found vendor in Vendor collection:', vendor._id);
            
            // Fetch pathner details if available
            const pathner = await Pathner.findOne({ 
                $or: [
                    { emailDetails: vendor.email },
                    { userId: effectiveUserId }
                ]
            });
            
            const vendorData = {
                ...vendor.toObject(),
                _id: vendor._id, // Keep the vendor ID
                userId: vendor.userId, // Keep reference to user
                isFromVendorCollection: true,
                pathnerDetails: pathner || null
            };
            
            return res.json(vendorData);
        }
        
        // If not found in Vendor collection, check if user exists and is admin/vendor
        const user = await User.findById(effectiveUserId);
        
        if (user && (user.role === 'admin' || user.role === 'vendor')) {
            console.log('User found with role:', user.role);
            
            // Check for pathner application with matching email
            const pathner = await Pathner.findOne({ 
                emailDetails: user.email 
            });
            
            // Create basic vendor object from user data
            const vendorData = {
                _id: user._id, // Important: Use user._id as the identifier
                userId: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                address: user.address,
                role: user.role,
                isVendor: true,
                isFromVendorCollection: false,
                pathnerDetails: pathner || null,
                skills: user.skills || '',
                experience: user.experience || 0,
                availability: user.availability || 'Available',
                hourlyRate: user.hourlyRate || 0,
                category: user.category || 'General',
                companyName: pathner?.serviceName || user.companyName || 'Individual Vendor',
                serviceType: pathner?.typeOfService || user.serviceType || 'General',
                description: pathner?.description || user.description || ''
            };
            
            return res.json(vendorData);
        }
        
        console.log('No vendor profile found for userId:', userId);
        return res.status(404).json({ message: "Vendor profile not found" });
        
    } catch (error) {
        console.error("Error fetching vendor profile:", error);
        res.status(500).json({ message: "Server error" });
    }
});
// Update vendor profile
// In vendor.js routes
// In vendor.js routes - Replace the update endpoint with this
router.put("/update/:id", requireUser, async (req, res) => {
    try {
        const vendorId = req.params.id;
        const currentUserId = req.user._id.toString();
        const callerIsSuperAdmin = isSuperAdminUser(req.user);
        const allowedFields = [
            'name', 'phone', 'address', 'skills', 'experience',
            'availability', 'hourlyRate', 'category', 'companyName',
            'serviceType', 'description', 'image'
        ];
        const updateData = {};
        for (const key of allowedFields) {
            if (req.body[key] !== undefined) {
                updateData[key] = req.body[key];
            }
        }
        
        console.log('Updating vendor profile:', { vendorId, currentUserId });
        
        // First, try to find in Vendor collection
        let vendor = await Vendor.findById(vendorId);
        
        if (vendor) {
            const isOwner = vendor.userId && vendor.userId.toString() === currentUserId;
            if (!callerIsSuperAdmin && !isOwner) {
                return res.status(403).json({ message: "Access denied: You can only update your own vendor profile." });
            }

            // Found in Vendor collection - update both Vendor and User
            console.log('Updating vendor from Vendor collection');
            
            const updatedVendor = await Vendor.findByIdAndUpdate(
                vendorId,
                { $set: updateData },
                { new: true }
            );
            
            // Also update the associated user
            if (vendor.userId) {
                const userUpdateData = {
                    name: updateData.name,
                    phone: updateData.phone,
                    address: updateData.address
                };
                
                // Only include fields that exist in User model
                Object.keys(userUpdateData).forEach(key => 
                    userUpdateData[key] === undefined && delete userUpdateData[key]
                );
                
                if (Object.keys(userUpdateData).length > 0) {
                    await User.findByIdAndUpdate(vendor.userId, userUpdateData);
                }
            }
            
            return res.json(updatedVendor);
        }
        
        // If not found in Vendor collection, check if it's a User-based vendor
        const user = await User.findById(vendorId);
        
        if (user && (user.role === 'admin' || user.role === 'vendor')) {
            if (!callerIsSuperAdmin && user._id.toString() !== currentUserId) {
                return res.status(403).json({ message: "Access denied: You can only update your own vendor profile." });
            }

            console.log('Updating user-based vendor profile');
            
            // Update the user document
            const userUpdateData = {
                name: updateData.name,
                phone: updateData.phone,
                address: updateData.address,
                skills: updateData.skills,
                experience: updateData.experience,
                availability: updateData.availability,
                hourlyRate: updateData.hourlyRate,
                category: updateData.category,
                companyName: updateData.companyName,
                serviceType: updateData.serviceType,
                description: updateData.description
            };
            
            // Remove undefined fields
            Object.keys(userUpdateData).forEach(key => 
                userUpdateData[key] === undefined && delete userUpdateData[key]
            );
            
            const updatedUser = await User.findByIdAndUpdate(
                vendorId,
                { $set: userUpdateData },
                { new: true }
            );
            
            // Also update pathner details if they exist
            if (updateData.companyName || updateData.serviceType) {
                await Pathner.findOneAndUpdate(
                    { emailDetails: user.email },
                    {
                        $set: {
                            serviceName: updateData.companyName || user.companyName,
                            typeOfService: updateData.serviceType || user.serviceType,
                            description: updateData.description || user.description
                        }
                    },
                    { new: true, upsert: false }
                );
            }
            
            // Return the updated data in vendor format
            const pathner = await Pathner.findOne({ emailDetails: user.email });
            
            const updatedVendorData = {
                _id: updatedUser._id,
                name: updatedUser.name,
                email: updatedUser.email,
                phone: updatedUser.phone,
                address: updatedUser.address,
                role: updatedUser.role,
                isVendor: true,
                isFromVendorCollection: false,
                pathnerDetails: pathner || null,
                skills: updatedUser.skills || '',
                experience: updatedUser.experience || 0,
                availability: updatedUser.availability || 'Available',
                hourlyRate: updatedUser.hourlyRate || 0,
                category: updatedUser.category || 'General',
                companyName: pathner?.serviceName || updatedUser.companyName || 'Individual Vendor',
                serviceType: pathner?.typeOfService || updatedUser.serviceType || 'General',
                description: pathner?.description || updatedUser.description || ''
            };
            
            return res.json(updatedVendorData);
        }
        
        return res.status(404).json({ message: "Vendor not found" });
        
    } catch (error) {
        console.error("Update error:", error);
        res.status(500).json({ message: "Server error: " + error.message });
    }
});
// Get all vendors (for super admin only)
router.get('/all', requireSuperAdmin, async (req, res) => {
    try {
        const vendors = await Vendor.find()
            .sort({ createdAt: -1 })
            .lean();
        
        // Add default values for missing fields
        const enhancedVendors = vendors.map(vendor => ({
            ...vendor,
            availability: vendor.availability || 'Available',
            skills: vendor.skills || '',
            experience: vendor.experience || 0,
            hourlyRate: vendor.hourlyRate || 0,
            category: vendor.category || 'General',
            address: vendor.address || '',
            description: vendor.description || '',
            completedJobs: vendor.completedJobs || 0,
            activeJobs: vendor.activeJobs || 0,
            totalEarnings: vendor.totalEarnings || 0,
            documents: vendor.documents || [],
            reviews: vendor.reviews || []
        }));
        
        res.json(enhancedVendors);
    } catch (error) {
        console.error('Error in /all route:', error);
        res.status(500).json({ message: 'Server error' });
    }
});
  
router.post('/add',
    requireUser,
    upload.fields([
        { name: "idProof", maxCount: 1 },
        { name: "pastWorkPhotos", maxCount: 5 }
    ]),
    async (req, res) => {
        try {
            const vendorId = isSuperAdminUser(req.user) && req.body.vendorId
                ? req.body.vendorId
                : req.user._id.toString();

            if (!isAdminOrVendorUser(req.user)) {
                return res.status(403).json({ success: false, message: "Unauthorized to add helper" });
            }

            const helperEmail = req.body.email ? req.body.email.toLowerCase().trim() : '';
            if (!helperEmail) {
                return res.status(400).json({ success: false, message: 'Helper email is required' });
            }

            const existingHelper = await Helper.findOne({ 
                email: { $regex: new RegExp(`^${helperEmail}$`, 'i') } 
            });
            if (existingHelper) {
                return res.status(400).json({
                    success: false,
                    message: 'Helper with this email already exists'
                });
            }

            const policeVerification = req.body.policeVerification === 'true';
            const code = await generateUniqueCode();

            const files = {
                idProof: req.files["idProof"]?.[0]?.filename || null,
                pastWorkPhotos: req.files["pastWorkPhotos"]?.map(f => f.filename) || []
            };

            const newHelper = new Helper({
                name: req.body.name,
                phone: req.body.phone,
                email: helperEmail,
                address: req.body.address,
                age: req.body.age,
                experience: req.body.experience,
                skills: req.body.skills,
                availability: req.body.availability,
                policeVerification: policeVerification,
                idProof: files.idProof,
                pastWorkPhotos: files.pastWorkPhotos,
                code: code,
                vendorId: vendorId
            });

            await newHelper.save();
            
            res.status(201).json({
                success: true,
                message: `Helper added successfully! Unique Code: ${code}`,
                helper: newHelper
            });
        } catch (error) {
            console.error("Add helper error:", error);
            
            if (error.code === 11000) {
                return res.status(400).json({
                    success: false,
                    message: 'Helper with this email already exists'
                });
            }
            
            res.status(500).json({
                success: false,
                message: error.message || "Failed to add helper"
            });
        }
    });

// Delete helper (owner vendor/admin or SuperAdmin only)
router.delete("/vendor-helper/delete/:id", requireUser, async (req, res) => {
    try {
        const helper = await Helper.findById(req.params.id);
        if (!helper) {
            return res.status(404).json({ message: "Helper not found" });
        }
        const isOwner = helper.vendorId && helper.vendorId.toString() === req.user._id.toString();
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: "Access denied: You can only delete your own helpers." });
        }
        await Helper.findByIdAndDelete(req.params.id);
        res.status(200).json({ message: "Helper deleted successfully!" });
    } catch (error) {
        console.error("Error deleting helper:", error);
        res.status(500).json({ message: "Failed to delete helper." });
    }
});

// Get all helpers
router.get("/helpers", authenticate, async (req, res) => {
    try {
        const user = req.user || (req.helper?.vendorId ? await User.findById(req.helper.vendorId) : null);
        if (!user) return res.status(404).json({ message: "User not found" });
        const effectiveUserId = user._id.toString();
        const isSuperAdmin = isSuperAdminUser(user);

        const filter = isSuperAdmin ? {} : { vendorId: effectiveUserId };
        const helpers = await Helper.find(filter).lean();
        
        return res.status(200).json(helpers || []);
    } catch (error) {
        console.error("Database error:", error);
        res.status(500).json({ message: "Server error" });
    }
});

// Get vendor stats (services, bookings, completed jobs, earnings, average rating)
router.get("/stats/:vendorId", async (req, res) => {
    try {
        const { vendorId } = req.params;
        let ownerUserId = vendorId;

        const vendorDoc = await Vendor.findById(vendorId).catch(() => null);
        if (vendorDoc && vendorDoc.userId) {
            ownerUserId = vendorDoc.userId;
        }

        const services = await Service.find({
            $or: [{ vendorId: ownerUserId }, { userid: ownerUserId }]
        }).select('_id');
        const serviceIds = services.map(s => s._id.toString());

        const bookings = await Booking.find({
            $or: [
                { vendorId: ownerUserId.toString() },
                ...(serviceIds.length > 0 ? [{ serviceid: { $in: serviceIds } }] : [])
            ]
        }).select('status totalAmount adminNetEarning');

        const completedBookings = bookings.filter(b => b.status === 'completed');
        const totalEarnings = completedBookings.reduce(
            (sum, b) => sum + (Number(b.adminNetEarning) || Number(b.totalAmount) || 0),
            0
        );

        let averageRating = 0;
        if (vendorDoc?.reviews && vendorDoc.reviews.length > 0) {
            const totalStars = vendorDoc.reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0);
            averageRating = Math.round((totalStars / vendorDoc.reviews.length) * 10) / 10;
        }

        res.json({
            totalServices: services.length,
            totalBookings: bookings.length,
            completedJobs: completedBookings.length,
            totalEarnings: Math.round(totalEarnings * 100) / 100,
            averageRating
        });
    } catch (error) {
        console.error("Error fetching vendor stats:", error);
        res.status(500).json({ message: "Failed to fetch vendor stats" });
    }
});

// Public vendor lookup by Vendor ID or User ID (placed after named routes)
router.get("/:vendorId", async (req, res) => {
    try {
        const { vendorId } = req.params;
        const mongoose = require("mongoose");
        if (!mongoose.Types.ObjectId.isValid(vendorId)) {
            return res.status(400).json({ message: "Invalid vendor ID" });
        }

        let vendor = await Vendor.findById(vendorId)
            .select('userId name companyName address serviceType category description profileImage image availability hourlyRate experience skills');

        if (!vendor) {
            vendor = await Vendor.findOne({ userId: vendorId })
                .select('userId name companyName address serviceType category description profileImage image availability hourlyRate experience skills');
        }

        if (vendor) {
            return res.json(vendor);
        }

        const user = await User.findById(vendorId)
            .select('name companyName address serviceType category description profileImage availability hourlyRate experience skills role');

        if (user && (user.role === 'vendor' || user.role === 'admin' || user.role === 'superadmin')) {
            return res.json({
                _id: user._id,
                userId: user._id,
                name: user.name,
                companyName: user.companyName || user.name,
                address: user.address || '',
                serviceType: user.serviceType || user.category || 'General',
                category: user.category || 'General',
                description: user.description || '',
                profileImage: user.profileImage || '',
                availability: user.availability || 'Available'
            });
        }

        return res.status(404).json({ message: "Vendor not found" });
    } catch (error) {
        console.error("Error fetching vendor by ID:", error);
        res.status(500).json({ message: "Server error" });
    }
});

module.exports = router;