require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const FeeStructure = require('../models/FeeStructure');

const rules = [
  { class_level: '6', board: 'All', subjects: 'All', monthly_fee: 3500, label: 'Class 6 (All Subjects)' },
  { class_level: '7', board: 'All', subjects: 'All', monthly_fee: 4000, label: 'Class 7 (All Subjects)' },
  { class_level: '8', board: 'All', subjects: 'All', monthly_fee: 4500, label: 'Class 8 (All Subjects)' },
  { class_level: '9', board: 'CBSE', subjects: 'PCMB', monthly_fee: 5500, label: 'Class 9 CBSE (PCMB)' },
  { class_level: '9', board: 'ICSE', subjects: 'PCM', monthly_fee: 6000, label: 'Class 9 ICSE (PCM)' },
  { class_level: '10', board: 'CBSE', subjects: 'PCMB', monthly_fee: 7000, label: 'Class 10 CBSE (PCMB)' },
  { class_level: '10', board: 'ICSE', subjects: 'PM', monthly_fee: 6500, label: 'Class 10 ICSE (Physics + Maths)' },
  { class_level: '10', board: 'ICSE', subjects: 'PCM', monthly_fee: 7000, label: 'Class 10 ICSE (PCM)' },
  { class_level: '11', board: 'All', subjects: '1', monthly_fee: 4000, label: 'Class 11 (1 Subject)' },
  { class_level: '11', board: 'All', subjects: '2', monthly_fee: 6500, label: 'Class 11 (2 Subjects)' },
  { class_level: '11', board: 'All', subjects: '3', monthly_fee: 7500, label: 'Class 11 (3 Subjects)' },
  { class_level: '12', board: 'All', subjects: '1', monthly_fee: 5000, label: 'Class 12 (1 Subject)' },
  { class_level: '12', board: 'All', subjects: '2', monthly_fee: 7000, label: 'Class 12 (2 Subjects)' },
  { class_level: '12', board: 'All', subjects: '3', monthly_fee: 8000, label: 'Class 12 (3 Subjects)' }
];

(async () => {
  await connectDB();
  await FeeStructure.deleteMany({});
  await FeeStructure.insertMany(rules.map((r, i) => ({ ...r, id: i + 1 })));
  console.log('✅ Fee structure seeded');
  process.exit(0);
})();
