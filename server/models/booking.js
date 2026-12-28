const mongoose = require("mongoose");

// booking model - Keep IDs as strings
const bookingSchema = new mongoose.Schema({
    serviceid: { type: String, required: true },  // Keep as String
    totalAmount: { type: Number, required: false },
    userid: { type: String, required: true },      // Keep as String
    vendorId: { type: String, required: true },    // Keep as String
    photo: { type: String },
    time: {
        type: String,
        required: false,
        default: 'N/A'
    },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    description: { type: String, required: true },
    service: { type: String, required: true },
    bookingType: { type: String, required: true },
    
    // ADD THESE MISSING FIELDS
    rentperday: { type: Number },  // Base price
    unit: { type: String, default: "per day" },
    customUnit: { type: String },
    isCountable: { type: Boolean, default: true },
    quantity: { type: Number, default: 1 },
    daysCount: { type: Number, default: 1 },
    isMerged: { type: Boolean, default: false },
    mergedUnit: { type: String, default: 'per day' },
    
    optionalInputs: [{
        name: String,
        price: Number,
        image: String,
        count: Number,
        unit: String,
        customUnit: String,
        isMerged: Boolean,
        mergedUnit: String,
        isCountable: Boolean
    }],
    extraInputs: [{
        name: String,
        price: Number,
        image: String,
        unit: String,
        customUnit: String
    }],
    status: { type: String, default: "booked" },
    locationType: {
        type: String,
        required: true,
        enum: ['Simple', 'Rental', 'No']
    },
    selectedDates: [String],
    slots: [{
        date: String,
        slot: String
    }],
    address: { type: String },
    pickupAddress: { type: String },
    dropAddress: { type: String },
    returnTrip: { type: Boolean },
    selectedServiceArea: {
        locationName: String,
        locationAddress: String,
        city: String,
        state: String,
        district: String,
        pincode: String,
        extraPrice: { type: Number, default: 0 }
    },
    assignedHelpers: [{
        type: mongoose.Schema.Types.ObjectId,  // Keep this as ObjectId since it references Helper collection
        ref: 'Helper'
    }],
    jobCompletedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Helper'
    },
    claimedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Helper'
    },
    useOwn: {
        type: Boolean,
        default: false
    },
    alertIfNoOneAccepts: {
        type: Boolean,
        default: false
    },
    paymentMethod: {
        type: String,
        enum: ['CASH_AFTER_SERVICE', 'FULL_ONLINE', 'PARTIAL_30_70', 'N/A'],
        default: 'CASH_AFTER_SERVICE'
    },
    paymentStatus: {
        type: String,
        enum: ['unpaid', 'partial_paid', 'paid', 'not_applicable'],
        default: 'unpaid'
    },
    advancePaidAmount: {
        type: Number,
        default: 0
    },
    remainingCashAmount: {
        type: Number,
        default: 0
    },
    razorpayOrderId: {
        type: String
    },
    razorpayPaymentId: {
        type: String
    },
    razorpaySignature: {
        type: String
    },
    // Escrow & Commission System (SuperAdmin <-> Admin Settlement)
    completedAt: {
        type: Date
    },
    escrowReleaseDate: {
        type: Date // Matures 2 days (48 hours) after completedAt
    },
    platformCommission: {
        type: Number,
        default: 0 // 5% for standard bookings, flat ₹200 for Inquiry
    },
    adminNetEarning: {
        type: Number,
        default: 0 // totalAmount - platformCommission
    },
    payoutStatus: {
        type: String,
        enum: ['unsettled', 'in_escrow', 'available', 'payout_requested', 'paid'],
        default: 'unsettled'
    },
    payoutReleasedAmount: {
        type: Number,
        default: 0
    },
    payoutRequestId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PayoutRequest'
    }
}, { timestamps: true });

module.exports = mongoose.model("Booking", bookingSchema);