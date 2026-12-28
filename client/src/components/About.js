import React, { useState } from "react";
import { useLocation, Link } from "react-router-dom";
import Navbar from "./Navbar";
import { appAlert } from "../utils/appAlert";
import "./About.css";

import {
    FaTwitter,
    FaFacebookF,
    FaInstagram,
    FaLinkedinIn,
    FaArrowLeft,
    FaCheckCircle,
    FaRocket,
    FaShieldAlt,
    FaEye,
    FaChartLine,
    FaMoneyBillWave,
    FaChartPie,
    FaTools,
    FaUsers,
    FaMapMarkerAlt,
    FaBolt,
    FaLock,
    FaHandshake,
    FaStar
} from "react-icons/fa";

const HeroShowcase = ({ badge, title, subtitle, stats }) => (
    <div
        style={{
            background: "linear-gradient(135deg, #1e3a8a 0%, #2563eb 55%, #4f46e5 100%)",
            borderRadius: "20px",
            padding: "28px 22px",
            color: "#ffffff",
            marginBottom: "22px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: "14px",
            boxShadow: "0 14px 32px -12px rgba(37, 99, 235, 0.45)"
        }}
    >
        <div
            style={{
                background: "#ffffff",
                borderRadius: "18px",
                padding: "10px 18px",
                boxShadow: "0 8px 24px rgba(15, 23, 42, 0.18)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center"
            }}
        >
            <img
                src="/logo.png"
                alt="Service Hunt"
                style={{
                    height: "54px",
                    width: "auto",
                    maxWidth: "160px",
                    objectFit: "contain",
                    display: "block"
                }}
            />
        </div>

        <span
            style={{
                background: "rgba(255, 255, 255, 0.18)",
                border: "1px solid rgba(255, 255, 255, 0.3)",
                borderRadius: "999px",
                padding: "4px 12px",
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase"
            }}
        >
            {badge}
        </span>

        <h1
            style={{
                margin: 0,
                fontSize: "clamp(22px, 5vw, 32px)",
                fontWeight: 800,
                color: "#ffffff",
                lineHeight: 1.2
            }}
        >
            {title}
        </h1>

        <p
            style={{
                margin: 0,
                maxWidth: "600px",
                fontSize: "14px",
                lineHeight: 1.6,
                color: "rgba(255, 255, 255, 0.9)"
            }}
        >
            {subtitle}
        </p>

        {stats && (
            <div
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                    gap: "10px",
                    width: "100%",
                    maxWidth: "520px",
                    marginTop: "6px"
                }}
            >
                {stats.map((item, idx) => (
                    <div
                        key={idx}
                        style={{
                            background: "rgba(255, 255, 255, 0.14)",
                            border: "1px solid rgba(255, 255, 255, 0.22)",
                            borderRadius: "12px",
                            padding: "10px 6px"
                        }}
                    >
                        <div style={{ fontSize: "16px", fontWeight: 800, color: "#ffffff" }}>
                            {item.value}
                        </div>
                        <div style={{ fontSize: "11px", color: "rgba(255, 255, 255, 0.85)", marginTop: "2px" }}>
                            {item.label}
                        </div>
                    </div>
                ))}
            </div>
        )}
    </div>
);

const IconBadge = ({ icon: Icon, bg, color }) => (
    <div
        style={{
            width: "46px",
            height: "46px",
            borderRadius: "14px",
            background: bg,
            color: color,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "20px",
            marginBottom: "12px"
        }}
    >
        <Icon />
    </div>
);

