const express = require("express");
const mongoose = require("mongoose");
const Service = require("../models/service");
const Vendor = require("../models/vendor");
const User = require("../models/user");
const Booking = require("../models/booking");
const Helper = require("../models/Helper");
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { isSuperAdminUser, requireUser, authenticate } = require("../middleware/auth");

// Configure multer for file upload
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const uploadDir = 'uploads/services/';
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'service-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const fileFilter = (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Only image files are allowed'), false);
    }
};

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: fileFilter
});

const router = express.Router();

function normalizeOptionalInputs(inputs) {
    if (!inputs || !Array.isArray(inputs)) return [];
    return inputs.map((input) => ({
        name: input.name,
        price: parseFloat(input.price) || 0,
        image: input.image || '',
        maxcount: (input.maxcount != null && input.maxcount !== '' && !isNaN(input.maxcount) && Number(input.maxcount) > 0) ? parseInt(input.maxcount, 10) : null,
        unit: input.unit || 'per day',
        customUnit: input.customUnit || '',
        isCountable: input.isCountable !== false,
        isMerged: !!input.isMerged,
        mergedUnit: input.mergedUnit || 'per day',
        bookingType: input.bookingType || 'Automatic Booking' // Inherit from main service
    }));
}

// Get services for admin/vendor dashboard
router.get("/getvisible", async (req, res) => {
    try {
        const { userid } = req.query;
        if (!userid) return res.status(400).json({ message: "User ID required" });

        let user = await User.findById(userid);
        let effectiveUserId = userid;
        if (!user) {
            const helper = await Helper.findById(userid);
            if (helper && helper.vendorId) {
                user = await User.findById(helper.vendorId);
                effectiveUserId = helper.vendorId;
            }
        }
        const isSuperAdmin = isSuperAdminUser(user);

        // Strict filtering: Only show services owned by this user (unless Super Admin)
        const filter = isSuperAdmin ? {} : { vendorId: effectiveUserId };
        const services = await Service.find(filter).populate({
            path: 'assignedHelpers',
            select: 'name phone email skills experience photo'
        });
        
        res.send(services);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// Upload image endpoint (authenticated users/helpers only)
router.post('/upload', authenticate, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }
        
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const imageUrl = `${baseUrl}/uploads/services/${req.file.filename}`;
        
        res.json({ 
            success: true,
            imageUrl: imageUrl 
        });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ message: error.message });
    }
});

