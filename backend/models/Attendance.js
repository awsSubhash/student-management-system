const mongoose = require('mongoose');

const AttendanceSchema = new mongoose.Schema({
  id:                    { type: Number, unique: true, index: true, required: true },
  student_id:            { type: Number, required: true, index: true },
  batch_id:              { type: Number, required: true, index: true },
  date:                  { type: String, required: true, index: true },  // YYYY-MM-DD
  check_in_at:           { type: Date, required: true },
  check_in_time:         { type: String, required: true },               // HH:MM
  check_out_at:          { type: Date, default: null },
  check_out_time:        { type: String, default: null },
  status:                { type: String, enum: ['CheckedIn', 'CheckedOut'], default: 'CheckedIn' },
  marked_by:             { type: String, enum: ['kiosk', 'admin'], default: 'kiosk' },
  notification_sent_in:  { type: Boolean, default: false },
  notification_sent_out: { type: Boolean, default: false }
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

AttendanceSchema.virtual('student', {
  ref: 'Student', localField: 'student_id', foreignField: 'id', justOne: true
});
AttendanceSchema.virtual('batch', {
  ref: 'Batch', localField: 'batch_id', foreignField: 'id', justOne: true
});

/* One record per student per day */
AttendanceSchema.index({ student_id: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', AttendanceSchema);
