const mongoose = require('mongoose');

const FeeMasterSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  class_level: { type: String, required: true }, // '6' - '12'
  board: { type: String, enum: ['ALL', 'CBSE', 'ICSE'], default: 'ALL' },
  pricing_mode: { type: String, enum: ['FIXED', 'COMBO', 'COUNT'], required: true },
  subject_key: { type: String, default: null }, // e.g., 'PCM', 'PCMB', '1', '2', '3'
  monthly_rate: { type: Number, required: true },
  is_active: { type: Boolean, default: true }
}, { versionKey: false });

module.exports = mongoose.model('FeeMaster', FeeMasterSchema);
