const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const Batch = require('../models/Batch');
const Course = require('../models/Course');
const Enrolment = require('../models/Enrolment');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId, nextCode } = require('../utils/counters');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validators = [
  body('name').trim().notEmpty().withMessage('Batch name is required'),
  body('course_id').isInt({ min: 1 }).withMessage('Course is required'),
  body('start_date').isISO8601().withMessage('Start date is invalid'),
  body('end_date').isISO8601().withMessage('End date is invalid'),
  body('start_time').matches(/^\d{2}:\d{2}(:\d{2})?$/).withMessage('Start time is invalid'),
  body('end_time').matches(/^\d{2}:\d{2}(:\d{2})?$/).withMessage('End time is invalid'),
  body('max_students').isInt({ min: 1 }).withMessage('Max students must be at least 1'),
  body('status').optional()
    .isIn(['Upcoming', 'Ongoing', 'Completed', 'Cancelled']).withMessage('Status is invalid')
];

const checkValidation = (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ message: errors.array()[0].msg });
    return false;
  }
  return true;
};

const checkDates = (req, res) => {
  if (req.body.end_date < req.body.start_date) {
    res.status(400).json({ message: 'End date must be after start date' });
    return false;
  }
  if (req.body.end_time <= req.body.start_time) {
    res.status(400).json({ message: 'End time must be after start time' });
    return false;
  }
  return true;
};

const parseIntParam = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? null : n;
};

/* ---------------- LIST ---------------- */
router.get(
  '/',
  protect,
  asyncHandler(async (req, res) => {
    const search = (req.query.search || '').trim();
    const courseId = parseInt(req.query.course_id, 10) || null;
    const status = (req.query.status || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;

    const query = {};
    if (status) query.status = status;
    if (courseId) query.course_id = courseId;
    if (search) {
      const re = new RegExp(escapeRegex(search), 'i');
      const matchingCourses = await Course.find({ $or: [{ name: re }, { course_code: re }] }).select('id');
      query.$or = [
        { name: re },
        { batch_code: re },
        { course_id: { $in: matchingCourses.map(c => c.id) } }
      ];
    }

    const [total, rows] = await Promise.all([
      Batch.countDocuments(query),
      Batch.find(query).sort({ id: -1 }).skip(offset).limit(limit).populate('course')
    ]);

    const data = rows.map(b => ({
      ...b.toJSON(),
      course_name: b.course?.name || null,
      course_code: b.course?.course_code || null,
      course_fee:  b.course?.fee ?? 0
    }));

    res.json({
      data,
      pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
    });
  })
);

/* ---------------- AVAILABLE BATCHES (enrolment workflow) ---------------- */
router.get(
  '/available',
  protect,
  asyncHandler(async (req, res) => {
    const courseId = parseInt(req.query.course_id, 10);
    if (!courseId) return res.status(400).json({ message: 'course_id is required' });

    const rows = await Batch.find({
      course_id: courseId,
      status: { $in: ['Upcoming', 'Ongoing'] }
    }).sort({ start_date: 1 }).populate('course');

    const data = rows.map(b => ({
      ...b.toJSON(),
      course_name: b.course?.name || null,
      course_fee: b.course?.fee ?? 0,
      seats_left: Math.max(0, b.max_students - b.enrolled_count),
      is_full: b.enrolled_count >= b.max_students
    }));

    res.json(data);
  })
);

/* ---------------- BATCH STUDENTS ---------------- */
router.get(
  '/:id/students',
  protect,
  asyncHandler(async (req, res) => {
    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid batch id' });

    const enrolments = await Enrolment.find({ batch_id: id })
      .populate('student')
      .sort({ id: -1 });

    const data = enrolments.map(e => ({
      enrolment_id: e.id,
      enrolment_code: e.enrolment_code,
      enrolment_date: e.enrolment_date,
      final_amount: e.final_amount,
      enrolment_status: e.status,
      student_id: e.student_id,
      student_code: e.student?.student_code || null,
      name: e.student?.name || null,
      email: e.student?.email || null,
      mobile: e.student?.mobile || null,
      photo: e.student?.photo || null,
      student_status: e.student?.status || null
    }));

    res.json(data);
  })
);

/* ---------------- SINGLE ---------------- */
router.get(
  '/:id',
  protect,
  asyncHandler(async (req, res) => {
    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid batch id' });

    const batch = await Batch.findOne({ id }).populate('course');
    if (!batch) return res.status(404).json({ message: 'Batch not found' });

    res.json({
      ...batch.toJSON(),
      course_name: batch.course?.name || null,
      course_fee:  batch.course?.fee ?? 0
    });
  })
);

/* ---------------- CREATE ---------------- */
router.post(
  '/',
  protect,
  validators,
  asyncHandler(async (req, res) => {
    if (!checkValidation(req, res) || !checkDates(req, res)) return;

    const id = await nextId('batchId');
    const code = await nextCode('batchCode', 'BAT', 4);

    const { name, course_id, start_date, end_date, start_time, end_time,
      max_students, status } = req.body;

    const doc = await Batch.create({
      id,
      batch_code: code,
      name: name.trim(),
      course_id: Number(course_id),
      start_date,
      end_date,
      start_time,
      end_time,
      max_students: Number(max_students),
      enrolled_count: 0,
      status: status || 'Upcoming'
    });

    res.status(201).json(doc);
  })
);

/* ---------------- UPDATE ---------------- */
router.put(
  '/:id',
  protect,
  validators,
  asyncHandler(async (req, res) => {
    if (!checkValidation(req, res) || !checkDates(req, res)) return;

    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid batch id' });

    const { name, course_id, start_date, end_date, start_time, end_time,
      max_students, status } = req.body;

    const updated = await Batch.findOneAndUpdate(
      { id },
      {
        name: name.trim(),
        course_id: Number(course_id),
        start_date, end_date, start_time, end_time,
        max_students: Number(max_students),
        status: status || 'Upcoming'
      },
      { new: true }
    );

    if (!updated) return res.status(404).json({ message: 'Batch not found' });
    res.json(updated);
  })
);

/* ---------------- DELETE ---------------- */
router.delete(
  '/:id',
  protect,
  asyncHandler(async (req, res) => {
    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid batch id' });

    const enrolmentCount = await Enrolment.countDocuments({ batch_id: id });
    if (enrolmentCount > 0) {
      return res.status(409).json({
        message: `Cannot delete: ${enrolmentCount} enrolment(s) exist for this batch.`
      });
    }

    const deleted = await Batch.findOneAndDelete({ id });
    if (!deleted) return res.status(404).json({ message: 'Batch not found' });
    res.json({ message: 'Batch deleted successfully' });
  })
);

module.exports = router;
