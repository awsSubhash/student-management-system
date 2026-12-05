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
const { nextId, nextCode } = require('../utils/counters');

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

  const [pendingAgg, overdueAgg, collectedAgg, pendingCount, overdueCount] = await Promise.all([
    FeeInvoice.aggregate([{ $match: { status: { $in: ['Pending', 'Overdue'] } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    FeeInvoice.aggregate([{ $match: { status: 'Overdue' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    FeeInvoice.aggregate([{ $match: { status: 'Paid', billing_month: ym } }, { $group: { _id: null, total: { $sum: '$paid_amount' } } }]),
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

/* ============== COLLECT FEE (MANUAL INVOICE) ============== */
router.post('/collect', protect, asyncHandler(async (req, res) => {
  const { student_id, enrolment_id, monthly_fee, months_covered, discount, payment_method, payment_date, course_id, batch_id } = req.body;

  if (!student_id || !enrolment_id || !monthly_fee || !months_covered) {
    return res.status(400).json({ message: 'Missing required fields' });
  }

  const baseAmount = Number(monthly_fee) * Number(months_covered);
  const discountAmt = Number(discount) || 0;
  const finalAmount = Math.max(0, baseAmount - discountAmt);

  const start = new Date(payment_date || Date.now());
  const end = new Date(start);
  end.setMonth(end.getMonth() + Number(months_covered));
  end.setDate(end.getDate() - 1);

  const startStr = start.toISOString().slice(0, 10);
  const endStr = end.toISOString().slice(0, 10);
  const billingMonth = startStr.slice(0, 7);

  const existing = await FeeInvoice.findOne({ enrolment_id, billing_month: billingMonth });
  if (existing) {
    return res.status(409).json({ message: 'An invoice already exists for this starting month' });
  }

  const id = await nextId('feeInvoice');
  const code = await nextCode('feeInvoiceCode', 'INV', 5);

  const invoice = await FeeInvoice.create({
    id, invoice_code: code, student_id, enrolment_id, course_id, batch_id,
    billing_month: billingMonth, months_covered: Number(months_covered),
    period_start: startStr, period_end: endStr,
    base_amount: baseAmount, discount: discountAmt, amount: finalAmount,
    due_date: startStr, status: 'Paid', paid_at: new Date(),
    paid_date: payment_date || startStr, paid_amount: finalAmount,
    payment_method: payment_method || 'Cash'
  });

  res.status(201).json(invoice);
}));

/* ============== MARK PAID ============== */
router.post('/:id/mark-paid', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  const invoice = await FeeInvoice.findOne({ id });
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
  if (invoice.status === 'Paid') return res.status(400).json({ message: 'Invoice is already marked as paid' });

  const { paid_amount, paid_date, payment_method, payment_notes } = req.body;
  await FeeInvoice.updateOne(
    { id },
    { status: 'Paid', paid_at: new Date(), paid_date, paid_amount: Number(paid_amount), payment_method: payment_method || 'Cash', payment_notes: payment_notes || null }
  );
  res.json({ message: 'Invoice marked as paid' });
}));

/* ============== CANCEL ============== */
router.post('/:id/cancel', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  const invoice = await FeeInvoice.findOne({ id });
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
  if (invoice.status === 'Paid') return res.status(400).json({ message: 'Cannot cancel a paid invoice' });

  await FeeInvoice.updateOne({ id }, { status: 'Cancelled' });
  res.json({ message: 'Invoice cancelled' });
}));

/* ============== SEND REMINDER ============== */
router.post('/:id/remind', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  const inv = await FeeInvoice.findOne({ id }).populate('student').populate('course').populate('batch');
  if (!inv) return res.status(404).json({ message: 'Invoice not found' });
  if (inv.status === 'Paid' || inv.status === 'Cancelled') return res.status(400).json({ message: `Cannot remind on a ${inv.status.toLowerCase()} invoice` });
  if (!inv.student?.parent_mobile) return res.status(400).json({ message: 'Student has no parent WhatsApp number on file' });

  const result = await whatsapp.sendFeeReminder({ student: inv.student, course: inv.course, batch: inv.batch, invoice: inv });
  await FeeInvoice.updateOne({ id }, { reminder_sent_at: new Date(), $inc: { reminder_count: 1 } });

  res.json({ ok: result.ok, error: result.error || null });
}));

/* ============== DELETE ============== */
router.delete('/:id', protect, asyncHandler(async (req, res) => {
  const id = parseIntParam(req.params.id);
  const result = await FeeInvoice.deleteOne({ id });
  if (!result.deletedCount) return res.status(404).json({ message: 'Invoice not found' });
  res.json({ message: 'Invoice deleted' });
}));

module.exports = router;
