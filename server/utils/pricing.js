const crypto = require("crypto");

const DEFAULT_ESCROW_HOLD_HOURS = Number(process.env.ESCROW_HOLD_HOURS);
const ESCROW_HOLD_MS =
    (Number.isFinite(DEFAULT_ESCROW_HOLD_HOURS) && DEFAULT_ESCROW_HOLD_HOURS >= 0
        ? DEFAULT_ESCROW_HOLD_HOURS
        : 48) * 60 * 60 * 1000;

const MIN_PAYOUT_AMOUNT = 100;

function isHourUnit(unit) {
    if (!unit || typeof unit !== "string") return false;
    const val = unit.toLowerCase().trim();
    return (
        val.includes("hour") ||
        val.includes("hr") ||
        val.includes("hor") ||
        val === "h" ||
        val.includes("slot") ||
        val.includes("time")
    );
}

function isDayOrLongerUnit(unit) {
    if (!unit || typeof unit !== "string") return false;
    const val = unit.toLowerCase().trim();
    return (
        val.includes("day") ||
        val.includes("week") ||
        val.includes("month") ||
        val.includes("year")
    );
}

function roundCurrency(value) {
    return Math.round((Number(value) || 0) * 100) / 100;
}

function isInquiryBookingType(bookingType, paymentMethod) {
    const bType = String(bookingType || "").toLowerCase();
    return bType.includes("inqu") || paymentMethod === "N/A";
}

function calculateCommissionAndNet(totalAmount, bookingType, paymentMethod) {
    const total = Math.max(0, roundCurrency(totalAmount));
    const isInquiry = isInquiryBookingType(bookingType, paymentMethod);
    let commission = 0;

    if (isInquiry) {
        // Only apply flat ₹200 inquiry fee when a non-zero quote/total exists
        commission = total > 0 ? Math.min(200, total) : 0;
    } else if (total > 0) {
        commission = roundCurrency(total * 0.05);
    }

    const netEarning = Math.max(0, roundCurrency(total - commission));
    return { isInquiry, total, commission, netEarning };
}

/**
 * Returns the platform-collected online funds eligible for vendor bank payout
 * after deducting platform commission. Cash collected directly by the vendor
 * and inquiry bookings are NOT eligible for bank withdrawal from the platform.
 */
function calculateEligibleOnlineNet(booking) {
    const method = booking.paymentMethod || "CASH_AFTER_SERVICE";
    const status = booking.paymentStatus || "unpaid";
    const { isInquiry, total, commission } = calculateCommissionAndNet(
        booking.totalAmount,
        booking.bookingType,
        method
    );

    if (isInquiry) return 0;

    let onlineCollected = 0;
    if (method === "FULL_ONLINE" && status === "paid") {
        const recorded = Number(booking.advancePaidAmount) || 0;
        onlineCollected = recorded > 0 ? Math.min(recorded, total) : total;
    } else if (method === "PARTIAL_30_70" && status === "partial_paid") {
        const recorded = Number(booking.advancePaidAmount) || 0;
        onlineCollected = recorded > 0 ? Math.min(recorded, total) : roundCurrency(total * 0.3);
    } else {
        return 0;
    }

    return Math.max(0, roundCurrency(onlineCollected - commission));
}

function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
    if (!orderId || !paymentId || !signature || !secret) return false;
    const expected = crypto
        .createHmac("sha256", String(secret))
        .update(`${orderId}|${paymentId}`)
        .digest("hex");

    const sigBuf = Buffer.from(String(signature), "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
}

function getAvailableUnitsFromService(serviceData) {
    if (Array.isArray(serviceData.pricingUnits) && serviceData.pricingUnits.length > 0) {
        return serviceData.pricingUnits;
    }
    return [
        {
            unit: serviceData.unit || "per day",
            price: Number(serviceData.rentperday) || 0,
            customUnit: serviceData.customUnit || "",
            isDefault: true,
            isCountable: serviceData.isCountable === true,
            isMerged: !!serviceData.isMerged,
            mergedUnit: serviceData.mergedUnit || "per day",
            maxQuantityPerDay: serviceData.maxQuantityPerDay || null,
            maxUsersPerDay: serviceData.maxUsersPerDay || null
        }
    ];
}

function resolveServiceArea(serviceData, requestedArea) {
    if (!requestedArea || typeof requestedArea !== "object") return null;
    const list = Array.isArray(serviceData.locationPricing) ? serviceData.locationPricing : [];
    const reqName = String(requestedArea.locationName || requestedArea.city || "").trim().toLowerCase();
    const reqAddr = String(requestedArea.locationAddress || "").trim().toLowerCase();

    if (list.length === 0) return null;

    const matched = list.find((loc) => {
        const nameMatch = reqName && String(loc.locationName || "").trim().toLowerCase() === reqName;
        const addrMatch = !reqAddr || String(loc.locationAddress || "").trim().toLowerCase() === reqAddr;
        return nameMatch && addrMatch;
    });

    return matched || null;
}

