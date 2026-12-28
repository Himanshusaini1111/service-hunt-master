import React, { useState, useEffect } from "react";
import { Card, Row, Col, Tag, Descriptions, message, Button, Modal, Form, Input, Select, Upload, Rate } from "antd";
import { UserOutlined, EditOutlined, CameraOutlined, StarFilled, ShopOutlined, PhoneOutlined, MailOutlined, EnvironmentOutlined } from "@ant-design/icons";
import axios from "axios";
import Loader from "../components/Loader";
import Error from "../components/Error";
import "./VendorProfile.css";

const { Option } = Select;
const { TextArea } = Input;

export function VendorProfile({ userId }) {
    const [vendorProfile, setVendorProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [editModalVisible, setEditModalVisible] = useState(false);
    const [editForm] = Form.useForm();
    const [stats, setStats] = useState({
        totalServices: 0,
        totalBookings: 0,
        completedJobs: 0,
        totalEarnings: 0,
        averageRating: 0
    });

    useEffect(() => {
        if (userId) {
            fetchVendorProfile();
        }
    }, [userId]);

    const fetchVendorProfile = async () => {
        try {
            setLoading(true);
            setError(false);
            
            // Fetch vendor profile with userId
            const { data: vendorData } = await axios.get(`/api/vendor/profile/${userId}`);
            
            if (vendorData) {
                // Verify this is the correct vendor data for this user
                if (vendorData.userId && vendorData.userId !== userId) {
                    console.error('Vendor data mismatch');
                    setError(true);
                    message.error("You don't have permission to view this profile");
                    return;
                }
                
                setVendorProfile(vendorData);
                
                // Fetch stats for this vendor only
                if (vendorData._id && vendorData.isFromVendorCollection) {
                    fetchVendorStats(vendorData._id);
                }
            } else {
                setError(true);
                message.error("No vendor profile found");
            }
        } catch (error) {
            console.error("Error fetching vendor profile:", error);
            setError(true);
            message.error(error.response?.data?.message || "Failed to load vendor profile");
        } finally {
            setLoading(false);
        }
    };

    const fetchVendorStats = async (vendorId) => {
        try {
            // Fetch stats specific to this vendor
            const { data } = await axios.get(`/api/vendor/stats/${vendorId}`);
            setStats(data);
        } catch (error) {
            console.error("Error fetching vendor stats:", error);
        }
    };

    // Handle profile edit
    const handleEdit = () => {
        editForm.setFieldsValue({
            name: vendorProfile.name,
            email: vendorProfile.email,
            phone: vendorProfile.phone,
            skills: vendorProfile.skills,
            experience: vendorProfile.experience,
            availability: vendorProfile.availability,
            address: vendorProfile.address,
            description: vendorProfile.description,
            hourlyRate: vendorProfile.hourlyRate,
            category: vendorProfile.category,
            companyName: vendorProfile.companyName,
            serviceType: vendorProfile.serviceType
        });
        setEditModalVisible(true);
    };

    const handleUpdate = async (values) => {
        try {
            const { data } = await axios.put(`/api/vendor/update/${vendorProfile._id}`, values);
            setVendorProfile(prev => ({ ...prev, ...data }));
            setEditModalVisible(false);
            message.success("Profile updated successfully");
        } catch (error) {
            console.error("Update error:", error);
            message.error("Failed to update profile");
        }
    };

    // Handle profile image upload
    const handleImageUpload = async (info) => {
        if (info.file.status === 'done') {
            const imageUrl = info.file.response?.imageUrl || info.file.response?.url;
            if (!imageUrl) {
                message.error('Upload succeeded but image URL was missing');
                return;
            }
            try {
                await axios.put(`/api/vendor/update/${vendorProfile._id}`, {
                    profileImage: imageUrl
                });
                setVendorProfile(prev => ({ ...prev, profileImage: imageUrl }));
                message.success('Profile image updated');
            } catch (error) {
                message.error('Failed to update profile image');
            }
        } else if (info.file.status === 'error') {
            message.error('Failed to upload image');
        }
    };

    // Get status color
    const getStatusColor = (status) => {
        const colors = {
            'Available': 'green',
            'Busy': 'orange',
            'On Leave': 'red',
            'Unavailable': 'gray'
        };
        return colors[status] || 'blue';
    };

    if (loading) return <Loader />;
    if (error) return <Error message="Failed to load vendor profile" />;
    if (!vendorProfile) return <Error message="No vendor profile found" />;

    return (
        <div className="vendor-profile-container" >
            {/* Profile Header with Path Design */}
            <div className="profile-path-header">
                <div className="path-container">
                    <div className="path-item">
                        <span className="path-icon">🏠</span>
                        <span className="path-text">Dashboard</span>
                    </div>
                    <div className="path-separator">›</div>
                    <div className="path-item">
                        <span className="path-icon">👤</span>
                        <span className="path-text">Vendors</span>
                    </div>
                    <div className="path-separator">›</div>
                    <div className="path-item active">
                        <span className="path-icon">📋</span>
                        <span className="path-text">Profile</span>
                    </div>
                </div>
            </div>

            {/* Profile Header */}
            <div className="profile-header">
                <div className="profile-cover">
                    <div className="profile-avatar-wrapper">
                        <div className="profile-avatar">
                            {vendorProfile.profileImage ? (
                                <img 
                                    src={vendorProfile.profileImage} 
                                    alt={vendorProfile.name}
                                    className="avatar-image"
                                />
                            ) : (
                                <div className="avatar-placeholder">
                                    <UserOutlined />
                                </div>
                            )}
                            <Upload
                                name="image"
                                action="/api/service/upload"
                                headers={(() => {
                                    const token = localStorage.getItem('authToken') || localStorage.getItem('helperToken');
                                    return token ? { Authorization: `Bearer ${token}` } : {};
                                })()}
                                showUploadList={false}
                                onChange={handleImageUpload}
                                className="avatar-upload"
                            >
                                <Button icon={<CameraOutlined />} size="small" />
                            </Upload>
                        </div>
                        <div className="profile-info">
                            <h1 className="profile-name">{vendorProfile.name}</h1>
                            <div className="profile-badges">
                                <Tag color="blue" icon={<ShopOutlined />}>
                                    {vendorProfile.companyName || 'Individual Vendor'}
                                </Tag>
                                <Tag color={getStatusColor(vendorProfile.availability)}>
                                    {vendorProfile.availability || 'Available'}
                                </Tag>
                                {vendorProfile.isApproved && (
                                    <Tag color="green">Verified Vendor</Tag>
                                )}
                            </div>
                            <div className="profile-rating">
                                <Rate disabled defaultValue={stats.averageRating} allowHalf />
                                <span className="rating-text">
                                    ({stats.averageRating.toFixed(1)} from {stats.totalBookings} bookings)
                                </span>
                            </div>
                        </div>
                        <Button 
                            type="primary" 
                            icon={<EditOutlined />}
                            onClick={handleEdit}
                            className="edit-profile-btn"
                        >
                            Edit Profile
                        </Button>
                    </div>
                </div>
            </div>

            {/* Profile Details Section */}
            <Card className="profile-details-card" title="Profile Information" bordered={false}>
                <Descriptions bordered column={{ xs: 1, sm: 2, md: 3 }} className="profile-descriptions">
                    <Descriptions.Item label="Full Name" span={1}>
                        <UserOutlined className="description-icon" /> {vendorProfile.name}
                    </Descriptions.Item>
                    <Descriptions.Item label="Email" span={1}>
                        <MailOutlined className="description-icon" /> {vendorProfile.email}
                    </Descriptions.Item>
                    <Descriptions.Item label="Phone" span={1}>
                        <PhoneOutlined className="description-icon" /> {vendorProfile.phone || 'Not provided'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Company Name" span={1}>
                        {vendorProfile.companyName || 'Individual'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Service Type" span={1}>
                        {vendorProfile.serviceType || vendorProfile.category || 'General'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Experience" span={1}>
                        {vendorProfile.experience ? `${vendorProfile.experience} years` : 'Not specified'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Hourly Rate" span={1}>
                        {vendorProfile.hourlyRate ? `₹${vendorProfile.hourlyRate}/hour` : 'Not set'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Address" span={2}>
                        <EnvironmentOutlined className="description-icon" /> {vendorProfile.address || 'Not provided'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Skills" span={3}>
                        {vendorProfile.skills ? (
                            <div className="skills-tags">
                                {vendorProfile.skills.split(',').map((skill, index) => (
                                    <Tag key={index} color="blue">{skill.trim()}</Tag>
                                ))}
                            </div>
                        ) : 'No skills listed'}
                    </Descriptions.Item>
                    {vendorProfile.description && (
                        <Descriptions.Item label="Description" span={3}>
                            {vendorProfile.description}
                        </Descriptions.Item>
                    )}
                </Descriptions>
            </Card>

            {/* Pathner Application Details - Separate Card */}
            {vendorProfile.pathnerDetails && (
                <Card className="pathner-details-card" title="Partner Application Details" bordered={false}>
                    <Row gutter={[24, 16]}>
                        <Col xs={24} md={12}>
                            <div className="pathner-info-item">
                                <div className="pathner-label">Application Date</div>
                                <div className="pathner-value">
                                    {vendorProfile.pathnerDetails.createdAt && !isNaN(new Date(vendorProfile.pathnerDetails.createdAt).getTime())
                                        ? new Date(vendorProfile.pathnerDetails.createdAt).toLocaleDateString('en-IN', {
                                            day: 'numeric',
                                            month: 'long',
                                            year: 'numeric'
                                        })
                                        : 'N/A'}
                                </div>
                            </div>
                        </Col>
                        <Col xs={24} md={12}>
                            <div className="pathner-info-item">
                                <div className="pathner-label">Status</div>
                                <div className="pathner-value">
                                    <Tag color="green" className="status-tag">✓ Approved</Tag>
                                </div>
                            </div>
                        </Col>
                        <Col xs={24} md={12}>
                            <div className="pathner-info-item">
                                <div className="pathner-label">Service Name</div>
                                <div className="pathner-value">{vendorProfile.pathnerDetails.serviceName}</div>
                            </div>
                        </Col>
                        <Col xs={24} md={12}>
                            <div className="pathner-info-item">
                                <div className="pathner-label">Owner Details</div>
                                <div className="pathner-value">{vendorProfile.pathnerDetails.ownerDetails}</div>
                            </div>
                        </Col>
                        {vendorProfile.pathnerDetails.registrationNumber && (
                            <Col xs={24} md={12}>
                                <div className="pathner-info-item">
                                    <div className="pathner-label">Registration Number</div>
                                    <div className="pathner-value">{vendorProfile.pathnerDetails.registrationNumber}</div>
                                </div>
                            </Col>
                        )}
                        {vendorProfile.pathnerDetails.gstNumber && (
                            <Col xs={24} md={12}>
                                <div className="pathner-info-item">
                                    <div className="pathner-label">GST Number</div>
                                    <div className="pathner-value">{vendorProfile.pathnerDetails.gstNumber}</div>
                                </div>
                            </Col>
                        )}
                    </Row>
                </Card>
            )}

            {/* Edit Profile Modal */}
            <Modal
                title="Edit Vendor Profile"
                open={editModalVisible}
                onCancel={() => setEditModalVisible(false)}
                footer={null}
                width={700}
                className="edit-profile-modal"
            >
                <Form
                    form={editForm}
                    layout="vertical"
                    onFinish={handleUpdate}
                >
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item
                                name="name"
                                label="Full Name"
                                rules={[{ required: true, message: 'Please enter name' }]}
                            >
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item
                                name="email"
                                label="Email"
                                rules={[
                                    { required: true, message: 'Please enter email' },
                                    { type: 'email', message: 'Invalid email' }
                                ]}
                            >
                                <Input />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="phone" label="Phone">
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="companyName" label="Company Name">
                                <Input />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="category" label="Category">
                                <Select>
                                    <Option value="Plumbing">Plumbing</Option>
                                    <Option value="Electrical">Electrical</Option>
                                    <Option value="Cleaning">Cleaning</Option>
                                    <Option value="Carpentry">Carpentry</Option>
                                    <Option value="Painting">Painting</Option>
                                    <Option value="General">General</Option>
                                </Select>
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="serviceType" label="Service Type">
                                <Input placeholder="e.g., Home Repairs, Maintenance" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="skills" label="Skills (comma separated)">
                        <Input placeholder="e.g., Plumbing, Electrical, Carpentry" />
                    </Form.Item>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="experience" label="Experience (years)">
                                <Input type="number" />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="hourlyRate" label="Hourly Rate (₹)">
                                <Input type="number" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="availability" label="Availability">
                        <Select>
                            <Option value="Available">Available</Option>
                            <Option value="Busy">Busy</Option>
                            <Option value="On Leave">On Leave</Option>
                            <Option value="Unavailable">Unavailable</Option>
                        </Select>
                    </Form.Item>

                    <Form.Item name="address" label="Address">
                        <TextArea rows={2} />
                    </Form.Item>

                    <Form.Item name="description" label="Description">
                        <TextArea rows={3} />
                    </Form.Item>

                    <Form.Item>
                        <Button type="primary" htmlType="submit" style={{ marginRight: 8 }}>
                            Update Profile
                        </Button>
                        <Button onClick={() => setEditModalVisible(false)}>
                            Cancel
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
}