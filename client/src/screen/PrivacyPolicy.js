import React from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';

const sectionStyle = {
  marginBottom: '22px'
};

const headingStyle = {
  fontSize: '18px',
  fontWeight: 700,
  color: '#0f172a',
  marginBottom: '8px'
};

const textStyle = {
  fontSize: '14px',
  lineHeight: 1.7,
  color: '#334155',
  margin: 0
};

function PrivacyPolicy() {
  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      <Navbar />
      <main
        style={{
          maxWidth: '820px',
          margin: '0 auto',
          padding: '28px 18px 60px'
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '14px',
            padding: '28px 24px',
            boxShadow: '0 4px 20px rgba(15, 23, 42, 0.06)',
            border: '1px solid #e2e8f0'
          }}
        >
          <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>
            Privacy Policy
          </h1>
          <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 24px' }}>
            Service Hunt (servicehunt.biz) • Last updated: December 2026
          </p>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>1. Information We Collect</h2>
            <p style={textStyle}>
              When you use Service Hunt (website or mobile app), we may collect your name, email
              address, phone number, profile photo (when using Google Sign-In), booking address,
              approximate or precise location (to show nearby services and complete bookings), and
              service order details.
            </p>
          </section>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>2. How We Use Your Information</h2>
            <p style={textStyle}>
              We use your data to create and manage your account, connect customers with service
              providers and helpers, process bookings and payments, send real-time booking and job
              alerts via push notifications (Firebase Cloud Messaging), prevent fraud, and improve
              our platform.
            </p>
          </section>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>3. Payments &amp; Third-Party Services</h2>
            <p style={textStyle}>
              Payments are processed securely through third-party payment gateways such as Razorpay
              and Stripe. We do not store your full card numbers or UPI PINs on our servers. We also
              use Google Sign-In (OAuth), Firebase Cloud Messaging for notifications, and Leaflet /
              OpenStreetMap for map and location features.
            </p>
          </section>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>4. Device Permissions</h2>
            <p style={textStyle}>
              The Service Hunt Android app may request permission for Internet/Network access,
              Location (to search and pin service locations), and Notifications (to alert customers,
              vendors, and helpers about booking updates). You can revoke any permission anytime
              from your device settings.
            </p>
          </section>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>5. Data Security &amp; Retention</h2>
            <p style={textStyle}>
              All communications between the app and our servers are encrypted over HTTPS. Passwords
              are hashed securely using bcrypt. We retain your data only as long as necessary to
              provide our services or comply with legal obligations.
            </p>
          </section>

          <section style={sectionStyle}>
            <h2 style={headingStyle}>6. Account &amp; Data Deletion</h2>
            <p style={textStyle}>
              You may permanently delete your Service Hunt account directly from your{' '}
              <Link to="/profile" style={{ color: '#1976d2', fontWeight: 600 }}>
                Profile
              </Link>{' '}
              screen or on our dedicated{' '}
              <Link to="/delete-account" style={{ color: '#1976d2', fontWeight: 600 }}>
                Delete Account
              </Link>{' '}
              page. Deleting your account removes your login profile and saved push notification
              tokens. Certain completed financial/booking records may be retained briefly where
              required by law or tax compliance.
            </p>
          </section>

          <section style={{ marginBottom: 0 }}>
            <h2 style={headingStyle}>7. Contact Us</h2>
            <p style={textStyle}>
              If you have any questions about this Privacy Policy or your personal data, please
              reach out through the Service Hunt platform at{' '}
              <a href="https://servicehunt.biz" style={{ color: '#1976d2', fontWeight: 600 }}>
                https://servicehunt.biz
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

export default PrivacyPolicy;
