const express = require('express');
const router = express.Router();
const Comment = require('../models/Comment');
const { requireUser } = require('../middleware/auth');

// Get comments for a specific service with pagination
router.get('/', async (req, res) => {
    const { serviceid, limit, page } = req.query;
    if (!serviceid) return res.status(400).json({ message: 'Service ID is required' });

    try {
        const parsedLimit = Math.max(1, parseInt(limit, 10) || 10);
        const parsedPage = Math.max(1, parseInt(page, 10) || 1);
        const skip = (parsedPage - 1) * parsedLimit;

        const [comments, total] = await Promise.all([
            Comment.find({ serviceId: serviceid })
                .sort({ date: -1 })
                .skip(skip)
                .limit(parsedLimit)
                .exec(),
            Comment.countDocuments({ serviceId: serviceid })
        ]);

        res.json({ comments, total, page: parsedPage, limit: parsedLimit });
    } catch (err) {
        res.status(500).json({ message: 'Error fetching comments', error: err });
    }
});


// Post a new comment (authenticated users only)
router.post('/', requireUser, async (req, res) => {
    const { text, serviceid } = req.body; // Include serviceid from the request body
    if (!text || !String(text).trim()) return res.status(400).json({ message: 'Comment text is required' });
    if (!serviceid) return res.status(400).json({ message: 'Service ID is required' });

    try {
        // Create a new comment with server-derived user identity and trimmed text
        const newComment = new Comment({
            text: String(text).trim().slice(0, 500),
            serviceId: serviceid,
            userId: req.user._id,
            userName: req.user.name || 'Customer',
            date: new Date()
        });
        await newComment.save();
        res.status(201).json(newComment);
    } catch (err) {
        res.status(500).json({ message: 'Error posting comment', error: err });
    }
});


module.exports = router;
