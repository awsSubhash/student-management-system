require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Admin = require('../models/Admin');
const { nextId } = require('../utils/counters');

(async () => {
  try {
    await connectDB();

    const name = process.env.ADMIN_NAME || 'Administrator';
    const email = (process.env.ADMIN_EMAIL || 'admin@sms.com').toLowerCase();
    const password = process.env.ADMIN_PASSWORD || 'Admin@123';

    const existing = await Admin.findOne({ email });
    if (existing) {
      console.log('ℹ️  Admin already exists:', email);
      await mongoose.connection.close();
      process.exit(0);
    }

    const hash = await bcrypt.hash(password, 10);
    const id = await nextId('adminId');
    await Admin.create({ id, name, email, password_hash: hash });

    console.log('✅ Admin created');
    console.log('   Email   :', email);
    console.log('   Password:', password);

    await mongoose.connection.close();
    process.exit(0);
  } catch (e) {
    console.error('❌ Seed failed:', e.message);
    process.exit(1);
  }
})();
