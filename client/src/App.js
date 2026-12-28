import React from 'react';
import './App.css';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import LandingPage from "./screen/LandingPage";

import Homescreen from './screen/Homescreen';
import Bookingscreen from './screen/Bookingscreen';
import Registerscreen from './screen/Registerscreen';
import Loginscreen from './screen/Loginscreen';
import Adminscreen from './screen/Adminscreen';
import Profilescreen from './screen/Profilescreen';
import Pathner from './screen/Pathner';
import InformationScreen from './screen/Informationscreen';
import PostRequirement from './screen/PostRequirement';
import BidNotification from './components/BidNotification';
import About from './components/About';
import VendorServices from "./components/VendorService";
import Bidinputs from "./components/Bidinputs";
import { HelperLogin } from './components/HelperLogin';
import SuperAdminDashboard from './screen/SuperAdminDashboard';
import MyOrders from './components/Order';
import { NotificationProvider } from './components/NotificationContext';
import ToastNotificationContainer from './components/ToastNotification';
import GlobalAlertManager from './components/GlobalAlertManager';
import MobileAppBridge from './components/MobileAppBridge';
import BottomNav from './components/BottomNav';
import PrivacyPolicy from './screen/PrivacyPolicy';
import DeleteAccount from './screen/DeleteAccount';

function App() {
  React.useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('currentUser') || 'null');
      if (stored && stored.isHelper) {
        if (stored.email === 'himanshufa875@gmail.com' && stored._id === '69cc889a1bb742342abe0647') {
          stored._id = '6700b242c154a6dba882a054';
          localStorage.setItem('currentUser', JSON.stringify(stored));
        } else if (stored.vendor?.userId && stored._id === stored.helperId) {
          stored._id = stored.vendor.userId;
          localStorage.setItem('currentUser', JSON.stringify(stored));
        }
      }
    } catch (e) {}
  }, []);

  return (
    <div className="App">
      <NotificationProvider>
        <ToastNotificationContainer />
        <BrowserRouter>
          <MobileAppBridge />
          <GlobalAlertManager />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/home" element={<Homescreen />} />
            <Route path="/register" element={<Registerscreen />} />
            <Route path="/login" element={<Loginscreen />} />
            <Route path="/book/:serviceid" element={<Bookingscreen />} />
            <Route path="/admin" element={<Adminscreen />} />
            <Route path="/profile" element={<Profilescreen />} />
            <Route path="/form" element={<Pathner />} />
            <Route path="/information" element={<InformationScreen />} />
            <Route path="/post-requirement" element={<PostRequirement />} />
            <Route path="/bid" element={<BidNotification userId={JSON.parse(localStorage.getItem('currentUser') || 'null')?.id} />} />
            <Route path="/informationscreen" element={<InformationScreen />} />
            <Route path="/adminscreen" element={<Adminscreen />} />
            <Route path="/about" element={<About />} />
            <Route path="/vendor/:vendorId" element={<VendorServices />} />
            <Route path="/bidinputs" element={<Bidinputs />} />
            <Route path="/helperpanel" element={<Navigate to="/helperlogin" replace />} />
            <Route path="/helperlogin" element={<HelperLogin />} />
            <Route path="/superadmin" element={<SuperAdminDashboard />} />
            <Route path="/myorders" element={<MyOrders />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/delete-account" element={<DeleteAccount />} />
          </Routes>
          <BottomNav />
        </BrowserRouter>
      </NotificationProvider>
    </div>
  );
}

export default App;
