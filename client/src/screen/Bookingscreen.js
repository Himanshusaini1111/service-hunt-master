import React, { useEffect, useState } from 'react';
import { Modal } from "antd";
import axios from "axios";
import Swal from 'sweetalert2';
import { appAlert } from "../utils/appAlert";
import Error from "../components/Error";
import Loader from "../components/Loader";
import moment from "moment";
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import AOS from 'aos';
import 'aos/dist/aos.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPhone } from '@fortawesome/free-solid-svg-icons';
import { faWhatsapp } from '@fortawesome/free-brands-svg-icons';
import ReviewSystem from "../components/ReviewSystem";
import CommentsSection from '../components/CommentsSection';
import './Bookingscreen.css';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import Navbar from '../components/Navbar';

// Helper to extract only the first unit for display
const getFirstUnit = (unit, customUnit) => {
  let u = unit === "Other" ? (customUnit || "Other") : (unit || "per day");
  if (typeof u === 'string') {
    const parts = u.split(/\s*(?:and|\/|\+|&)\s*/i);
    return parts[0].trim();
  }
  return u;
};

// Helper to check if a unit string represents hours (e.g., per hour, hour, hours, hr, hrs, hor)
const isHourUnit = (unit) => {
  if (!unit || typeof unit !== 'string') return false;
  const val = unit.toLowerCase().trim();
  return val.includes('hour') || val.includes('hr') || val.includes('hor') || val === 'h' || val.includes('slot') || val.includes('time');
};

// Helper to check if a unit string represents days or longer duration
const isDayOrLongerUnit = (unit) => {
  if (!unit || typeof unit !== 'string') return false;
  const val = unit.toLowerCase().trim();
  return val.includes('day') || val.includes('week') || val.includes('month') || val.includes('year');
};

