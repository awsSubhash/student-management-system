const mongoose = require('mongoose');

const InvoiceSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  invoice_no: { type: String, unique: true, required: true },
  enrollment_id: { type: Number, required: true, index: true },
  student_id: { type: Number, required: true, index: true },
  
  gross_amount: { type: Number, required: true },
  tenure_discount: { type: Number, required: true },
  manual_scholarship: { type: Number, default: 0 },
  taxable_amount: { type: Number, required: true },
  
  cgst_amount: { type: Number, default: 0 },
  sgst_amount: { type: Number, default: 0 },
  grand_total: { type: Number, required: true },
  
  amount_paid: { type: Number, default: 0 },
  balance_due: { type: Number, required: true },
  
  due_date: { type: Date, required: true },
  status: { type: String, enum: ['UNPAID', 'PARTIAL', 'PAID'], default: 'UNPAID' },
  type: { type: String, enum: ['STANDARD', 'TOP_UP'], default: 'STANDARD' }
}, { versionKey: false, timestamps: true });

module.exports = mongoose.model('Invoice', InvoiceSchema);
