const express = require("express");
require('dotenv').config();
const cors = require("cors");
const path = require("path");
const dbconfig = require("./db"); // Your database config file
const serviceRouter = require("./routes/serviceRouter");
const usersRoute = require("./routes/userRoute");
const bookingRoute = require("./routes/bookingRoute");
const pathnerRoute = require("./routes/pathnerRoute.js");
const requirementRoute = require("./routes/requrementRoute.js");
const reviewRoutes = require('./routes/reviewRoutes');
const commentsRouter = require('./routes/comments');
const app = express();
const bidRouter = require("./routes/bids");
const vendorRoutes = require("./routes/vendorRoutes"); // Adjust the path as needed
const helpers = require("./routes/helpers");
const superadmin =require("./routes/superadmin.js")
const paymentRoute = require("./routes/paymentRoute");
const payoutRoute = require("./routes/payoutRoute");


app.use('/uploads', express.static('uploads'));

// Middleware
app.use(express.json());
// In server.js
app.use(cors({
    origin: [
        "http://localhost:3000",
        "https://service-hunt-master.onrender.com",
        "https://servicehunt.biz",
        "https://www.servicehunt.biz",
        "https://localhost",
        "http://localhost",
        "capacitor://localhost"
    ],
    credentials: true
}));
// Routes
app.use("/api/vendor", vendorRoutes); // Register the routes under /api/vendor-helper

app.use("/api/bids", bidRouter);
app.use("/api/service", serviceRouter);
app.use("/api/users", usersRoute);
app.use("/api/bookings", bookingRoute);
app.use("/api/pathners", pathnerRoute);
app.use("/api/requirements", requirementRoute);
app.use('/api/reviews', reviewRoutes);
app.use('/api/comments', commentsRouter); // E
app.use('/api/helper', helpers); // E
app.use('/api/superadmin', superadmin);
app.use('/api/payment', paymentRoute);
app.use('/api/payouts', payoutRoute);

if (process.env.NODE_ENV === 'production') {
  // For Render deployment - build is in parent directory's client/build
  const clientBuildPath = path.join(__dirname, '../client/build');
  app.use(express.static(clientBuildPath));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
}

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));
