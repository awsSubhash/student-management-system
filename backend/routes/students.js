const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const { body, validationResult } = require('express-validator');
const Student = require('../models/Student');
const Enrolment = require('../models/Enrolment');
const Batch = require('../models/Batch');
const FeeInvoice = require('../models/FeeInvoice');
const Counter = require('../models/Counter');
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
  body('mother_mobile').optional({ nullable: true, checkFalsy: true })
    .matches(/^[0-9+\-\s()]{7,20}$/).withMessage('Mother mobile is invalid'),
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

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const nullable = (v) => { const s = str(v); return s === '' ? null : s; };

/* ---------------- LIST ---------------- */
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

/* ---------------- BULK IMPORT ---------------- */
router.post('/bulk-import', protect, asyncHandler(async (req, res) => {
  const { students } = req.body;
  if (!Array.isArray(students) || !students.length) {
    return res.status(400).json({ message: 'No students provided' });
  }
  if (students.length > 500) {
    return res.status(400).json({ message: 'Maximum 500 students per import' });
  }

  /* 1. Validate + normalise each row */
  const prepared = students.map((raw, i) => {
    const row = i + 1;
    const name = str(raw.name);
    const email = str(raw.email).toLowerCase();
    const gender = str(raw.gender);
    const dob = str(raw.dob);
    const mobile = str(raw.mobile);

    const errors = [];
    if (!name) errors.push('Name required');
    if (!email) errors.push('Email required');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Invalid email');
    if (!['Male', 'Female', 'Other'].includes(gender)) errors.push('Gender must be Male/Female/Other');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) errors.push('DOB must be YYYY-MM-DD');
    if (!/^[0-9+\-\s()]{7,20}$/.test(mobile)) errors.push('Mobile invalid');

    const parentMobile = str(raw.parent_mobile);
    if (parentMobile && !/^[0-9+\-\s()]{7,20}$/.test(parentMobile)) errors.push('Parent mobile invalid');

    const motherMobile = str(raw.mother_mobile);
    if (motherMobile && !/^[0-9+\-\s()]{7,20}$/.test(motherMobile)) errors.push('Mother mobile invalid');

    return { row, raw, name, email, gender, dob, mobile, errors, valid: errors.length === 0 };
  });

  /* 2. Cross-row duplicate email check */
  const seen = new Set();
  prepared.forEach(p => {
    if (!p.valid) return;
    if (seen.has(p.email)) {
      p.errors.push('Duplicate email in file');
      p.valid = false;
    } else {
      seen.add(p.email);
    }
  });

  /* 3. DB duplicate email check (single query) */
  const emails = prepared.filter(p => p.valid).map(p => p.email);
  if (emails.length) {
    const existing = await Student.find({ email: { $in: emails } }).select('email');
    const existingSet = new Set(existing.map(s => s.email));
    prepared.forEach(p => {
      if (p.valid && existingSet.has(p.email)) {
        p.errors.push('Email already exists in database');
        p.valid = false;
      }
    });
  }

  /* 4. Reserve IDs and codes in bulk */
  const validRows = prepared.filter(p => p.valid);
  let ids = [], codes = [];
  if (validRows.length) {
    const idCounter = await Counter.findOneAndUpdate(
      { _id: 'studentId' },
      { $inc: { seq: validRows.length } },
      { new: true, upsert: true }
    );
    const codeCounter = await Counter.findOneAndUpdate(
      { _id: 'studentCode' },
      { $inc: { seq: validRows.length } },
      { new: true, upsert: true }
    );
    const idStart = idCounter.seq - validRows.length + 1;
    const codeStart = codeCounter.seq - validRows.length + 1;
    ids = Array.from({ length: validRows.length }, (_, i) => idStart + i);
    codes = Array.from({ length: validRows.length }, (_, i) => `STU-${String(codeStart + i).padStart(4, '0')}`);
  }

  /* 5. Insert valid rows */
  const results = [];
  let created = 0, failed = 0;

  if (validRows.length) {
    const docs = validRows.map((p, idx) => {
      const regDate = str(p.raw.registration_date);
      return {
        id: ids[idx],
        student_code: codes[idx],
        name: p.name,
        photo: null,
        gender: p.gender,
        dob: p.dob,
        mobile: p.mobile,
        email: p.email,
        address: nullable(p.raw.address),
        society_name: nullable(p.raw.society_name),
        grade: nullable(p.raw.grade),
        board: nullable(p.raw.board),
        subjects: nullable(p.raw.subjects),
        blood_group: nullable(p.raw.blood_group),
        mother_name: nullable(p.raw.mother_name),
        mother_mobile: nullable(p.raw.mother_mobile),
        parent_name: nullable(p.raw.parent_name),
        parent_mobile: nullable(p.raw.parent_mobile),
        registration_date: /^\d{4}-\d{2}-\d{2}$/.test(regDate)
          ? regDate
          : new Date().toISOString().slice(0, 10),
        status: ['Active', 'Inactive', 'Graduated'].includes(str(p.raw.status))
          ? str(p.raw.status)
          : 'Active'
      };
    });

    try {
      const inserted = await Student.insertMany(docs, { ordered: false });
      inserted.forEach(doc => {
        const v = validRows.find(v => v.email === doc.email);
        if (v) {
          results.push({
            row: v.row, ok: true,
            id: doc.id, student_code: doc.student_code,
            name: doc.name, email: doc.email
          });
          created++;
        }
      });
    } catch (err) {
      if (err.insertedDocs && err.insertedDocs.length) {
        err.insertedDocs.forEach(doc => {
          const v = validRows.find(v => v.email === doc.email);
          if (v) {
            results.push({
              row: v.row, ok: true,
              id: doc.id, student_code: doc.student_code,
              name: doc.name, email: doc.email
            });
            created++;
          }
        });
      }
      if (err.writeErrors && err.writeErrors.length) {
        err.writeErrors.forEach(we => {
          const v = validRows.find(v => v.email === (we.err?.op?.email || ''));
          if (v) {
            results.push({ row: v.row, ok: false, name: v.name, error: we.err?.errmsg || 'Failed to insert' });
            failed++;
          }
        });
      } else if (!err.insertedDocs) {
        throw err;
      }
    }
  }

  /* 6. Add all invalid rows to results */
  prepared.forEach(p => {
    if (!p.valid) {
      results.push({
        row: p.row, ok: false,
        name: p.name, email: p.email,
        error: p.errors.join('; ')
      });
      failed++;
    }
  });

  results.sort((a, b) => a.row - b.row);

  res.json({ total: students.length, created, failed, results });
}));

