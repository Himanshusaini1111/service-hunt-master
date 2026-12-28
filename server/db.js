const mongoose = require("mongoose");

const mongoURL = process.env.MONGO_URL;

if (!mongoURL || !mongoURL.trim()) {
    throw new Error("MONGO_URL environment variable is required. Please configure it in server/.env.");
}

mongoose.set('strictQuery', true);

mongoose.connect(mongoURL, { useUnifiedTopology: true, useNewUrlParser: true })
    .then(() => console.log('Mongo DB Connection Successful'))
    .catch((err) => console.log('Mongo DB connection failed', err));

module.exports = mongoose;