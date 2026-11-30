const mongoose = require('mongoose');

const CourseSchema = new mongoose.Schema({
  id:          { type: Number, unique: true, index: true, required: true },
  course_code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name:        { type: String, required: true, trim: true, maxlength: 150 },
  description: { type: String, default: null },
  duration:    { type: String, required: true, trim: true },
  fee:         { type: Number, required: true, min: 0, default: 0 },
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