// Get all services (public)
router.get("/getallservices", async (req, res) => {
    try {
        const services = await Service.find({ isVisible: true });
        res.send(services);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// Get service by ID
router.post("/getservicebyid", async (req, res) => {
    try {
        const { serviceid } = req.body;
        const service = await Service.findById(serviceid);
        if (!service) {
            return res.status(404).json({ message: "Service not found" });
        }
        res.send(service);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// routes/serviceRoute.js - Updated addservice endpoint

// routes/serviceRoute.js - Updated addservice endpoint

router.post("/addservice", requireUser, async (req, res) => {
    try {
        const userid = req.user._id.toString();
        const {
            service,
            pricingUnits, // NEW: Array of pricing units
            rentperday, // Legacy - fallback
            unit, // Legacy - fallback
            customUnit, // Legacy - fallback
            isMerged,
            mergedUnit,
            isCountable,
            maxQuantityPerDay,
            maxUsersPerDay,
            description,
            phonenumber,
            companyname,
            address,
            facility,
            imageURLs,
            optionalInputs,
            extraInputs,
            category,
            subCategory,
            bookingType,
            locations,
            locationType,
            locationPricing,
            allowedPaymentMethods,
            assignedHelpers,
            useOwn,
            alertIfNoOneAccepts
        } = req.body;

        // Validate required fields
        if (!service || !imageURLs || imageURLs.length < 3 || imageURLs.some(u => !u) || !facility || !bookingType) {
            return res.status(400).json({
                message: "Service name, at least 3 images, facility, and booking type are required",
                error: "Service name, at least 3 images, facility, and booking type are required"
            });
        }

        if (!companyname || !companyname.toString().trim()) {
            return res.status(400).json({
                message: "Company / Business name is required",
                error: "Company / Business name is required"
            });
        }

        if (!phonenumber || !phonenumber.toString().trim()) {
            return res.status(400).json({
                message: "Contact phone number is required",
                error: "Contact phone number is required"
            });
        }

        if (!address) {
            return res.status(400).json({
                message: "Service location address is required",
                error: "Service location address is required"
            });
        }

        if (!userid || userid === "undefined" || !mongoose.Types.ObjectId.isValid(userid)) {
            return res.status(400).json({
                message: "A valid User ID is required to create a service. Please ensure you are logged in.",
                error: "A valid User ID is required to create a service. Please ensure you are logged in."
            });
        }

        // Process pricing units
        let processedPricingUnits = [];
        let defaultUnit = null;

        if (pricingUnits && Array.isArray(pricingUnits) && pricingUnits.length > 0) {
            processedPricingUnits = pricingUnits.map(u => ({
                unit: u.unit || 'per day',
                price: parseFloat(u.price) || 0,
                customUnit: u.unit === 'Other' ? (u.customUnit || '') : '',
                isDefault: u.isDefault || false,
                isCountable: u.isCountable === true,
                isMerged: !!u.isMerged,
                mergedUnit: u.mergedUnit || 'per day',
                maxQuantityPerDay: u.isCountable === true && u.maxQuantityPerDay ? parseInt(u.maxQuantityPerDay) : null,
                maxUsersPerDay: u.maxUsersPerDay ? parseInt(u.maxUsersPerDay) : null,
                description: u.description || ''
            }));

            // Find default unit
            defaultUnit = processedPricingUnits.find(u => u.isDefault) || processedPricingUnits[0];
        }

        // If no pricing units provided, use legacy fields
        if (!processedPricingUnits.length) {
            const defaultUnitData = {
                unit: unit || 'per day',
                price: parseFloat(rentperday) || 0,
                customUnit: unit === 'Other' ? (customUnit || '') : '',
                isDefault: true,
                isCountable: isCountable === true,
                isMerged: !!isMerged,
                mergedUnit: mergedUnit || 'per day',
                maxQuantityPerDay: isCountable === true && maxQuantityPerDay ? parseInt(maxQuantityPerDay) : null,
                maxUsersPerDay: maxUsersPerDay ? parseInt(maxUsersPerDay) : null,
                description: ''
            };
            processedPricingUnits = [defaultUnitData];
            defaultUnit = defaultUnitData;
        }

        const processedLocationPricing = (locationPricing || []).map(location => ({
            locationName: location.locationName,
            locationAddress: location.locationAddress,
            extraPrice: parseFloat(location.extraPrice) || 0,
            optionalInputsExtra: (location.optionalInputsExtra || []).map(opt => ({
                inputName: opt.inputName,
                extraPrice: parseFloat(opt.extraPrice) || 0
            }))
        }));

        const effectiveLocType = (locations && locations.length > 0 && locations[0]) || locationType || 'Simple';
        const processedLocations = (locations && locations.length > 0) ? locations : [effectiveLocType];

        const isInquiry = String(bookingType || '').toLowerCase().includes('inqu');

        const newService = new Service({
            name: service,
            // New: Multiple pricing units
            pricingUnits: processedPricingUnits,
            // Legacy fields (for backward compatibility)
            rentperday: defaultUnit.price,
            unit: defaultUnit.unit,
            customUnit: defaultUnit.customUnit || '',
            isMerged: !!defaultUnit.isMerged,
            mergedUnit: defaultUnit.mergedUnit || 'per day',
            isCountable: defaultUnit.isCountable === true,
            maxQuantityPerDay: defaultUnit.isCountable === true ? (defaultUnit.maxQuantityPerDay || null) : null,
            maxUsersPerDay: defaultUnit.maxUsersPerDay || null,
            description: description || '',
            phonenumber: phonenumber || '',
            companyname: companyname || '',
            address: address,
            facility: facility || '',
            locations: processedLocations,
            locationType: effectiveLocType,
            locationPricing: processedLocationPricing,
            imageurls: imageURLs,
            optionalInputs: normalizeOptionalInputs(optionalInputs),
            extraInputs: extraInputs || [],
            category: category || '',
            subCategory: subCategory || '',
            bookingType: bookingType,
            allowedPaymentMethods: isInquiry ? [] : (Array.isArray(allowedPaymentMethods) && allowedPaymentMethods.length > 0 
                ? allowedPaymentMethods 
                : ['CASH_AFTER_SERVICE']),
            vendorId: userid,
            userid: userid,
            isVisible: true,
            unavailableDates: []
        });

        await newService.save();

        console.log(`✅ Service created: ${newService._id}`);
        console.log(`💰 Pricing Units: ${processedPricingUnits.length} options configured`);
        console.log(`⭐ Default Unit: ${defaultUnit.unit} @ ₹${defaultUnit.price}`);
        console.log(`📍 Location Types: ${processedLocations.join(', ')}`);

        res.status(201).json({
            message: "Service added successfully",
            serviceId: newService._id,
            service: newService
        });
    } catch (error) {
        console.error("Add service error:", error);
        res.status(400).json({ error: error.message, message: error.message });
    }
});
// Delete service (owner or SuperAdmin only)
router.delete("/deleteservice/:id", requireUser, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid service ID" });
        }
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({ message: "Service not found" });
        }
        const currentUserId = req.user._id.toString();
        const isOwner = String(service.vendorId) === currentUserId || String(service.userid) === currentUserId;
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: "Access denied: You can only delete your own services." });
        }
        await Service.findByIdAndDelete(req.params.id);
        res.json({ message: "Service deleted successfully" });
    } catch (error) {
        res.status(500).json({ message: "Error deleting service" });
    }
});

