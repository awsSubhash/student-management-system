const mongoose = require('mongoose');

const EnrolmentSchema = new mongoose.Schema({
  id:             { type: Number, unique: true, index: true, required: true },
  enrolment_code: { type: String, required: true, unique: true },
  student_id:     { type: Number, required: true, index: true },
  course_id:      { type: Number, required: true, index: true },
  batch_id:       { type: Number, required: true, index: true },
  enrolment_date: { type: String, required: true },
  course_fee:     { type: Number, required: true, min: 0 },
  discount:       { type: Number, required: true, min: 0, default: 0 },
  final_amount:   { type: Number, required: true, min: 0 },
  monthly_fee:    { type: Number, min: 0, default: 0 },
  fee_cycle:      { type: Number, enum: [3, 6, 10], default: 3 },
  status:         { type: String, enum: ['Active', 'Completed', 'Cancelled'], default: 'Active' }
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

EnrolmentSchema.virtual('student', {
  ref: 'Student', localField: 'student_id', foreignField: 'id', justOne: true
});
EnrolmentSchema.virtual('course', {
  ref: 'Course', localField: 'course_id', foreignField: 'id', justOne: true
});
EnrolmentSchema.virtual('batch', {
  ref: 'Batch', localField: 'batch_id', foreignField: 'id', justOne: true
});

EnrolmentSchema.index(
  { student_id: 1, batch_id: 1 },
  { unique: true, partialFilterExpression: { status: 'Active' } }
);

module.exports = mongoose.model('Enrolment', EnrolmentSchema);
