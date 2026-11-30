const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Batch = require('../models/Batch');
const Enrolment = require('../models/Enrolment');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId } = require('../utils/counters');
const whatsapp = require('../utils/whatsapp');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const todayStr = (d = new Date()) => d.toISOString().slice(0, 10);
const nowHHMM = (d = new Date()) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/* Find a student by code, mobile, email, or numeric id */
async function findStudentByAny(input) {
  if (!input) return null;
  const val = String(input).trim();
  if (!val) return null;
  const byCode = await Student.findOne({ student_code: val.toUpperCase() });
  if (byCode) return byCode;
  const byMobile = await Student.findOne({ mobile: val });
  if (byMobile) return byMobile;
  const byEmail = await Student.findOne({ email: val.toLowerCase() });
  if (byEmail) return byEmail;
  const n = parseInt(val, 10);
  if (!Number.isNaN(n)) {
    const byId = await Student.findOne({ id: n });
    if (byId) return byId;
  }
  return null;
}

/* Pick the best active batch for a student (for kiosk auto-select) */
async function pickBatchForStudent(studentId) {
  const enrolments = await Enrolment.find({ student_id: studentId, status: 'Active' })
    .populate('batch').populate('course');
  const eligible = enrolments.filter(
    (e) => e.batch && ['Upcoming', 'Ongoing'].includes(e.batch.status)
  );
  if (!eligible.length) return null;

  /* 1. Batch whose window contains "now" */
  const now = nowHHMM();
  const current = eligible.find((e) => {
    const s = (e.batch.start_time || '').slice(0, 5);
    const en = (e.batch.end_time || '').slice(0, 5);
    return now >= s && now <= en;
  });
  if (current) return current;

  /* 2. Otherwise the soonest-starting batch */
  eligible.sort((a, b) =>
    (a.batch.start_time || '').localeCompare(b.batch.start_time || '')
  );
  return eligible[0];
}

/* =========================================================
   LIST
   ========================================================= */