// Toggle Live Availability for vendor services without touching isVisible
router.put('/toggleliveavailability', requireUser, async (req, res) => {
    try {
        const user = req.user;
        const effectiveUserId = user._id;
        const isSuperAdmin = isSuperAdminUser(user);
        const applyToAll = isSuperAdmin && req.body.allVendors === true;

        const filter = applyToAll ? {} : {
            $or: [{ vendorId: effectiveUserId }, { userid: effectiveUserId }]
        };

        const { isLiveAvailable } = req.body;
        if (typeof isLiveAvailable !== 'boolean') {
            return res.status(400).json({ success: false, message: 'isLiveAvailable boolean value required' });
        }

        const result = await Service.updateMany(filter, { $set: { isLiveAvailable: isLiveAvailable } });

        res.json({
            success: true,
            isLiveAvailable: isLiveAvailable,
            modifiedCount: result.modifiedCount,
            message: `Live availability ${isLiveAvailable ? 'enabled' : 'disabled'} successfully`
        });
    } catch (error) {
        console.error('Error toggling live availability:', error);
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
});

// Toggle visibility (owner or SuperAdmin only)
router.put('/togglevisibility/:id', requireUser, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid service ID" });
        }
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({ message: 'Service not found' });
        }

        const currentUserId = req.user._id.toString();
        const isOwner = String(service.vendorId) === currentUserId || String(service.userid) === currentUserId;
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: 'Access denied: You can only modify your own services.' });
        }

        service.isVisible = req.body.isVisible !== undefined ? req.body.isVisible : !service.isVisible;
        await service.save();

        res.json(service);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
});

