const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const { body, validationResult } = require('express-validator');
const Student = require('../models/Student');
const Enrolment = require('../models/Enrolment');
const Batch = require('../models/Batch');
const FeeInvoice = require('../models/FeeInvoice');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId, nextCode } = require('../utils/counters');
const upload = require('../middleware/upload');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const deletePhotoFile = (photoPath) => {
  if (!photoPath) return;
  const file = path.join(__dirname, '..', photoPath.replace(/^\/uploads\//, 'uploads/'));
  fs.promises.unlink(file).catch(() => {});
};

const validators = [
  body('name').trim().notEmpty().withMessage('Name is required')
    .isLength({ max: 150 }).withMessage('Name is too long'),
  body('gender').isIn(['Male', 'Female', 'Other']).withMessage('Gender is invalid'),
  body('dob').isISO8601().withMessage('Date of birth is invalid'),
  body('mobile').trim().matches(/^[0-9+\-\s()]{7,20}$/).withMessage('Mobile number is invalid'),
  body('email').trim().isEmail().withMessage('Email is invalid'),
  body('parent_mobile').optional({ nullable: true, checkFalsy: true })
    .matches(/^[0-9+\-\s()]{7,20}$/).withMessage('Parent mobile is invalid'),
  body('registration_date').isISO8601().withMessage('Registration date is invalid'),
  body('status').optional().isIn(['Active', 'Inactive', 'Graduated']).withMessage('Status is invalid')
];

const checkValidation = (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    return false;
  }
  return true;
};

const parseIntParam = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? null : n;
};

router.get('/', protect, asyncHandler(async (req, res) => {
  const search = (req.query.search || '').trim();
  const status = (req.query.status || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const query = {};
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    query.$or = [{ name: re }, { email: re }, { mobile: re }, { student_code: re }];
  }
  if (status) query.status = status;

  const [total, rows] = await Promise.all([
    Student.countDocuments(query),
    Student.find(query).sort({ id: -1 }).skip(offset).limit(limit)
  ]);

  res.json({
    data: rows,
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

router.get('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const student = await Student.findOne({ id });
  if (!student) return res.status(404).json({ message: 'Student not found' });

  const enrolments = await Enrolment.find({ student_id: id })
    .populate('course').populate('batch').sort({ id: -1 });

  const data = enrolments.map(e => ({
    id: e.id,
    enrolment_code: e.enrolment_code,
    enrolment_date: e.enrolment_date,
    final_amount: e.final_amount,
    monthly_fee: e.monthly_fee || 0,
    status: e.status,
    course_name: e.course?.name || null,
    course_code: e.course?.course_code || null,
    batch_name:  e.batch?.name || null,
    batch_code:  e.batch?.batch_code || null
  }));

  res.json({ ...student.toJSON(), enrolments: data });
}));

router.post('/', protect, upload.single('photo'), validators, asyncHandler(async (req, res) => {
  if (!checkValidation(req, res)) return;

  const id = await nextId('studentId');
  const code = await nextCode('studentCode', 'STU', 4);

  const {
    name, gender, dob, mobile, email, address, qualification,
    parent_name, parent_mobile, registration_date, status
  } = req.body;

  const doc = await Student.create({
    id,
    student_code: code,
    name: name.trim(),
    photo: req.file ? `/uploads/${req.file.filename}` : null,
    gender, dob,
    mobile: mobile.trim(),
    email: email.trim().toLowerCase(),
    address: address || null,
    qualification: qualification || null,
    parent_name: parent_name || null,
    parent_mobile: parent_mobile || null,
    registration_date,
    status: status || 'Active'
  });

  res.status(201).json(doc);
}));

router.put('/:id', protect, upload.single('photo'), validators, asyncHandler(async (req, res) => {
  if (!checkValidation(req, res)) return;

  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const existing = await Student.findOne({ id });
  if (!existing) return res.status(404).json({ message: 'Student not found' });

  const updates = {};
  const editable = ['name', 'gender', 'dob', 'mobile', 'email', 'address',
    'qualification', 'parent_name', 'parent_mobile',
    'registration_date', 'status'];

  editable.forEach((f) => {
    if (req.body[f] !== undefined) {
      let v = req.body[f];
      if (typeof v === 'string') v = v.trim();
      if (f === 'email') v = v.toLowerCase();
      updates[f] = v === '' ? null : v;
    }
  });

  if (req.file) {
    updates.photo = `/uploads/${req.file.filename}`;
    deletePhotoFile(existing.photo);
  }

  if (!Object.keys(updates).length) return res.status(400).json({ message: 'No fields to update' });

  const updated = await Student.findOneAndUpdate({ id }, updates, { new: true });
  res.json(updated);
}));

router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const student = await Student.findOne({ id });
  if (!student) return res.status(404).json({ message: 'Student not found' });

  const active = await Enrolment.find({ student_id: id, status: 'Active' }).select('batch_id');
  await Promise.all(active.map(e =>
    Batch.updateOne({ id: e.batch_id }, { $inc: { enrolled_count: -1 } })
  ));

  await FeeInvoice.deleteMany({ student_id: id });   // ← cleanup invoices
  await Enrolment.deleteMany({ student_id: id });
  await Student.deleteOne({ id });
  deletePhotoFile(student.photo);

  res.json({ message: 'Student deleted successfully' });
}));

module.exports = router;