router.get('/', protect, asyncHandler(async (req, res) => {
  const date = (req.query.date || '').trim();
  const status = (req.query.status || '').trim();
  const search = (req.query.search || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const query = {};
  if (date) query.date = date;
  if (status) query.status = status;

  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    const students = await Student.find({
      $or: [{ name: re }, { student_code: re }, { mobile: re }]
    }).select('id');
    query.student_id = { $in: students.map((s) => s.id) };
  }

  const [total, rows] = await Promise.all([
    Attendance.countDocuments(query),
    Attendance.find(query).sort({ id: -1 }).skip(offset).limit(limit)
      .populate('student').populate('batch')
  ]);

  const data = rows.map((a) => ({
    ...a.toJSON(),
    student_name: a.student?.name || null,
    student_code: a.student?.student_code || null,
    student_photo: a.student?.photo || null,
    parent_name: a.student?.parent_name || null,
    parent_mobile: a.student?.parent_mobile || null,
    batch_name: a.batch?.name || null,
    batch_code: a.batch?.batch_code || null,
    batch_start_time: a.batch?.start_time || null,
    batch_end_time: a.batch?.end_time || null
  }));

  res.json({
    data,
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

/* =========================================================
   TODAY SUMMARY (for dashboard)
   ========================================================= */
router.get('/today', protect, asyncHandler(async (req, res) => {
  const date = todayStr();
  const [checkedIn, checkedOut, present] = await Promise.all([
    Attendance.countDocuments({ date, status: 'CheckedIn' }),
    Attendance.countDocuments({ date, status: 'CheckedOut' }),
    Attendance.countDocuments({ date })
  ]);
  const recent = await Attendance.find({ date })
    .sort({ id: -1 }).limit(8).populate('student').populate('batch');

  res.json({
    date,
    counts: { present, checkedIn, checkedOut },
    recent: recent.map((a) => ({
      id: a.id,
      student_name: a.student?.name,
      student_code: a.student?.student_code,
      student_photo: a.student?.photo,
      batch_name: a.batch?.name,
      check_in_time: a.check_in_time,
      check_out_time: a.check_out_time,
      status: a.status
    }))
  });
}));

/* =========================================================
   LOOKUP (kiosk)
   ========================================================= */
router.get('/lookup', protect, asyncHandler(async (req, res) => {
  const student = await findStudentByAny(req.query.q);
  if (!student) return res.status(404).json({ message: 'Student not found' });

  const today = await Attendance.findOne({
    student_id: student.id, date: todayStr()
  }).populate('batch');

  let action;
  if (!today) action = 'check_in';
  else if (!today.check_out_at) action = 'check_out';
  else action = 'done';

  res.json({
    student: {
      id: student.id, name: student.name, code: student.student_code,
      photo: student.photo, status: student.status,
      parent_name: student.parent_name, parent_mobile: student.parent_mobile
    },
    today: today ? {
      id: today.id,
      check_in_time: today.check_in_time,
      check_out_time: today.check_out_time,
      status: today.status,
      batch_name: today.batch?.name,
      batch_code: today.batch?.batch_code,
      batch_start_time: today.batch?.start_time,
      batch_end_time: today.batch?.end_time
    } : null,
    action
  });
}));

/* =========================================================
   CHECK IN
   ========================================================= */
router.post('/check-in', protect, [
  body('student_code').optional().isString(),
  body('student_id').optional().isInt({ min: 1 }),
  body('batch_id').optional().isInt({ min: 1 })
], asyncHandler(async (req, res) => {
  const errs = validationResult(req);
  if (!errs.isEmpty()) return res.status(400).json({ message: errs.array()[0].msg });

  const student = req.body.student_id
    ? await Student.findOne({ id: Number(req.body.student_id) })
    : await findStudentByAny(req.body.student_code);
  if (!student) return res.status(404).json({ message: 'Student not found' });
  if (student.status !== 'Active') {
    return res.status(400).json({ message: 'Only active students can check in' });
  }

  const date = todayStr();
  const existing = await Attendance.findOne({ student_id: student.id, date });
  if (existing) {
    return res.status(409).json({
      message: 'Student already checked in today',
      attendance_id: existing.id
    });
  }

  /* Resolve batch */
  let batchDoc;
  if (req.body.batch_id) {
    batchDoc = await Batch.findOne({ id: Number(req.body.batch_id) });
    if (!batchDoc) return res.status(404).json({ message: 'Batch not found' });
  } else {
    const enrolment = await pickBatchForStudent(student.id);
    if (!enrolment) {
      return res.status(400).json({ message: 'Student has no active batch enrolment' });
    }
    batchDoc = enrolment.batch;
  }

  const id = await nextId('attendanceId');
  const now = new Date();
  const attendance = await Attendance.create({
    id,
    student_id: student.id,
    batch_id: batchDoc.id,
    date,
    check_in_at: now,
    check_in_time: nowHHMM(now),
    status: 'CheckedIn',
    marked_by: req.body.batch_id ? 'admin' : 'kiosk'
  });

  /* Fire WhatsApp — never fail the check-in if WhatsApp fails */
  let waResult = { ok: false, error: 'Not attempted' };
  try {
    waResult = await whatsapp.sendCheckIn({ student, batch: batchDoc, attendance });
    if (waResult.ok) {
      await Attendance.updateOne({ id }, { notification_sent_in: true });
    }
  } catch (e) {
    console.error('WhatsApp check-in failed:', e.message);
    waResult = { ok: false, error: e.message };
  }

  res.status(201).json({
    attendance: {
      id: attendance.id,
      check_in_time: attendance.check_in_time,
      status: attendance.status
    },
    student: {
      id: student.id, name: student.name,
      code: student.student_code, photo: student.photo
    },
    batch: {
      id: batchDoc.id, name: batchDoc.name,
      start_time: batchDoc.start_time, end_time: batchDoc.end_time
    },
    notification: { ok: waResult.ok, error: waResult.error || null }
  });
}));

/* =========================================================
   CHECK OUT
   ========================================================= */
router.post('/check-out', protect, [
  body('student_code').optional().isString(),
  body('student_id').optional().isInt({ min: 1 }),
  body('attendance_id').optional().isInt({ min: 1 })
], asyncHandler(async (req, res) => {
  const errs = validationResult(req);
  if (!errs.isEmpty()) return res.status(400).json({ message: errs.array()[0].msg });

  let attendance;
  if (req.body.attendance_id) {
    attendance = await Attendance.findOne({ id: Number(req.body.attendance_id) });
  } else {
    const student = req.body.student_id
      ? await Student.findOne({ id: Number(req.body.student_id) })
      : await findStudentByAny(req.body.student_code);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    attendance = await Attendance.findOne({
      student_id: student.id, date: todayStr()
    });
  }

  if (!attendance) return res.status(404).json({ message: 'No check-in found for today' });
  if (attendance.check_out_at) {
    return res.status(409).json({ message: 'Already checked out today' });
  }

  const student = await Student.findOne({ id: attendance.student_id });
  const batchDoc = await Batch.findOne({ id: attendance.batch_id });

  const now = new Date();
  const update = {
    check_out_at: now,
    check_out_time: nowHHMM(now),
    status: 'CheckedOut'
  };
  await Attendance.updateOne({ id: attendance.id }, update);
  Object.assign(attendance, update);

  let waResult = { ok: false, error: 'Not attempted' };
  try {
    waResult = await whatsapp.sendCheckOut({ student, batch: batchDoc, attendance });
    if (waResult.ok) {
      await Attendance.updateOne({ id: attendance.id }, { notification_sent_out: true });
    }
  } catch (e) {
    console.error('WhatsApp check-out failed:', e.message);
    waResult = { ok: false, error: e.message };
  }

  res.json({
    attendance: {
      id: attendance.id,
      check_in_time: attendance.check_in_time,
      check_out_time: attendance.check_out_time,
      status: attendance.status
    },
    student: {
      id: student.id, name: student.name,
      code: student.student_code, photo: student.photo
    },
    batch: batchDoc ? {
      id: batchDoc.id, name: batchDoc.name,
      start_time: batchDoc.start_time, end_time: batchDoc.end_time
    } : null,
    notification: { ok: waResult.ok, error: waResult.error || null }
  });
}));

/* =========================================================
   MANUAL ENTRY (admin)
   ========================================================= */
router.post('/manual', protect, [
  body('student_id').isInt({ min: 1 }),
  body('batch_id').isInt({ min: 1 }),
  body('date').isISO8601(),
  body('check_in_time').matches(/^\d{2}:\d{2}$/),
  body('check_out_time').optional({ nullable: true, checkFalsy: true })
    .matches(/^\d{2}:\d{2}$/)
], asyncHandler(async (req, res) => {
  const errs = validationResult(req);
  if (!errs.isEmpty()) return res.status(400).json({ message: errs.array()[0].msg });

  const { student_id, batch_id, date, check_in_time, check_out_time } = req.body;

  const student = await Student.findOne({ id: Number(student_id) });
  if (!student) return res.status(404).json({ message: 'Student not found' });
  const batch = await Batch.findOne({ id: Number(batch_id) });
  if (!batch) return res.status(404).json({ message: 'Batch not found' });

  const existing = await Attendance.findOne({ student_id: Number(student_id), date });
  if (existing) {
    return res.status(409).json({ message: 'Attendance already exists for this date' });
  }

  const id = await nextId('attendanceId');
  const checkInAt = new Date(`${date}T${check_in_time}:00`);
  const checkOutAt = check_out_time
    ? new Date(`${date}T${check_out_time}:00`)
    : null;

  const attendance = await Attendance.create({
    id,
    student_id: Number(student_id),
    batch_id: Number(batch_id),
    date,
    check_in_at: checkInAt,
    check_in_time,
    check_out_at: checkOutAt,
    check_out_time: check_out_time || null,
    status: check_out_time ? 'CheckedOut' : 'CheckedIn',
    marked_by: 'admin'
  });

  res.status(201).json(attendance);
}));

/* =========================================================
   UPDATE TIMES (admin correction)
   ========================================================= */
router.patch('/:id', protect, [
  body('check_in_time').optional().matches(/^\d{2}:\d{2}$/),
  body('check_out_time').optional({ nullable: true, checkFalsy: true })
    .matches(/^\d{2}:\d{2}$/)
], asyncHandler(async (req, res) => {
  const errs = validationResult(req);
  if (!errs.isEmpty()) return res.status(400).json({ message: errs.array()[0].msg });

  const id = parseInt(req.params.id, 10);
  const att = await Attendance.findOne({ id });
  if (!att) return res.status(404).json({ message: 'Attendance not found' });

  const updates = {};
  if (req.body.check_in_time) {
    updates.check_in_time = req.body.check_in_time;
    updates.check_in_at = new Date(`${att.date}T${req.body.check_in_time}:00`);
  }
  if (req.body.check_out_time !== undefined) {
    if (req.body.check_out_time === null || req.body.check_out_time === '') {
      updates.check_out_time = null;
      updates.check_out_at = null;
      updates.status = 'CheckedIn';
    } else {
      updates.check_out_time = req.body.check_out_time;
      updates.check_out_at = new Date(`${att.date}T${req.body.check_out_time}:00`);
      updates.status = 'CheckedOut';
    }
  }

  await Attendance.updateOne({ id }, updates);
  const updated = await Attendance.findOne({ id });
  res.json(updated);
}));

/* =========================================================
   RESEND NOTIFICATION
   ========================================================= */
router.post('/:id/resend-notification', protect, asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const att = await Attendance.findOne({ id });
  if (!att) return res.status(404).json({ message: 'Attendance not found' });

  const student = await Student.findOne({ id: att.student_id });
  const batch = await Batch.findOne({ id: att.batch_id });
  if (!student || !batch) {
    return res.status(404).json({ message: 'Student or batch missing' });
  }

  const result = att.check_out_at
    ? await whatsapp.sendCheckOut({ student, batch, attendance: att })
    : await whatsapp.sendCheckIn({ student, batch, attendance: att });

  res.json({ ok: result.ok, error: result.error || null });
}));

/* =========================================================
   DELETE
   ========================================================= */
router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const result = await Attendance.deleteOne({ id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Attendance not found' });
  res.json({ message: 'Attendance deleted successfully' });
}));

/* =========================================================
   STUDENT HISTORY
   ========================================================= */
router.get('/student/:id', protect, asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const [total, rows] = await Promise.all([
    Attendance.countDocuments({ student_id: id }),
    Attendance.find({ student_id: id }).sort({ id: -1 }).skip(offset).limit(limit).populate('batch')
  ]);

  res.json({
    data: rows.map((a) => ({
      ...a.toJSON(),
      batch_name: a.batch?.name || null,
      batch_code: a.batch?.batch_code || null
    })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

module.exports = router;