// Update availability (owner or SuperAdmin only)
router.put("/updateavailability/:id", requireUser, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid service ID" });
        }
        const existingService = await Service.findById(req.params.id);
        if (!existingService) {
            return res.status(404).json({ message: "Service not found" });
        }

        const currentUserId = req.user._id.toString();
        const isOwner = String(existingService.vendorId) === currentUserId || String(existingService.userid) === currentUserId;
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: "Access denied: You can only update your own service availability." });
        }

        const { unavailableDates } = req.body;
        const service = await Service.findByIdAndUpdate(
            req.params.id,
            { unavailableDates },
            { new: true }
        );
        
        res.json(service);
    } catch (error) {
        res.status(500).json({ message: "Failed to update availability" });
    }
});

// Update service
async function handleServiceUpdate(req, res) {
    try {
        const { id } = req.params;
        const { userid } = req.query;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid service ID" });
        }

        const existingService = await Service.findById(id);
        if (!existingService) {
            return res.status(404).json({ message: "Service not found" });
        }

        // Verify permissions against authenticated user
        const currentUserId = req.user._id.toString();
        const isOwner = String(existingService.vendorId) === currentUserId || String(existingService.userid) === currentUserId;
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: "You are not authorized to edit this service" });
        }

        const {
            service,
            name,
            pricingUnits,
            rentperday,
            unit,
            customUnit,
            isMerged,
            mergedUnit,
            isCountable,
            maxQuantityPerDay,
            maxUsersPerDay,
            description,
            phonenumber,
            companyname,
            address,
            facility,
            imageURLs,
            imageurls,
            optionalInputs,
            extraInputs,
            category,
            subCategory,
            bookingType,
            locations,
            locationType,
            locationPricing,
            allowedPaymentMethods,
            assignedHelpers,
            useOwn,
            alertIfNoOneAccepts
        } = req.body;

        const serviceName = service || name || existingService.name;
        if (!serviceName || !serviceName.trim()) {
            return res.status(400).json({ message: "Service name is required" });
        }

        const images = imageURLs || imageurls || existingService.imageurls;
        if (!images || images.length < 3 || images.some(u => !u)) {
            return res.status(400).json({ message: "At least 3 valid image URLs are required" });
        }

        // Process pricing units
        let processedPricingUnits = [];
        let defaultUnit = null;

        if (pricingUnits && Array.isArray(pricingUnits) && pricingUnits.length > 0) {
            processedPricingUnits = pricingUnits.map(u => ({
                unit: u.unit || 'per day',
                price: parseFloat(u.price) || 0,
                customUnit: u.unit === 'Other' ? (u.customUnit || '') : '',
                isDefault: u.isDefault || false,
                isCountable: u.isCountable === true,
                isMerged: !!u.isMerged,
                mergedUnit: u.mergedUnit || 'per day',
                maxQuantityPerDay: u.isCountable === true && u.maxQuantityPerDay ? parseInt(u.maxQuantityPerDay) : null,
                maxUsersPerDay: u.maxUsersPerDay ? parseInt(u.maxUsersPerDay) : null,
                description: u.description || ''
            }));
            defaultUnit = processedPricingUnits.find(u => u.isDefault) || processedPricingUnits[0];
        } else if (rentperday !== undefined || unit !== undefined) {
            const defaultUnitData = {
                unit: unit || 'per day',
                price: parseFloat(rentperday) || 0,
                customUnit: unit === 'Other' ? (customUnit || '') : '',
                isDefault: true,
                isCountable: isCountable === true,
                isMerged: !!isMerged,
                mergedUnit: mergedUnit || 'per day',
                maxQuantityPerDay: isCountable === true && maxQuantityPerDay ? parseInt(maxQuantityPerDay) : null,
                maxUsersPerDay: maxUsersPerDay ? parseInt(maxUsersPerDay) : null,
                description: ''
            };
            processedPricingUnits = [defaultUnitData];
            defaultUnit = defaultUnitData;
        } else {
            processedPricingUnits = existingService.pricingUnits || [];
            defaultUnit = processedPricingUnits.find(u => u.isDefault) || processedPricingUnits[0] || {
                unit: existingService.unit || 'per day',
                price: existingService.rentperday || 0,
                customUnit: existingService.customUnit || ''
            };
        }

        const processedLocationPricing = locationPricing !== undefined
            ? (locationPricing || []).map(location => ({
                locationName: location.locationName,
                locationAddress: location.locationAddress,
                extraPrice: parseFloat(location.extraPrice) || 0,
                optionalInputsExtra: (location.optionalInputsExtra || []).map(opt => ({
                    inputName: opt.inputName,
                    extraPrice: parseFloat(opt.extraPrice) || 0
                }))
            }))
            : existingService.locationPricing;

        const effectiveLocType = (locations && locations.length > 0 && locations[0]) || locationType || existingService.locationType || 'Simple';
        const processedLocations = (locations && locations.length > 0) ? locations : [effectiveLocType];

        // Apply updates
        existingService.name = serviceName;
        existingService.pricingUnits = processedPricingUnits;
        if (defaultUnit) {
            existingService.rentperday = defaultUnit.price;
            existingService.unit = defaultUnit.unit;
            existingService.customUnit = defaultUnit.customUnit || '';
            existingService.isMerged = !!defaultUnit.isMerged;
            existingService.mergedUnit = defaultUnit.mergedUnit || 'per day';
            existingService.isCountable = defaultUnit.isCountable === true;
            existingService.maxQuantityPerDay = defaultUnit.isCountable === true ? (defaultUnit.maxQuantityPerDay || null) : null;
            existingService.maxUsersPerDay = defaultUnit.maxUsersPerDay || null;
        }
        if (description !== undefined) existingService.description = description;
        if (phonenumber) existingService.phonenumber = phonenumber;
        if (companyname) existingService.companyname = companyname;
        if (address) existingService.address = address;
        if (facility) existingService.facility = facility;
        existingService.locations = processedLocations;
        existingService.locationType = effectiveLocType;
        existingService.locationPricing = processedLocationPricing;
        existingService.imageurls = images;
        if (optionalInputs !== undefined) {
            existingService.optionalInputs = normalizeOptionalInputs(optionalInputs);
        }
        if (extraInputs !== undefined) {
            existingService.extraInputs = extraInputs;
        }
        if (category) existingService.category = category;
        if (subCategory !== undefined) existingService.subCategory = subCategory;
        if (bookingType) existingService.bookingType = bookingType;
        const isInquiry = String(bookingType || existingService.bookingType || '').toLowerCase().includes('inqu');
        if (isInquiry) {
            existingService.allowedPaymentMethods = [];
        } else if (allowedPaymentMethods !== undefined) {
            existingService.allowedPaymentMethods = Array.isArray(allowedPaymentMethods) && allowedPaymentMethods.length > 0
                ? allowedPaymentMethods
                : ['CASH_AFTER_SERVICE'];
        }

        // Persist helper assignment & alert settings
        if (useOwn !== undefined) {
            existingService.useOwn = Boolean(useOwn);
        }
        if (alertIfNoOneAccepts !== undefined) {
            existingService.alertIfNoOneAccepts = Boolean(alertIfNoOneAccepts);
        }
        if (assignedHelpers !== undefined) {
            if (existingService.useOwn) {
                existingService.assignedHelpers = [];
            } else if (Array.isArray(assignedHelpers)) {
                const validHelperIds = assignedHelpers
                    .map(h => (typeof h === 'object' && h && h._id ? String(h._id) : String(h)))
                    .filter(id => mongoose.Types.ObjectId.isValid(id));

                if (validHelperIds.length > 0) {
                    const helperFilter = { _id: { $in: validHelperIds } };
                    if (!isSuperAdminUser(req.user)) {
                        helperFilter.vendorId = String(existingService.vendorId || req.user._id);
                    }
                    const ownedHelpers = await Helper.find(helperFilter).select('_id');
                    existingService.assignedHelpers = ownedHelpers.map(h => h._id);
                } else {
                    existingService.assignedHelpers = [];
                }
            }
        }

        await existingService.save();

        console.log(`✅ Service updated: ${existingService._id} (${existingService.name})`);
        res.status(200).json({
            message: "Service updated successfully",
            service: existingService
        });
    } catch (error) {
        console.error("Update service error:", error);
        res.status(500).json({ message: "Failed to update service", error: error.message });
    }
}

