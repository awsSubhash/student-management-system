const mongoose = require('mongoose');

const BatchSchema = new mongoose.Schema({
  id:             { type: Number, unique: true, index: true, required: true },
  batch_code:     { type: String, required: true, unique: true },
  name:           { type: String, required: true, trim: true, maxlength: 150 },
  course_id:      { type: Number, required: true, index: true },  // references Course.id
  start_date:     { type: String, required: true },
  end_date:       { type: String, required: true },
  start_time:     { type: String, required: true },   // HH:MM
  end_time:       { type: String, required: true },
  max_students:   { type: Number, required: true, min: 1, default: 30 },
  enrolled_count: { type: Number, default: 0, min: 0 }, // atomic seat counter
  status:         { type: String, enum: ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'], default: 'Upcoming' }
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

BatchSchema.virtual('course', {
  ref: 'Course',
  localField: 'course_id',
  foreignField: 'id',
  justOne: true
});

module.exports = mongoose.model('Batch', BatchSchema);
