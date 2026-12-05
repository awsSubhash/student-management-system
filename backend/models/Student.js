const mongoose = require('mongoose');

const StudentSchema = new mongoose.Schema({
  id:                { type: Number, unique: true, index: true, required: true },
  student_code:      { type: String, required: true, unique: true },
  name:              { type: String, required: true, trim: true, maxlength: 150 },
  photo:             { type: String, default: null },
  gender:            { type: String, required: true, enum: ['Male', 'Female', 'Other'] },
  dob:               { type: String, required: true },       // YYYY-MM-DD
  mobile:            { type: String, required: true, trim: true },
  email:             { type: String, required: true, unique: true, lowercase: true, trim: true },

  /* --- Address --- */
  address:           { type: String, default: null },
  society_name:      { type: String, default: null },

  /* --- Academic --- */
  grade:             { type: String, default: null },        // was: qualification
  board:             { type: String, default: null },
  subjects:          { type: String, default: null },

  /* --- Health --- */
  blood_group:       { type: String, default: null },

  /* --- Guardian contacts --- */
  mother_name:       { type: String, default: null },
  mother_mobile:     { type: String, default: null },
  parent_name:       { type: String, default: null },
  parent_mobile:     { type: String, default: null },

  registration_date: { type: String, required: true },       // YYYY-MM-DD
  status:            { type: String, enum: ['Active', 'Inactive', 'Graduated'], default: 'Active' }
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

StudentSchema.index({ name: 'text' });

module.exports = mongoose.model('Student', StudentSchema);
