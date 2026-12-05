const mongoose = require('mongoose');

const TransactionSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  invoice_id: { type: Number, required: true, index: true },
  amount: { type: Number, required: true },
  payment_mode: { type: String, enum: ['UPI', 'CASH', 'BANK_TRANSFER', 'CARD'], required: true },
  reference_no: { type: String, default: null },
  paid_at: { type: Date, default: Date.now }
}, { versionKey: false });

module.exports = mongoose.model('Transaction', TransactionSchema);
