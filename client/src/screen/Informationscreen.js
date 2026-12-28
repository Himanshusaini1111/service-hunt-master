import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import Swal from 'sweetalert2';
import { appAlert } from '../utils/appAlert';

const InformationScreen = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const service = location.state?.service ?? {}; // Fallback to empty object if service is undefined
    const fromdate = location.state?.fromdate ?? '';
    const todate = location.state?.todate ?? '';
    const totalDays = location.state?.totalDays ?? 0;
    const includePaymentStep = location.state?.includePaymentStep ?? true; // Default to true
    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState({
        name: '',
        phone: '',
        address: '',
        fromdate: fromdate || '',
        todate: todate || '',
        time: '',
        description: '',
        paymentMethod: '',
        optionalInputs: [],
    });
    const [loading, setLoading] = useState(false);

    const handleNext = () => {
        if (includePaymentStep && step === 5) {
            handleBooking(false);
            return;
        }
        if (!includePaymentStep && step === 4) {
            handleBooking(true);
            return;
        }
        setStep((prev) => prev + 1);
    };

    const handlePrev = () => {
        setStep((prev) => prev - 1);
    };

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleBooking = async (isInquiry = false) => {
        const currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
        if (!currentUser?._id) {
            appAlert.error('Please log in to continue.');
            navigate('/login');
            return;
        }

        const serviceId = service?._id || service?.serviceid;
        const serviceName = service?.name || '';
        if (!serviceId || !serviceName) {
            Swal.fire('Error', 'Service details are missing. Please select a service again.', 'error');
            navigate('/home');
            return;
        }

        if (!formData.name.trim() || !formData.phone.trim() || !formData.description.trim()) {
            Swal.fire('Error', 'Please fill in your name, phone number, and description.', 'error');
            return;
        }

        const effectiveFrom = formData.fromdate || fromdate || new Date().toISOString().slice(0, 10);
        const effectiveTo = formData.todate || todate || effectiveFrom;
        const start = new Date(effectiveFrom);
        const end = new Date(effectiveTo);
        const diffDays = !isNaN(start) && !isNaN(end) && end >= start
            ? Math.floor((end - start) / (1000 * 60 * 60 * 24)) + 1
            : (Number(totalDays) || 1);
        const calculatedTotal = isInquiry ? 0 : (Number(service.rentperday) || 0) * diffDays;

        const bookingDetails = {
            serviceid: serviceId,
            userid: currentUser._id,
            service: serviceName,
            totalAmount: calculatedTotal,
            rentperday: Number(service.rentperday) || 0,
            name: formData.name.trim(),
            phone: formData.phone.trim(),
            address: formData.address.trim(),
            locationType: formData.address.trim() ? 'Simple' : 'No',
            fromDate: effectiveFrom,
            toDate: effectiveTo,
            selectedDates: [effectiveFrom],
            daysCount: diffDays,
            time: formData.time || 'N/A',
            description: formData.description.trim(),
            bookingType: isInquiry ? 'Inquari Booking' : (service.bookingType || 'Automatic Booking'),
            optionalInputs: Array.isArray(formData.optionalInputs) ? formData.optionalInputs : [],
        };

        try {
            setLoading(true);
            await axios.post('/api/bookings/bookservice', bookingDetails);
            Swal.fire(
                'Congrats',
                isInquiry ? 'Your inquiry has been submitted successfully' : 'Your service has been booked successfully',
                'success'
            ).then(() => {
                navigate('/myorders');
            });
        } catch (error) {
            console.log(error.response?.data);
            Swal.fire('Oops', error.response?.data?.message || 'Something went wrong, please try later', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="InformationScreen">
            <h2>InformationScreen</h2>
            {loading && <p>Loading...</p>} {/* Display loading message */}
            {step === 1 && (
                <div className="step">
                    <h3>Step 1: Enter Name and Phone Number</h3>
                    <input
                        type="text"
                        name="name"
                        placeholder="Enter your name"
                        value={formData.name}
                        onChange={handleChange}
                    />
                    <input
                        type="text"
                        name="phone"
                        placeholder="Enter your phone number"
                        value={formData.phone}
                        onChange={handleChange}
                    />
                    <button onClick={handleNext}>Next</button>
                </div>
            )}
            {step === 2 && (
                <div className="step">
                    <h3>Step 2: Enter Address</h3>
                    <textarea
                        name="address"
                        placeholder="Enter your address"
                        value={formData.address}
                        onChange={handleChange}
                    />
                    <button onClick={handlePrev}>Back</button>
                    <button onClick={handleNext}>Next</button>
                </div>
            )}
            {step === 3 && (
                <div className="step">
                    <h3>Step 3: Select Dates and Time</h3>
                    <label>
                        From Date:
                        <input
                            type="date"
                            name="fromdate"
                            value={formData.fromdate}
                            onChange={handleChange}
                        />
                    </label>
                    <label>
                        To Date:
                        <input
                            type="date"
                            name="todate"
                            value={formData.todate}
                            onChange={handleChange}
                        />
                    </label>
                    <label>
                        Time:
                        <input
                            type="time"
                            name="time"
                            value={formData.time}
                            onChange={handleChange}
                        />
                    </label>
                    <button onClick={handlePrev}>Back</button>
                    <button onClick={handleNext}>Next</button>
                </div>
            )}

            {step === 4 && (
                <div className="step">
                    <h3>Step 4: Add a Description</h3>
                    <textarea
                        name="description"
                        placeholder="Enter additional details"
                        value={formData.description}
                        onChange={handleChange}
                    />
                    <button onClick={handlePrev}>Back</button>
                    {!includePaymentStep ? (
                        <button onClick={() => handleBooking(true)} disabled={loading}>Send Inquiry</button>
                    ) : (
                        <button onClick={handleNext}>Proceed to Payment</button>
                    )}
                </div>
            )}
            {step === 5 && includePaymentStep && (
                <div className="step">
                    <h3>Step 5: Confirm Booking</h3>
                    <h1>Payment will be accepted direct to vendor</h1>
                    <button onClick={handlePrev}>Back</button>
                    <button onClick={() => handleBooking(false)} disabled={loading}>Book Now</button>
                </div>
            )}
        </div>
    );
};

export default InformationScreen;
