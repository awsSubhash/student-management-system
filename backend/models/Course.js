const mongoose = require('mongoose');

const CourseSchema = new mongoose.Schema({
  id:          { type: Number, unique: true, index: true, required: true },
  course_code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name:        { type: String, required: true, trim: true, maxlength: 150 },
  grade:       { type: String, default: null },        // e.g. "6", "9", "11"
  board:       { type: String, default: null },        // e.g. "CBSE", "ICSE", "All"
  subject:     { type: String, default: null },        // e.g. "All", "PCMB", "Maths"
  monthly_fee: { type: Number, required: true, min: 0 },
  description: { type: String, default: null },
  status:      { type: String, enum: ['Active', 'Inactive'], default: 'Active' }
}, {
  id: false,
  versionKey: false,
  timestamps: true,
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.createdAt;
      delete ret.updatedAt;
      return ret;
    }
  }
});

module.exports = mongoose.model('Course', CourseSchema);
