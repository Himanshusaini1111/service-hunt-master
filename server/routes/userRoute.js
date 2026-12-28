const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const router = express.Router();
const User = require("../models/user");
const Helper = require("../models/Helper");
const { OAuth2Client } = require('google-auth-library');
const { isSuperAdminUser, signUserToken, authenticate, requireUser, requireSuperAdmin } = require("../middleware/auth");

const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$/;
const SALT_ROUNDS = 10;

const googleClient = new OAuth2Client({
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
});

function buildSafeUserResponse(user, extra = {}) {
  const superAdmin = isSuperAdminUser(user);
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    isAdmin: user.isAdmin,
    isSuperAdmin: superAdmin,
    role: superAdmin ? 'superadmin' : user.role,
    phone: user.phone,
    address: user.address,
    profileImage: user.profileImage,
    ...extra
  };
}

function timingSafeEqualString(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Regular registration
router.post("/register", async (req, res) => {
  const { name, email, password } = req.body;

  try {
    if (!name || !name.trim() || !email || !email.trim() || !password) {
      return res.status(400).json({ message: "Name, email, and password are required" });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if user already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: "User already exists" });
    }

    // Hash password with bcryptjs before storing
    const hashedPassword = await bcrypt.hash(String(password), SALT_ROUNDS);

    // Create new user with lowest-privilege role
    const newUser = new User({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      isAdmin: false,
      role: 'user'
    });
    await newUser.save();

    const token = signUserToken(newUser);

    res.status(201).json({
      ...buildSafeUserResponse(newUser),
      token,
      message: "User Registered Successfully"
    });
  } catch (error) {
    console.error("Registration Error:", error);
    res.status(500).json({ message: "Server Error", error: error.message });
  }
});

