import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import Navbar from '../components/Navbar';
import { appAlert } from '../utils/appAlert';
import { signOutNativeGoogle } from '../utils/nativeAuth';

const CLEAR_KEYS = [
  'currentUser',
  'authToken',
  'helperToken',
  'helperIsOnline',
  'helperNotifiedWorks',
  'helperLastCheckedTime',
  'adminNotifiedBookings',
  'adminLastCheckedTime',
  'sh_lastCheckedTime',
  'sh_recent_notifications',
  'selectedLocation',
  'fcmToken'
];

function DeleteAccount() {
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState('');

  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (e) {
    user = null;
  }

  const handleDelete = async () => {
    const confirmed = await appAlert.confirm({
      title: 'Delete Account Permanently?',
      text: 'This will permanently delete your Service Hunt account and sign you out. This action cannot be undone.',
      icon: 'warning',
      confirmButtonText: 'Yes, Delete My Account',
      cancelButtonText: 'Cancel',
      isDestructive: true
    });

    if (!confirmed) return;

    try {
      setDeleting(true);
      setError('');
      await axios.delete('/api/users/delete-account');
      await signOutNativeGoogle();
      CLEAR_KEYS.forEach((key) => localStorage.removeItem(key));
      setDeleted(true);
      appAlert.success('Your account has been permanently deleted.', {
        title: 'Account Deleted'
      });
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to delete account right now. Please try again.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      <Navbar />
      <main style={{ maxWidth: '640px', margin: '0 auto', padding: '32px 18px 60px' }}>
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '14px',
            padding: '28px 24px',
            boxShadow: '0 4px 20px rgba(15, 23, 42, 0.06)',
            border: '1px solid #e2e8f0'
          }}
        >
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a', margin: '0 0 8px' }}>
            Delete Your Service Hunt Account
          </h1>
          <p style={{ fontSize: '14px', lineHeight: 1.65, color: '#475569', margin: '0 0 20px' }}>
            Deleting your account permanently removes your user profile, login credentials, and
            registered push notification tokens from Service Hunt.
          </p>

          {deleted ? (
            <div
              style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '16px',
                borderRadius: '10px',
                fontSize: '14px'
              }}
            >
              <strong>Account deleted.</strong> Your Service Hunt account has been removed.{' '}
              <Link to="/" style={{ color: '#047857', fontWeight: 600 }}>
                Return to Home
              </Link>
            </div>
          ) : user ? (
            <>
              <div
                style={{
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  padding: '14px 16px',
                  borderRadius: '10px',
                  fontSize: '13px',
                  color: '#991b1b',
                  marginBottom: '18px'
                }}
              >
                Signed in as <strong>{user.email}</strong>. Clicking the button below will
                permanently delete this account.
              </div>

              {error && (
                <p style={{ color: '#dc2626', fontSize: '13px', marginBottom: '14px' }}>{error}</p>
              )}

              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '12px 20px',
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: deleting ? 'not-allowed' : 'pointer',
                  opacity: deleting ? 0.7 : 1,
                  width: '100%'
                }}
              >
                {deleting ? 'Deleting Account...' : 'Permanently Delete My Account'}
              </button>
            </>
          ) : (
            <div
              style={{
                backgroundColor: '#f1f5f9',
                border: '1px solid #cbd5e1',
                padding: '16px',
                borderRadius: '10px',
                fontSize: '14px',
                color: '#334155'
              }}
            >
              <p style={{ margin: '0 0 12px' }}>
                Please sign in to the account you want to delete, then return to this page or go to{' '}
                <strong>Profile → Delete Account</strong>.
              </p>
              <Link
                to="/login"
                style={{
                  display: 'inline-block',
                  backgroundColor: '#1976d2',
                  color: '#ffffff',
                  padding: '10px 18px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                  fontWeight: 600
                }}
              >
                Sign In to Delete Account
              </Link>
            </div>
          )}

          <p style={{ fontSize: '12px', color: '#64748b', marginTop: '20px', marginBottom: 0 }}>
            Need help? Read our{' '}
            <Link to="/privacy-policy" style={{ color: '#1976d2' }}>
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}

export default DeleteAccount;
