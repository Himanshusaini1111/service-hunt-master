const mongoose = require('mongoose');

const CommentSchema = new mongoose.Schema({
    text: { type: String, required: true },
    serviceId: { type: String, required: true }, // Ensure serviceId is stored
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
    userName: { type: String, default: 'Customer' },
    date: { type: Date, default: Date.now }, // Add a timestamp
});

module.exports = mongoose.model('Comment', CommentSchema);
