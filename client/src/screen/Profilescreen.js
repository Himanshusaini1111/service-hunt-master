import React, { useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import axios from "axios";
import Navbar from "../components/Navbar";
import { appAlert } from "../utils/appAlert";
import { signOutNativeGoogle } from "../utils/nativeAuth";
import "./Profilescreen.css";

// Crisp SVG Icons
import {
    FaUser,
    FaEnvelope,
    FaShieldAlt,
    FaStar,
    FaClipboardList,
    FaSignOutAlt,
    FaStore,
    FaArrowRight,
    FaCheckCircle,
    FaIdBadge,
    FaTrashAlt,
    FaFileContract
} from "react-icons/fa";

function Profilescreen() {
    const navigate = useNavigate();
    const user = JSON.parse(localStorage.getItem("currentUser"));

    useEffect(() => {
        if (!user) {
            navigate("/login");
        }
    }, [user, navigate]);

    if (!user) {
        return null;
    }

    const logout = async () => {
        try {
            const fcmToken = localStorage.getItem("fcmToken");
            if (fcmToken && user?._id) {
                await axios.post("/api/users/remove-fcm-token", {
                    token: fcmToken,
                    userId: user._id
                });
            }
        } catch (err) {
            // Proceed with logout even if token removal fails
        }
        [
            "currentUser",
            "authToken",
            "helperToken",
            "helperIsOnline",
            "helperNotifiedWorks",
            "helperLastCheckedTime",
            "adminNotifiedBookings",
            "adminLastCheckedTime",
            "sh_lastCheckedTime",
            "sh_recent_notifications",
            "selectedLocation",
            "fcmToken"
        ].forEach((key) => localStorage.removeItem(key));
        await signOutNativeGoogle();
        window.location.href = "/login";
    };

    const handleDeleteAccount = async () => {
        const confirmed = await appAlert.confirm({
            title: "Delete Account Permanently?",
            text: "Your Service Hunt profile and saved notification tokens will be permanently deleted. This cannot be undone.",
            icon: "warning",
            confirmButtonText: "Yes, Delete Account",
            cancelButtonText: "Cancel",
            isDestructive: true
        });
        if (!confirmed) return;

        try {
            await axios.delete("/api/users/delete-account");
            await logout();
        } catch (err) {
            appAlert.error(
                err.response?.data?.message || "Failed to delete account. Please try again.",
                { title: "Delete Failed" }
            );
        }
    };

    const isVendor = Boolean(user.role === 'vendor' || user.isVendor);
    const isAdmin = Boolean(user.role === 'admin' || user.isAdmin);
    const isSuperAdmin = Boolean(user.role === 'superadmin' || user.isSuperAdmin);

    const getRoleInfo = () => {
        if (isSuperAdmin) return { text: "Super Admin", className: "superadmin" };
        if (isAdmin) return { text: "Admin", className: "admin" };
        if (isVendor) return { text: "Vendor Partner", className: "vendor" };
        return { text: "Verified Member", className: "user" };
    };

    const roleInfo = getRoleInfo();
    const userInitial = user.name ? user.name.charAt(0).toUpperCase() : "U";

    return (
        <div className="sh-profile-page">
            <Navbar />

            <main className="sh-profile-container">
                {/* 1. Profile Hero Card */}
                <div className="sh-profile-hero-card">
                    <div className="sh-profile-user-intro">
                        <div className="sh-profile-avatar">
                            {userInitial}
                        </div>
                        <div className="sh-profile-names-wrap">
                            <h1>{user.name}</h1>
                            <p className="sh-profile-email-text">{user.email}</p>
                            <span className={`sh-profile-role-tag ${roleInfo.className}`}>
                                <FaCheckCircle style={{ fontSize: "0.7rem" }} />
                                {roleInfo.text}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="sh-profile-logout-btn"
                        onClick={logout}
                        aria-label="Logout"
                    >
                        <FaSignOutAlt />
                        <span>Sign Out</span>
                    </button>
                </div>

                {/* 2. Account Details Section */}
                <section className="sh-profile-section-card">
                    <h2 className="sh-profile-section-title">
                        <FaIdBadge style={{ color: "#4f46e5" }} />
                        <span>Account Information</span>
                    </h2>

                    <div className="sh-profile-info-grid">
                        <div className="sh-profile-info-item">
                            <span className="sh-info-label">
                                <FaUser /> Full Name
                            </span>
                            <span className="sh-info-value">{user.name}</span>
                        </div>

                        <div className="sh-profile-info-item">
                            <span className="sh-info-label">
                                <FaEnvelope /> Email Address
                            </span>
                            <span className="sh-info-value">{user.email}</span>
                        </div>

                        <div className="sh-profile-info-item">
                            <span className="sh-info-label">
                                <FaShieldAlt /> Admin Privileges
                            </span>
                            <span className="sh-info-value" style={{ color: user.isAdmin ? "#10b981" : "#64748b" }}>
                                {user.isAdmin ? "Yes (Full Access)" : "No"}
                            </span>
                        </div>

                        <div className="sh-profile-info-item">
                            <span className="sh-info-label">
                                <FaCheckCircle /> Account Status
                            </span>
                            <span className="sh-info-value" style={{ color: "#10b981" }}>
                                Active & Verified
                            </span>
                        </div>
                    </div>
                </section>

                {/* 3. Quick Action Shortcuts Section */}
                <section className="sh-profile-section-card">
                    <h2 className="sh-profile-section-title">
                        <span>Quick Shortcuts</span>
                    </h2>

                    <div className="sh-profile-shortcuts-grid">
                        <Link to="/myorders" className="sh-shortcut-card">
                            <div className="sh-shortcut-content">
                                <div className="sh-shortcut-icon-box indigo">
                                    <FaClipboardList />
                                </div>
                                <div>
                                    <h3 className="sh-shortcut-title">My Bookings</h3>
                                    <p className="sh-shortcut-desc">View past & active service orders</p>
                                </div>
                            </div>
                            <FaArrowRight className="sh-shortcut-arrow" />
                        </Link>

                        <Link to="/form" className="sh-shortcut-card">
                            <div className="sh-shortcut-content">
                                <div className="sh-shortcut-icon-box emerald">
                                    <FaStore />
                                </div>
                                <div>
                                    <h3 className="sh-shortcut-title">Partner Program</h3>
                                    <p className="sh-shortcut-desc">List services & earn as vendor</p>
                                </div>
                            </div>
                            <FaArrowRight className="sh-shortcut-arrow" />
                        </Link>

                        {isVendor && (
                            <Link to="/adminscreen" className="sh-shortcut-card">
                                <div className="sh-shortcut-content">
                                    <div className="sh-shortcut-icon-box purple">
                                        <FaStore />
                                    </div>
                                    <div>
                                        <h3 className="sh-shortcut-title">Vendor Dashboard</h3>
                                        <p className="sh-shortcut-desc">Manage your listings & calendar</p>
                                    </div>
                                </div>
                                <FaArrowRight className="sh-shortcut-arrow" />
                            </Link>
                        )}

                        {isAdmin && !isVendor && (
                            <Link to="/adminscreen" className="sh-shortcut-card">
                                <div className="sh-shortcut-content">
                                    <div className="sh-shortcut-icon-box amber">
                                        <FaShieldAlt />
                                    </div>
                                    <div>
                                        <h3 className="sh-shortcut-title">Admin Panel</h3>
                                        <p className="sh-shortcut-desc">System moderation & services</p>
                                    </div>
                                </div>
                                <FaArrowRight className="sh-shortcut-arrow" />
                            </Link>
                        )}

                        {isSuperAdmin && (
                            <Link to="/superadmin" className="sh-shortcut-card">
                                <div className="sh-shortcut-content">
                                    <div className="sh-shortcut-icon-box amber">
                                        <FaStar />
                                    </div>
                                    <div>
                                        <h3 className="sh-shortcut-title">Super Admin</h3>
                                        <p className="sh-shortcut-desc">Full platform administration</p>
                                    </div>
                                </div>
                                <FaArrowRight className="sh-shortcut-arrow" />
                            </Link>
                        )}

                        <Link to="/privacy-policy" className="sh-shortcut-card">
                            <div className="sh-shortcut-content">
                                <div className="sh-shortcut-icon-box indigo">
                                    <FaFileContract />
                                </div>
                                <div>
                                    <h3 className="sh-shortcut-title">Privacy Policy</h3>
                                    <p className="sh-shortcut-desc">How we protect and use your data</p>
                                </div>
                            </div>
                            <FaArrowRight className="sh-shortcut-arrow" />
                        </Link>
                    </div>
                </section>

                {/* 4. Danger Zone — Account Deletion (Play Store Policy) */}
                {!isSuperAdmin && (
                    <section className="sh-profile-section-card" style={{ borderColor: "#fecaca" }}>
                        <h2 className="sh-profile-section-title" style={{ color: "#dc2626" }}>
                            <FaTrashAlt />
                            <span>Delete Account</span>
                        </h2>
                        <p style={{ fontSize: "0.9rem", color: "#64748b", margin: "0 0 14px" }}>
                            Permanently delete your Service Hunt account and remove your personal profile data.
                        </p>
                        <button
                            type="button"
                            onClick={handleDeleteAccount}
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                backgroundColor: "#dc2626",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: "8px",
                                padding: "10px 18px",
                                fontWeight: 600,
                                fontSize: "0.9rem",
                                cursor: "pointer"
                            }}
                        >
                            <FaTrashAlt />
                            <span>Delete My Account</span>
                        </button>
                    </section>
                )}
            </main>
        </div>
    );
}

export default Profilescreen;