const About = () => {
    const [activeSection, setActiveSection] = useState(null);
    const location = useLocation();
    const isStandalonePage = location.pathname === "/about";

    const toggleSection = (section) => {
        setActiveSection((prev) => (prev === section ? null : section));
        if (section) {
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    };

    return (
        <div className={isStandalonePage ? "sh-about-standalone" : "sh-about-page"}>
            {isStandalonePage && <Navbar />}

            {(isStandalonePage && activeSection === null) || activeSection === "aboutUs" ? (
                <div className="sh-detail-wrapper">
                    <div className="sh-detail-card">
                        {activeSection && (
                            <div className="sh-detail-header-bar">
                                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                                    Company Overview
                                </span>
                                <button
                                    type="button"
                                    className="sh-back-btn"
                                    onClick={() => toggleSection(null)}
                                >
                                    <FaArrowLeft />
                                    <span>Back</span>
                                </button>
                            </div>
                        )}

                        <HeroShowcase
                            badge="About Service Hunt"
                            title="Find. Book. Done."
                            subtitle="Your trusted hyperlocal marketplace connecting customers with verified home service experts, event planners, transport providers, and skilled professionals."
                            stats={[
                                { value: "14+", label: "Categories" },
                                { value: "Verified", label: "Partners" },
                                { value: "Fast", label: "Booking" }
                            ]}
                        />

                        <div className="sh-subsections-grid">
                            <div className="sh-subsection-card">
                                <IconBadge icon={FaUsers} bg="#eef2ff" color="#4f46e5" />
                                <h3>Who We Are</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", lineHeight: 1.55, margin: 0 }}>
                                    Service Hunt bridges local customers, verified vendors, and skilled helpers on one simple, reliable platform built for everyday needs.
                                </p>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaRocket} bg="#ecfdf5" color="#059669" />
                                <h3>What We Do</h3>
                                <ul className="sh-checklist" style={{ margin: 0 }}>
                                    <li className="sh-checklist-item">
                                        <FaCheckCircle className="sh-check-icon" />
                                        <span>Verified local professionals</span>
                                    </li>
                                    <li className="sh-checklist-item">
                                        <FaCheckCircle className="sh-check-icon" />
                                        <span>Transparent location-based pricing</span>
                                    </li>
                                    <li className="sh-checklist-item">
                                        <FaCheckCircle className="sh-check-icon" />
                                        <span>Instant booking & live alerts</span>
                                    </li>
                                    <li className="sh-checklist-item">
                                        <FaCheckCircle className="sh-check-icon" />
                                        <span>Secure online & cash options</span>
                                    </li>
                                </ul>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaEye} bg="#fffbeb" color="#d97706" />
                                <h3>Our Vision</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", lineHeight: 1.55, margin: 0 }}>
                                    To become the most trusted hyperlocal service network, making reliable help available in every city and neighborhood in just a few taps.
                                </p>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaShieldAlt} bg="#fef2f2" color="#dc2626" />
                                <h3>Our Mission</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", lineHeight: 1.55, margin: 0 }}>
                                    To empower local businesses with modern booking & helper dispatch tools while giving customers upfront pricing and peace of mind.
                                </p>
                            </div>
                        </div>

                        <div
                            style={{
                                marginTop: "20px",
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                                gap: "10px"
                            }}
                        >
                            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px", textAlign: "center" }}>
                                <FaMapMarkerAlt style={{ color: "#2563eb", fontSize: "18px", marginBottom: "4px" }} />
                                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>Hyperlocal</div>
                                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Area-wise pricing</div>
                            </div>
                            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px", textAlign: "center" }}>
                                <FaBolt style={{ color: "#f59e0b", fontSize: "18px", marginBottom: "4px" }} />
                                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>Real-Time</div>
                                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Instant alarm alerts</div>
                            </div>
                            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px", textAlign: "center" }}>
                                <FaLock style={{ color: "#059669", fontSize: "18px", marginBottom: "4px" }} />
                                <div style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>Safe Payments</div>
                                <div style={{ fontSize: "11.5px", color: "#64748b" }}>Razorpay & Cash</div>
                            </div>
                        </div>

                        <div
                            style={{
                                marginTop: "22px",
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "10px",
                                justifyContent: "center"
                            }}
                        >
                            <Link
                                to="/home"
                                style={{
                                    background: "#1976d2",
                                    color: "#ffffff",
                                    padding: "11px 22px",
                                    borderRadius: "10px",
                                    fontWeight: 700,
                                    fontSize: "14px",
                                    textDecoration: "none"
                                }}
                            >
                                Explore Services
                            </Link>
                            <Link
                                to="/form"
                                style={{
                                    background: "#f1f5f9",
                                    color: "#0f172a",
                                    border: "1px solid #cbd5e1",
                                    padding: "11px 22px",
                                    borderRadius: "10px",
                                    fontWeight: 700,
                                    fontSize: "14px",
                                    textDecoration: "none"
                                }}
                            >
                                Become a Partner
                            </Link>
                        </div>

                        {activeSection && (
                            <div className="sh-detail-footer">
                                <button
                                    type="button"
                                    className="sh-back-btn"
                                    onClick={() => toggleSection(null)}
                                >
                                    <FaArrowLeft />
                                    <span>Back to Overview</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            ) : null}

            {/* Vendor Partner Benefits Section */}
            {activeSection === "vendorUs" && (
                <div className="sh-detail-wrapper">
                    <div className="sh-detail-card">
                        <div className="sh-detail-header-bar">
                            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase" }}>
                                For Partners
                            </span>
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                        </div>

                        <HeroShowcase
                            badge="Partner Program"
                            title="Grow Your Business With Service Hunt"
                            subtitle="Manage bookings, dispatch helpers with live alarms, track payments, and reach more customers in your city."
                        />

                        <div className="sh-subsections-grid">
                            <div className="sh-subsection-card">
                                <IconBadge icon={FaEye} bg="#eef2ff" color="#4f46e5" />
                                <h3>Enhanced Visibility</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Get discovered by local customers actively searching for your services.
                                </p>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaChartLine} bg="#ecfdf5" color="#059669" />
                                <h3>Smart Management</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Booking dashboard, helper dispatch, availability calendar, and instant alerts.
                                </p>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaMoneyBillWave} bg="#fffbeb" color="#d97706" />
                                <h3>Secure Payouts</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Transparent commissions with direct bank / UPI payout tracking.
                                </p>
                            </div>

                            <div className="sh-subsection-card">
                                <IconBadge icon={FaChartPie} bg="#fef2f2" color="#dc2626" />
                                <h3>Performance Insights</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Track bookings, completed jobs, customer reviews, and revenue trends.
                                </p>
                            </div>
                        </div>

                        <div className="sh-steps-grid" style={{ marginTop: "20px" }}>
                            <div className="sh-step-box">
                                <div className="sh-step-num">1</div>
                                <h4>Account Setup</h4>
                                <p>Submit your business profile for verification.</p>
                            </div>
                            <div className="sh-step-box">
                                <div className="sh-step-num">2</div>
                                <h4>List Services</h4>
                                <p>Add offerings, photos, and location-wise rates.</p>
                            </div>
                            <div className="sh-step-box">
                                <div className="sh-step-num">3</div>
                                <h4>Go Live</h4>
                                <p>Start receiving real-time booking alarms.</p>
                            </div>
                            <div className="sh-step-box">
                                <div className="sh-step-num">4</div>
                                <h4>Grow Faster</h4>
                                <p>Build ratings and manage helpers easily.</p>
                            </div>
                        </div>

                        <div className="sh-detail-footer">
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                            <Link to="/form" style={{ fontWeight: 700, color: "#4f46e5", textDecoration: "none" }}>
                                Apply as Partner →
                            </Link>
                        </div>
                    </div>
                </div>
            )}

            {/* Customer Benefits Section */}
            {activeSection === "userUs" && (
                <div className="sh-detail-wrapper">
                    <div className="sh-detail-card">
                        <div className="sh-detail-header-bar">
                            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase" }}>
                                For Customers
                            </span>
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                        </div>

                        <HeroShowcase
                            badge="Why Service Hunt"
                            title="Trusted Services At Your Doorstep"
                            subtitle="Book verified home professionals, event experts, and transport services with clear upfront pricing."
                        />

                        <div className="sh-subsections-grid">
                            <div className="sh-subsection-card">
                                <IconBadge icon={FaHandshake} bg="#ecfdf5" color="#059669" />
                                <h3>All-in-One Convenience</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Plumbers, electricians, event planners, cab rentals, and more in one app.
                                </p>
                            </div>
                            <div className="sh-subsection-card">
                                <IconBadge icon={FaRocket} bg="#eef2ff" color="#4f46e5" />
                                <h3>Fast Instant Booking</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Choose your area, pick a slot, and get live status notifications.
                                </p>
                            </div>
                            <div className="sh-subsection-card">
                                <IconBadge icon={FaStar} bg="#fffbeb" color="#d97706" />
                                <h3>Reviewed &amp; Verified</h3>
                                <p style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
                                    Real customer ratings help you pick the right service provider confidently.
                                </p>
                            </div>
                        </div>

                        <div className="sh-detail-footer">
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                            <Link to="/home" style={{ fontWeight: 700, color: "#4f46e5", textDecoration: "none" }}>
                                Explore Services →
                            </Link>
                        </div>
                    </div>
                </div>
            )}

            {/* Terms & Conditions Section */}
            {activeSection === "terms" && (
                <div className="sh-detail-wrapper">
                    <div className="sh-detail-card">
                        <div className="sh-detail-header-bar">
                            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase" }}>
                                Legal
                            </span>
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                        </div>

                        <h1 className="sh-detail-title">Terms &amp; Conditions</h1>

                        <div className="sh-legal-card">
                            <h3>Terms for Customers</h3>
                            <ul>
                                <li>Confirm bookings and slot details accurately before placing an order.</li>
                                <li>Cancellations made close to the scheduled service window may incur applicable fees.</li>
                                <li>Reviews and ratings must reflect genuine service experiences.</li>
                            </ul>
                        </div>

                        <div className="sh-legal-card">
                            <h3>Terms for Vendors &amp; Helpers</h3>
                            <ul>
                                <li>Maintain valid business details and deliver services as listed.</li>
                                <li>Respond promptly to booking notifications during live hours.</li>
                                <li>Keep customer data confidential and strictly for fulfilling confirmed orders.</li>
                            </ul>
                        </div>

                        <div className="sh-detail-footer">
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Privacy Policy Section */}
            {activeSection === "privacy" && (
                <div className="sh-detail-wrapper">
                    <div className="sh-detail-card">
                        <div className="sh-detail-header-bar">
                            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase" }}>
                                Privacy
                            </span>
                            <button type="button" className="sh-back-btn" onClick={() => toggleSection(null)}>
                                <FaArrowLeft />
                                <span>Back</span>
                            </button>
                        </div>

                        <h1 className="sh-detail-title">Privacy Policy</h1>
                        <p style={{ fontSize: "14px", color: "#475569", lineHeight: 1.6 }}>
                            Read our complete Privacy Policy and Account Deletion options on our dedicated pages:
                        </p>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginTop: "12px" }}>
                            <Link to="/privacy-policy" className="sh-back-btn" style={{ textDecoration: "none" }}>
                                View Full Privacy Policy →
                            </Link>
                            <Link to="/delete-account" className="sh-back-btn" style={{ textDecoration: "none", color: "#dc2626" }}>
                                Delete Account →
                            </Link>
                        </div>
                    </div>
                </div>
            )}

            {/* Default Footer Overview Grid */}
            {!activeSection && !isStandalonePage && (
                <footer className="sh-footer-container">
                    <div className="sh-footer-grid">
                        <div className="sh-footer-col-brand">
                            <h3>
                                <FaTools style={{ color: "#6366f1", fontSize: "1.2rem" }} />
                                <span>Service Hunt</span>
                            </h3>
                            <p className="sh-footer-tagline">
                                Your trusted on-demand local marketplace for home maintenance, repairs, event planning, and lifestyle services.
                            </p>
                            <div className="sh-social-row">
                                <button type="button" className="sh-social-btn" aria-label="Twitter" onClick={() => appAlert.info("Our Twitter profile is coming soon!")}>
                                    <FaTwitter />
                                </button>
                                <button type="button" className="sh-social-btn" aria-label="Facebook" onClick={() => appAlert.info("Our Facebook page is coming soon!")}>
                                    <FaFacebookF />
                                </button>
                                <button type="button" className="sh-social-btn" aria-label="Instagram" onClick={() => appAlert.info("Our Instagram profile is coming soon!")}>
                                    <FaInstagram />
                                </button>
                                <button type="button" className="sh-social-btn" aria-label="LinkedIn" onClick={() => appAlert.info("Our LinkedIn page is coming soon!")}>
                                    <FaLinkedinIn />
                                </button>
                            </div>
                        </div>

                        <div>
                            <h4 className="sh-footer-title">Company</h4>
                            <ul className="sh-footer-list">
                                <li><button type="button" className="sh-footer-link" onClick={() => toggleSection("aboutUs")}>About Us</button></li>
                                <li><button type="button" className="sh-footer-link" onClick={() => toggleSection("terms")}>Terms &amp; Conditions</button></li>
                                <li><Link to="/privacy-policy" className="sh-footer-link">Privacy Policy</Link></li>
                            </ul>
                        </div>

                        <div>
                            <h4 className="sh-footer-title">For Customers</h4>
                            <ul className="sh-footer-list">
                                <li><button type="button" className="sh-footer-link" onClick={() => toggleSection("userUs")}>Why Choose Us?</button></li>
                                <li><Link to="/home" className="sh-footer-link">Explore Services</Link></li>
                                <li><Link to="/myorders" className="sh-footer-link">Track Bookings</Link></li>
                            </ul>
                        </div>

                        <div>
                            <h4 className="sh-footer-title">For Partners</h4>
                            <ul className="sh-footer-list">
                                <li><button type="button" className="sh-footer-link" onClick={() => toggleSection("vendorUs")}>Partner Benefits</button></li>
                                <li><Link to="/form" className="sh-footer-link">Register as Partner</Link></li>
                                <li><Link to="/helperlogin" className="sh-footer-link">Helper Panel</Link></li>
                            </ul>
                        </div>
                    </div>

                    <div className="sh-footer-bottom">
                        <div>
                            © {new Date().getFullYear()} Service Hunt. All rights reserved.
                        </div>
                        <div style={{ display: "flex", gap: "16px" }}>
                            <Link to="/privacy-policy" className="sh-footer-link">Privacy</Link>
                            <span>•</span>
                            <button type="button" className="sh-footer-link" onClick={() => toggleSection("terms")}>Terms</button>
                            <span>•</span>
                            <Link to="/delete-account" className="sh-footer-link">Delete Account</Link>
                        </div>
                    </div>
                </footer>
            )}
        </div>
    );
};

export default About;
