const mongoose = require('mongoose');

const FeeInvoiceSchema = new mongoose.Schema({
  id:              { type: Number, unique: true, index: true, required: true },
  invoice_code:    { type: String, required: true, unique: true },
  student_id:      { type: Number, required: true, index: true },
  enrolment_id:    { type: Number, required: true, index: true },
  course_id:       { type: Number, required: true },
  batch_id:        { type: Number, required: true },
  
  billing_month:   { type: String, required: true, index: true },  // Start month (YYYY-MM)
  months_covered:  { type: Number, default: 1 },                   // 1, 3, 6, 10
  period_start:    { type: String, required: true },               // YYYY-MM-DD
  period_end:      { type: String, required: true },               // YYYY-MM-DD
  
  base_amount:     { type: Number, required: true },               // Monthly * months_covered
  discount:        { type: Number, default: 0 },                   // Manual discount
  amount:          { type: Number, required: true, min: 0 },       // Final amount to pay
  
  due_date:        { type: String, required: true, index: true },
  status:          { type: String, enum: ['Pending', 'Paid', 'Overdue', 'Cancelled'], default: 'Pending', index: true },
  paid_at:         { type: Date, default: null },
  paid_date:       { type: String, default: null },
  paid_amount:     { type: Number, default: 0 },
  payment_method:  { type: String, default: null },
  payment_notes:   { type: String, default: null },
  reminder_sent_at:{ type: Date, default: null },
  reminder_count:  { type: Number, default: 0 }
}, { id: false, versionKey: false, timestamps: true });

FeeInvoiceSchema.virtual('student', { ref: 'Student', localField: 'student_id', foreignField: 'id', justOne: true });
FeeInvoiceSchema.virtual('course', { ref: 'Course', localField: 'course_id', foreignField: 'id', justOne: true });
FeeInvoiceSchema.virtual('batch', { ref: 'Batch', localField: 'batch_id', foreignField: 'id', justOne: true });

FeeInvoiceSchema.index({ enrolment_id: 1, billing_month: 1 }, { unique: true });

module.exports = mongoose.model('FeeInvoice', FeeInvoiceSchema);
