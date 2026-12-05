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
   ADMIN: FEE MASTER (Pricing Rules)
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
   SIMPLIFIED DASHBOARD: GET ALL STUDENTS & THEIR FEE STATUS
========================================================= */
router.get('/dashboard', protect, asyncHandler(async (req, res) => {
  const students = await Student.find({ status: 'Active' }).sort({ name: 1 });
  const studentIds = students.map(s => s.id);

  // Get all invoices for these students
  const invoices = await Invoice.find({ student_id: { $in: studentIds } });
  
  const data = students.map(student => {
    const studentInvoices = invoices.filter(i => i.student_id === student.id);
    const totalBilled = studentInvoices.reduce((sum, i) => sum + i.grand_total, 0);
    const totalPaid = studentInvoices.reduce((sum, i) => sum + i.amount_paid, 0);
    const balanceDue = totalBilled - totalPaid;

    return {
      ...student.toJSON(),
      totalBilled,
      totalPaid,
      balanceDue
    };
  });

  res.json(data);
}));

/* =========================================================
   GET STUDENT'S FEE PROFILE & PREVIOUS RECEIPTS
========================================================= */
router.get('/student/:id', protect, asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id);
  const student = await Student.findOne({ id });
  if (!student) return res.status(404).json({ message: 'Student not found' });

  // Find or create their fee enrollment
  let enrollment = await FeeEnrollment.findOne({ student_id: id, status: 'ACTIVE' });
  
  // Get their past invoices/receipts
  const invoices = await Invoice.find({ student_id: id }).sort({ createdAt: -1 });
  const invoiceIds = invoices.map(i => i.id);
  const transactions = await Transaction.find({ invoice_id: { $in: invoiceIds } }).sort({ paid_at: -1 });

  res.json({
    student,
    enrollment,
    invoices,
    transactions
  });
}));

/* =========================================================
   CALCULATE PREVIEW (For the Collect Modal)
========================================================= */
router.post('/calculate', protect, asyncHandler(async (req, res) => {
  const { monthly_rate, months, manual_discount, gst_enabled } = req.body;

  const gross_amount = monthly_rate * months;
  
  // Auto Tenure Discounts
  let tenure_discount = 0;
  if (months === 3) tenure_discount = 0; // 0%
  if (months === 6) tenure_discount = gross_amount * 0.05; // 5%
  if (months === 10) tenure_discount = gross_amount * 0.08; // 8%

  const taxable_amount = gross_amount - tenure_discount - (manual_discount || 0);
  
  let cgst = 0, sgst = 0;
  if (gst_enabled) {
    cgst = taxable_amount * 0.09;
    sgst = taxable_amount * 0.09;
  }
  
  const grand_total = Math.round((taxable_amount + cgst + sgst) * 100) / 100;

  res.json({
    gross_amount,
    tenure_discount,
    manual_discount: manual_discount || 0,
    taxable_amount,
    cgst,
    sgst,
    grand_total
  });
}));

/* =========================================================
   COLLECT FEE (The Only Action the User Needs)
========================================================= */
router.post('/collect', protect, asyncHandler(async (req, res) => {
  const {
    student_id, class_level, monthly_rate, months, 
    manual_discount, gst_enabled, amount_received, payment_mode, reference_no
  } = req.body;

  // 1. Calculate Invoice Math
  const gross_amount = monthly_rate * months;
  let tenure_discount = 0;
  if (months === 6) tenure_discount = gross_amount * 0.05;
  if (months === 10) tenure_discount = gross_amount * 0.08;
  const taxable_amount = gross_amount - tenure_discount - (manual_discount || 0);
  
  let cgst = 0, sgst = 0;
  if (gst_enabled) {
    cgst = taxable_amount * 0.09;
    sgst = taxable_amount * 0.09;
  }
  const grand_total = Math.round((taxable_amount + cgst + sgst) * 100) / 100;

  // 2. Setup/Update Enrollment
  let enrollment = await FeeEnrollment.findOne({ student_id, status: 'ACTIVE' });
  if (!enrollment) {
    const nextBilling = new Date();
    nextBilling.setMonth(nextBilling.getMonth() + months);
    
    enrollment = await FeeEnrollment.create({
      id: await nextId('feeEnrollmentId'),
      student_id,
      academic_year: '2025-2026',
      class_level,
      board: 'ALL',
      selected_subjects: [],
      locked_monthly_rate: monthly_rate,
      tenure_code: months === 3 ? '3M' : months === 6 ? '6M' : 'FULL',
      discount_pct: months === 6 ? 0.05 : months === 10 ? 0.08 : 0,
      gst_enabled,
      manual_scholarship: manual_discount || 0,
      start_date: new Date(),
      next_billing_date: nextBilling
    });
  }

  // 3. Create Invoice (Receipt)
  const invId = await nextId('invoiceId');
  const invNo = await nextCode('invoiceCode', 'RCPT', 4);
  
  const invoice = await Invoice.create({
    id: invId,
    invoice_no: invNo,
    enrollment_id: enrollment.id,
    student_id,
    gross_amount,
    tenure_discount,
    manual_scholarship: manual_discount || 0,
    taxable_amount,
    cgst_amount: cgst,
    sgst_amount: sgst,
    grand_total,
    balance_due: Math.max(0, grand_total - amount_received),
    due_date: new Date(),
    type: 'STANDARD'
  });

  // 4. Record Transaction
  const txnId = await nextId('transactionId');
  await Transaction.create({
    id: txnId,
    invoice_id: invoice.id,
    amount: amount_received,
    payment_mode,
    reference_no
  });

  // 5. Update Invoice Status
  invoice.amount_paid = amount_received;
  if (invoice.balance_due <= 0) invoice.status = 'PAID';
  else if (invoice.amount_paid > 0) invoice.status = 'PARTIAL';
  await invoice.save();

  res.status(201).json({ invoice, message: 'Payment collected successfully' });
}));

module.exports = router;