function calculateServerBookingTotal(serviceData, payload = {}) {
    const bookingType = serviceData.bookingType || payload.bookingType || "Automatic Booking";
    const isInquiry = isInquiryBookingType(bookingType);

    const units = getAvailableUnitsFromService(serviceData);
    const unitIndex = Number.isInteger(Number(payload.selectedUnitIndex))
        ? Number(payload.selectedUnitIndex)
        : 0;
    const currentUnit = units[unitIndex] || units.find((u) => u.isDefault) || units[0];

    const matchedArea = resolveServiceArea(serviceData, payload.selectedServiceArea);
    const areaExtra = matchedArea ? Number(matchedArea.extraPrice) || 0 : 0;

    const baseUnitPrice = Math.max(0, (Number(currentUnit?.price) || 0) + areaExtra);
    const unitType = String(currentUnit?.unit || serviceData.unit || "per day");
    const isCountable = currentUnit?.isCountable === true;
    const isMerged = Boolean(currentUnit?.isMerged || serviceData.isMerged);
    const mergedUnit = String(currentUnit?.mergedUnit || serviceData.mergedUnit || "per day");

    const quantity = isCountable ? Math.max(1, parseInt(payload.quantity, 10) || 1) : 1;

    const selectedDates = Array.isArray(payload.selectedDates) ? payload.selectedDates.filter(Boolean) : [];
    const parsedDays = parseInt(payload.daysCount, 10);
    const daysCount = selectedDates.length > 0
        ? selectedDates.length
        : Math.max(1, Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : 1);

    const selectedSlots = Array.isArray(payload.slots) ? payload.slots.filter(Boolean) : [];
    const slotCount = selectedSlots.length > 0 ? selectedSlots.length : 1;

    if (isInquiry) {
        return {
            isInquiry: true,
            bookingType,
            totalAmount: 0,
            baseRate: baseUnitPrice,
            currentUnit,
            unit: unitType,
            customUnit: currentUnit?.customUnit || serviceData.customUnit || "",
            isCountable,
            isMerged,
            mergedUnit,
            quantity,
            daysCount,
            sanitizedOptionals: [],
            sanitizedExtras: [],
            sanitizedServiceArea: matchedArea
                ? {
                      locationName: matchedArea.locationName || "",
                      locationAddress: matchedArea.locationAddress || "",
                      city: matchedArea.locationName || "",
                      state: "",
                      district: "",
                      pincode: "",
                      extraPrice: areaExtra
                  }
                : null
        };
    }

    let baseTotal = 0;
    if (isMerged) {
        if (isHourUnit(mergedUnit)) {
            baseTotal = baseUnitPrice * quantity * slotCount;
        } else {
            baseTotal = baseUnitPrice * quantity * daysCount;
        }
    } else if (isDayOrLongerUnit(unitType)) {
        baseTotal = baseUnitPrice * daysCount * quantity;
    } else if (isHourUnit(unitType)) {
        baseTotal = baseUnitPrice * slotCount * quantity;
    } else {
        baseTotal = baseUnitPrice * quantity;
    }

    const dbOptionals = Array.isArray(serviceData.optionalInputs) ? serviceData.optionalInputs : [];
    const reqOptionals = Array.isArray(payload.optionalInputs) ? payload.optionalInputs : [];
    const sanitizedOptionals = [];
    let optionalsTotal = 0;

    for (const reqOpt of reqOptionals) {
        if (!reqOpt || !reqOpt.name) continue;
        const dbOpt = dbOptionals.find((o) => o.name === reqOpt.name);
        if (!dbOpt) continue;

        const optIsCountable = dbOpt.isCountable !== false;
        const count = optIsCountable ? Math.max(0, parseInt(reqOpt.count, 10) || 0) : (reqOpt.count ? 1 : 0);
        if (count <= 0) continue;

        if (dbOpt.maxcount && count > dbOpt.maxcount) {
            const err = new Error(`Sorry, the maximum allowed quantity for "${dbOpt.name}" is ${dbOpt.maxcount}.`);
            err.statusCode = 400;
            err.limitType = "optionalInputMaxCount";
            throw err;
        }

        const areaOptExtra = matchedArea && Array.isArray(matchedArea.optionalInputsExtra)
            ? matchedArea.optionalInputsExtra.find((e) => e.inputName === dbOpt.name)
            : null;
        const optUnitPrice = Math.max(0, (Number(dbOpt.price) || 0) + (areaOptExtra ? Number(areaOptExtra.extraPrice) || 0 : 0));
        const optUnit = dbOpt.unit || "per item";
        const isOptMerged = Boolean(dbOpt.isMerged);
        const optMergedUnit = dbOpt.mergedUnit || "per day";

        let multiplier = 1;
        if (isOptMerged) {
            multiplier = isHourUnit(optMergedUnit) ? slotCount : daysCount;
        } else if (isDayOrLongerUnit(optUnit)) {
            multiplier = daysCount;
        } else if (isHourUnit(optUnit)) {
            multiplier = slotCount;
        }

        optionalsTotal += count * optUnitPrice * multiplier;
        sanitizedOptionals.push({
            name: dbOpt.name,
            price: optUnitPrice,
            image: dbOpt.image || "",
            count,
            unit: optUnit,
            customUnit: dbOpt.customUnit || "",
            isMerged: isOptMerged,
            mergedUnit: optMergedUnit,
            isCountable: optIsCountable
        });
    }

    const dbExtras = Array.isArray(serviceData.extraInputs) ? serviceData.extraInputs : [];
    const reqExtras = Array.isArray(payload.extraInputs) ? payload.extraInputs : [];
    const sanitizedExtras = [];
    let extrasTotal = 0;

    for (const reqExt of reqExtras) {
        if (!reqExt || !reqExt.name) continue;
        const dbExt = dbExtras.find((e) => e.name === reqExt.name);
        if (!dbExt) continue;

        const extPrice = Math.max(0, Number(dbExt.price) || 0);
        const extUnit = dbExt.unit || "";
        let multiplier = 1;
        if (isDayOrLongerUnit(extUnit)) {
            multiplier = daysCount;
        } else if (isHourUnit(extUnit)) {
            multiplier = slotCount;
        }

        extrasTotal += extPrice * multiplier;
        sanitizedExtras.push({
            name: dbExt.name,
            price: extPrice,
            image: dbExt.image || "",
            unit: extUnit,
            customUnit: dbExt.customUnit || ""
        });
    }

    const totalAmount = Math.max(0, roundCurrency(baseTotal + optionalsTotal + extrasTotal));

    return {
        isInquiry: false,
        bookingType,
        totalAmount,
        baseRate: baseUnitPrice,
        currentUnit,
        unit: unitType,
        customUnit: currentUnit?.customUnit || serviceData.customUnit || "",
        isCountable,
        isMerged,
        mergedUnit,
        quantity,
        daysCount,
        sanitizedOptionals,
        sanitizedExtras,
        sanitizedServiceArea: matchedArea
            ? {
                  locationName: matchedArea.locationName || "",
                  locationAddress: matchedArea.locationAddress || "",
                  city: matchedArea.locationName || "",
                  state: "",
                  district: "",
                  pincode: "",
                  extraPrice: areaExtra
              }
            : null
    };
}