router.put("/editservice/:id", requireUser, handleServiceUpdate);
router.put("/update/:id", requireUser, handleServiceUpdate);

// Get service with location pricing details
router.get("/servicewithpricing/:id", async (req, res) => {
    try {
        const service = await Service.findById(req.params.id);
        if (!service) {
            return res.status(404).json({ message: "Service not found" });
        }
        
        // Return complete service details including location pricing
        res.json({
            ...service.toObject(),
            locationPricing: service.locationPricing || [],
            locations: service.locations || ['Simple']
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Get price for specific location
router.post("/getlocationprice", async (req, res) => {
    try {
        const { serviceId, locationName, locationAddress } = req.body;
        
        const service = await Service.findById(serviceId);
        if (!service) {
            return res.status(404).json({ message: "Service not found" });
        }
        
        // Find location-specific pricing
        const locationPricing = service.locationPricing || [];
        const matchedLocation = locationPricing.find(loc => 
            loc.locationName === locationName || 
            loc.locationAddress === locationAddress
        );
        
        let finalPrice = service.rentperday;
        let extraCharge = 0;
        
        if (matchedLocation) {
            extraCharge = matchedLocation.extraPrice || 0;
            finalPrice = service.rentperday + extraCharge;
        }
        
        res.json({
            basePrice: service.rentperday,
            extraCharge: extraCharge,
            totalPrice: finalPrice,
            unit: service.unit,
            customUnit: service.customUnit,
            locationSpecific: !!matchedLocation,
            locationPricing: matchedLocation || null
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Get all location pricing for a service
router.get("/locationpricing/:serviceId", async (req, res) => {
    try {
        const service = await Service.findById(req.params.serviceId);
        if (!service) {
            return res.status(404).json({ message: "Service not found" });
        }
        
        res.json({
            serviceName: service.name,
            basePrice: service.rentperday,
            unit: service.unit,
            locations: service.locationPricing || [],
            locationTypes: service.locations || ['Simple']
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Vendor endpoints
router.post("/vendor", requireUser, async (req, res) => {
    try {
        const { companyName, image, address, name, email } = req.body;

        if (!companyName || !image || !address) {
            return res.status(400).json({ message: "All vendor fields are required" });
        }

        const newVendor = new Vendor({
            userId: req.user._id,
            name: (name && name.trim()) || req.user.name,
            email: (email && email.trim().toLowerCase()) || req.user.email,
            companyName: companyName.trim(),
            image,
            address: address.trim()
        });
        await newVendor.save();
        res.status(201).json({
            message: "Vendor added successfully",
            vendor: newVendor
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: "A vendor profile already exists for this user or email." });
        }
        res.status(500).json({ error: error.message, message: error.message });
    }
});

router.put("/vendor/:id", requireUser, async (req, res) => {
    try {
        const vendorDoc = await Vendor.findById(req.params.id);
        if (!vendorDoc) {
            return res.status(404).json({ message: "Vendor not found" });
        }

        const currentUserId = req.user._id.toString();
        const isOwner = vendorDoc.userId && vendorDoc.userId.toString() === currentUserId;
        if (!isSuperAdminUser(req.user) && !isOwner) {
            return res.status(403).json({ message: "Access denied: You can only update your own vendor profile." });
        }

        const { companyName, image, address } = req.body;
        const updatedVendor = await Vendor.findByIdAndUpdate(
            req.params.id,
            { companyName, image, address },
            { new: true }
        );

        res.status(200).json({
            message: "Vendor updated successfully",
            vendor: updatedVendor
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get("/vendorservice", async (req, res) => {
    try {
        const vendors = await Vendor.find({});
        res.send(vendors);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

module.exports = router;