// Regular login
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({
      email: { $regex: new RegExp(`^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
    });

    if (!user) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    let passwordMatches = false;
    if (BCRYPT_HASH_REGEX.test(user.password)) {
      passwordMatches = await bcrypt.compare(String(password), user.password);
    } else {
      // Legacy plaintext password migration: compare safely and upgrade to bcrypt on success
      passwordMatches = timingSafeEqualString(user.password, String(password));
      if (passwordMatches) {
        user.password = await bcrypt.hash(String(password), SALT_ROUNDS);
        await user.save();
      }
    }

    if (!passwordMatches) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    const token = signUserToken(user);
    const userData = buildSafeUserResponse(user, { token });

    res.send(userData);
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// Google Login Endpoint
router.post("/google-login", async (req, res) => {
  const { credential } = req.body;

  try {
    if (!credential) {
      return res.status(400).json({ message: "Google credential token is required" });
    }

    const expectedClientId = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim();
    if (!expectedClientId) {
      return res.status(500).json({
        message: "Google authentication is not configured on the server (missing GOOGLE_CLIENT_ID)"
      });
    }

    // Strictly verify the Google ID token against the configured server GOOGLE_CLIENT_ID
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: expectedClientId,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email || payload.email_verified === false) {
      return res.status(401).json({ message: "Google account email is not verified" });
    }

    const { email, name, picture } = payload;
    const normalizedEmail = email.trim().toLowerCase();

    // Check if user exists or create new one
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      // Never store googleId as a password; generate a random hashed secret instead
      const randomPassword = crypto.randomBytes(32).toString('hex');
      const hashedRandomPassword = await bcrypt.hash(randomPassword, SALT_ROUNDS);

      user = new User({
        name: name || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        password: hashedRandomPassword,
        profileImage: picture || '',
        isAdmin: false,
        role: 'user'
      });
      await user.save();
    } else if (picture && !user.profileImage) {
      user.profileImage = picture;
      await user.save();
    }

    const token = signUserToken(user);
    const userData = buildSafeUserResponse(user, {
      profileImage: user.profileImage || picture,
      isGoogleLogin: true,
      token
    });

    res.status(200).json(userData);
  } catch (error) {
    console.error("Google Login Error:", error.message);

    res.status(401).json({
      message: "Google authentication failed",
      error: error.message
    });
  }
});

// Get all users (SuperAdmin only)
router.get("/getallusers", requireSuperAdmin, async (req, res) => {
    try {
        const users = await User.find({}).select('-password'); // Exclude password
        res.send(users);
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
});

// Save FCM token for push notifications (supports both User/Vendor/Admin and Helper tokens)
router.post("/save-fcm-token", authenticate, async (req, res) => {
    try {
        const { token, deviceInfo, userType } = req.body;

        if (!token || typeof token !== 'string') {
            return res.status(400).json({ message: "Token is required" });
        }

        const savedTargets = [];

        if (req.user) {
            const userId = req.user._id.toString();
            await User.findByIdAndUpdate(userId, {
                $addToSet: { fcmTokens: token },
                $set: { deviceInfo: deviceInfo || '' }
            });
            savedTargets.push(`user:${userId}`);
        }

        if (req.helper) {
            const helperId = req.helper._id.toString();
            await Helper.findByIdAndUpdate(helperId, {
                $addToSet: { fcmTokens: token },
                $set: { lastSeen: new Date() }
            });
            savedTargets.push(`helper:${helperId}`);
        }

        // If a logged-in vendor/user also owns a helper profile matching their email, keep it synced when userType==='helper'
        if (req.user && userType === 'helper' && req.body.helperId) {
            const helperDoc = await Helper.findById(req.body.helperId);
            if (
                helperDoc &&
                (helperDoc.vendorId?.toString() === req.user._id.toString() ||
                 (helperDoc.email && req.user.email && helperDoc.email.toLowerCase() === req.user.email.toLowerCase()))
            ) {
                await Helper.findByIdAndUpdate(helperDoc._id, {
                    $addToSet: { fcmTokens: token },
                    $set: { lastSeen: new Date() }
                });
                savedTargets.push(`helper:${helperDoc._id}`);
            }
        }

        if (savedTargets.length === 0) {
            return res.status(403).json({ message: "Unable to resolve authenticated account for FCM token" });
        }

        console.log(`✅ FCM token saved for ${savedTargets.join(', ')}`);
        res.json({ success: true, savedTargets });
    } catch (error) {
        console.error("Error saving FCM token:", error);
        res.status(500).json({ message: error.message });
    }
});

// Remove token (when user or helper logs out)
router.post("/remove-fcm-token", authenticate, async (req, res) => {
    try {
        const { token } = req.body;

        if (!token || typeof token !== 'string') {
            return res.status(400).json({ message: "Token is required" });
        }

        if (req.user) {
            await User.findByIdAndUpdate(
                req.user._id.toString(),
                { $pull: { fcmTokens: token } }
            );
        }

        if (req.helper) {
            await Helper.findByIdAndUpdate(
                req.helper._id.toString(),
                { $pull: { fcmTokens: token } }
            );
        }

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Self-service account deletion (Play Store Data Deletion requirement)
router.delete("/delete-account", requireUser, async (req, res) => {
    try {
        const userId = req.user._id.toString();
        const target = await User.findById(userId);
        if (!target) {
            return res.status(404).json({ message: "Account not found" });
        }
        if (isSuperAdminUser(target)) {
            return res.status(403).json({
                message: "SuperAdmin account cannot be self-deleted. Please transfer ownership first."
            });
        }

        await User.findByIdAndDelete(userId);
        return res.json({
            success: true,
            message: "Your account and associated personal profile data have been permanently deleted."
        });
    } catch (error) {
        console.error("Error deleting account:", error);
        return res.status(500).json({ message: "Failed to delete account", error: error.message });
    }
});

// Delete user (SuperAdmin only)
router.post("/deleteuser", requireSuperAdmin, async (req, res) => {
    const userid = req.body.userid;

    try {
        if (!userid) {
            return res.status(400).json({ message: "User ID is required" });
        }
        const target = await User.findById(userid);
        if (!target) {
            return res.status(404).json({ message: "User not found" });
        }
        if (isSuperAdminUser(target) || target._id.toString() === req.user._id.toString()) {
            return res.status(403).json({ message: "Cannot delete a SuperAdmin account or your own account" });
        }

        await User.findOneAndDelete({ _id: userid });
        res.send('User Deleted Successfully');
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
});

module.exports = router;