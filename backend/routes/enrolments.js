const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const Enrolment = require('../models/Enrolment');
const Student = require('../models/Student');
const Course = require('../models/Course');
const Batch = require('../models/Batch');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId, nextCode } = require('../utils/counters');
const feeScheduler = require('../utils/feeScheduler');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validators = [
  body('student_id').isInt({ min: 1 }).withMessage('Student is required'),
  body('course_id').isInt({ min: 1 }).withMessage('Course is required'),
  body('batch_id').isInt({ min: 1 }).withMessage('Batch is required'),
  body('enrolment_date').isISO8601().withMessage('Enrolment date is invalid'),
  body('course_fee').isFloat({ min: 0 }).withMessage('Course fee is invalid'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('Discount is invalid'),
  body('monthly_fee').optional().isFloat({ min: 0 }).withMessage('Monthly fee is invalid')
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
router.get('/', protect, asyncHandler(async (req, res) => {
  const search = (req.query.search || '').trim();
  const status = (req.query.status || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const query = {};
  if (status) query.status = status;

  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    const [students, courses, batches] = await Promise.all([
      Student.find({ $or: [{ name: re }, { student_code: re }] }).select('id'),
      Course.find({ name: re }).select('id'),
      Batch.find({ name: re }).select('id')
    ]);
    query.$or = [
      { enrolment_code: re },
      { student_id: { $in: students.map(s => s.id) } },
      { course_id:  { $in: courses.map(c => c.id) } },
      { batch_id:   { $in: batches.map(b => b.id) } }
    ];
  }

  const [total, rows] = await Promise.all([
    Enrolment.countDocuments(query),
    Enrolment.find(query).sort({ id: -1 }).skip(offset).limit(limit)
      .populate('student').populate('course').populate('batch')
  ]);

  const data = rows.map(e => ({
    id: e.id,
    enrolment_code: e.enrolment_code,
    student_id: e.student_id,
    course_id: e.course_id,
    batch_id: e.batch_id,
    enrolment_date: e.enrolment_date,
    course_fee: e.course_fee,
    discount: e.discount,
    final_amount: e.final_amount,
    monthly_fee: e.monthly_fee || 0,
    status: e.status,
    student_name: e.student?.name || null,
    student_code: e.student?.student_code || null,
    student_email: e.student?.email || null,
    course_name: e.course?.name || null,
    course_code: e.course?.course_code || null,
    batch_name:  e.batch?.name || null,
    batch_code:  e.batch?.batch_code || null
  }));

  res.json({
    data,
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

/* ---------------- CREATE ---------------- */
router.post('/', protect, validators, asyncHandler(async (req, res) => {
  if (!checkValidation(req, res)) return;

  const studentId = Number(req.body.student_id);
  const courseId  = Number(req.body.course_id);
  const batchId   = Number(req.body.batch_id);
  const enrolmentDate = req.body.enrolment_date;
  const fee = Number(req.body.course_fee);
  const discount = Number(req.body.discount) || 0;
  const monthlyFee = Number(req.body.monthly_fee) || 0;

  if (discount > fee) {
    return res.status(400).json({ message: 'Discount cannot exceed the course fee' });
  }
  const finalAmount = Number((fee - discount).toFixed(2));

  const student = await Student.findOne({ id: studentId });
  if (!student) return res.status(404).json({ message: 'Student not found' });
  if (student.status !== 'Active') {
    return res.status(400).json({ message: 'Only active students can be enrolled' });
  }

  const course = await Course.findOne({ id: courseId });
  if (!course) return res.status(404).json({ message: 'Course not found' });
  if (course.status !== 'Active') {
    return res.status(400).json({ message: 'This course is not active' });
  }

  const batch = await Batch.findOne({ id: batchId });
  if (!batch) return res.status(404).json({ message: 'Batch not found' });
  if (batch.course_id !== courseId) {
    return res.status(400).json({ message: 'Selected batch does not belong to this course' });
  }
  if (['Completed', 'Cancelled'].includes(batch.status)) {
    return res.status(400).json({ message: `Cannot enrol: batch is ${batch.status.toLowerCase()}` });
  }

  const existing = await Enrolment.findOne({
    student_id: studentId, batch_id: batchId, status: 'Active'
  });
  if (existing) {
    return res.status(409).json({ message: 'This student already has an active enrolment in this batch' });
  }

  const reserved = await Batch.findOneAndUpdate(
    { id: batchId, $expr: { $lt: ['$enrolled_count', '$max_students'] } },
    { $inc: { enrolled_count: 1 } },
    { new: true }
  );
  if (!reserved) {
    return res.status(400).json({ message: 'Batch is full. Please choose another batch.' });
  }

  let enrolment;
  try {
    const id = await nextId('enrolmentId');
    const code = await nextCode('enrolmentCode', 'ENR', 5);

    enrolment = await Enrolment.create({
      id,
      enrolment_code: code,
      student_id: studentId,
      course_id: courseId,
      batch_id: batchId,
      enrolment_date: enrolmentDate,
      course_fee: fee,
      discount,
      final_amount: finalAmount,
      monthly_fee: monthlyFee,
      status: 'Active'
    });
  } catch (err) {
    await Batch.updateOne({ id: batchId }, { $inc: { enrolled_count: -1 } });
    if (err.code === 11000) {
      return res.status(409).json({ message: 'This student already has an active enrolment in this batch' });
    }
    throw err;
  }

  /* Auto-generate first fee invoice if monthly_fee is set */
  let feesGenerated = 0;
  if (monthlyFee > 0) {
    try {
      feesGenerated = await feeScheduler.generateInvoicesForEnrolment(enrolment);
    } catch (e) {
      console.error('First invoice generation failed:', e.message);
    }
  }

  const populated = await Enrolment.findById(enrolment._id)
    .populate('student').populate('course').populate('batch');

  res.status(201).json({
    id: populated.id,
    enrolment_code: populated.enrolment_code,
    student_id: populated.student_id,
    course_id: populated.course_id,
    batch_id: populated.batch_id,
    enrolment_date: populated.enrolment_date,
    course_fee: populated.course_fee,
    discount: populated.discount,
    final_amount: populated.final_amount,
    monthly_fee: populated.monthly_fee || 0,
    status: populated.status,
    student_name: populated.student?.name,
    student_code: populated.student?.student_code,
    course_name: populated.course?.name,
    batch_name: populated.batch?.name,
    fees_generated: feesGenerated
  });
}));

/* ---------------- UPDATE STATUS ---------------- */
router.patch(
  '/:id/status',
  protect,
  body('status').isIn(['Active', 'Completed', 'Cancelled']).withMessage('Invalid status'),
  asyncHandler(async (req, res) => {
    if (!checkValidation(req, res)) return;

    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid enrolment id' });

    const newStatus = req.body.status;
    const enrolment = await Enrolment.findOne({ id });
    if (!enrolment) return res.status(404).json({ message: 'Enrolment not found' });
    if (enrolment.status === newStatus) return res.json({ message: 'Enrolment status unchanged' });

    if (enrolment.status === 'Active' && newStatus !== 'Active') {
      await Batch.updateOne({ id: enrolment.batch_id }, { $inc: { enrolled_count: -1 } });
      await Enrolment.updateOne({ id }, { status: newStatus });
    } else if (enrolment.status !== 'Active' && newStatus === 'Active') {
      const reserved = await Batch.findOneAndUpdate(
        { id: enrolment.batch_id, $expr: { $lt: ['$enrolled_count', '$max_students'] } },
        { $inc: { enrolled_count: 1 } },
        { new: true }
      );
      if (!reserved) return res.status(400).json({ message: 'Batch is full' });
      await Enrolment.updateOne({ id }, { status: newStatus });
    } else {
      await Enrolment.updateOne({ id }, { status: newStatus });
    }

    res.json({ message: 'Enrolment status updated' });
  })
);

/* ---------------- DELETE ---------------- */
router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid enrolment id' });

  const enrolment = await Enrolment.findOne({ id });
  if (!enrolment) return res.status(404).json({ message: 'Enrolment not found' });

  if (enrolment.status === 'Active') {
    await Batch.updateOne({ id: enrolment.batch_id }, { $inc: { enrolled_count: -1 } });
  }
  await Enrolment.deleteOne({ id });

  res.json({ message: 'Enrolment deleted successfully' });
}));

module.exports = router;