function validatePaymentMethodForService(serviceData, requestedMethod) {
    const allowed = Array.isArray(serviceData.allowedPaymentMethods) && serviceData.allowedPaymentMethods.length > 0
        ? serviceData.allowedPaymentMethods
        : ["CASH_AFTER_SERVICE", "FULL_ONLINE", "PARTIAL_30_70"];
    const method = requestedMethod || allowed[0] || "CASH_AFTER_SERVICE";
    if (!allowed.includes(method)) {
        return { valid: false, allowed, method };
    }
    return { valid: true, allowed, method };
}

function validateBankDetails(bankDetails = {}, method = null) {
    const accountHolderName = String(bankDetails.accountHolderName || "").trim();
    const accountNumber = String(bankDetails.accountNumber || "").replace(/\s+/g, "");
    const ifscCode = String(bankDetails.ifscCode || "").toUpperCase().trim();
    const bankName = String(bankDetails.bankName || "").trim();
    const upiId = String(bankDetails.upiId || "").trim();

    const errors = [];
    const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;
    const acctRegex = /^\d{9,18}$/;
    const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

    if (method === "BANK_TRANSFER") {
        if (!accountHolderName) errors.push("Account holder name is required.");
        if (!acctRegex.test(accountNumber)) errors.push("Account number must be 9 to 18 digits.");
        if (!ifscRegex.test(ifscCode)) errors.push("IFSC code must be a valid 11-character code (e.g. HDFC0001234).");
    } else if (method === "UPI") {
        if (!upiRegex.test(upiId)) errors.push("Please enter a valid UPI ID (e.g. name@okhdfcbank).");
    } else {
        if (accountNumber && !acctRegex.test(accountNumber)) {
            errors.push("Account number must be 9 to 18 digits.");
        }
        if (ifscCode && !ifscRegex.test(ifscCode)) {
            errors.push("IFSC code must be a valid 11-character code (e.g. HDFC0001234).");
        }
        if (upiId && !upiRegex.test(upiId)) {
            errors.push("Please enter a valid UPI ID (e.g. name@okhdfcbank).");
        }
        if ((accountNumber && !ifscCode) || (!accountNumber && ifscCode)) {
            errors.push("Both Account Number and IFSC Code are required together.");
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        normalized: {
            accountHolderName,
            accountNumber,
            ifscCode,
            bankName,
            upiId
        }
    };
}

module.exports = {
    ESCROW_HOLD_MS,
    MIN_PAYOUT_AMOUNT,
    isHourUnit,
    isDayOrLongerUnit,
    roundCurrency,
    isInquiryBookingType,
    calculateCommissionAndNet,
    calculateEligibleOnlineNet,
    verifyRazorpaySignature,
    calculateServerBookingTotal,
    validatePaymentMethodForService,
    validateBankDetails
};
