const mongoose = require('mongoose');

const NotificationLogSchema = new mongoose.Schema({
  id:                  { type: Number, unique: true, index: true, required: true },
  channel:             { type: String, default: 'WhatsApp' },
  event:               { type: String, enum: ['check_in', 'check_out', 'fee_reminder'], required: true },
  to:                  { type: String, required: true },
  student_id:          { type: Number, index: true },
  attendance_id:       { type: Number, index: true },
  invoice_id:          { type: Number, index: true },
  message:             { type: String },
  status:              { type: String, enum: ['Sent', 'Failed'], required: true },
  provider:            { type: String },
  provider_message_id: { type: String, default: null },
  error:               { type: String, default: null }
}, {
  id: false,
  versionKey: false,
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.createdAt;
      return ret;
    }
  }
});

module.exports = mongoose.model('NotificationLog', NotificationLogSchema);
