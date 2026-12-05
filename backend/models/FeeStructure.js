const mongoose = require('mongoose');

const FeeStructureSchema = new mongoose.Schema({
  id:          { type: Number, unique: true, required: true },
  class_level: { type: String, required: true }, // '6', '7', '8', '9', '10', '11', '12'
  board:       { type: String, default: 'All' }, // 'CBSE', 'ICSE', 'All'
  subjects:    { type: String, default: 'All' }, // 'All', 'PCMB', 'PCM', 'PM', '1', '2', '3'
  monthly_fee: { type: Number, required: true },
  label:       { type: String } // e.g. "Class 9 CBSE (PCMB)"
}, { versionKey: false });

module.exports = mongoose.model('FeeStructure', FeeStructureSchema);
