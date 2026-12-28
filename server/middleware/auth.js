const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/user");
const Helper = require("../models/Helper");

let runtimeFallbackSecret = null;

function getJwtSecret() {
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
        return process.env.JWT_SECRET.trim();
    }
    if (process.env.NODE_ENV === "production") {
        throw new Error("JWT_SECRET environment variable is required in production.");
    }
    if (!runtimeFallbackSecret) {
        runtimeFallbackSecret = crypto.randomBytes(48).toString("hex");
        console.warn("⚠️ JWT_SECRET is not set. Using a temporary random secret for this process. Set JWT_SECRET in server/.env for persistent sessions.");
    }
    return runtimeFallbackSecret;
}

function getSuperAdminEmail() {
    const email = process.env.SUPERADMIN_EMAIL;
    return email && email.trim() ? email.trim().toLowerCase() : null;
}

function isSuperAdminUser(user) {
    if (!user) return false;
    if (user.role === "superadmin") return true;
    const configuredEmail = getSuperAdminEmail();
    return Boolean(
        configuredEmail &&
        typeof user.email === "string" &&
        user.email.trim().toLowerCase() === configuredEmail &&
        (user.role === "superadmin" || user.isAdmin)
    );
}

function isAdminOrVendorUser(user) {
    if (!user) return false;
    return Boolean(
        isSuperAdminUser(user) ||
        user.role === "admin" ||
        user.isAdmin ||
        user.role === "vendor" ||
        user.isVendor
    );
}

function signUserToken(user) {
    return jwt.sign(
        {
            userId: user._id.toString(),
            role: isSuperAdminUser(user) ? "superadmin" : (user.role || "user")
        },
        getJwtSecret(),
        { expiresIn: "7d" }
    );
}

function extractBearerToken(req) {
    const authHeader = req.header("Authorization");
    if (!authHeader || typeof authHeader !== "string") return null;
    if (authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        return token || null;
    }
    return null;
}

async function authenticate(req, res, next) {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication required. Please log in."
            });
        }

        const decoded = jwt.verify(token, getJwtSecret());

        if (decoded.userId && mongoose.Types.ObjectId.isValid(decoded.userId)) {
            const user = await User.findById(decoded.userId).select("-password");
            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid authentication token: user not found."
                });
            }
            req.user = user;
            req.authType = "user";
            return next();
        }

        if (decoded.helperId && mongoose.Types.ObjectId.isValid(decoded.helperId)) {
            const helper = await Helper.findById(decoded.helperId);
            if (!helper || helper.isActive === false) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid authentication token: helper not found or inactive."
                });
            }
            req.helper = helper;
            req.authType = "helper";
            return next();
        }

        return res.status(401).json({
            success: false,
            message: "Invalid authentication token payload."
        });
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: error.name === "TokenExpiredError" ? "Session expired. Please log in again." : "Invalid authentication token."
        });
    }
}

function requireUser(req, res, next) {
    return authenticate(req, res, () => {
        if (!req.user) {
            return res.status(403).json({
                success: false,
                message: "Access denied. User account required."
            });
        }
        return next();
    });
}

function requireAdminOrVendor(req, res, next) {
    return requireUser(req, res, () => {
        if (!isAdminOrVendorUser(req.user)) {
            return res.status(403).json({
                success: false,
                message: "Access denied. Admin or vendor privileges required."
            });
        }
        return next();
    });
}

function requireSuperAdmin(req, res, next) {
    return requireUser(req, res, () => {
        if (!isSuperAdminUser(req.user)) {
            return res.status(403).json({
                success: false,
                message: "Access denied. Super Admin privileges required."
            });
        }
        return next();
    });
}

module.exports = {
    getJwtSecret,
    getSuperAdminEmail,
    isSuperAdminUser,
    isAdminOrVendorUser,
    signUserToken,
    authenticate,
    requireUser,
    requireAdminOrVendor,
    requireSuperAdmin
};
