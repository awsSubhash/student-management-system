const mongoose = require('mongoose');

const FeeEnrollmentSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  student_id: { type: Number, required: true, index: true },
  academic_year: { type: String, required: true }, // e.g., '2025-2026'
  class_level: { type: String, required: true },
  board: { type: String, required: true },
  selected_subjects: [{ type: String }], // ['Physics', 'Maths']
  
  locked_monthly_rate: { type: Number, required: true },
  tenure_code: { type: String, enum: ['3M', '6M', 'FULL'], required: true },
  discount_pct: { type: Number, required: true }, // Tenure discount
  
  gst_enabled: { type: Boolean, default: false },
  manual_scholarship: { type: Number, default: 0 },
  
  start_date: { type: Date, required: true },
  next_billing_date: { type: Date, required: true },
  status: { type: String, enum: ['ACTIVE', 'COMPLETED', 'CANCELLED'], default: 'ACTIVE' }
}, { versionKey: false, timestamps: true });

module.exports = mongoose.model('FeeEnrollment', FeeEnrollmentSchema);
