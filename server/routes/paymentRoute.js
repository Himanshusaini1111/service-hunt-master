const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const mongoose = require('mongoose');
const Service = require('../models/service');
const { requireUser } = require('../middleware/auth');
const {
    roundCurrency,
    calculateServerBookingTotal,
    validatePaymentMethodForService,
    validateBookingLocation,
    verifyRazorpaySignature
} = require('../utils/pricing');

// Initialize Razorpay strictly from environment keys (no insecure fallbacks)
const getRazorpayConfig = () => {
    const key_id = (process.env.RAZORPAY_KEY_ID || '').trim();
    const key_secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

    if (!key_id || !key_secret) {
        return { configured: false, key_id: '', key_secret: '', instance: null };
    }

    return {
        configured: true,
        key_id,
        key_secret,
        instance: new Razorpay({ key_id, key_secret })
    };
};

// 1. Get Public Key ID for Frontend
router.get('/get-key', (req, res) => {
    res.status(200).json({
        keyId: (process.env.RAZORPAY_KEY_ID || '').trim()
    });
});

// 2. Create Razorpay Order (Authenticated + Server-Side Amount Calculation)
router.post('/create-order', requireUser, async (req, res) => {
    try {
        const config = getRazorpayConfig();
        if (!config.configured) {
            return res.status(503).json({
                success: false,
                message: 'Online payments are not configured on the server. Please contact support or choose Cash on Service.'
            });
        }

        const { currency = 'INR', receipt, notes, serviceId, paymentMethod, bookingPayload } = req.body;

        if (!serviceId || !mongoose.Types.ObjectId.isValid(serviceId)) {
            return res.status(400).json({
                success: false,
                message: 'A valid serviceId is required to create a payment order.'
            });
        }

        const serviceData = await Service.findById(serviceId);
        if (!serviceData) {
            return res.status(404).json({
                success: false,
                message: 'Service not found.'
            });
        }

        const methodCheck = validatePaymentMethodForService(serviceData, paymentMethod);
        if (!methodCheck.valid || !['FULL_ONLINE', 'PARTIAL_30_70'].includes(methodCheck.method)) {
            return res.status(400).json({
                success: false,
                message: 'Selected online payment method is not enabled for this service.'
            });
        }

        const effectivePayload = bookingPayload || req.body;
        const pricing = calculateServerBookingTotal(serviceData, effectivePayload);
        const locationCheck = validateBookingLocation(serviceData, effectivePayload, pricing);
        if (!locationCheck.valid) {
            return res.status(400).json({
                success: false,
                message: locationCheck.message
            });
        }
        if (pricing.isInquiry || pricing.totalAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Online payment is not applicable for inquiry or zero-amount bookings.'
            });
        }

        const expectedAmount = methodCheck.method === 'FULL_ONLINE'
            ? pricing.totalAmount
            : roundCurrency(pricing.totalAmount * 0.30);

        if (expectedAmount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Calculated payment amount must be greater than zero.'
            });
        }

        // Amount must be in subunits (paise for INR, e.g. ₹100 = 10000 paise)
        const amountInPaise = Math.round(expectedAmount * 100);

        const options = {
            amount: amountInPaise,
            currency: currency || 'INR',
            receipt: receipt || `rcpt_${Date.now()}`,
            notes: {
                ...(notes && typeof notes === 'object' ? notes : {}),
                userId: req.user._id.toString(),
                serviceId: serviceData._id.toString(),
                paymentMethod: methodCheck.method,
                serverTotalAmount: String(pricing.totalAmount),
                serverPayableAmount: String(expectedAmount)
            }
        };

        const order = await config.instance.orders.create(options);

        res.status(200).json({
            success: true,
            order,
            keyId: config.key_id,
            calculatedTotalAmount: pricing.totalAmount,
            calculatedPayableAmount: expectedAmount
        });
    } catch (error) {
        const status = error.statusCode || 500;
        console.error('❌ Razorpay order creation error:', error);
        res.status(status).json({
            success: false,
            message: error.error ? error.error.description : (error.message || 'Error generating Razorpay order')
        });
    }
});

// 3. Verify Payment Signature (Authenticated + Timing-Safe Comparison)
router.post('/verify-payment', requireUser, (req, res) => {
    try {
        const config = getRazorpayConfig();
        if (!config.configured) {
            return res.status(503).json({
                success: false,
                message: 'Payment verification is unavailable: Razorpay credentials are not configured.'
            });
        }

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({
                success: false,
                message: 'Missing payment signature verification details'
            });
        }

        const isAuthentic = verifyRazorpaySignature({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            signature: razorpay_signature,
            secret: config.key_secret
        });

        if (isAuthentic) {
            return res.status(200).json({
                success: true,
                message: 'Payment verified successfully',
                paymentId: razorpay_payment_id
            });
        }

        return res.status(400).json({
            success: false,
            message: 'Payment verification failed: Signature mismatch'
        });
    } catch (error) {
        console.error('❌ Payment verification error:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Internal error verifying payment'
        });
    }
});

module.exports = router;
