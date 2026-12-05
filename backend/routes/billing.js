const router = require('express').Router();
const FeeMaster = require('../models/FeeMaster');
const FeeEnrollment = require('../models/FeeEnrollment');
const Invoice = require('../models/Invoice');
const Transaction = require('../models/Transaction');
const Student = require('../models/Student');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middleware/auth');
const { nextId, nextCode } = require('../utils/counters');

/* =========================================================
   ADMIN: FEE MASTER
========================================================= */
router.get('/master', protect, asyncHandler(async (req, res) => {
  const rules = await FeeMaster.find().sort({ class_level: 1, board: 1 });
  res.json(rules);
}));

router.put('/master/:id', protect, asyncHandler(async (req, res) => {
  const updated = await FeeMaster.findOneAndUpdate(
    { id: parseInt(req.params.id) },
    { monthly_rate: Number(req.body.monthly_rate) },
    { new: true }
  );
  res.json(updated);
}));

/* =========================================================
   DASHBOARD — includes monthly fee from FeeEnrollment
========================================================= */
router.get('/dashboard', protect, asyncHandler(async (req, res) => {
  const students = await Student.find({ status: 'Active' }).sort({ name: 1 });
  const studentIds = students.map(s => s.id);

  const [invoices, enrollments] = await Promise.all([
    Invoice.find({ student_id: { $in: studentIds } }),
    FeeEnrollment.find({ student_id: { $in: studentIds }, status: 'ACTIVE' })
  ]);

  const enrollmentMap = {};
  enrollments.forEach(e => { enrollmentMap[e.student_id] = e; });

  const data = students.map(student => {
    const studentInvoices = invoices.filter(i => i.student_id === student.id);
    const totalBilled = studentInvoices.reduce((sum, i) => sum + (i.grand_total || 0), 0);
    const totalPaid = studentInvoices.reduce((sum, i) => sum + (i.amount_paid || 0), 0);
    // Prefer sum of balance_due on open invoices (handles partial correctly)
    const balanceDue = studentInvoices
      .filter(i => i.status !== 'PAID')
      .reduce((sum, i) => sum + (i.balance_due || 0), 0);

    const enr = enrollmentMap[student.id];

    return {
      ...student.toJSON(),
      totalBilled,
      totalPaid,
      balanceDue,
      monthly_fee: enr ? enr.locked_monthly_rate : 0,
      fee_cycle: enr
        ? (enr.tenure_code === '3M' ? 3 : enr.tenure_code === '6M' ? 6 : 10)
        : null,
      next_billing_date: enr ? enr.next_billing_date : null
    };
  });

  res.json(data);
}));

/* =========================================================
   STUDENT FEE PROFILE
========================================================= */
router.get('/student/:id', protect, asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id);
  const student = await Student.findOne({ id });
  if (!student) return res.status(404).json({ message: 'Student not found' });

  const enrollment = await FeeEnrollment.findOne({ student_id: id, status: 'ACTIVE' });
  const invoices = await Invoice.find({ student_id: id }).sort({ createdAt: -1 });
  const invoiceIds = invoices.map(i => i.id);
  const transactions = await Transaction.find({ invoice_id: { $in: invoiceIds } }).sort({ paid_at: -1 });

  res.json({ student, enrollment, invoices, transactions });
}));

/* =========================================================
   CALCULATE PREVIEW
========================================================= */
router.post('/calculate', protect, asyncHandler(async (req, res) => {
  const { monthly_rate, months, manual_discount, gst_enabled } = req.body;

  const gross_amount = Number(monthly_rate) * Number(months);
  let tenure_discount = 0;
  if (Number(months) === 6) tenure_discount = gross_amount * 0.05;
  if (Number(months) === 10) tenure_discount = gross_amount * 0.08;

  const taxable_amount = Math.max(0, gross_amount - tenure_discount - (Number(manual_discount) || 0));

  let cgst = 0, sgst = 0;
  if (gst_enabled) {
    cgst = taxable_amount * 0.09;
    sgst = taxable_amount * 0.09;
  }

  const grand_total = Math.round((taxable_amount + cgst + sgst) * 100) / 100;

  res.json({
    gross_amount,
    tenure_discount,
    manual_discount: Number(manual_discount) || 0,
    taxable_amount,
    cgst,
    sgst,
    grand_total
  });
}));

