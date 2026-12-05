require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir));

// API Routes
app.use('/api/auth',        require('./routes/auth'));
app.use('/api/students',    require('./routes/students'));
app.use('/api/courses',     require('./routes/courses'));
app.use('/api/batches',     require('./routes/batches'));
app.use('/api/enrolments',  require('./routes/enrolments'));
app.use('/api/dashboard',   require('./routes/dashboard'));
app.use('/api/attendance',  require('./routes/attendance'));
app.use('/api/settings',    require('./routes/settings'));
app.use('/api/billing',     require('./routes/billing')); // NEW: The only fee system we use now

// Serve Frontend
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Error Handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

(async () => {
  await connectDB();
  app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
  // REMOVED: feeScheduler.startScheduler(); (This was causing the duplicate auto-invoices)
})();