function Bookingscreen() {
  const { serviceid } = useParams();
  const locationRoute = useLocation();

  // State variables
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [service, setService] = useState(null);
  const [totalAmount, setTotalAmount] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [daysCount, setDaysCount] = useState(1);
  const [optionalInputCounts, setOptionalInputCounts] = useState({});
  const [addedOptionalInputs, setAddedOptionalInputs] = useState({});
  const [addedExtraInputs, setAddedExtraInputs] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);

  const navigate = useNavigate();

  // Form fields
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [dropAddress, setDropAddress] = useState("");
  const [returnTrip, setReturnTrip] = useState(false);
  const [bookingType, setBookingType] = useState("Automatic Booking");

  // Date and time
  const [fromDate, setFromDate] = useState(moment().format('YYYY-MM-DD'));
  const [toDate, setToDate] = useState(moment().add(1, 'day').format('YYYY-MM-DD'));
  const [selectedDates, setSelectedDates] = useState([]);
  const [selectedSlots, setSelectedSlots] = useState([]);

  // UI states
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showBill, setShowBill] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [selectedServiceArea, setSelectedServiceArea] = useState(null);
  const [userLocation, setUserLocation] = useState(() => {
    try {
      const raw = localStorage.getItem('selectedLocation');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') return parsed.trim() ? parsed : null;
      if (parsed && typeof parsed === 'object') {
        const label = parsed.display_name || parsed.city || parsed.name || '';
        return String(label).trim() ? parsed : null;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [selectedUnitIndex, setSelectedUnitIndex] = useState(0);
  const [availableUnits, setAvailableUnits] = useState([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('CASH_AFTER_SERVICE');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  // Helper to dynamically load Razorpay script
  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // Max quantity calculation from pricing unit or service configured by admin in Add Service
  const activeUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
  const rawMaxQuantity = (activeUnit && activeUnit.maxQuantityPerDay != null && activeUnit.maxQuantityPerDay !== '')
    ? activeUnit.maxQuantityPerDay
    : (service && service.maxQuantityPerDay != null && service.maxQuantityPerDay !== '')
      ? service.maxQuantityPerDay
      : null;
  const maxAllowedQuantity = (rawMaxQuantity != null && !isNaN(rawMaxQuantity) && Number(rawMaxQuantity) > 0)
    ? Number(rawMaxQuantity)
    : null;

  // Clamp quantity if it exceeds max allowed quantity configured in Add Service
  useEffect(() => {
    if (maxAllowedQuantity && quantity > maxAllowedQuantity) {
      setQuantity(Math.max(1, maxAllowedQuantity));
    }
  }, [maxAllowedQuantity, quantity]);

  // Time slots
  const timeSlots = [
    "9:00 - 10:00", "10:00 - 11:00", "11:00 - 12:00",
    "12:00 - 13:00", "13:00 - 14:00", "14:00 - 15:00",
    "15:00 - 16:00", "16:00 - 17:00", "17:00 - 18:00",
    "18:00 - 19:00"
  ];

  // Utility functions
  const normalizeLocationPricing = (locationPricing) => {
    if (!locationPricing || !Array.isArray(locationPricing)) return [];
    return locationPricing.map(lp => ({
      locationName: lp.locationName || "",
      locationAddress: lp.locationAddress || "",
      extraPrice: Number(lp.extraPrice) || 0,
      optionalInputsExtra: lp.optionalInputsExtra || []
    }));
  };

  const getUnitEffectivePrice = (unit, selectedArea) => {
    const basePrice = Number(unit?.price) || 0;
    if (!selectedArea) return basePrice;
    const extraPrice = Number(selectedArea.extraPrice) || 0;
    return basePrice + extraPrice;
  };

  const effectiveBaseRent = (service, selectedArea) => {
    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    if (currentUnit) {
      return getUnitEffectivePrice(currentUnit, selectedArea);
    }
    const basePrice = Number(service?.rentperday) || 0;
    if (!selectedArea) return basePrice;
    const extraPrice = Number(selectedArea.extraPrice) || 0;
    return basePrice + extraPrice;
  };

  const effectiveOptionalUnitPrice = (optionalInput, selectedArea) => {
    const basePrice = Number(optionalInput?.price) || 0;
    if (!selectedArea || !selectedArea.optionalInputsExtra) return basePrice;
    const extra = selectedArea.optionalInputsExtra.find(
      e => e.inputName === optionalInput.name
    );
    return basePrice + (extra ? Number(extra.extraPrice) || 0 : 0);
  };

  const getLocationType = () => {
    if (service?.locations && Array.isArray(service.locations) && service.locations.length > 0) {
      const locationValue = service.locations[0];
      if (locationValue === "No" || locationValue === "no" || locationValue === "None") {
        return "No";
      }
      if (locationValue === "Rental" || locationValue === "rental" || locationValue === "Multiple") {
        return "Rental";
      }
      if (locationValue === "Simple" || locationValue === "simple" || locationValue === "Single") {
        return "Simple";
      }
      return locationValue;
    }
    if (service?.locationPricing && service.locationPricing.length > 0) {
      return "Rental";
    }
    return "Simple";
  };

  // Initialize AOS
  useEffect(() => {
    AOS.init();
    AOS.refresh();
  }, []);

  // Fetch service data
  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const { data } = await axios.post("/api/service/getservicebyid", { serviceid });
        setService(data);

        // Set available units from pricingUnits
        if (data.pricingUnits && data.pricingUnits.length > 0) {
          setAvailableUnits(data.pricingUnits);
          const defaultIndex = data.pricingUnits.findIndex(u => u.isDefault);
          setSelectedUnitIndex(defaultIndex >= 0 ? defaultIndex : 0);
        } else {
          setAvailableUnits([{
            unit: data.unit || 'per day',
            price: data.rentperday || 0,
            customUnit: data.customUnit || '',
            isDefault: true,
            isCountable: data.isCountable !== false,
            isMerged: !!data.isMerged,
            mergedUnit: data.mergedUnit || 'per day',
            maxQuantityPerDay: data.maxQuantityPerDay,
            maxUsersPerDay: data.maxUsersPerDay
          }]);
          setSelectedUnitIndex(0);
        }

        setBookingType(data.bookingType || "Automatic Booking");
        if (data.allowedPaymentMethods && data.allowedPaymentMethods.length > 0) {
          setSelectedPaymentMethod(data.allowedPaymentMethods[0]);
        }

        const today = moment().format('YYYY-MM-DD');
        setFromDate(today);
        setToDate(today);
        setSelectedDates([today]);
        setDaysCount(1);

      } catch (error) {
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [serviceid]);

  // Extract city/area tokens (excluding generic state/country so Jaipur does not falsely match Sikar)
  const extractUserLocationTokens = (rawLoc) => {
    const cityTokens = new Set();
    const allTokens = new Set();
    const skipWords = new Set(['india', 'bharat']);

    const addPart = (raw, targetSet) => {
      if (!raw || typeof raw !== 'string') return;
      raw.split(',').forEach((part) => {
        const clean = part.toLowerCase().trim();
        if (clean.length >= 3 && !skipWords.has(clean) && !/^\d{5,6}$/.test(clean)) {
          targetSet.add(clean);
          allTokens.add(clean);
        }
      });
    };

    if (!rawLoc) return { cityTokens: [], allTokens: [], label: '' };

    if (typeof rawLoc === 'string') {
      const parts = rawLoc.split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) addPart(parts[0], cityTokens);
      addPart(rawLoc, allTokens);
      return {
        cityTokens: Array.from(cityTokens),
        allTokens: Array.from(allTokens),
        label: parts[0] || rawLoc.trim()
      };
    }

    if (typeof rawLoc === 'object') {
      const addr = rawLoc.address && typeof rawLoc.address === 'object' ? rawLoc.address : {};
      const stateLower = String(addr.state || rawLoc.state || '').trim().toLowerCase();

      [rawLoc.city, rawLoc.locationName, rawLoc.name, addr.city, addr.town, addr.village, addr.suburb, addr.county, addr.state_district, addr.municipality].forEach((val) => {
        if (val && String(val).trim().toLowerCase() !== stateLower) {
          addPart(String(val), cityTokens);
        }
      });

      const displayParts = String(rawLoc.display_name || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (displayParts.length > 0) {
        const firstLower = displayParts[0].toLowerCase();
        if (!stateLower || firstLower !== stateLower) {
          addPart(displayParts[0], cityTokens);
        }
      }

      addPart(rawLoc.display_name, allTokens);
      addPart(rawLoc.city, allTokens);
      addPart(rawLoc.state, allTokens);
      addPart(addr.state, allTokens);
      addPart(rawLoc.locationName, allTokens);
      addPart(rawLoc.locationAddress, allTokens);

      const cityList = Array.from(cityTokens);
      return {
        cityTokens: cityList.length > 0 ? cityList : Array.from(allTokens),
        allTokens: Array.from(allTokens),
        label: displayParts[0] || rawLoc.city || rawLoc.locationName || rawLoc.name || ''
      };
    }

    return { cityTokens: [], allTokens: [], label: '' };
  };

  const doesAreaMatchUserLocation = (area, userTokens) => {
    if (!area || userTokens.allTokens.length === 0) return false;
    const areaName = String(area.locationName || '').trim().toLowerCase();
    if (!areaName) return false;

    if (userTokens.cityTokens.some((tok) => areaName === tok || areaName.includes(tok) || (areaName.length >= 3 && tok.includes(areaName)))) {
      return true;
    }

    const areaAddrParts = String(area.locationAddress || '').split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
    const isStateWide = areaAddrParts.length === 0 || areaAddrParts[0] === areaName;
    if (isStateWide && userTokens.allTokens.some((tok) => tok === areaName)) {
      return true;
    }

    return false;
  };

  const checkServiceCoverage = (svc, loc) => {
    if (!svc || !loc) return { covered: false, availableLabel: '', userLabel: '' };
    const userTokens = extractUserLocationTokens(loc);
    if (userTokens.allTokens.length === 0) return { covered: false, availableLabel: '', userLabel: '' };

    const areas = normalizeLocationPricing(svc.locationPricing);
    if (areas.length > 0) {
      const matchedArea = areas.find((a) => doesAreaMatchUserLocation(a, userTokens)) || null;
      return {
        covered: Boolean(matchedArea),
        matchedArea,
        availableLabel: areas.map((a) => a.locationName).filter(Boolean).join(', '),
        userLabel: userTokens.label
      };
    }

    const serviceAddr = String(svc.address || '').trim();
    if (!serviceAddr) {
      return { covered: true, matchedArea: null, availableLabel: '', userLabel: userTokens.label };
    }

    const svcParts = serviceAddr.split(',').map((p) => p.trim().toLowerCase()).filter((p) => p.length >= 3 && p !== 'india' && !/^\d{5,6}$/.test(p));
    const svcFirst = svcParts[0] || '';
    const matched =
      userTokens.cityTokens.some((tok) => svcFirst === tok || svcFirst.includes(tok) || (svcFirst.length >= 3 && tok.includes(svcFirst))) ||
      (svcParts.length === 1 && userTokens.allTokens.some((tok) => tok === svcFirst));

    return {
      covered: matched,
      matchedArea: null,
      availableLabel: serviceAddr,
      userLabel: userTokens.label
    };
  };

  // Handle location selection strictly matching user's active location (no blind fallback to areas[0])
  useEffect(() => {
    if (!service) return;

    const areas = normalizeLocationPricing(service.locationPricing);
    if (areas.length === 0) {
      setSelectedServiceArea(null);
      return;
    }

    const activeUserLoc = userLocation || getSavedUserLocation();
    if (activeUserLoc) {
      const coverage = checkServiceCoverage(service, activeUserLoc);
      setSelectedServiceArea(coverage.matchedArea || null);
      return;
    }

    // If user hasn't picked a global location yet, check nav state strictly against available areas
    const fromNav = locationRoute.state?.selectedServiceArea;
    if (fromNav) {
      const navTokens = extractUserLocationTokens(fromNav);
      const found = areas.find((a) => doesAreaMatchUserLocation(a, navTokens));
      setSelectedServiceArea(found || null);
      return;
    }

    setSelectedServiceArea(null);
  }, [service, locationRoute.state, userLocation]);

  // Calculate days between dates
  useEffect(() => {
    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    const unitType = currentUnit?.unit || service?.unit || 'per day';
    const isMerged = currentUnit?.isMerged || service?.isMerged || false;
    const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';
    const effectiveTimeType = isMerged ? mergedUnit : unitType;

    if (isHourUnit(effectiveTimeType) || (!isMerged && (unitType === 'per person' || unitType === 'per item' || unitType === 'Other'))) {
      setDaysCount(1);
    } else if (selectedDates.length > 1) {
      setDaysCount(selectedDates.length);
    } else if (fromDate && toDate) {
      const start = moment(fromDate);
      const end = moment(toDate);
      const diff = end.diff(start, 'days') + 1;
      setDaysCount(diff > 0 ? diff : 1);
    } else {
      setDaysCount(1);
    }
  }, [fromDate, toDate, selectedDates, service, availableUnits, selectedUnitIndex]);

  // Calculate total amount
  useEffect(() => {
    if (!service || !availableUnits.length) {
      setTotalAmount(0);
      return;
    }

    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    const unitRent = effectiveBaseRent(service, selectedServiceArea);
    const unitType = currentUnit?.unit || 'per day';
    const mainUnit = unitType;
    const isCountable = currentUnit?.isCountable !== false;
    const currentBookingType = bookingType || service?.bookingType || 'Automatic Booking';

    const isMerged = currentUnit?.isMerged || service?.isMerged || false;
    const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';

    let baseTotal = 0;

    // For Inquari Booking, total is 0
    if (currentBookingType === 'Inquari Booking') {
      baseTotal = 0;
    } else if (isMerged) {
      // Merged pricing calculation: Rate × Quantity × Duration
      const qtyMultiplier = isCountable ? (quantity || 1) : 1;
      if (mergedUnit.includes('hour')) {
        const slotMultiplier = selectedSlots.length || 1;
        baseTotal = unitRent * qtyMultiplier * slotMultiplier;
      } else {
        const dayMultiplier = daysCount || 1;
        baseTotal = unitRent * qtyMultiplier * dayMultiplier;
      }
    } else {
      // Calculate base price based on unit type
      if (unitType.includes('day') || unitType.includes('week') || unitType.includes('month')) {
        baseTotal = unitRent * daysCount * (isCountable ? quantity : 1);
      } else if (unitType.includes('hour')) {
        baseTotal = unitRent * (selectedSlots.length || 1) * (isCountable ? quantity : 1);
      } else {
        baseTotal = unitRent * (isCountable ? quantity : 1);
      }
    }

    // Calculate countable optional inputs total
    const countableOptionalsTotal = (service.optionalInputs || []).reduce((acc, input, i) => {
      const inputPrice = effectiveOptionalUnitPrice(input, selectedServiceArea);
      if (input.isCountable) {
        const count = optionalInputCounts[i] || 0;
        let multiplier = 1;
        const inputUnit = input.unit || '';
        const isOptMerged = input.isMerged || false;
        const optMergedUnit = input.mergedUnit || 'per day';

        if (isOptMerged) {
          if (isHourUnit(optMergedUnit)) {
            multiplier = (selectedSlots.length || 1);
          } else {
            multiplier = daysCount;
          }
        } else if (isDayOrLongerUnit(inputUnit)) {
          multiplier = daysCount;
        } else if (isHourUnit(inputUnit)) {
          multiplier = (selectedSlots.length || 1);
        }
        return acc + (count * inputPrice * multiplier);
      }
      return acc;
    }, 0);

    // Calculate non-countable optional inputs total
    const nonCountableOptionalsTotal = (service.optionalInputs || []).reduce((acc, input, i) => {
      if (!input.isCountable && addedOptionalInputs[i]) {
        const inputPrice = effectiveOptionalUnitPrice(input, selectedServiceArea);
        let multiplier = 1;
        const inputUnit = input.unit || '';
        const isOptMerged = input.isMerged || false;
        const optMergedUnit = input.mergedUnit || 'per day';

        if (isOptMerged) {
          if (isHourUnit(optMergedUnit)) {
            multiplier = (selectedSlots.length || 1);
          } else {
            multiplier = daysCount;
          }
        } else if (isDayOrLongerUnit(inputUnit)) {
          multiplier = daysCount;
        } else if (isHourUnit(inputUnit)) {
          multiplier = (selectedSlots.length || 1);
        }
        return acc + (inputPrice * multiplier);
      }
      return acc;
    }, 0);

    // Calculate extra inputs total
    const extrasTotal = (service.extraInputs || []).reduce((acc, input, i) => {
      if (addedExtraInputs[i]) {
        const inputPrice = input.price || 0;
        let multiplier = 1;
        const inputUnit = input.unit || '';

        if (isDayOrLongerUnit(inputUnit)) {
          multiplier = daysCount;
        } else if (isHourUnit(inputUnit)) {
          multiplier = (selectedSlots.length || 1);
        }
        return acc + (inputPrice * multiplier);
      }
      return acc;
    }, 0);

    setTotalAmount(baseTotal + countableOptionalsTotal + nonCountableOptionalsTotal + extrasTotal);

  }, [quantity, daysCount, selectedSlots, optionalInputCounts, addedOptionalInputs, addedExtraInputs, service, bookingType, selectedServiceArea, availableUnits, selectedUnitIndex]);

  const handleChange = (index, increment) => {
    setOptionalInputCounts((prevCounts) => {
      const newCounts = { ...prevCounts };
      const currentCount = newCounts[index] || 0;
      const input = service?.optionalInputs ? service.optionalInputs[index] : null;
      const rawMax = input ? input.maxcount : null;
      const maxAllowed = (rawMax != null && !isNaN(rawMax) && Number(rawMax) > 0)
        ? Number(rawMax)
        : null;

      if (increment) {
        if (!maxAllowed || currentCount < maxAllowed) {
          newCounts[index] = currentCount + 1;
        }
      } else if (!increment && currentCount > 0) {
        newCounts[index] = currentCount - 1;
      }
      return newCounts;
    });
  };

  const handleAddOptionalInput = (index) => {
    setAddedOptionalInputs((prev) => ({ ...prev, [index]: true }));
  };

  const handleRemoveOptionalInput = (index) => {
    setAddedOptionalInputs((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const handleAddExtraInput = (index) => {
    setAddedExtraInputs((prev) => ({ ...prev, [index]: true }));
  };

  const handleRemoveExtraInput = (index) => {
    setAddedExtraInputs((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const getSavedUserLocation = () => {
    try {
      const raw = localStorage.getItem('selectedLocation');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') return parsed.trim() ? parsed : null;
      if (parsed && typeof parsed === 'object') {
        const label = parsed.display_name || parsed.city || parsed.name || '';
        return String(label).trim() ? parsed : null;
      }
      return null;
    } catch {
      return null;
    }
  };

const handleBooking = async (e) => {
  e.preventDefault();

  const user = JSON.parse(localStorage.getItem('currentUser'));
  if (!user || !user._id) {
    Swal.fire({
      title: 'Login Required',
      text: 'Please log in to book a service.',
      icon: 'warning',
      confirmButtonText: 'Go to Login'
    }).then(() => navigate('/login'));
    return;
  }

  const savedUserLocation = getSavedUserLocation();
  if (!savedUserLocation) {
    Swal.fire({
      title: 'Location Required',
      text: 'Please select your location first from the top bar before booking — services are confirmed area-wise.',
      icon: 'warning',
      confirmButtonText: 'OK'
    });
    return;
  }

  const locationCoverage = checkServiceCoverage(service, savedUserLocation);
  if (!locationCoverage.covered) {
    Swal.fire({
      title: 'Not Available in Your Location',
      text: `This service is not available in ${locationCoverage.userLabel || 'your selected location'}. Available in: ${locationCoverage.availableLabel || 'specified areas only'}. Please choose a matching location or browse services in your area.`,
      icon: 'error',
      confirmButtonText: 'OK'
    });
    return;
  }

  const coverageAreas = normalizeLocationPricing(service?.locationPricing);
  if (coverageAreas.length > 0 && !selectedServiceArea) {
    Swal.fire('Location Required', 'Please select your service area first — availability and prices depend on the service area.', 'warning');
    return;
  }

    if (!showBill) {
    if (!name.trim() || !phone.trim() || !description.trim()) {
      Swal.fire('Error', 'Please fill all required fields', 'error');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      Swal.fire('Error', 'Please enter a valid phone number (10 to 15 digits).', 'error');
      return;
    }

    const locationType = getLocationType();
    if (locationType === 'Simple' && !address.trim()) {
      Swal.fire('Error', 'Please provide the service address', 'error');
      return;
    }
    if (locationType === 'Rental' && (!pickupAddress.trim() || !dropAddress.trim())) {
      Swal.fire('Error', 'Both pickup and drop addresses are required', 'error');
      return;
    }

    if (bookingType !== 'Inquari Booking') {
      const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
      const unitType = currentUnit?.unit || service?.unit || 'per day';
      const isMerged = currentUnit?.isMerged || service?.isMerged || false;
      const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';
      const effectiveTimeType = isMerged ? mergedUnit : unitType;

      if (isDayOrLongerUnit(effectiveTimeType) && selectedDates.length === 0) {
        Swal.fire('Error', 'Please select at least one date', 'error');
        return;
      }
      if (isHourUnit(effectiveTimeType) && selectedSlots.length === 0) {
        Swal.fire('Error', 'Please select at least one time slot', 'error');
        return;
      }
    }

      if (maxAllowedQuantity && quantity > maxAllowedQuantity) {
        Swal.fire('Error', `Maximum allowed quantity for this service is ${maxAllowedQuantity}.`, 'error');
        return;
      }

      if (service?.optionalInputs && Array.isArray(service.optionalInputs)) {
        for (let i = 0; i < service.optionalInputs.length; i++) {
          const opt = service.optionalInputs[i];
          const rawOptMax = opt ? opt.maxcount : null;
          const optMax = (rawOptMax != null && !isNaN(rawOptMax) && Number(rawOptMax) > 0) ? Number(rawOptMax) : null;
          const count = optionalInputCounts[i] || 0;
          if (optMax && count > optMax) {
            Swal.fire('Error', `Maximum allowed quantity for add-on "${opt.name || 'Option ' + (i + 1)}" is ${optMax}.`, 'error');
            return;
          }
        }
      }

    setShowBill(true);
    return;
  }

  try {
    setLoading(true);

    const bookingDates = selectedDates.length > 0 ? selectedDates : (fromDate ? [fromDate] : []);
    const formattedSlots = selectedSlots.map(slot => {
      if (typeof slot === 'object' && slot.date && slot.slot) {
        return { date: slot.date, slot: slot.slot };
      } else if (typeof slot === 'string') {
        return { date: selectedDates[0] || fromDate, slot: slot };
      }
      return slot;
    });

    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    const effectiveRentSnapshot = effectiveBaseRent(service, selectedServiceArea);

    const bookingDetails = {
      serviceid,
      totalAmount: bookingType === 'Inquari Booking' ? 0 : totalAmount,
      userid: user._id,
      name,
      phone,
      description,
      service: service.name,
      locationType: getLocationType(),
      unit: getFirstUnit(currentUnit.unit, currentUnit.customUnit) || getFirstUnit(service.unit, service.customUnit),
      customUnit: currentUnit.customUnit || service.customUnit || '',
      isCountable: currentUnit.isCountable !== false,
      isMerged: currentUnit.isMerged || service.isMerged || false,
      mergedUnit: currentUnit.mergedUnit || service.mergedUnit || 'per day',
      rentperday: effectiveRentSnapshot,
      selectedUnitIndex: selectedUnitIndex,
      selectedUnit: currentUnit ? {
        ...currentUnit,
        price: effectiveRentSnapshot
      } : currentUnit,
      selectedServiceArea: selectedServiceArea ? {
        locationName: selectedServiceArea.locationName,
        locationAddress: selectedServiceArea.locationAddress,
        extraPrice: Number(selectedServiceArea.extraPrice) || 0,
      } : undefined,
      userLocation: savedUserLocation,
      quantity: quantity,
      fromDate: bookingDates[0] || '',
      toDate: bookingDates[bookingDates.length - 1] || '',
      daysCount,
      selectedDates: bookingDates,
      slots: formattedSlots,
      time: formattedSlots.length > 0 ? formattedSlots.map(s => s.slot).join(', ') : '',
      bookingType: service.bookingType || 'Automatic Booking',
      optionalInputs: (service.optionalInputs || [])
        .map((input, index) => {
          const isCountable = input.isCountable !== false;
          const count = isCountable ? (optionalInputCounts[index] || 0) : (addedOptionalInputs[index] ? 1 : 0);
          return {
            name: input.name,
            price: effectiveOptionalUnitPrice(input, selectedServiceArea),
            count,
            unit: getFirstUnit(input.unit, input.customUnit),
            customUnit: input.customUnit,
            isMerged: !!input.isMerged,
            mergedUnit: input.mergedUnit || 'per day',
            isCountable
          };
        })
        .filter(input => (input.count || 0) > 0),
      extraInputs: (service.extraInputs || [])
        .filter((_, index) => addedExtraInputs[index])
        .map(input => ({
          name: input.name,
          price: input.price,
          unit: input.unit,
          customUnit: input.customUnit
        })),
      ...(getLocationType() === 'Simple' && { address }),
      ...(getLocationType() === 'Rental' && {
        pickupAddress,
        dropAddress,
        returnTrip
      }),
      createdAt: new Date().toISOString(),
      status: bookingType === 'Inquari Booking' ? 'inquiry' : 'pending'
    };

    // If Inquiry Booking or Cash on Service -> Direct booking creation
    if (bookingType === 'Inquari Booking' || selectedPaymentMethod === 'CASH_AFTER_SERVICE') {
      const finalBookingData = {
        ...bookingDetails,
        paymentMethod: bookingType === 'Inquari Booking' ? 'N/A' : 'CASH_AFTER_SERVICE',
        paymentStatus: bookingType === 'Inquari Booking' ? 'not_applicable' : 'unpaid',
        advancePaidAmount: 0,
        remainingCashAmount: bookingType === 'Inquari Booking' ? 0 : totalAmount
      };

      const response = await axios.post('/api/bookings/bookservice', finalBookingData);

      if (response.status === 201) {
        Swal.fire({
          title: bookingType === 'Inquari Booking' ? 'Inquiry Submitted!' : 'Success!',
          text: bookingType === 'Inquari Booking'
            ? 'Your inquiry has been submitted. Our team will contact you shortly.'
            : `Your service has been booked! ₹${totalAmount} is payable in cash upon service completion.`,
          icon: 'success',
        }).then(() => {
          navigate('/myorders');
        });
      }
      setLoading(false);
      return;
    }

    // Online Payment Flow (100% Full Payment or 30% Advance Deposit)
    setIsProcessingPayment(true);
    const isFull = selectedPaymentMethod === 'FULL_ONLINE';
    const advanceAmount = isFull ? Number(totalAmount) : Math.round(Number(totalAmount) * 0.30);
    const remainingCash = Number(totalAmount) - advanceAmount;

    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      setLoading(false);
      setIsProcessingPayment(false);
      Swal.fire('Error', 'Razorpay SDK failed to load. Please check your internet connection.', 'error');
      return;
    }

    let orderRes;
    try {
      orderRes = await axios.post('/api/payment/create-order', {
        serviceId: service._id,
        paymentMethod: selectedPaymentMethod,
        bookingPayload: bookingDetails,
        currency: 'INR',
        notes: {
          serviceId: service._id,
          serviceName: service.name,
          paymentType: selectedPaymentMethod
        }
      });
    } catch (orderErr) {
      console.error('Razorpay create-order error:', orderErr);
      setLoading(false);
      setIsProcessingPayment(false);
      const errMsg = orderErr.response?.data?.message || orderErr.message || 'Failed to create payment order';
      Swal.fire('Payment Error', errMsg, 'error');
      return;
    }

    if (!orderRes.data || !orderRes.data.success) {
      setLoading(false);
      setIsProcessingPayment(false);
      Swal.fire('Error', orderRes.data?.message || 'Failed to initiate payment', 'error');
      return;
    }

    const { order, keyId } = orderRes.data;

    if (!keyId) {
      setLoading(false);
      setIsProcessingPayment(false);
      Swal.fire('Payment Configuration Error', 'Razorpay public key is not configured on the server.', 'error');
      return;
    }

    const rzpOptions = {
      key: keyId,
      amount: order.amount,
      currency: order.currency || 'INR',
      name: 'Service Hunt',
      description: isFull ? '100% Full Payment' : '30% Advance Booking Deposit',
      image: (service.imageurls && service.imageurls[0]) || '',
      order_id: order.id,
      handler: async function (paymentResponse) {
        try {
          const verifyRes = await axios.post('/api/payment/verify-payment', {
            razorpay_order_id: paymentResponse.razorpay_order_id,
            razorpay_payment_id: paymentResponse.razorpay_payment_id,
            razorpay_signature: paymentResponse.razorpay_signature
          });

          if (!verifyRes.data || !verifyRes.data.success) {
            Swal.fire('Payment Verification Failed', 'Payment signature mismatch. Please contact support.', 'error');
            setIsProcessingPayment(false);
            return;
          }

          const completeBookingDetails = {
            ...bookingDetails,
            paymentMethod: selectedPaymentMethod,
            paymentStatus: isFull ? 'paid' : 'partial_paid',
            advancePaidAmount: advanceAmount,
            remainingCashAmount: remainingCash,
            razorpayOrderId: paymentResponse.razorpay_order_id,
            razorpayPaymentId: paymentResponse.razorpay_payment_id,
            razorpaySignature: paymentResponse.razorpay_signature
          };

          const saveBookingRes = await axios.post('/api/bookings/bookservice', completeBookingDetails);

          if (saveBookingRes.status === 201 || saveBookingRes.status === 200) {
            Swal.fire({
              title: 'Booking Confirmed!',
              text: isFull
                ? `Online payment of ₹${advanceAmount} was successful! Booking confirmed.`
                : `30% deposit of ₹${advanceAmount} paid! Remaining ₹${remainingCash} is payable in cash after service.`,
              icon: 'success'
            }).then(() => {
              navigate('/myorders');
            });
          }
        } catch (err) {
          console.error('Error saving booking post-payment:', err);
          Swal.fire('Error', 'Payment was successful, but booking could not be saved. Please contact support with Payment ID: ' + paymentResponse.razorpay_payment_id, 'error');
        } finally {
          setIsProcessingPayment(false);
          setLoading(false);
        }
      },
      prefill: {
        name: name || user.name || '',
        contact: phone || user.phone || '',
        email: user.email || ''
      },
      theme: {
        color: '#2563eb'
      },
      modal: {
        ondismiss: function () {
          setLoading(false);
          setIsProcessingPayment(false);
        }
      }
    };

    setLoading(false);
    const rzp = new window.Razorpay(rzpOptions);
    rzp.on('payment.failed', function (failRes) {
      setIsProcessingPayment(false);
      Swal.fire('Payment Failed', failRes.error?.description || 'Payment was cancelled or failed.', 'error');
    });
    rzp.open();
    return;

  } catch (error) {
    console.error("Booking Error:", error);
    let errorMessage = bookingType === 'Inquari Booking'
      ? 'Failed to submit inquiry.'
      : 'Failed to book the service.';

    if (error.response) {
      if (error.response.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.response.status === 400) {
        errorMessage = error.response.data.message || 'Invalid booking data.';
      } else if (error.response.status === 401) {
        errorMessage = 'Please login again.';
        localStorage.removeItem('currentUser');
        navigate('/login');
      } else if (error.response.status === 409) {
        errorMessage = 'This time slot is already booked. Please choose different dates/times.';
      }
    } else if (error.message) {
      errorMessage = error.message;
    }

    Swal.fire('Error', errorMessage, 'error');
  } finally {
    setLoading(false);
    setShowBookingModal(false);
    setShowBill(false);
  }
};
  const handleDateSelect = (date) => {
    const dateStr = moment(date).format('YYYY-MM-DD');

    const unavailableDate = service?.unavailableDates?.find(d => moment(d.date).format('YYYY-MM-DD') === dateStr);
    if (unavailableDate?.fullDay) {
      Swal.fire('Not Available', 'This date is fully booked', 'warning');
      return;
    }

    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    const unit = currentUnit?.unit || service?.unit || 'per day';
    const isMerged = currentUnit?.isMerged || service?.isMerged || false;
    const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';
    const effectiveTimeType = isMerged ? mergedUnit : unit;

    if (isHourUnit(effectiveTimeType) || (!isMerged && (unit === 'per person' || unit === 'per item' || unit === 'Other'))) {
      setSelectedDates([dateStr]);
      setFromDate(dateStr);
      setToDate(dateStr);
      setIsCalendarOpen(false);
    } else {
      setSelectedDates(prev => {
        if (prev.includes(dateStr)) {
          const newDates = prev.filter(d => d !== dateStr);
          if (newDates.length > 0) {
            const sortedDates = [...newDates].sort();
            setFromDate(sortedDates[0]);
            setToDate(sortedDates[sortedDates.length - 1]);
          } else {
            setFromDate('');
            setToDate('');
          }
          return newDates;
        }
        const newDates = [...prev, dateStr].sort();
        setFromDate(newDates[0]);
        setToDate(newDates[newDates.length - 1]);
        return newDates;
      });
    }

    if (isHourUnit(effectiveTimeType)) {
      setSelectedSlots(prev => prev.filter(s => s.date === dateStr));
    }
  };

  const handleSlotSelect = (date, slot) => {
    const formattedDate = moment(date).format('YYYY-MM-DD');
    setSelectedSlots(prev => {
      const exists = prev.some(s => s.date === formattedDate && s.slot === slot);
      if (exists) {
        return prev.filter(s => !(s.date === formattedDate && s.slot === slot));
      } else {
        return [...prev, { date: formattedDate, slot }];
      }
    });
  };

  const handleContact = () => {
    const phoneNumber = service?.phonenumber;
    if (phoneNumber) {
      window.location.href = `tel:${phoneNumber}`;
    } else {
      appAlert.warning("Phone number is not available for this service.");
    }
  };

  const handleWhatsApp = () => {
    const message = "Hello, I would like to inquire about the service.";
    const rawPhone = service?.phonenumber;
    if (rawPhone) {
      let digits = String(rawPhone).replace(/\D/g, '');
      if (digits.length === 10) {
        digits = `91${digits}`;
      }
      if (digits.length < 10) {
        appAlert.warning("Invalid phone number for WhatsApp.");
        return;
      }
      window.open(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    } else {
      appAlert.warning("Phone number is not available for this service.");
    }
  };

  const handlePrevious = () => {
    setCurrentIndex((prevIndex) =>
      prevIndex === 0 ? service.imageurls.length - 1 : prevIndex - 1
    );
  };

  const handleNext = () => {
    setCurrentIndex((prevIndex) =>
      prevIndex === service.imageurls.length - 1 ? 0 : prevIndex + 1
    );
  };

  const renderUnitBasedControls = () => {
    if (!service) return null;

    const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
    const unit = currentUnit?.unit || service.unit || 'per day';
    const isMerged = currentUnit?.isMerged || service?.isMerged || false;
    const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';
    const effectiveTimeType = isMerged ? mergedUnit : unit;

    if (isDayOrLongerUnit(effectiveTimeType)) {
      return (
        <div className="booking-controls" style={{ overflow: "visible", width: "100%" }}>
          <legend className="section-title">Select Dates</legend>
          <div
            className="date-picker-trigger"
            onClick={() => setIsCalendarOpen(true)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 15px",
              border: "1px solid #ddd",
              borderRadius: "8px",
              cursor: "pointer",
              background: "white",
              width: "100%",
              maxWidth: "300px",
              minWidth: "200px",
              marginBottom: "10px",
              boxSizing: "border-box"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", overflow: "hidden" }}>
              <span>📅</span>
              <div style={{ overflow: "hidden" }}>
                <small style={{ fontSize: "0.8em", color: "#666", display: "block" }}>Select Date</small>
                <div style={{
                  fontSize: "1em",
                  color: "#333",
                  fontWeight: "bold",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: "180px"
                }}>
                  {selectedDates[0] || "Choose a date"}
                </div>
              </div>
            </div>
            <span style={{ flexShrink: 0 }}>▾</span>
          </div>
          {selectedDates.length > 0 && (
            <div style={{ marginTop: '10px' }}>
              <p><b>Selected Dates:</b></p>
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '5px',
                marginTop: '5px'
              }}>
                {selectedDates.map((date, index) => (
                  <span
                    key={index}
                    style={{
                      padding: '3px 8px',
                      background: '#007bff',
                      color: 'white',
                      borderRadius: '3px',
                      fontSize: '0.9em'
                    }}
                  >
                    {moment(date).format('MMM D')}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    } else if (isHourUnit(effectiveTimeType)) {
      const activeDate = selectedDates[0] || fromDate || moment().format('YYYY-MM-DD');

      return (
        <div className="booking-controls">
          <legend className="section-title">Select Date & Time</legend>
          <div
            className="date-picker-trigger"
            onClick={() => setIsCalendarOpen(true)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 15px",
              border: "1px solid #ddd",
              borderRadius: "8px",
              cursor: "pointer",
              background: "white",
              width: "100%",
              maxWidth: "300px",
              marginBottom: "10px"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span>📅</span>
              <div>
                <small style={{ fontSize: "0.8em", color: "#666" }}>Select Date</small>
                <div style={{ fontSize: "1em", color: "#333", fontWeight: "bold" }}>
                  {activeDate}
                </div>
              </div>
            </div>
            <span>▾</span>
          </div>
          <div className="time-slots-container" style={{ marginTop: "15px" }}>
            <p><b>Available Time Slots:</b></p>
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
              gap: "8px",
              marginTop: "10px"
            }}>
              {timeSlots.map((slot, index) => {
                const isSelected = selectedSlots.some(s =>
                  s.date === activeDate && s.slot === slot
                );
                const isUnavailable = service?.unavailableDates?.some(d =>
                  moment(d.date).format('YYYY-MM-DD') === activeDate && d.slots?.includes(slot)
                );
                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      if (selectedDates.length === 0 || selectedDates[0] !== activeDate) {
                        setSelectedDates([activeDate]);
                        setFromDate(activeDate);
                        setToDate(activeDate);
                      }
                      handleSlotSelect(activeDate, slot);
                    }}
                    disabled={isUnavailable}
                    style={{
                      padding: "8px 5px",
                      border: `1px solid ${isSelected ? '#007bff' : '#ddd'}`,
                      borderRadius: "5px",
                      background: isSelected ? '#007bff' : 'white',
                      color: isSelected ? 'white' : isUnavailable ? '#999' : '#333',
                      cursor: isUnavailable ? 'not-allowed' : 'pointer',
                      fontSize: "0.9em",
                      textDecoration: isUnavailable ? 'line-through' : 'none'
                    }}
                  >
                    {slot} {isUnavailable && '✗'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    } else {
      return (
        <div className="booking-controls">
          <div style={{ marginTop: "15px", marginRight: "5px" }}>
            <p><b>Select Date for Service:</b></p>
            <div
  className="date-picker-trigger"
  onClick={() => setIsCalendarOpen(true)}
  style={{
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 15px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    cursor: "pointer",
    background: "white",
    width: "100%", // Takes full width of parent
    maxWidth: "250px", // But no more than 250px
    minWidth: "150px", // And no less than 150px
    marginTop: "5px"
  }}
>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span>📅</span>
                <div>
                  <small style={{ fontSize: "0.8em", color: "#666" }}>Select Date</small>
                  <div style={{ fontSize: "1em", color: "#333", fontWeight: "bold" }}>
                    {selectedDates[0] || "Choose a date"}
                  </div>
                </div>
              </div>
              <span>▾</span>
            </div>
          </div>
        </div>
      );
    }
  };

  if (loading) return <Loader />;
  if (error) return <Error />;
  if (!service) return <div>Service not found</div>;

  const currentUnit = availableUnits[selectedUnitIndex] || availableUnits[0];
  const isMerged = currentUnit?.isMerged || service?.isMerged || false;
  const mergedUnit = currentUnit?.mergedUnit || service?.mergedUnit || 'per day';
  const effectiveTimeType = isMerged ? mergedUnit : (currentUnit?.unit || service?.unit || 'per day');
  const displayUnit = getFirstUnit(currentUnit?.unit, currentUnit?.customUnit) || getFirstUnit(service.unit, service.customUnit) || 'per day';
  const effectiveRate = effectiveBaseRent(service, selectedServiceArea);

  return (
    <div className="bookingscreen-page">
      <Navbar
        selectedLocation={userLocation}
        onLocationSelect={(loc) => setUserLocation(loc || null)}
      />

      <div className="bookingscreen-container">
        {/* Breadcrumb Navigation */}
        <div className="bs-breadcrumb">
          <span style={{ cursor: "pointer" }} onClick={() => navigate("/home")}>Home</span>
          <span className="bs-breadcrumb-separator">/</span>
          <span>Services</span>
          <span className="bs-breadcrumb-separator">/</span>
          <span className="bs-breadcrumb-current">{service.name}</span>
        </div>

        <div className="bs-layout-grid">
          {/* Main Column */}
          <div className="bs-main-column">
            {/* Carousel Card */}
            <div className="bs-carousel-card">
              <div className="bs-carousel-wrapper">
                <img
                  src={service.imageurls[currentIndex] || '/logo.png'}
                  className="bs-carousel-image"
                  alt={`Service ${currentIndex + 1}`}
                  loading="lazy"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = '/logo.png';
                  }}
                />

                {service.imageurls && service.imageurls.length > 1 && (
                  <>
                    <button className="bs-carousel-btn bs-carousel-prev" onClick={handlePrevious} aria-label="Previous image">‹</button>
                    <button className="bs-carousel-btn bs-carousel-next" onClick={handleNext} aria-label="Next image">›</button>
                    <div className="bs-carousel-counter">{currentIndex + 1} / {service.imageurls.length}</div>
                    <div className="bs-carousel-dots">
                      {service.imageurls.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={() => setCurrentIndex(idx)}
                          className={`bs-carousel-dot ${idx === currentIndex ? "active" : ""}`}
                          aria-label={`Go to image ${idx + 1}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Service Header Info */}
            <div className="bs-card bs-header-card">
              <div className="bs-header-info">
                <div className="bs-tags-row">
                  <span className="bs-pill bs-pill-category">{service.category || "Service"}</span>
                  <span className="bs-pill bs-pill-verified">✓ Verified Specialist</span>
                  {selectedServiceArea && (
                    <span className="bs-pill bs-pill-location">📍 {selectedServiceArea.locationName}</span>
                  )}
                </div>
                <h1 className="bs-service-title">{service.name}</h1>
                <p className="bs-company-subtitle">
                  Provided by <b>{service.companyname || "Independent Specialist"}</b>
                </p>
              </div>
            </div>

            {/* Description Section */}
            <div className="bs-card bs-about-card">
              <div className="bs-section-title-wrap">
                <span className="bs-section-icon">📋</span>
                <h3 className="bs-section-heading">About This Service</h3>
              </div>
              <div className="bs-description-content">
                {typeof service.description === 'string' ? (
                  service.description.split('\n').map((point, idx) => {
                    const trimmedPoint = point.trim();
                    if (!trimmedPoint) return null;
                    const hasBullet = trimmedPoint.startsWith('→') || trimmedPoint.startsWith('•') || trimmedPoint.startsWith('-');
                    return (
                      <div key={idx} className="bs-desc-point">
                        <span className="bs-desc-bullet">{hasBullet ? "▹" : "•"}</span>
                        <span>{hasBullet ? trimmedPoint.slice(1).trim() : trimmedPoint}</span>
                      </div>
                    );
                  })
                ) : (
                  <p>{service.description}</p>
                )}
              </div>
            </div>

            {/* Facilities Section */}
            <div className="bs-card">
              <div className="bs-section-title-wrap">
                <span className="bs-section-icon">✨</span>
                <h3 className="bs-section-heading">What We Offer</h3>
              </div>
              <div className="bs-facilities-grid">
                {(() => {
                  let facilityArray = service.facility;
                  if (typeof service.facility === 'string') {
                    facilityArray = service.facility
                      .split('\n')
                      .filter(line => line.trim() !== '')
                      .map(line => line.replace(/^[→•-]\s*/, '').trim());
                  }
                  if (Array.isArray(facilityArray)) {
                    return facilityArray.map((item, index) => (
                      <div key={index} className="bs-facility-item">
                        <span className="bs-facility-check">✓</span>
                        <span>{item}</span>
                      </div>
                    ));
                  }
                  return (
                    <div className="bs-facility-item">
                      <span className="bs-facility-check">✓</span>
                      <span>{service.facility}</span>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Optional Inputs Section */}
            {service.optionalInputs && service.optionalInputs.length > 0 && (
              <div className="bs-card">
                <div className="bs-section-title-wrap">
                  <span className="bs-section-icon">➕</span>
                  <h3 className="bs-section-heading">Optional Add-on Services</h3>
                </div>
                <div className="bs-addons-grid">
                  {service.optionalInputs.map((input, index) => {
                    const getOptionalDisplayUnit = (input) => {
                      if (input.customUnit) return input.customUnit;
                      const unit = input.unit || 'per item';
                      if (unit.startsWith('per-')) return unit.replace('per-', '').replace(/-/g, ' ');
                      return unit;
                    };
                    const inputName = input.name || `Option ${index + 1}`;
                    const inputPrice = effectiveOptionalUnitPrice(input, selectedServiceArea);
                    const optUnit = getOptionalDisplayUnit(input);
                    const inputImage = input.image || '';
                    const rawInputMax = input ? input.maxcount : null;
                    const inputMaxCount = (rawInputMax != null && !isNaN(rawInputMax) && Number(rawInputMax) > 0)
                      ? Number(rawInputMax)
                      : null;
                    const inputIsCountable = input.isCountable !== false;

                    return (
                      <div key={index} className="bs-addon-card">
                        {inputImage && (
                          <img
                            src={inputImage}
                            alt={inputName}
                            className="bs-addon-img"
                            onError={(e) => { e.target.style.display = 'none'; }}
                          />
                        )}
                        <h5 className="bs-addon-name">
                          {inputName}
                          {inputMaxCount ? (
                            <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "normal", marginLeft: "6px" }}>
                              (Max: {inputMaxCount})
                            </span>
                          ) : null}
                        </h5>
                        <p className="bs-addon-price">
                          ₹{inputPrice} {optUnit && <span className="bs-addon-unit">/ {optUnit}</span>}
                        </p>
                        {inputIsCountable ? (
                          <div className="bs-addon-stepper">
                            <button
                              type="button"
                              className="bs-addon-step-btn"
                              onClick={() => handleChange(index, false)}
                              disabled={!optionalInputCounts[index]}
                            >
                              -
                            </button>
                            <span className="bs-addon-count">{optionalInputCounts[index] || 0}</span>
                            <button
                              type="button"
                              className="bs-addon-step-btn"
                              onClick={() => handleChange(index, true)}
                              disabled={!!inputMaxCount && (optionalInputCounts[index] || 0) >= inputMaxCount}
                              title={inputMaxCount && (optionalInputCounts[index] || 0) >= inputMaxCount ? `Maximum quantity is ${inputMaxCount}` : "Increase"}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            className={`bs-addon-toggle-btn ${addedOptionalInputs[index] ? 'btn-remove' : 'btn-add'}`}
                            onClick={() =>
                              addedOptionalInputs[index]
                                ? handleRemoveOptionalInput(index)
                                : handleAddOptionalInput(index)
                            }
                          >
                            {addedOptionalInputs[index] ? "Remove" : "+ Add"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Extra Inputs Section */}
            {service.extraInputs && service.extraInputs.length > 0 && (
              <div className="bs-card">
                <div className="bs-section-title-wrap">
                  <span className="bs-section-icon">⚙️</span>
                  <h3 className="bs-section-heading">Additional Options</h3>
                </div>
                <div className="bs-addons-grid">
                  {service.extraInputs.map((input, index) => (
                    <div key={index} className="bs-addon-card">
                      {input.image && (
                        <img
                          src={input.image}
                          alt={input.name}
                          className="bs-addon-img"
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      )}
                      <h5 className="bs-addon-name">{input.name}</h5>
                      <p className="bs-addon-price">
                        ₹{input.price} <span className="bs-addon-unit">{input.unit === 'Other' ? input.customUnit : `/${input.unit}`}</span>
                      </p>
                      <button
                        className={`bs-addon-toggle-btn ${addedExtraInputs[index] ? 'btn-remove' : 'btn-add'}`}
                        onClick={() =>
                          addedExtraInputs[index]
                            ? handleRemoveExtraInput(index)
                            : handleAddExtraInput(index)
                        }
                      >
                        {addedExtraInputs[index] ? "Remove" : "+ Add"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Reviews Section */}
            <div className="bs-card">
              <div className="bs-section-title-wrap">
                <span className="bs-section-icon">⭐</span>
                <h3 className="bs-section-heading">Customer Reviews</h3>
              </div>
              <ReviewSystem serviceId={serviceid} />
            </div>

            {/* Comments Section */}
            <div className="bs-card">
              <div className="bs-section-title-wrap">
                <span className="bs-section-icon">💬</span>
                <h3 className="bs-section-heading">Discussion & Questions</h3>
              </div>
              <CommentsSection serviceId={serviceid} />
            </div>
          </div>

          {/* Right Sticky Sidebar Column: Booking & Checkout Card */}
          <div className="bs-sidebar-column">
            <div className="bs-checkout-card">
              <div className="bs-checkout-header">
                <span className="bs-checkout-badge">Instant Booking</span>
                <span className="bs-avail-indicator">
                  <span className="bs-avail-dot"></span>
                  Available
                </span>
              </div>

              {/* Unit Controls (Date picker / slots) */}
              <div>
                {renderUnitBasedControls()}
              </div>

              {/* Pricing Plan Selector */}
              {availableUnits.length > 1 && (
                <div className="bs-plan-select-wrap">
                  <label className="bs-plan-label">
                    <span>🏷️</span> Pricing Plan
                  </label>
                  <select
                    className="bs-select"
                    value={selectedUnitIndex}
                    onChange={(e) => {
                      const newIdx = parseInt(e.target.value);
                      setSelectedUnitIndex(newIdx);
                      const newUnit = availableUnits[newIdx];
                      const newMerged = newUnit?.mergedUnit || service?.mergedUnit || 'per day';
                      const newType = (newUnit?.isMerged || service?.isMerged) ? newMerged : (newUnit?.unit || 'per day');
                      if (!isHourUnit(newType)) {
                        setSelectedSlots([]);
                      }
                    }}
                  >
                    {availableUnits.map((unit, index) => {
                      const unitEffectivePrice = getUnitEffectivePrice(unit, selectedServiceArea);
                      return (
                        <option key={index} value={index}>
                          {getFirstUnit(unit.unit, unit.customUnit)} — ₹{unitEffectivePrice} {unit.isDefault ? "✦" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Price Box */}
              {bookingType !== 'Inquari Booking' ? (
                <div className="bs-price-box">
                  <span className="bs-price-label">Base Rate</span>
                  <div>
                    <span className="bs-price-val">₹{effectiveRate}</span>
                    {displayUnit && <span className="bs-price-unit">/ {displayUnit}</span>}
                  </div>
                </div>
              ) : (
                <div className="bs-price-box">
                  <span className="bs-price-label">Pricing Model</span>
                  <span style={{ fontSize: "14px", fontWeight: "600", color: "#64748b" }}>On Inquiry</span>
                </div>
              )}

              {/* Quantity Control */}
              {bookingType !== 'Inquari Booking' && currentUnit?.isCountable !== false && (
                <div className="bs-qty-wrap">
                  <span className="bs-qty-label">
                    Quantity
                    {maxAllowedQuantity ? (
                      <span style={{ fontSize: "11px", color: "#64748b", fontWeight: "500", marginLeft: "6px" }}>
                        (Max: {maxAllowedQuantity})
                      </span>
                    ) : null}
                  </span>
                  <div className="bs-qty-control">
                    <button
                      type="button"
                      className="bs-qty-btn"
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      disabled={quantity <= 1}
                    >
                      -
                    </button>
                    <span className="bs-qty-val">{quantity}</span>
                    <button
                      type="button"
                      className="bs-qty-btn"
                      onClick={() => {
                        if (maxAllowedQuantity && quantity >= maxAllowedQuantity) return;
                        setQuantity(prev => (maxAllowedQuantity ? Math.min(maxAllowedQuantity, prev + 1) : prev + 1));
                      }}
                      disabled={!!maxAllowedQuantity && quantity >= maxAllowedQuantity}
                      title={maxAllowedQuantity && quantity >= maxAllowedQuantity ? `Maximum quantity is ${maxAllowedQuantity}` : 'Increase quantity'}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {/* Total Amount */}
              {bookingType !== 'Inquari Booking' ? (
                <div className="bs-total-box">
                  <span className="bs-total-label">Total Amount</span>
                  <span className="bs-total-val">₹{totalAmount}</span>
                </div>
              ) : (
                <div className="bs-total-box" style={{ background: "#475569" }}>
                  <span className="bs-total-label">Inquiry Request</span>
                  <span style={{ fontSize: "14px", fontWeight: "600", color: "#ffffff" }}>Free Quote</span>
                </div>
              )}

              {/* Location mismatch warning banner */}
              {userLocation && !checkServiceCoverage(service, userLocation).covered && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '10px',
                    padding: '10px 12px',
                    marginBottom: '12px',
                    color: '#991b1b',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    lineHeight: 1.4
                  }}
                >
                  ⚠️ Not available in <strong>{checkServiceCoverage(service, userLocation).userLabel || 'your location'}</strong>.
                  {checkServiceCoverage(service, userLocation).availableLabel && (
                    <span> Available in: <strong>{checkServiceCoverage(service, userLocation).availableLabel}</strong>.</span>
                  )}
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="bs-cta-group">
                <button
                  className="bs-btn-book"
                  onClick={() => {
                    const user = JSON.parse(localStorage.getItem('currentUser') || 'null');
                    if (!user || !user._id) {
                      Swal.fire({
                        title: 'Login Required',
                        text: 'Please log in to book this service.',
                        icon: 'warning',
                        confirmButtonText: 'Go to Login'
                      }).then(() => navigate('/login'));
                      return;
                    }
                    const activeLoc = getSavedUserLocation();
                    if (!activeLoc) {
                      Swal.fire({
                        title: 'Location Required',
                        text: 'Please select your location first from the top bar before booking — services are confirmed area-wise.',
                        icon: 'warning',
                        confirmButtonText: 'OK'
                      });
                      return;
                    }
                    const locCoverage = checkServiceCoverage(service, activeLoc);
                    if (!locCoverage.covered) {
                      Swal.fire({
                        title: 'Not Available in Your Location',
                        text: `This service is not available in ${locCoverage.userLabel || 'your selected location'}. Available in: ${locCoverage.availableLabel || 'specified areas only'}. Please choose a matching location or browse services in your area.`,
                        icon: 'error',
                        confirmButtonText: 'OK'
                      });
                      return;
                    }
                    const coverageAreas = normalizeLocationPricing(service?.locationPricing);
                    if (coverageAreas.length > 0 && !selectedServiceArea) {
                      Swal.fire({
                        title: 'Service Area Required',
                        text: 'Please select your service area first — availability and pricing depend on your area.',
                        icon: 'warning',
                        confirmButtonText: 'OK'
                      });
                      return;
                    }
                    setShowBookingModal(true);
                  }}
                >
                  {bookingType === 'Inquari Booking' ? "Send Inquiry" : "Book Service Now"}
                </button>
                <button className="bs-btn-icon-action btn-whatsapp" onClick={handleWhatsApp} title="Chat on WhatsApp">
                  <FontAwesomeIcon icon={faWhatsapp} />
                </button>
                <button className="bs-btn-icon-action btn-phone" onClick={handleContact} title="Call Provider">
                  <FontAwesomeIcon icon={faPhone} />
                </button>
              </div>

              {/* Trust Badges */}
              <div className="bs-trust-strip">
                <div className="bs-trust-item"><span className="bs-trust-icon">✓</span> Secure Booking</div>
                <div className="bs-trust-item"><span className="bs-trust-icon">✓</span> Best Price Guarantee</div>
                <div className="bs-trust-item"><span className="bs-trust-icon">✓</span> Instant Confirmation</div>
                <div className="bs-trust-item"><span className="bs-trust-icon">✓</span> 24/7 Support</div>
              </div>
            </div>
          </div>
        </div>
      </div>

     
{/* ================= BOOKING MODAL ================= */}
{showBookingModal && !showBill && (
  <div
    className="bm-overlay"
    onClick={() => {
      setShowBookingModal(false);
      setShowBill(false);
    }}
  >
    <div
      className="bm-dialog"
      onClick={(e) => e.stopPropagation()}
    >
      {/* ================= MODAL HEADER ================= */}
      <div className="bm-header">
        <div className="bm-header-left">
          <div className="bm-header-icon">📝</div>

          <div>
            <h2 className="bm-header-title">
              {showBill ? "Confirm Your Booking" : "Booking Details"}
            </h2>

            <p className="bm-header-subtitle">
              {showBill
                ? "Please review and confirm your booking"
                : "Please fill in your details to continue"}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="bm-close-btn"
          onClick={() => {
            setShowBookingModal(false);
            setShowBill(false);
          }}
          aria-label="Close modal"
        >
          ✕
        </button>
      </div>

      {/* ================= BOOKING FORM ================= */}
      <form onSubmit={handleBooking}>

        {/* ================= MODAL BODY ================= */}
        <div className="bm-body">

          {/* ---------- CONTACT INFORMATION ---------- */}
          <section className="bm-section">

            <div className="bm-section-title">
              <span className="section-icon">👤</span>
              <span>Contact Information</span>
            </div>

            {/* Full Name */}
            <div className="bm-field-group">
              <label className="bm-field-label">
                Full Name <span className="req">*</span>
              </label>

              <div className="bm-input-wrapper">
  <span className="bm-input-icon">👤</span>
  <input
    type="text"
    className="bm-input"
    value={name}
    onChange={(e) => setName(e.target.value)}
    required
    placeholder="Enter your full name"
  />
</div></div>

            {/* Phone Number */}
            <div className="bm-field-group">
              <label className="bm-field-label">
                Phone Number <span className="req">*</span>
              </label>

              <div className="bm-input-wrapper">
                <span className="bm-input-icon">📞</span>

                <input
                  type="tel"
                  className="bm-input"
                  value={phone}
                  onChange={(e) =>
                    setPhone(e.target.value.replace(/[^\d+]/g, "").slice(0, 15))
                  }
                  minLength={10}
                  maxLength={15}
                  required
                  placeholder="Enter your phone number (e.g. 9876543210)"
                />
              </div>
            </div>

            {/* Description */}
            <div className="bm-field-group">
              <label className="bm-field-label">
                Description / Special Requests
                <span className="req">*</span>
              </label>

              <textarea
                className="bm-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                required
                placeholder="Any special requests or additional information..."
              />
            </div>

          </section>

          {/* ---------- LOCATION DETAILS ---------- */}
          {getLocationType() !== "No" && (
            <section className="bm-section">

              <div className="bm-section-title">
                <span className="section-icon">📍</span>
                <span>Location Details</span>
              </div>

              {/* Simple Location */}
              {getLocationType() === "Simple" && (
                <div className="bm-field-group">
                  <label className="bm-field-label">
                    Service Address <span className="req">*</span>
                  </label>

                  <div className="bm-input-wrapper">
                    <span className="bm-input-icon">🏠</span>

                    <input
                      type="text"
                      className="bm-input"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                      placeholder="Enter your service address"
                    />
                  </div>

                  <p className="bm-field-hint">
                    We will dispatch service professionals to this address.
                  </p>
                </div>
              )}

              {/* Rental / Multi-Location */}
              {getLocationType() === "Rental" && (
                <div className="bm-multi-location-card">
                  <div className="bm-route-header">
                    <div className="bm-route-header-title">
                      <span className="bm-route-badge-icon">🗺️</span>
                      <span>Trip Route</span>
                    </div>
                    <span className={`bm-trip-type-badge ${returnTrip ? "round-trip" : "one-way"}`}>
                      {returnTrip ? "🔄 Round Trip" : "➡️ One-Way Trip"}
                    </span>
                  </div>

                  {/* Timeline & Route Inputs */}
                  <div className="bm-route-timeline-container">
                    <div className="bm-route-track" aria-hidden="true">
                      <div className="bm-track-node pickup" title="Pickup Point">
                        <span className="bm-node-dot"></span>
                      </div>
                      <div className="bm-track-line"></div>
                      <div className="bm-track-node dropoff" title="Drop-off Point">
                        <span className="bm-node-dot"></span>
                      </div>
                      {returnTrip && (
                        <>
                          <div className="bm-track-line return-line"></div>
                          <div className="bm-track-node return" title="Return Point">
                            <span className="bm-node-dot"></span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="bm-route-inputs">
                      {/* Pickup Address */}
                      <div className="bm-route-field">
                        <div className="bm-route-field-header">
                          <label className="bm-route-field-label" htmlFor="bm-pickup-address">
                            Pickup Address <span className="req">*</span>
                          </label>
                          <span className="bm-route-step-tag pickup">Start</span>
                        </div>

                        <div className="bm-input-wrapper">
                          <span className="bm-input-icon">🚗</span>
                          <input
                            id="bm-pickup-address"
                            type="text"
                            className="bm-input bm-route-input"
                            value={pickupAddress}
                            onChange={(e) => setPickupAddress(e.target.value)}
                            required
                            placeholder="Enter pickup location"
                          />
                        </div>
                      </div>

                      {/* Drop-off Address */}
                      <div className="bm-route-field">
                        <div className="bm-route-field-header">
                          <label className="bm-route-field-label" htmlFor="bm-drop-address">
                            Drop-off Address <span className="req">*</span>
                          </label>
                          <span className="bm-route-step-tag dropoff">Destination</span>
                        </div>

                        <div className="bm-input-wrapper">
                          <span className="bm-input-icon">🏁</span>
                          <input
                            id="bm-drop-address"
                            type="text"
                            className="bm-input bm-route-input"
                            value={dropAddress}
                            onChange={(e) => setDropAddress(e.target.value)}
                            required
                            placeholder="Enter drop-off location"
                          />
                        </div>
                      </div>

                      {/* Return Route Leg (Visible when Return Trip is active) */}
                      {returnTrip && (
                        <div className="bm-route-field bm-route-return-field">
                          <div className="bm-route-field-header">
                            <label className="bm-route-field-label">
                              Return Destination
                            </label>
                            <span className="bm-route-step-tag return">Round Trip</span>
                          </div>
                          <div className="bm-return-destination-pill">
                            <span className="return-icon">🔄</span>
                            <span className="return-text">
                              Return back to: <strong>{pickupAddress ? pickupAddress : "Pickup Address"}</strong>
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Return Trip Option Selection */}
                  <div className="bm-return-option-container">
                    <div className="bm-return-option-header">
                      <div className="bm-return-label-wrap">
                        <span className="bm-return-label">Return Trip Option</span>
                        <span className="bm-return-sublabel">Do you require a return journey?</span>
                      </div>
                      <span className={`bm-return-status-chip ${returnTrip ? "round" : "oneway"}`}>
                        {returnTrip ? "Round Trip" : "One-Way"}
                      </span>
                    </div>

                    <div className="bm-return-choice-grid">
                      {/* Option 1: One-Way */}
                      <button
                        type="button"
                        className={`bm-return-choice-btn ${!returnTrip ? "selected" : ""}`}
                        onClick={() => setReturnTrip(false)}
                      >
                        <div className="bm-choice-radio-indicator">
                          {!returnTrip && <span className="bm-radio-inner-dot"></span>}
                        </div>
                        <div className="bm-choice-text">
                          <div className="bm-choice-main">
                            <span className="bm-choice-icon">➡️</span>
                            <span className="bm-choice-title">One-Way Trip</span>
                          </div>
                          <span className="bm-choice-desc">Direct drop-off only, no return</span>
                        </div>
                      </button>

                      {/* Option 2: Return Trip Required */}
                      <button
                        type="button"
                        className={`bm-return-choice-btn ${returnTrip ? "selected" : ""}`}
                        onClick={() => setReturnTrip(true)}
                      >
                        <div className="bm-choice-radio-indicator">
                          {returnTrip && <span className="bm-radio-inner-dot"></span>}
                        </div>
                        <div className="bm-choice-text">
                          <div className="bm-choice-main">
                            <span className="bm-choice-icon">🔄</span>
                            <span className="bm-choice-title">Return Trip Required</span>
                          </div>
                          <span className="bm-choice-desc">Round trip back to pickup location</span>
                        </div>
                      </button>
                    </div>

                    {/* Hidden input for form checkbox state accessibility */}
                    <input
                      type="checkbox"
                      checked={returnTrip}
                      onChange={(e) => setReturnTrip(e.target.checked)}
                      style={{ display: "none" }}
                      aria-hidden="true"
                    />

                    {returnTrip && (
                      <div className="bm-return-note">
                        <span className="bm-return-note-icon">ℹ️</span>
                        <span>
                          Vehicle will return back to <strong>{pickupAddress ? pickupAddress : "pickup location"}</strong> after drop-off. Return trip pricing (if applicable) will be confirmed directly with the provider and is not included in the base quote above.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </section>
          )}

          {/* ---------- BOOKING SUMMARY ---------- */}
          {!showBill && (
            <section className="bm-preview-box">

              <div className="bm-preview-header">
                <span>📋</span>
                <span>Booking Summary Preview</span>
              </div>

              <div className="bm-preview-grid">

                <div className="bm-preview-item">
                  <span className="lbl">Service:</span>
                  <span className="val">{service?.name}</span>
                </div>

                <div className="bm-preview-item">
                  <span className="lbl">Price:</span>
                  <span className="val">
                    ₹{effectiveRate} / {displayUnit}
                  </span>
                </div>

                {quantity > 1 && (
                  <div className="bm-preview-item">
                    <span className="lbl">Quantity:</span>
                    <span className="val">× {quantity}</span>
                  </div>
                )}

                {daysCount > 1 && (
                  <div className="bm-preview-item">
                    <span className="lbl">Duration:</span>
                    <span className="val">{daysCount} days</span>
                  </div>
                )}

              </div>
            </section>
          )}

        </div>

        {/* ================= MODAL FOOTER ================= */}
        <div className="bm-footer">

          <button
            type="button"
            className="bm-btn-cancel"
            onClick={() => {
              setShowBookingModal(false);
              setShowBill(false);
            }}
          >
            Cancel
          </button>

          <button
            type="submit"
            className="bm-btn-submit"
          >
            {showBill ? "Confirm Booking" : "Generate Bill →"}
          </button>

        </div>

      </form>
    </div>
  </div>
)}


      {/* Bill Summary Modal */}
      {showBill && (
        <div className="bill-overlay" onClick={() => setShowBill(false)}>
          <div className="bill-dialog" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="bill-header">
              <div className="bill-header-left">
                <div className="bill-header-icon">📋</div>
                <div>
                  <h3 className="bill-header-title">
                    {bookingType === 'Inquari Booking' ? 'Inquiry Summary' : 'Booking Summary'}
                  </h3>
                  <p className="bill-header-subtitle">
                    {bookingType === 'Inquari Booking' 
                      ? 'Please review your inquiry details' 
                      : 'Please review your booking details before confirming'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="bill-close-btn"
                onClick={() => setShowBill(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="bill-body">
              {/* Service Overview Card */}
              <div className="bill-service-card">
                <div className="bill-service-top">
                  <div>
                    <div className="bill-service-label">Service</div>
                    <h4 className="bill-service-name">{service.name}</h4>
                  </div>
                  {service.companyname && (
                    <span className="bill-company-chip">
                      🏢 {service.companyname}
                    </span>
                  )}
                </div>

                {selectedServiceArea && (
                  <div className="bill-location-tag">
                    <span>📍</span>
                    <span>Serving: <strong>{selectedServiceArea.locationName}</strong></span>
                  </div>
                )}
              </div>

              {/* Inquiry Alert Callout */}
              {bookingType === 'Inquari Booking' && (
                <div className="bill-inquiry-alert">
                  <span className="bill-inquiry-icon">📌</span>
                  <div>
                    <h5 className="bill-inquiry-title">Inquiry Required</h5>
                    <p className="bill-inquiry-desc">
                      This is an inquiry-based booking. Our team will contact you within 24 hours to confirm pricing and availability.
                    </p>
                  </div>
                </div>
              )}

              {/* Specifications Grid */}
              <div className="bill-specs-grid">
                {quantity > 1 && bookingType !== 'Inquari Booking' && (
                  <div className="bill-spec-card">
                    <div className="bill-spec-label">Quantity</div>
                    <div className="bill-spec-val">× {quantity}</div>
                  </div>
                )}

                <div className="bill-spec-card">
                  <div className="bill-spec-label">Unit</div>
                  <div className="bill-spec-val">{displayUnit}</div>
                </div>

                {daysCount > 1 && bookingType !== 'Inquari Booking' && (
                  <div className="bill-spec-card">
                    <div className="bill-spec-label">Duration</div>
                    <div className="bill-spec-val">{daysCount} days</div>
                  </div>
                )}

                {selectedDates.length > 0 && (
                  <div className="bill-spec-card">
                    <div className="bill-spec-label">
                      {selectedSlots.length > 0 ? 'Date' : 'Dates'}
                    </div>
                    <div className="bill-spec-val">
                      {selectedDates.length === 1 
                        ? new Date(selectedDates[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : `${selectedDates.length} days selected`
                      }
                    </div>
                  </div>
                )}

                {selectedSlots.length > 0 && (
                  <div className="bill-spec-card">
                    <div className="bill-spec-label">Time Slots</div>
                    <div className="bill-spec-val">
                      {selectedSlots.map(s => s.slot).join(', ')}
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Services Breakdown */}
              {bookingType !== 'Inquari Booking' && (
                <div className="bill-section">
                  <div className="bill-section-title">
                    <span>Optional Services</span>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Added items</span>
                  </div>

                  <div className="bill-addon-box">
                    {(() => {
                      const hasOptionalServices = (service.optionalInputs || []).some((input, index) => {
                        const count = optionalInputCounts[index] || 0;
                        return count > 0 || (!input.isCountable && addedOptionalInputs[index]);
                      });

                      if (!hasOptionalServices) {
                        return (
                          <p className="bill-addon-empty">
                            No optional services selected
                          </p>
                        );
                      }

                      return (
                        <div>
                          {(service.optionalInputs || []).map((input, index) => {
                            const count = optionalInputCounts[index] || 0;
                            if (count === 0 && (input.isCountable || !addedOptionalInputs[index])) return null;

                            const optUnitRate = effectiveOptionalUnitPrice(input, selectedServiceArea);

                            let itemTotal = 0;
                            let calculationBreakdown = '';
                            const inputUnit = input.unit || '';

                            const isOptMerged = input.isMerged || false;
                            const optMergedUnit = input.mergedUnit || 'per day';

                            if (input.isCountable && count > 0) {
                              if (isOptMerged) {
                                if (isHourUnit(optMergedUnit)) {
                                  const slotCount = selectedSlots.length || 1;
                                  itemTotal = count * optUnitRate * slotCount;
                                  calculationBreakdown = `${count} × ₹${optUnitRate} × ${slotCount} slot${slotCount > 1 ? 's' : ''}`;
                                } else {
                                  itemTotal = count * optUnitRate * daysCount;
                                  calculationBreakdown = `${count} × ₹${optUnitRate} × ${daysCount} day${daysCount > 1 ? 's' : ''}`;
                                }
                              } else if (isDayOrLongerUnit(inputUnit)) {
                                itemTotal = count * optUnitRate * daysCount;
                                calculationBreakdown = `${count} × ₹${optUnitRate} × ${daysCount} day${daysCount > 1 ? 's' : ''}`;
                              } else if (isHourUnit(inputUnit)) {
                                const slotCount = selectedSlots.length || 1;
                                itemTotal = count * optUnitRate * slotCount;
                                calculationBreakdown = `${count} × ₹${optUnitRate} × ${slotCount} slot${slotCount > 1 ? 's' : ''}`;
                              } else {
                                itemTotal = count * optUnitRate;
                                calculationBreakdown = `${count} × ₹${optUnitRate}`;
                              }
                            } else if (!input.isCountable && addedOptionalInputs[index]) {
                              if (isOptMerged) {
                                if (isHourUnit(optMergedUnit)) {
                                  const slotCount = selectedSlots.length || 1;
                                  itemTotal = optUnitRate * slotCount;
                                  calculationBreakdown = `₹${optUnitRate} × ${slotCount} slot${slotCount > 1 ? 's' : ''}`;
                                } else {
                                  itemTotal = optUnitRate * daysCount;
                                  calculationBreakdown = `₹${optUnitRate} × ${daysCount} day${daysCount > 1 ? 's' : ''}`;
                                }
                              } else if (isDayOrLongerUnit(inputUnit)) {
                                itemTotal = optUnitRate * daysCount;
                                calculationBreakdown = `₹${optUnitRate} × ${daysCount} day${daysCount > 1 ? 's' : ''}`;
                              } else if (isHourUnit(inputUnit)) {
                                const slotCount = selectedSlots.length || 1;
                                itemTotal = optUnitRate * slotCount;
                                calculationBreakdown = `₹${optUnitRate} × ${slotCount} slot${slotCount > 1 ? 's' : ''}`;
                              } else {
                                itemTotal = optUnitRate;
                                calculationBreakdown = `₹${optUnitRate}`;
                              }
                            } else {
                              return null;
                            }

                            return (
                              <div key={`optional-${index}`} className="bill-addon-item">
                                <div>
                                  <div className="bill-addon-name">{input.name}</div>
                                  <div className="bill-addon-calc">{calculationBreakdown}</div>
                                </div>
                                <span className="bill-addon-price">₹{itemTotal}</span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* Extra Inputs Breakdown */}
              {bookingType !== 'Inquari Booking' && (service.extraInputs || []).some((_, index) => addedExtraInputs[index]) && (
                <div className="bill-section">
                  <div className="bill-section-title">
                    <span>Additional Options</span>
                    <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 500 }}>Added options</span>
                  </div>
                  <div className="bill-addon-box">
                    {(service.extraInputs || []).map((input, index) => {
                      if (!addedExtraInputs[index]) return null;
                      const inputPrice = Number(input.price) || 0;
                      const inputUnit = input.unit || '';
                      let multiplier = 1;
                      let breakdown = `₹${inputPrice}`;
                      if (isDayOrLongerUnit(inputUnit)) {
                        multiplier = daysCount;
                        breakdown = `₹${inputPrice} × ${daysCount} day${daysCount > 1 ? 's' : ''}`;
                      } else if (isHourUnit(inputUnit)) {
                        multiplier = selectedSlots.length || 1;
                        breakdown = `₹${inputPrice} × ${multiplier} slot${multiplier > 1 ? 's' : ''}`;
                      }
                      const itemTotal = inputPrice * multiplier;
                      return (
                        <div key={`extra-${index}`} className="bill-addon-item">
                          <div>
                            <div className="bill-addon-name">{input.name}</div>
                            <div className="bill-addon-calc">{breakdown}</div>
                          </div>
                          <span className="bill-addon-price">₹{itemTotal}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pricing Breakdown Card */}
              {bookingType !== 'Inquari Booking' && (
                <div className="bill-pricing-card">
                  <div className="bill-pricing-line">
                    <span>Base Price</span>
                    <span style={{ fontWeight: 600 }}>₹{effectiveRate} / {displayUnit}</span>
                  </div>

                  {currentUnit?.isCountable !== false && quantity > 1 && (
                    <div className="bill-pricing-line sub">
                      <span>× {quantity} ({displayUnit.replace(/^per\s+/i, '') || 'quantity'})</span>
                      <span>₹{effectiveRate * quantity}</span>
                    </div>
                  )}

                  {isHourUnit(effectiveTimeType) && selectedSlots.length > 0 && (
                    <div className="bill-pricing-line sub">
                      <span>× {selectedSlots.length} hour{selectedSlots.length > 1 ? 's' : ''}</span>
                      <span>₹{effectiveRate * (currentUnit?.isCountable !== false ? quantity : 1) * selectedSlots.length}</span>
                    </div>
                  )}

                  {isDayOrLongerUnit(effectiveTimeType) && daysCount > 1 && (
                    <div className="bill-pricing-line sub">
                      <span>× {daysCount} days{currentUnit?.isCountable !== false && quantity > 1 ? ` (× ${quantity} qty)` : ''}</span>
                      <span>₹{effectiveRate * (currentUnit?.isCountable !== false ? quantity : 1) * daysCount}</span>
                    </div>
                  )}

                  <div className="bill-pricing-divider"></div>

                  <div className="bill-grand-total">
                    <span className="bill-total-label">Total Amount</span>
                    <span className="bill-total-val">₹{totalAmount}</span>
                  </div>

                  {/* Payment Options Selection */}
                  {bookingType !== 'Inquari Booking' && (
                    <div style={{ marginTop: '20px', padding: '16px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: '#1e293b', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        💳 Select Payment Option
                      </div>
                      <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 12px 0' }}>
                        Choose how you would like to pay for this booking:
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {((service?.allowedPaymentMethods && service.allowedPaymentMethods.length > 0) ? service.allowedPaymentMethods : ['CASH_AFTER_SERVICE', 'FULL_ONLINE', 'PARTIAL_30_70']).includes('CASH_AFTER_SERVICE') && (
                          <label style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            border: selectedPaymentMethod === 'CASH_AFTER_SERVICE' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            background: selectedPaymentMethod === 'CASH_AFTER_SERVICE' ? '#eff6ff' : '#ffffff',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <input
                                type="radio"
                                name="bookingPaymentMethod"
                                checked={selectedPaymentMethod === 'CASH_AFTER_SERVICE'}
                                onChange={() => setSelectedPaymentMethod('CASH_AFTER_SERVICE')}
                                style={{ accentColor: '#2563eb' }}
                              />
                              <div>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>
                                  Cash on Service (Pay Later)
                                </div>
                                <div style={{ fontSize: '11px', color: '#64748b' }}>
                                  Pay full ₹{totalAmount} in cash after the service is done
                                </div>
                              </div>
                            </div>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#16a34a' }}>Pay Now: ₹0</span>
                          </label>
                        )}

                        {((service?.allowedPaymentMethods && service.allowedPaymentMethods.length > 0) ? service.allowedPaymentMethods : ['CASH_AFTER_SERVICE', 'FULL_ONLINE', 'PARTIAL_30_70']).includes('FULL_ONLINE') && (
                          <label style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            border: selectedPaymentMethod === 'FULL_ONLINE' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            background: selectedPaymentMethod === 'FULL_ONLINE' ? '#eff6ff' : '#ffffff',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <input
                                type="radio"
                                name="bookingPaymentMethod"
                                checked={selectedPaymentMethod === 'FULL_ONLINE'}
                                onChange={() => setSelectedPaymentMethod('FULL_ONLINE')}
                                style={{ accentColor: '#2563eb' }}
                              />
                              <div>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>
                                  100% Online Payment
                                </div>
                                <div style={{ fontSize: '11px', color: '#64748b' }}>
                                  Instant checkout via UPI, Cards, NetBanking (Razorpay)
                                </div>
                              </div>
                            </div>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb' }}>Pay Now: ₹{totalAmount}</span>
                          </label>
                        )}

                        {((service?.allowedPaymentMethods && service.allowedPaymentMethods.length > 0) ? service.allowedPaymentMethods : ['CASH_AFTER_SERVICE', 'FULL_ONLINE', 'PARTIAL_30_70']).includes('PARTIAL_30_70') && (
                          <label style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '12px 14px',
                            borderRadius: '8px',
                            border: selectedPaymentMethod === 'PARTIAL_30_70' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                            background: selectedPaymentMethod === 'PARTIAL_30_70' ? '#eff6ff' : '#ffffff',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <input
                                type="radio"
                                name="bookingPaymentMethod"
                                checked={selectedPaymentMethod === 'PARTIAL_30_70'}
                                onChange={() => setSelectedPaymentMethod('PARTIAL_30_70')}
                                style={{ accentColor: '#2563eb' }}
                              />
                              <div>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>
                                  30% Advance Online + 70% Cash
                                </div>
                                <div style={{ fontSize: '11px', color: '#64748b' }}>
                                  Pay ₹{Math.round(totalAmount * 0.30)} deposit now, remaining ₹{totalAmount - Math.round(totalAmount * 0.30)} in cash later
                                </div>
                              </div>
                            </div>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#d97706' }}>Pay Now: ₹{Math.round(totalAmount * 0.30)}</span>
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Inquiry Note Card */}
              {bookingType === 'Inquari Booking' && (
                <div className="bill-inquiry-note-card">
                  <div className="bill-inquiry-note-icon">📞</div>
                  <p className="bill-inquiry-note-text">
                    Our team will contact you shortly to confirm pricing and availability
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="bill-footer">
              <button
                type="button"
                className="bill-btn-back"
                onClick={() => setShowBill(false)}
              >
                Back to Edit
              </button>

              <button
                type="button"
                disabled={isProcessingPayment}
                className={`bill-btn-confirm ${bookingType === 'Inquari Booking' ? 'inquiry' : ''}`}
                onClick={handleBooking}
                style={{ opacity: isProcessingPayment ? 0.7 : 1, cursor: isProcessingPayment ? 'not-allowed' : 'pointer' }}
              >
                {isProcessingPayment ? "Opening Razorpay..." : (
                  bookingType === 'Inquari Booking'
                    ? "Submit Inquiry"
                    : selectedPaymentMethod === 'FULL_ONLINE'
                      ? `Pay ₹${totalAmount} Online`
                      : selectedPaymentMethod === 'PARTIAL_30_70'
                        ? `Pay ₹${Math.round(totalAmount * 0.30)} (30% Deposit)`
                        : `Confirm Booking (Pay ₹${totalAmount} Cash)`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calendar Modal */}
      <Modal
        open={isCalendarOpen}
        onCancel={() => setIsCalendarOpen(false)}
        footer={null}
        width={800}
        title="Select Date(s)"
      >
        <Calendar
          onChange={handleDateSelect}
          minDate={new Date()}
          value={selectedDates.length > 1 ? null : (selectedDates[0] ? new Date(selectedDates[0]) : null)}
          selectRange={false}
          formatMonthYear={(locale, date) => moment(date).format('MMMM YYYY')}
          formatMonth={(locale, date) => moment(date).format('MMMM')}
          formatYear={(locale, date) => moment(date).format('YYYY')}
          nextLabel={<span style={{ fontSize: '20px', color: '#1890ff' }}>›</span>}
          next2Label={null}
          prevLabel={<span style={{ fontSize: '20px', color: '#1890ff' }}>‹</span>}
          prev2Label={null}
          navigationLabel={({ date, label, locale, view }) => (
            <div style={{
              fontSize: '16px',
              fontWeight: '600',
              color: '#1f2d3d',
              padding: '0 10px'
            }}>
              {moment(date).format('MMMM YYYY')}
            </div>
          )}
          tileClassName={({ date }) => {
            const dateStr = moment(date).format('YYYY-MM-DD');
            const unavailableDate = service?.unavailableDates?.find(d => moment(d.date).format('YYYY-MM-DD') === dateStr);
            if (unavailableDate?.fullDay) return 'unavailable-date';
            if (selectedDates.includes(dateStr)) return 'selected-date';
            return '';
          }}
          tileDisabled={({ date }) => {
            const dateStr = moment(date).format('YYYY-MM-DD');
            const unavailableDate = service?.unavailableDates?.find(d => moment(d.date).format('YYYY-MM-DD') === dateStr && d.fullDay);
            return unavailableDate?.fullDay || false;
          }}
        />

        <div style={{ marginTop: '20px', textAlign: 'center' }}>
          <button
            onClick={() => {
              setSelectedDates([]);
              setFromDate('');
              setToDate('');
              setSelectedSlots([]);
            }}
            style={{
              padding: '8px 16px',
              background: '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            Clear Selection
          </button>
        </div>
      </Modal>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(30px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .react-calendar__navigation {
          background: #f8f9fa;
          border-radius: 8px;
          margin-bottom: 15px;
        }
        .react-calendar__navigation button {
          color: #1890ff;
          font-weight: 500;
          font-size: 14px;
        }
        .react-calendar__navigation button:enabled:hover,
        .react-calendar__navigation button:enabled:focus {
          background-color: #e6f7ff;
          border-radius: 6px;
        }
        .react-calendar__navigation__label {
          font-size: 16px !important;
          font-weight: 600 !important;
          color: #1f2d3d !important;
          text-transform: capitalize;
        }
        .react-calendar__month-view__weekdays {
          background: #f0f2f5;
          padding: 8px 0;
          border-radius: 6px;
          margin-bottom: 5px;
        }
        .react-calendar__month-view__weekdays abbr {
          text-decoration: none;
          font-weight: 600;
          color: #4a5568;
        }
        .react-calendar__tile {
          padding: 12px 8px;
          border-radius: 6px;
          transition: all 0.2s ease;
        }
        .react-calendar__tile:enabled:hover {
          background-color: #e6f7ff;
          transform: scale(0.98);
        }
        .selected-date {
          background: linear-gradient(135deg, #1890ff 0%, #096dd9 100%) !important;
          color: white !important;
          font-weight: 600;
          border-radius: 8px;
          box-shadow: 0 2px 8px rgba(24, 144, 255, 0.3);
        }
        .selected-date:hover {
          background: linear-gradient(135deg, #40a9ff 0%, #1890ff 100%) !important;
          transform: scale(0.98);
        }
        .unavailable-date {
          background-color: #f5f5f5 !important;
          color: #d9d9d9 !important;
          text-decoration: line-through;
          cursor: not-allowed;
          opacity: 0.6;
        }
        .unavailable-date:hover {
          background-color: #f5f5f5 !important;
          transform: none;
        }
        .react-calendar__tile--now {
          background: #fff7e6;
          border: 1px solid #ffc53d;
          font-weight: 600;
        }
        .react-calendar__tile--now:enabled:hover,
        .react-calendar__tile--now:enabled:focus {
          background: #fff1b8;
        }
        .react-calendar__tile--active {
          background: #1890ff;
          color: white;
        }
        .react-calendar__navigation__arrow {
          font-size: 20px;
          font-weight: bold;
        }
      `}</style>
    </div>
  );
}

export default Bookingscreen;