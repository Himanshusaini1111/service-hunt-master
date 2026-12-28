import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import Loader from "../components/Loader";
import Service from "../components/Service";
import Navbar from "../components/Navbar";
import { useNavigate, useLocation } from "react-router-dom";
import { Switch, Button, DatePicker, InputNumber, Modal, Select } from "antd";
import Swal from 'sweetalert2';
import moment from "moment";
import "./Homescreen.css";

// Crisp vector icons
import {
    FaFilter,
    FaMapMarkerAlt,
    FaSearch,
    FaTimes,
    FaUndo,
    FaLayerGroup
} from "react-icons/fa";

function Homescreen() {
    const [services, setServices] = useState([]);
    const [allServices, setAllServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchKey, setSearchKey] = useState("");
    const [location, setLocation] = useState("");
    const [selectedLocationObject, setSelectedLocationObject] = useState(null);
    const [category, setCategory] = useState("all");
    const [subCategory, setSubCategory] = useState("");
    const [availability, setAvailability] = useState(true);
    const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
    const DEFAULT_MAX_PRICE = 1000000;
    const [selectedDates, setSelectedDates] = useState([]);
    const [priceRange, setPriceRange] = useState([0, DEFAULT_MAX_PRICE]);
    const [sortOrder, setSortOrder] = useState("default");

    const navigate = useNavigate();
    const locationState = useLocation();
    const { RangePicker } = DatePicker;

    // Normalize category/subcategory strings (case-insensitive, '&' == 'and', collapsed spaces)
    const normalizeLabel = useCallback((val) => {
        return String(val || "")
            .toLowerCase()
            .replace(/&/g, " and ")
            .replace(/[^a-z0-9\s]/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }, []);

    const matchesLabel = useCallback((serviceValue, targetValue) => {
        const a = normalizeLabel(serviceValue);
        const b = normalizeLabel(targetValue);
        if (!a || !b) return false;
        if (a === b) return true;
        if (a.includes(b) || b.includes(a)) return true;
        return false;
    }, [normalizeLabel]);

    // Check if service is available at location using locationPricing and city/area tokens
    const isServiceInLocation = useCallback((service, userLocation) => {
        if (!userLocation) return true;

        const tokenSet = new Set();
        const addTokens = (raw) => {
            if (!raw || typeof raw !== 'string') return;
            raw.split(',').forEach(part => {
                const clean = part.toLowerCase().trim();
                if (
                    clean.length >= 3 &&
                    clean !== 'india' &&
                    !/^\d{5,6}$/.test(clean)
                ) {
                    tokenSet.add(clean);
                }
            });
        };

        if (typeof userLocation === 'string') {
            addTokens(userLocation);
        } else {
            addTokens(userLocation.display_name);
            addTokens(userLocation.city);
            if (userLocation.address && typeof userLocation.address === 'object') {
                ['city', 'town', 'village', 'suburb', 'county', 'state_district', 'municipality'].forEach(k => {
                    addTokens(userLocation.address[k]);
                });
            }
        }

        const userTokens = Array.from(tokenSet);
        if (userTokens.length === 0) return true;

        const matchesAnyToken = (haystack) => {
            const text = String(haystack || '').toLowerCase();
            if (!text) return false;
            return userTokens.some(tok => text.includes(tok) || (text.length >= 3 && tok.includes(text)));
        };

        if (!service.locationPricing || service.locationPricing.length === 0) {
            const addressMatch = matchesAnyToken(service.address);
            const locArrayMatch = Array.isArray(service.locations) && service.locations.some(loc =>
                loc && !['simple', 'rental', 'no'].includes(String(loc).toLowerCase()) &&
                matchesAnyToken(loc)
            );
            return addressMatch || locArrayMatch || !service.address;
        }

        return service.locationPricing.some(locationPrice =>
            matchesAnyToken(locationPrice.locationName) ||
            matchesAnyToken(locationPrice.locationAddress)
        );
    }, []);

    // Load location from localStorage or navigation state
    useEffect(() => {
        const loadLocation = () => {
            if (locationState.state?.location) {
                const passedLocation = locationState.state.location;
                setSelectedLocationObject(passedLocation);

                let locationValue = '';
                if (typeof passedLocation === 'string') {
                    locationValue = passedLocation;
                } else if (passedLocation.display_name) {
                    locationValue = passedLocation.display_name;
                } else if (passedLocation.city) {
                    locationValue = passedLocation.city;
                }
                setLocation(locationValue);
                return;
            }

            const savedLocation = localStorage.getItem("selectedLocation");
            if (savedLocation) {
                try {
                    const parsedLocation = JSON.parse(savedLocation);
                    setSelectedLocationObject(parsedLocation);

                    let locationValue = '';
                    if (typeof parsedLocation === 'string') {
                        locationValue = parsedLocation;
                    } else if (parsedLocation.display_name) {
                        locationValue = parsedLocation.display_name;
                    } else if (parsedLocation.city) {
                        locationValue = parsedLocation.city;
                    }
                    setLocation(locationValue);
                } catch (error) {
                    console.error("Error parsing saved location:", error);
                }
            }
        };

        loadLocation();
    }, [locationState.state]);

    // Handle category/subcategory from navigation
    useEffect(() => {
        if (locationState.state) {
            if (locationState.state.subCategory) {
                setSubCategory(locationState.state.subCategory);
                setCategory("all");
            } else if (locationState.state.category) {
                setCategory(locationState.state.category);
                setSubCategory("");
            }
        }
    }, [locationState.state]);

    // Fetch all services
    useEffect(() => {
        const fetchServices = async () => {
            try {
                setLoading(true);
                const { data } = await axios.get("/api/service/getallservices");
                setAllServices(data);
                setLoading(false);
            } catch (error) {
                console.error("Error fetching services:", error);
                setLoading(false);
            }
        };
        fetchServices();
    }, []);

    // Check if service is available today
    const isServiceAvailableToday = useCallback((service) => {
        // If live availability is disabled by admin/vendor, service is NOT available today
        if (service.isLiveAvailable === false) return false;

        const today = moment().format("YYYY-MM-DD");
        if (!service.unavailableDates || service.unavailableDates.length === 0) return true;

        const todayUnavailable = service.unavailableDates.find(d => moment(d.date).format("YYYY-MM-DD") === today);
        if (!todayUnavailable) return true;
        if (todayUnavailable.fullDay) return false;
        return true;
    }, []);

    // Filter services based on all criteria
    useEffect(() => {
        if (allServices.length === 0) return;

        let filtered = [...allServices];

        // Show only visible services
        filtered = filtered.filter(service => service.isVisible !== false);

        // Apply location filter using locationPricing & city/area tokens
        if (selectedLocationObject || (location && location !== "")) {
            filtered = filtered.filter(service => isServiceInLocation(service, selectedLocationObject || location));
        }

        // Apply availability filter
        if (availability) {
            filtered = filtered.filter(service => isServiceAvailableToday(service));
        }

        // Apply selected date range filter
        if (Array.isArray(selectedDates) && selectedDates.length === 2 && selectedDates[0] && selectedDates[1]) {
            const rangeStart = moment(selectedDates[0].toDate ? selectedDates[0].toDate() : selectedDates[0]).startOf('day');
            const rangeEnd = moment(selectedDates[1].toDate ? selectedDates[1].toDate() : selectedDates[1]).startOf('day');
            filtered = filtered.filter(service => {
                if (!Array.isArray(service.unavailableDates) || service.unavailableDates.length === 0) return true;
                return !service.unavailableDates.some(d => {
                    if (!d.fullDay) return false;
                    const uDate = moment(d.date).startOf('day');
                    return uDate.isValid() && uDate.isBetween(rangeStart, rangeEnd, 'day', '[]');
                });
            });
        }

        // Apply category filter (case-insensitive & '&' == 'and')
        if (category && category !== "all") {
            filtered = filtered.filter(s => matchesLabel(s.category, category));
        }

        // Apply subcategory filter (matches subCategory, category, or service name cleanly)
        if (subCategory) {
            filtered = filtered.filter(s =>
                matchesLabel(s.subCategory, subCategory) ||
                matchesLabel(s.category, subCategory) ||
                matchesLabel(s.name, subCategory)
            );
        }

        // Apply search filter
        if (searchKey) {
            filtered = filtered.filter(s =>
                s.name.toLowerCase().includes(searchKey.toLowerCase())
            );
        }

        // Apply price range filter
        filtered = filtered.filter(
            s => (Number(s.rentperday) || 0) >= priceRange[0] && (Number(s.rentperday) || 0) <= priceRange[1]
        );

        // Apply sorting
        if (sortOrder === "priceAsc") {
            filtered.sort((a, b) => a.rentperday - b.rentperday);
        } else if (sortOrder === "priceDesc") {
            filtered.sort((a, b) => b.rentperday - a.rentperday);
        }

        setServices(filtered);
    }, [allServices, location, selectedLocationObject, category, subCategory, searchKey, availability, selectedDates, priceRange, sortOrder, isServiceInLocation, isServiceAvailableToday, matchesLabel]);

    // Dynamic list of categories for the top pill strip
    const availableCategories = useMemo(() => {
        const set = new Set();
        allServices.forEach(s => {
            if (s.isVisible !== false && s.category) set.add(s.category);
        });
        return ["all", ...Array.from(set)];
    }, [allServices]);

    const handleServiceClick = (id) => navigate(`/book/${id}`);

    const applyFilters = () => setIsFilterModalVisible(false);

    const resetFilters = () => {
        setSelectedDates([]);
        setPriceRange([0, DEFAULT_MAX_PRICE]);
        setSortOrder("default");
        setSearchKey("");
        setSubCategory("");
        setCategory("all");
        setAvailability(false);
    };

    const clearLocationFilter = () => {
        setLocation("");
        setSelectedLocationObject(null);
        localStorage.removeItem("selectedLocation");
        Swal.fire("Info", "Location filter cleared. Showing all services.", "info");
    };

    const handleLocationSelect = (loc) => {
        setSelectedLocationObject(loc);
        if (loc) {
            const locVal = typeof loc === 'string' ? loc : (loc.display_name || loc.city || '');
            setLocation(locVal);
        } else {
            setLocation("");
        }
    };

    if (loading) {
        return (
            <div className="hs-page">
                <Navbar
                    onLocationSelect={handleLocationSelect}
                    selectedLocation={selectedLocationObject}
                    searchService={(key) => setSearchKey(key)}
                />
                <div style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    height: '80vh',
                    flexDirection: 'column'
                }}>
                    <Loader />
                </div>
            </div>
        );
    }

    const currentCityName = location ? location.split(',')[0].trim() : null;

    return (
        <div className="hs-page">
            <Navbar
                onLocationSelect={handleLocationSelect}
                selectedLocation={selectedLocationObject}
                searchService={(key) => setSearchKey(key)}
            />

            {/* Hero Header Strip */}
            <div className="hs-header-strip">
                <div className="hs-header-inner">
                    <div className="hs-header-text">
                        <h1>
                            {category !== "all" ? category : (currentCityName ? `Services in ${currentCityName}` : "Explore Local Services")}
                            {subCategory && ` — ${subCategory}`}
                        </h1>
                        <p>
                            Connect with verified local professionals and book with instant confirmation
                        </p>
                    </div>

                    {currentCityName && (
                        <div className="hs-header-location-pill">
                            <FaMapMarkerAlt style={{ color: "#a5b4fc" }} />
                            <span>{currentCityName}</span>
                            <button
                                type="button"
                                className="clear-btn"
                                onClick={clearLocationFilter}
                                title="Clear location filter"
                                aria-label="Clear location filter"
                            >
                                <FaTimes />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Horizontal Category Nav Strip */}
            <div className="hs-cat-nav-wrapper">
                <div className="hs-cat-nav-container">
                    <button
                        type="button"
                        className={`hs-cat-pill ${category === "all" && !subCategory ? "active" : ""}`}
                        onClick={() => {
                            setCategory("all");
                            setSubCategory("");
                        }}
                    >
                        <FaLayerGroup style={{ fontSize: "0.75rem" }} />
                        <span>All Categories</span>
                    </button>

                    {availableCategories.filter(c => c !== "all").map((catName) => (
                        <button
                            key={catName}
                            type="button"
                            className={`hs-cat-pill ${category === catName ? "active" : ""}`}
                            onClick={() => {
                                setCategory(catName);
                                setSubCategory("");
                            }}
                        >
                            <span>{catName}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Main Marketplace Two-Column Layout */}
            <div className="hs-main-layout">
                {/* Desktop Filter Sidebar */}
                <aside className="hs-sidebar">
                    <div className="hs-sidebar-title">
                        <span>Filters</span>
                        <button
                            type="button"
                            className="hs-sidebar-reset-link"
                            onClick={resetFilters}
                        >
                            Reset all
                        </button>
                    </div>

                    {/* Search inside results */}
                    <div className="hs-filter-group">
                        <label className="hs-filter-label">Search</label>
                        <div className="hs-search-box">
                            <FaSearch className="hs-search-icon" />
                            <input
                                type="text"
                                className="hs-search-input"
                                placeholder="Service name..."
                                value={searchKey}
                                onChange={(e) => setSearchKey(e.target.value)}
                            />
                            {searchKey && (
                                <button
                                    type="button"
                                    className="hs-search-clear"
                                    onClick={() => setSearchKey("")}
                                    aria-label="Clear search"
                                >
                                    <FaTimes />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Availability toggle */}
                    <div className="hs-filter-group">
                        <div className="hs-sidebar-switch-row">
                            <span className="hs-sidebar-switch-label">Available Today</span>
                            <Switch
                                checked={availability}
                                onChange={(checked) => setAvailability(checked)}
                                size="small"
                            />
                        </div>
                    </div>

                    {/* Price Range */}
                    <div className="hs-filter-group">
                        <label className="hs-filter-label">Price Range (₹)</label>
                        <div className="hs-price-inputs-row">
                            <InputNumber
                                min={0}
                                value={priceRange[0]}
                                onChange={(v) => setPriceRange([v || 0, priceRange[1]])}
                                placeholder="Min"
                                style={{ width: "50%", borderRadius: "10px" }}
                            />
                            <InputNumber
                                min={priceRange[0]}
                                value={priceRange[1]}
                                onChange={(v) => setPriceRange([priceRange[0], v != null ? v : DEFAULT_MAX_PRICE])}
                                placeholder="Max"
                                style={{ width: "50%", borderRadius: "10px" }}
                            />
                        </div>
                    </div>

                    {/* Sort Order */}
                    <div className="hs-filter-group" style={{ marginBottom: 0 }}>
                        <label className="hs-filter-label">Sort By</label>
                        <Select
                            value={sortOrder}
                            onChange={(v) => setSortOrder(v)}
                            style={{ width: "100%" }}
                        >
                            <Select.Option value="default">Recommended</Select.Option>
                            <Select.Option value="priceAsc">Price: Low to High</Select.Option>
                            <Select.Option value="priceDesc">Price: High to Low</Select.Option>
                        </Select>
                    </div>
                </aside>

                {/* Right Content Area */}
                <main className="hs-content-area">
                    {/* Compact Single-Row Filter Toolbar (Mobile) + Active Chips */}
                    <div className="hs-toolbar-row">
                        <div className="hs-active-filter-chips">
                            {location && (
                                <span className="hs-chip hs-chip-location">
                                    <FaMapMarkerAlt className="hs-chip-icon" />
                                    <span>{location.split(',')[0]}</span>
                                    <FaTimes className="hs-chip-clear" onClick={clearLocationFilter} />
                                </span>
                            )}
                            {availability && (
                                <span className="hs-chip hs-chip-live">
                                    <span className="hs-chip-dot" />
                                    <span>Available Today</span>
                                    <FaTimes className="hs-chip-clear" onClick={() => setAvailability(false)} />
                                </span>
                            )}
                            {category !== "all" && (
                                <span className="hs-chip">
                                    <span>{category}</span>
                                    <FaTimes className="hs-chip-clear" onClick={() => setCategory("all")} />
                                </span>
                            )}
                            {subCategory && (
                                <span className="hs-chip">
                                    <span>{subCategory}</span>
                                    <FaTimes className="hs-chip-clear" onClick={() => setSubCategory("")} />
                                </span>
                            )}
                            {searchKey && (
                                <span className="hs-chip">
                                    <FaSearch className="hs-chip-icon" />
                                    <span>{searchKey}</span>
                                    <FaTimes className="hs-chip-clear" onClick={() => setSearchKey("")} />
                                </span>
                            )}
                            {(priceRange[0] > 0 || priceRange[1] < DEFAULT_MAX_PRICE) && (
                                <span className="hs-chip">
                                    <span>₹{priceRange[0]} - ₹{priceRange[1]}</span>
                                    <FaTimes className="hs-chip-clear" onClick={() => setPriceRange([0, DEFAULT_MAX_PRICE])} />
                                </span>
                            )}
                        </div>

                        <button
                            type="button"
                            className="hs-mobile-filter-trigger"
                            onClick={() => setIsFilterModalVisible(true)}
                            aria-label="Filters & Sort"
                        >
                            <FaFilter style={{ fontSize: "0.75rem", color: "#4f46e5" }} />
                            <span>Filters</span>
                        </button>
                    </div>

                    {/* Service Cards Stream */}
                    {services.length === 0 ? (
                        <div className="hs-empty-box">
                            <div className="hs-empty-icon-wrap">
                                <FaSearch />
                            </div>
                            <h3>No Matching Services</h3>
                            <p>
                                {location ?
                                    `We couldn't find any services matching your criteria in ${location.split(',')[0]}. ${availability ? "Try turning off 'Available Today' or adjusting your filters." : "Try adjusting your filters or search terms."}` :
                                    (availability ?
                                        "No services are currently marked Available Today. Tap 'Reset All Filters' or remove the 'Available Today' filter to view all services." :
                                        "No services match your active filters. Try clearing your search keyword or resetting filters.")}
                            </p>
                            <div className="hs-empty-btn-group">
                                <button
                                    type="button"
                                    className="hs-reset-btn"
                                    onClick={resetFilters}
                                >
                                    <FaUndo style={{ fontSize: "0.75rem", marginRight: "6px" }} />
                                    <span>Reset All Filters</span>
                                </button>
                                {location && (
                                    <button
                                        type="button"
                                        className="hs-clear-loc-btn"
                                        onClick={clearLocationFilter}
                                    >
                                        <span>Clear Location</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="hs-services-stream">
                            {services.map((s) => (
                                <div key={s._id}>
                                    <Service
                                        service={s}
                                        onClick={() => handleServiceClick(s._id)}
                                        bookingArea={selectedLocationObject}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                </main>
            </div>

            {/* Mobile Filter Modal */}
            <Modal
                title="Filter Services"
                open={isFilterModalVisible}
                onOk={applyFilters}
                onCancel={() => setIsFilterModalVisible(false)}
                footer={[
                    <Button key="reset" onClick={resetFilters}>Reset</Button>,
                    <Button key="apply" type="primary" onClick={applyFilters}>Apply</Button>,
                ]}
            >
                <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginTop: "16px" }}>
                    <div>
                        <label style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Select Date Range:</label>
                        <RangePicker
                            value={selectedDates}
                            onChange={(d) => setSelectedDates(d)}
                            style={{ width: "100%" }}
                        />
                    </div>
                    <div>
                        <label style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Availability:</label>
                        <Switch
                            checked={availability}
                            onChange={(checked) => setAvailability(checked)}
                            checkedChildren="Available Today"
                            unCheckedChildren="All Services"
                        />
                    </div>
                    <div>
                        <label style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Price Range (₹):</label>
                        <div style={{ display: "flex", gap: "10px" }}>
                            <InputNumber
                                min={0}
                                value={priceRange[0]}
                                onChange={(v) => setPriceRange([v || 0, priceRange[1]])}
                                placeholder="Min"
                                style={{ width: "50%" }}
                            />
                            <InputNumber
                                min={priceRange[0]}
                                value={priceRange[1]}
                                onChange={(v) => setPriceRange([priceRange[0], v != null ? v : DEFAULT_MAX_PRICE])}
                                placeholder="Max"
                                style={{ width: "50%" }}
                            />
                        </div>
                    </div>
                    <div>
                        <label style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Sort By:</label>
                        <Select
                            value={sortOrder}
                            onChange={(v) => setSortOrder(v)}
                            style={{ width: "100%" }}
                        >
                            <Select.Option value="default">Recommended</Select.Option>
                            <Select.Option value="priceAsc">Price: Low to High</Select.Option>
                            <Select.Option value="priceDesc">Price: High to Low</Select.Option>
                        </Select>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

export default Homescreen;
