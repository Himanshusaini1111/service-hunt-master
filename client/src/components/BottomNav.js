import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FaHome, FaThLarge, FaClipboardList, FaUser, FaTools, FaShieldAlt } from 'react-icons/fa';
import './BottomNav.css';

const HIDDEN_ROUTES = new Set(['/login', '/register']);

const BottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();

  if (HIDDEN_ROUTES.has(location.pathname)) {
    return null;
  }

  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (e) {
    user = null;
  }

  const isHelper = Boolean(user?.isHelper || localStorage.getItem('helperToken'));
  const isAdminOrVendor = Boolean(
    user && (user.isAdmin || user.role === 'admin' || user.role === 'vendor' || user.isVendor || user.role === 'superadmin' || user.isSuperAdmin)
  );

  const items = [
    { key: 'home', label: 'Home', path: '/', icon: FaHome, match: (p) => p === '/' },
    { key: 'services', label: 'Services', path: '/home', icon: FaThLarge, match: (p) => p.startsWith('/home') || p.startsWith('/book') || p.startsWith('/vendor') }
  ];

  if (isAdminOrVendor) {
    items.push({
      key: 'admin',
      label: 'Admin',
      path: '/adminscreen',
      icon: FaShieldAlt,
      match: (p) => p.startsWith('/admin') || p.startsWith('/superadmin')
    });
  } else if (isHelper) {
    items.push({
      key: 'jobs',
      label: 'Jobs',
      path: '/helperlogin',
      icon: FaTools,
      match: (p) => p.startsWith('/helper')
    });
  } else {
    items.push({
      key: 'orders',
      label: 'Bookings',
      path: user ? '/myorders' : '/login',
      icon: FaClipboardList,
      match: (p) => p.startsWith('/myorders')
    });
  }

  items.push({
    key: 'profile',
    label: user ? 'Profile' : 'Login',
    path: user ? '/profile' : '/login',
    icon: FaUser,
    match: (p) => p.startsWith('/profile') || p.startsWith('/privacy-policy') || p.startsWith('/delete-account')
  });

  return (
    <nav className="sh-bottom-nav" aria-label="App Navigation">
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.match(location.pathname);
        return (
          <button
            key={item.key}
            type="button"
            className={`sh-bottom-nav-item ${active ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
          >
            <span className="sh-bottom-nav-icon">
              <Icon />
            </span>
            <span className="sh-bottom-nav-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

export default BottomNav;
