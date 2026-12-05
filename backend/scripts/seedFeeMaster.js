require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const FeeMaster = require('../models/FeeMaster');

const rules = [
  { id: 1, class_level: '6', board: 'ALL', pricing_mode: 'FIXED', monthly_rate: 3500 },
  { id: 2, class_level: '7', board: 'ALL', pricing_mode: 'FIXED', monthly_rate: 4000 },
  { id: 3, class_level: '8', board: 'ALL', pricing_mode: 'FIXED', monthly_rate: 4500 },
  
  { id: 4, class_level: '9', board: 'CBSE', pricing_mode: 'COMBO', subject_key: 'PCMB', monthly_rate: 5500 },
  { id: 5, class_level: '9', board: 'ICSE', pricing_mode: 'COMBO', subject_key: 'PCM', monthly_rate: 6000 },
  
  { id: 6, class_level: '10', board: 'CBSE', pricing_mode: 'COMBO', subject_key: 'PCMB', monthly_rate: 7000 },
  { id: 7, class_level: '10', board: 'ICSE', pricing_mode: 'COMBO', subject_key: 'PM', monthly_rate: 6500 },
  { id: 8, class_level: '10', board: 'ICSE', pricing_mode: 'COMBO', subject_key: 'PCM', monthly_rate: 7000 },
  
  { id: 9, class_level: '11', board: 'ALL', pricing_mode: 'COUNT', subject_key: '1', monthly_rate: 4000 },
  { id: 10, class_level: '11', board: 'ALL', pricing_mode: 'COUNT', subject_key: '2', monthly_rate: 6500 },
  { id: 11, class_level: '11', board: 'ALL', pricing_mode: 'COUNT', subject_key: '3', monthly_rate: 7500 },
  
  { id: 12, class_level: '12', board: 'ALL', pricing_mode: 'COUNT', subject_key: '1', monthly_rate: 5000 },
  { id: 13, class_level: '12', board: 'ALL', pricing_mode: 'COUNT', subject_key: '2', monthly_rate: 7000 },
  { id: 14, class_level: '12', board: 'ALL', pricing_mode: 'COUNT', subject_key: '3', monthly_rate: 8000 }
];

(async () => {
  await connectDB();
  await FeeMaster.deleteMany({});
  await FeeMaster.insertMany(rules);
  console.log('✅ Fee Master seeded');
  process.exit(0);
})();