/* =========================================================
   COLLECT FEE
   - If unpaid invoices exist → apply payment to them (FIFO)
   - Only create a NEW invoice when paying advance / no dues
========================================================= */
router.post('/collect', protect, asyncHandler(async (req, res) => {
  const {
    student_id,
    class_level,
    monthly_rate,
    months,
    manual_discount,
    gst_enabled,
    amount_received,
    payment_mode,
    reference_no,
    force_new // optional: true = always create new invoice (advance pay)
  } = req.body;

  const studentId = Number(student_id);
  let remaining = Number(amount_received) || 0;
  if (remaining <= 0) {
    return res.status(400).json({ message: 'Amount received must be greater than 0' });
  }

  const paidInvoices = [];

  // 1) Pay existing UNPAID / PARTIAL invoices first (oldest first)
  if (!force_new) {
    const openInvoices = await Invoice.find({
      student_id: studentId,
      status: { $in: ['UNPAID', 'PARTIAL'] }
    }).sort({ due_date: 1, id: 1 });

    for (const inv of openInvoices) {
      if (remaining <= 0) break;

      const need = inv.balance_due || Math.max(0, inv.grand_total - (inv.amount_paid || 0));
      if (need <= 0) continue;

      const payNow = Math.min(remaining, need);

      // Record transaction
      await Transaction.create({
        id: await nextId('transactionId'),
        invoice_id: inv.id,
        amount: payNow,
        payment_mode: payment_mode || 'CASH',
        reference_no: reference_no || null
      });

      inv.amount_paid = (inv.amount_paid || 0) + payNow;
      inv.balance_due = Math.max(0, inv.grand_total - inv.amount_paid);
      if (inv.balance_due <= 0) {
        inv.status = 'PAID';
        inv.balance_due = 0;
      } else {
        inv.status = 'PARTIAL';
      }
      await inv.save();

      paidInvoices.push({
        invoice_no: inv.invoice_no,
        paid_now: payNow,
        status: inv.status
      });

      remaining -= payNow;
    }
  }

  // 2) If money left (or force_new) → create NEW invoice for this cycle
  let newInvoice = null;
  if (remaining > 0 || force_new) {
    const rate = Number(monthly_rate) || 0;
    const m = Number(months) || 3;
    const gross_amount = rate * m;
    let tenure_discount = 0;
    if (m === 6) tenure_discount = gross_amount * 0.05;
    if (m === 10) tenure_discount = gross_amount * 0.08;
    const taxable_amount = Math.max(0, gross_amount - tenure_discount - (Number(manual_discount) || 0));

    let cgst = 0, sgst = 0;
    if (gst_enabled) {
      cgst = taxable_amount * 0.09;
      sgst = taxable_amount * 0.09;
    }
    const grand_total = Math.round((taxable_amount + cgst + sgst) * 100) / 100;

    // Ensure FeeEnrollment exists / update next billing
    let enrollment = await FeeEnrollment.findOne({ student_id: studentId, status: 'ACTIVE' });
    const nextBilling = new Date();
    nextBilling.setMonth(nextBilling.getMonth() + m);

    if (!enrollment) {
      enrollment = await FeeEnrollment.create({
        id: await nextId('feeEnrollmentId'),
        student_id: studentId,
        academic_year: new Date().getFullYear() + '-' + (new Date().getFullYear() + 1),
        class_level: class_level || 'N/A',
        board: 'ALL',
        selected_subjects: [],
        locked_monthly_rate: rate,
        tenure_code: m === 3 ? '3M' : m === 6 ? '6M' : 'FULL',
        discount_pct: m === 6 ? 0.05 : m === 10 ? 0.08 : 0,
        gst_enabled: !!gst_enabled,
        manual_scholarship: Number(manual_discount) || 0,
        start_date: new Date(),
        next_billing_date: nextBilling,
        status: 'ACTIVE'
      });
    } else {
      await FeeEnrollment.updateOne(
        { id: enrollment.id },
        {
          locked_monthly_rate: rate || enrollment.locked_monthly_rate,
          tenure_code: m === 3 ? '3M' : m === 6 ? '6M' : 'FULL',
          next_billing_date: nextBilling
        }
      );
    }

    // Amount applied to this new invoice
    const applied = force_new ? Number(amount_received) || 0 : remaining;
    const balance = Math.max(0, grand_total - applied);

    const invId = await nextId('invoiceId');
    const invNo = await nextCode('invoiceCode', 'RCPT', 4);

    newInvoice = await Invoice.create({
      id: invId,
      invoice_no: invNo,
      enrollment_id: enrollment.id,
      student_id: studentId,
      gross_amount,
      tenure_discount,
      manual_scholarship: Number(manual_discount) || 0,
      taxable_amount,
      cgst_amount: cgst,
      sgst_amount: sgst,
      grand_total,
      amount_paid: applied,
      balance_due: balance,
      due_date: new Date(),
      status: balance <= 0 ? 'PAID' : (applied > 0 ? 'PARTIAL' : 'UNPAID'),
      type: 'STANDARD'
    });

    if (applied > 0) {
      await Transaction.create({
        id: await nextId('transactionId'),
        invoice_id: newInvoice.id,
        amount: applied,
        payment_mode: payment_mode || 'CASH',
        reference_no: reference_no || null
      });
    }

    paidInvoices.push({
      invoice_no: newInvoice.invoice_no,
      paid_now: applied,
      status: newInvoice.status,
      is_new: true
    });
  }

  res.status(201).json({
    message: 'Payment processed successfully',
    paid_invoices: paidInvoices,
    new_invoice: newInvoice
  });
}));

/* =========================================================
   PAY A SPECIFIC INVOICE (from student profile)
========================================================= */
router.post('/invoices/:id/pay', protect, asyncHandler(async (req, res) => {
  const invId = parseInt(req.params.id);
  const { amount_received, payment_mode, reference_no } = req.body;

  const invoice = await Invoice.findOne({ id: invId });
  if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
  if (invoice.status === 'PAID') {
    return res.status(400).json({ message: 'Invoice is already paid' });
  }

  const pay = Number(amount_received);
  if (!pay || pay <= 0) {
    return res.status(400).json({ message: 'Invalid amount' });
  }

  const need = invoice.balance_due || Math.max(0, invoice.grand_total - (invoice.amount_paid || 0));
  const payNow = Math.min(pay, need);

  await Transaction.create({
    id: await nextId('transactionId'),
    invoice_id: invoice.id,
    amount: payNow,
    payment_mode: payment_mode || 'CASH',
    reference_no: reference_no || null
  });

  invoice.amount_paid = (invoice.amount_paid || 0) + payNow;
  invoice.balance_due = Math.max(0, invoice.grand_total - invoice.amount_paid);
  invoice.status = invoice.balance_due <= 0 ? 'PAID' : 'PARTIAL';
  await invoice.save();

  res.json({ message: 'Payment recorded', invoice });
}));

module.exports = router;
