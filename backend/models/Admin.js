const mongoose = require('mongoose');

const AdminSchema = new mongoose.Schema({
  id:           { type: Number, unique: true, index: true, required: true },
  name:         { type: String, required: true, trim: true },
  email:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  password_hash:{ type: String, required: true }
}, {
  id: false,
  versionKey: false,
  timestamps: true,
  toJSON: {
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.password_hash;
      delete ret.createdAt;
      delete ret.updatedAt;
      return ret;
    }
  }
});

module.exports = mongoose.model('Admin', AdminSchema);