/* ---------------- SINGLE (with enrolments) ---------------- */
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

/* ---------------- CREATE ---------------- */
router.post('/', protect, upload.single('photo'), validators, asyncHandler(async (req, res) => {
  if (!checkValidation(req, res)) return;

  const id = await nextId('studentId');
  const code = await nextCode('studentCode', 'STU', 4);

  const {
    name, gender, dob, mobile, email,
    address, society_name,
    grade, board, subjects, blood_group,
    mother_name, mother_mobile,
    parent_name, parent_mobile,
    registration_date, status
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
    society_name: society_name || null,
    grade: grade || null,
    board: board || null,
    subjects: subjects || null,
    blood_group: blood_group || null,
    mother_name: mother_name || null,
    mother_mobile: mother_mobile || null,
    parent_name: parent_name || null,
    parent_mobile: parent_mobile || null,
    registration_date,
    status: status || 'Active'
  });

  res.status(201).json(doc);
}));

/* ---------------- UPDATE ---------------- */
router.put('/:id', protect, upload.single('photo'), validators, asyncHandler(async (req, res) => {
  if (!checkValidation(req, res)) return;

  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const existing = await Student.findOne({ id });
  if (!existing) return res.status(404).json({ message: 'Student not found' });

  const updates = {};
  const editable = [
    'name', 'gender', 'dob', 'mobile', 'email',
    'address', 'society_name',
    'grade', 'board', 'subjects', 'blood_group',
    'mother_name', 'mother_mobile',
    'parent_name', 'parent_mobile',
    'registration_date', 'status'
  ];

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

  if (!Object.keys(updates).length) {
    return res.status(400).json({ message: 'No fields to update' });
  }

  const updated = await Student.findOneAndUpdate({ id }, updates, { new: true });
  res.json(updated);
}));

/* ---------------- DELETE (cascade) ---------------- */
router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const student = await Student.findOne({ id });
  if (!student) return res.status(404).json({ message: 'Student not found' });

  const active = await Enrolment.find({ student_id: id, status: 'Active' }).select('batch_id');
  await Promise.all(active.map(e =>
    Batch.updateOne({ id: e.batch_id }, { $inc: { enrolled_count: -1 } })
  ));

  await FeeInvoice.deleteMany({ student_id: id });
  await Enrolment.deleteMany({ student_id: id });
  await Student.deleteOne({ id });
  deletePhotoFile(student.photo);

  res.json({ message: 'Student deleted successfully' });
}));

module.exports = router;
