const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const Course = require('../models/Course');
const Batch = require('../models/Batch');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId } = require('../utils/counters');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validators = [
  body('course_code').trim().notEmpty().withMessage('Course code is required')
    .isLength({ max: 30 }).withMessage('Course code is too long'),
  body('name').trim().notEmpty().withMessage('Course name is required')
    .isLength({ max: 150 }).withMessage('Course name is too long'),
  body('duration').trim().notEmpty().withMessage('Duration is required'),
  body('fee').isFloat({ min: 0 }).withMessage('Fee must be a positive number'),
  body('status').optional().isIn(['Active', 'Inactive']).withMessage('Status is invalid')
];

const checkValidation = (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ message: errors.array()[0].msg });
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
    const status = (req.query.status || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;

    const query = {};
    if (search) {
      const re = new RegExp(escapeRegex(search), 'i');
      query.$or = [{ name: re }, { course_code: re }];
    }
    if (status) query.status = status;

    const [total, rows] = await Promise.all([
      Course.countDocuments(query),
      Course.find(query).sort({ id: -1 }).skip(offset).limit(limit)
    ]);

    /* Batch counts for this page */
    const courseIds = rows.map(c => c.id);
    const counts = await Batch.aggregate([
      { $match: { course_id: { $in: courseIds } } },
      { $group: { _id: '$course_id', count: { $sum: 1 } } }
    ]);
    const countMap = Object.fromEntries(counts.map(c => [c._id, c.count]));

    const data = rows.map(c => ({ ...c.toJSON(), batch_count: countMap[c.id] || 0 }));

    res.json({
      data,
      pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
    });
  })
);

/* ---------------- ACTIVE COURSES (dropdowns) ---------------- */
router.get(
  '/active',
  protect,
  asyncHandler(async (req, res) => {
    const rows = await Course.find({ status: 'Active' })
      .sort({ name: 1 })
      .select('-createdAt -updatedAt');
    res.json(rows);
  })
);

/* ---------------- SINGLE ---------------- */
router.get(
  '/:id',
  protect,
  asyncHandler(async (req, res) => {
    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid course id' });

    const course = await Course.findOne({ id });
    if (!course) return res.status(404).json({ message: 'Course not found' });
    res.json(course);
  })
);

/* ---------------- CREATE ---------------- */
router.post(
  '/',
  protect,
  validators,
  asyncHandler(async (req, res) => {
    if (!checkValidation(req, res)) return;

    const { course_code, name, description, duration, fee, status } = req.body;
    const id = await nextId('courseId');

    const doc = await Course.create({
      id,
      course_code: course_code.trim().toUpperCase(),
      name: name.trim(),
      description: description || null,
      duration: duration.trim(),
      fee: Number(fee),
      status: status || 'Active'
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
    if (!checkValidation(req, res)) return;

    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid course id' });

    const { course_code, name, description, duration, fee, status } = req.body;
    const updated = await Course.findOneAndUpdate(
      { id },
      {
        course_code: course_code.trim().toUpperCase(),
        name: name.trim(),
        description: description || null,
        duration: duration.trim(),
        fee: Number(fee),
        status: status || 'Active'
      },
      { new: true }
    );

    if (!updated) return res.status(404).json({ message: 'Course not found' });
    res.json(updated);
  })
);

/* ---------------- DELETE ---------------- */
router.delete(
  '/:id',
  protect,
  asyncHandler(async (req, res) => {
    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid course id' });

    const batchCount = await Batch.countDocuments({ course_id: id });
    if (batchCount > 0) {
      return res.status(409).json({
        message: `Cannot delete: ${batchCount} batch(es) are linked to this course.`
      });
    }

    const deleted = await Course.findOneAndDelete({ id });
    if (!deleted) return res.status(404).json({ message: 'Course not found' });
    res.json({ message: 'Course deleted successfully' });
  })
);

module.exports = router;
