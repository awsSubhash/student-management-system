const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const FeeInvoice = require('../models/FeeInvoice');
const Enrolment = require('../models/Enrolment');
const Student = require('../models/Student');
const Course = require('../models/Course');
const Batch = require('../models/Batch');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const scheduler = require('../utils/feeScheduler');
const whatsapp = require('../utils/whatsapp');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseIntParam = (raw) => {
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? null : n;
};

/* ============== LIST ============== */
router.get('/', protect, asyncHandler(async (req, res) => {
  const status = (req.query.status || '').trim();
  const month = (req.query.month || '').trim();
  const search = (req.query.search || '').trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const offset = (page - 1) * limit;

  const query = {};
  if (status) query.status = status;
  if (month) query.billing_month = month;

  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    const [students, courses] = await Promise.all([
      Student.find({ $or: [{ name: re }, { student_code: re }] }).select('id'),
      Course.find({ name: re }).select('id')
    ]);
    query.$or = [
      { invoice_code: re },
      { student_id: { $in: students.map(s => s.id) } },
      { course_id:  { $in: courses.map(c => c.id) } }
    ];
  }

  const [total, rows] = await Promise.all([
    FeeInvoice.countDocuments(query),
    FeeInvoice.find(query).sort({ due_date: -1, id: -1 }).skip(offset).limit(limit)
      .populate('student').populate('course').populate('batch')
  ]);

  const data = rows.map(inv => ({
    ...inv.toJSON(),
    student_name: inv.student?.name || null,
    student_code: inv.student?.student_code || null,
    student_photo: inv.student?.photo || null,
    parent_name: inv.student?.parent_name || null,
    parent_mobile: inv.student?.parent_mobile || null,
    course_name: inv.course?.name || null,
    course_code: inv.course?.course_code || null,
    batch_name: inv.batch?.name || null,
    batch_code: inv.batch?.batch_code || null
  }));

  res.json({
    data,
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

/* ============== STATS ============== */
router.get('/stats', protect, asyncHandler(async (req, res) => {
  const monthStart = new Date();
  const ym = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}`;

  const [
    pendingAgg,
    overdueAgg,
    collectedAgg,
    pendingCount,
    overdueCount
  ] = await Promise.all([
    FeeInvoice.aggregate([
      { $match: { status: { $in: ['Pending', 'Overdue'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    FeeInvoice.aggregate([
      { $match: { status: 'Overdue' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    FeeInvoice.aggregate([
      { $match: { status: 'Paid', billing_month: ym } },
      { $group: { _id: null, total: { $sum: '$paid_amount' } } }
    ]),
    FeeInvoice.countDocuments({ status: 'Pending' }),
    FeeInvoice.countDocuments({ status: 'Overdue' })
  ]);

  res.json({
    billingMode: scheduler.getBillingMode(),
    totalPendingAmount: pendingAgg[0]?.total || 0,
    totalOverdueAmount: overdueAgg[0]?.total || 0,
    collectedThisMonth: collectedAgg[0]?.total || 0,
    currentMonth: ym,
    pendingCount,
    overdueCount
  });
}));

/* ============== STUDENT INVOICES ============== */
router.get('/student/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid student id' });

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  const [total, rows] = await Promise.all([
    FeeInvoice.countDocuments({ student_id: id }),
    FeeInvoice.find({ student_id: id }).sort({ due_date: -1, id: -1 }).skip(offset).limit(limit)
      .populate('course').populate('batch')
  ]);

  res.json({
    data: rows.map(inv => ({
      ...inv.toJSON(),
      course_name: inv.course?.name || null,
      course_code: inv.course?.course_code || null,
      batch_name: inv.batch?.name || null,
      batch_code: inv.batch?.batch_code || null
    })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) }
  });
}));

/* ============== GENERATE FOR ONE ENROLMENT ============== */
router.post('/generate/:enrolmentId', protect, asyncHandler(async (req, res) => {
  const enrolmentId = parseIntParam(req.params.enrolmentId);
  if (enrolmentId === null) return res.status(400).json({ message: 'Invalid enrolment id' });

  const enrolment = await Enrolment.findOne({ id: enrolmentId });
  if (!enrolment) return res.status(404).json({ message: 'Enrolment not found' });
  if (!enrolment.monthly_fee || enrolment.monthly_fee <= 0) {
    return res.status(400).json({ message: 'This enrolment has no monthly fee set' });
  }

  const generated = await scheduler.generateInvoicesForEnrolment(enrolment);
  res.json({ generated });
}));

/* ============== GENERATE FOR ALL ============== */
router.post('/generate', protect, asyncHandler(async (req, res) => {
  const generated = await scheduler.generateAllDueInvoices();
  res.json({ generated });
}));

/* ============== MARK PAID ============== */
router.post(
  '/:id/mark-paid',
  protect,
  [
    body('paid_amount').isFloat({ min: 0 }).withMessage('Paid amount is required'),
    body('paid_date').isISO8601().withMessage('Paid date is invalid'),
    body('payment_method').optional().isString().isLength({ max: 30 }),
    body('payment_notes').optional().isString().isLength({ max: 500 })
  ],
  asyncHandler(async (req, res) => {
    const errs = validationResult(req);
    if (!errs.isEmpty()) return res.status(400).json({ message: errs.array()[0].msg });

    const id = parseIntParam(req.params.id);
    if (id === null) return res.status(400).json({ message: 'Invalid invoice id' });

    const invoice = await FeeInvoice.findOne({ id });
    if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
    if (invoice.status === 'Paid') {
      return res.status(400).json({ message: 'Invoice is already marked as paid' });
    }

    const { paid_amount, paid_date, payment_method, payment_notes } = req.body;
    const paidAt = new Date();
    await FeeInvoice.updateOne(
      { id },
      {
        status: 'Paid',
        paid_at: paidAt,
        paid_date,
        paid_amount: Number(paid_amount),
        payment_method: payment_method || 'Cash',
        payment_notes: payment_notes || null
      }
    );
    const updated = await FeeInvoice.findOne({ id });
    res.json(updated);
  })
);

/* ============== CANCEL ============== */
router.post('/:id/cancel', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid invoice id' });

  const invoice = await FeeInvoice.findOne({ id });
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
  if (invoice.status === 'Paid') {
    return res.status(400).json({ message: 'Cannot cancel a paid invoice' });
  }
  await FeeInvoice.updateOne({ id }, { status: 'Cancelled' });
  res.json({ message: 'Invoice cancelled' });
}));

/* ============== SEND REMINDER NOW ============== */
router.post('/:id/remind', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid invoice id' });

  const inv = await FeeInvoice.findOne({ id }).populate('student').populate('course').populate('batch');
  if (!inv) return res.status(404).json({ message: 'Invoice not found' });
  if (inv.status === 'Paid' || inv.status === 'Cancelled') {
    return res.status(400).json({ message: `Cannot remind on a ${inv.status.toLowerCase()} invoice` });
  }
  if (!inv.student) return res.status(400).json({ message: 'Student not found for this invoice' });
  if (!inv.student.parent_mobile) {
    return res.status(400).json({ message: 'Student has no parent WhatsApp number on file' });
  }

  const result = await whatsapp.sendFeeReminder({
    student: inv.student, course: inv.course, batch: inv.batch, invoice: inv
  });

  await FeeInvoice.updateOne(
    { id },
    { reminder_sent_at: new Date(), $inc: { reminder_count: 1 } }
  );

  res.json({ ok: result.ok, error: result.error || null });
}));

/* ============== DELETE ============== */
router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  if (id === null) return res.status(400).json({ message: 'Invalid invoice id' });
  const result = await FeeInvoice.deleteOne({ id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Invoice not found' });
  res.json({ message: 'Invoice deleted' });
}));

module.exports = router;
