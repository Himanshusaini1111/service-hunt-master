const express = require('express');
const Review = require('../models/Review');
const { requireUser } = require('../middleware/auth');
const router = express.Router();

// Add a new review (authenticated users only)
router.post('/', requireUser, async (req, res) => {
    try {
        const { serviceid, rating } = req.body;

        if (!serviceid) {
            return res.status(400).json({ message: 'Service ID is required' });
        }

        const numericRating = Number(rating);
        if (!numericRating || numericRating < 1 || numericRating > 5) {
            return res.status(400).json({ message: 'Rating must be between 1 and 5 stars' });
        }

        const review = new Review({ serviceid, rating: numericRating });
        await review.save();
        res.status(201).json({ message: 'Review added successfully!', review });
    } catch (error) {
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

// Get average rating, total reviews, and reviews list for a specific service
router.get('/', async (req, res) => {
    try {
        const { serviceid } = req.query;

        if (!serviceid) {
            return res.status(400).json({ message: 'Service ID is required' });
        }

        const reviews = await Review.find({ serviceid }).sort({ createdAt: 1 });
        const totalReviews = reviews.length;
        const totalStars = reviews.reduce((sum, review) => sum + (Number(review.rating) || 0), 0);
        const averageRating = totalReviews > 0 ? (totalStars / totalReviews).toFixed(1) : 0;

        res.status(200).json({ totalReviews, averageRating, reviews });
    } catch (error) {
        res.status(500).json({ message: 'Internal Server Error', error: error.message });
    }
});

module.exports = router;
