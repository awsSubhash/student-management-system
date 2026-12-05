const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const Enrolment = require('../models/Enrolment');
const Student = require('../models/Student');
const Course = require('../models/Course');
const Batch = require('../models/Batch');
const FeeEnrollment = require('../models/FeeEnrollment');
const Invoice = require('../models/Invoice');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId, nextCode } = require('../utils/counters');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const validators = [
  body('student_id').isInt({ min: 1 }).withMessage('Student is required'),
  body('course_id').isInt({ min: 1 }).withMessage('Course is required'),
  body('batch_id').isInt({ min: 1 }).withMessage('Batch is required'),
  body('enrolment_date').isISO8601().withMessage('Enrolment date is invalid'),
  body('course_fee').isFloat({ min: 0 }).withMessage('Course fee is invalid'),
  body('discount').optional().isFloat({ min: 0 }).withMessage('Discount is invalid'),
  body('monthly_fee').optional().isFloat({ min: 0 }).withMessage('Monthly fee is invalid'),
  body('fee_cycle').optional().isIn([3, 6, 10]).withMessage('Fee cycle must be 3, 6 or 10 months')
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

function addMonthsDate(dateStr, months) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() + months);
  return d;
}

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
    fee_cycle: e.fee_cycle || 3,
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
  const feeCycle = [3, 6, 10].includes(Number(req.body.fee_cycle))
    ? Number(req.body.fee_cycle)
    : 3;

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
      fee_cycle: feeCycle,
      status: 'Active'
    });
  } catch (err) {
    await Batch.updateOne({ id: batchId }, { $inc: { enrolled_count: -1 } });
    if (err.code === 11000) {
      return res.status(409).json({ message: 'This student already has an active enrolment in this batch' });
    }
    throw err;
  }

  /* ---------- Create PENDING fee invoice in billing system ---------- */
  let feesGenerated = 0;
  if (monthlyFee > 0) {
    try {
      const cycleAmount = Math.round(monthlyFee * feeCycle * 100) / 100;
      const tenureCode = feeCycle === 3 ? '3M' : feeCycle === 6 ? '6M' : 'FULL';
      const discountPct = feeCycle === 6 ? 0.05 : feeCycle === 10 ? 0.08 : 0;
      const tenureDiscount = Math.round(cycleAmount * discountPct * 100) / 100;
      const taxable = cycleAmount - tenureDiscount;
      const grandTotal = taxable; // no GST by default on auto-enrol invoice
      const nextBilling = addMonthsDate(enrolmentDate, feeCycle);

      // Create / reuse FeeEnrollment
      let feeEnr = await FeeEnrollment.findOne({ student_id: studentId, status: 'ACTIVE' });
      if (!feeEnr) {
        feeEnr = await FeeEnrollment.create({
          id: await nextId('feeEnrollmentId'),
          student_id: studentId,
          academic_year: new Date().getFullYear() + '-' + (new Date().getFullYear() + 1),
          class_level: student.grade || course.name || 'N/A',
          board: student.board || 'ALL',
          selected_subjects: student.subjects ? [student.subjects] : [],
          locked_monthly_rate: monthlyFee,
          tenure_code: tenureCode,
          discount_pct: discountPct,
          gst_enabled: false,
          manual_scholarship: 0,
          start_date: new Date(enrolmentDate + 'T00:00:00'),
          next_billing_date: nextBilling,
          status: 'ACTIVE'
        });
      } else {
        // update next billing if needed
        await FeeEnrollment.updateOne(
          { id: feeEnr.id },
          {
            locked_monthly_rate: monthlyFee,
            tenure_code: tenureCode,
            discount_pct: discountPct,
            next_billing_date: nextBilling
          }
        );
      }

      // Create UNPAID Invoice (this is what shows in Fee History)
      const invId = await nextId('invoiceId');
      const invNo = await nextCode('invoiceCode', 'RCPT', 4);

      await Invoice.create({
        id: invId,
        invoice_no: invNo,
        enrollment_id: feeEnr.id,
        student_id: studentId,
        gross_amount: cycleAmount,
        tenure_discount: tenureDiscount,
        manual_scholarship: 0,
        taxable_amount: taxable,
        cgst_amount: 0,
        sgst_amount: 0,
        grand_total: grandTotal,
        amount_paid: 0,
        balance_due: grandTotal,
        due_date: new Date(enrolmentDate + 'T00:00:00'),
        status: 'UNPAID',
        type: 'STANDARD'
      });

      feesGenerated = 1;
    } catch (e) {
      console.error('Pending fee invoice creation failed:', e.message);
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
    fee_cycle: populated.fee_cycle || 3,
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
