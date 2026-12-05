const FeeInvoice = require('../models/FeeInvoice');
const Enrolment = require('../models/Enrolment');
const whatsapp = require('./whatsapp');
const { nextSeq } = require('./counters');

/* ---------------- Config ---------------- */
const getBillingMode = () => (process.env.FEE_BILLING_MODE || 'anniversary').toLowerCase();
const getReminderDaysBefore = () => parseInt(process.env.FEE_REMINDER_DAYS_BEFORE, 10) || 3;
const getReminderRepeatDays = () => {
  const n = parseInt(process.env.FEE_REMINDER_REPEAT_DAYS, 10);
  return Number.isNaN(n) ? 7 : n;
};

/* ---------------- Date helpers ---------------- */
const todayStr = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonth = m - 1 + n;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normalised = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(targetYear, normalised + 1, 0).getDate();
  const targetDay = Math.min(d, lastDay);
  return `${targetYear}-${String(normalised + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

function lastDayOfMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

/* ---------------- Compute next invoice ---------------- */
function computeNextInvoice(enrolment, existingInvoices) {
  const fee = Number(enrolment.monthly_fee) || 0;
  if (fee <= 0) return null;
  if (enrolment.status !== 'Active') return null;

  const cycle = Number(enrolment.fee_cycle) || 3;
  const cycleAmount = Math.round(fee * cycle * 100) / 100;

  if (!existingInvoices.length) {
    return {
      billing_month: enrolment.enrolment_date.slice(0, 7),
      months_covered: cycle,
      period_start: enrolment.enrolment_date,
      period_end: addMonths(enrolment.enrolment_date, cycle),
      due_date: enrolment.enrolment_date,
      proration_factor: 1,
      base_amount: cycleAmount,
      amount: cycleAmount
    };
  }

  const latest = [...existingInvoices].sort((a, b) => b.due_date.localeCompare(a.due_date))[0];
  const nextDue = addMonths(latest.due_date, cycle);

  return {
    billing_month: nextDue.slice(0, 7),
    months_covered: cycle,
    period_start: latest.period_end,
    period_end: addMonths(latest.period_end, cycle),
    due_date: nextDue,
    proration_factor: 1,
    base_amount: cycleAmount,
    amount: cycleAmount
  };
}

/* ---------------- Generate for one enrolment ---------------- */
async function generateInvoicesForEnrolment(enrolment, upToDate = todayStr()) {
  let generated = 0;
  try {
    for (let i = 0; i < 120; i++) {
      const existing = await FeeInvoice.find({ enrolment_id: enrolment.id });
      const next = computeNextInvoice(enrolment, existing);
      if (!next) break;
      if (next.due_date > upToDate) break;

      const already = existing.find(x => x.billing_month === next.billing_month);
      if (already) break;

      const status = next.due_date < upToDate ? 'Overdue' : 'Pending';
      const seq = await nextSeq('feeInvoice');

      await FeeInvoice.create({
        id: seq,
        invoice_code: `INV-${String(seq).padStart(5, '0')}`,
        student_id: enrolment.student_id,
        enrolment_id: enrolment.id,
        course_id: enrolment.course_id,
        batch_id: enrolment.batch_id,
        billing_month: next.billing_month,
        months_covered: next.months_covered || 1,
        period_start: next.period_start,
        period_end: next.period_end,
        base_amount: next.base_amount,
        discount: 0,
        amount: next.amount,
        due_date: next.due_date,
        status
      });
      generated++;
    }
  } catch (err) {
    console.error(`Fee generation failed for enrolment ${enrolment.id}:`, err.message);
  }
  return generated;
}

/* ---------------- Run for all active enrolments ---------------- */
async function generateAllDueInvoices() {
  const today = todayStr();
  const enrolments = await Enrolment.find({ status: 'Active', monthly_fee: { $gt: 0 } });
  let total = 0;
  for (const enr of enrolments) {
    total += await generateInvoicesForEnrolment(enr, today);
  }
  if (total > 0) console.log(`✅ Fee scheduler: generated ${total} invoice(s)`);
  return total;
}

/* ---------------- Mark Pending → Overdue ---------------- */
async function markOverdue() {
  const today = todayStr();
  const res = await FeeInvoice.updateMany(
    { status: 'Pending', due_date: { $lt: today } },
    { status: 'Overdue' }
  );
  if (res.modifiedCount) {
    console.log(`⏰ Fee scheduler: marked ${res.modifiedCount} invoice(s) as Overdue`);
  }
  return res.modifiedCount;
}

/* ---------------- Send reminders ---------------- */
async function sendDueReminders() {
  const daysBefore = getReminderDaysBefore();
  const repeatDays = getReminderRepeatDays();

  const now = new Date();
  const cutoff = new Date(now.getTime() + daysBefore * 86400000);
  const cutoffStr = todayStr(cutoff);

  const dueInvoices = await FeeInvoice.find({
    status: { $in: ['Pending', 'Overdue'] },
    due_date: { $lte: cutoffStr }
  })
    .populate('student')
    .populate('course')
    .populate('batch');

  let sent = 0;
  for (const inv of dueInvoices) {
    const student = inv.student;
    if (!student?.parent_mobile) continue;

    if (inv.reminder_sent_at) {
      if (repeatDays <= 0) continue;
      const daysSince = (now - inv.reminder_sent_at) / 86400000;
      if (daysSince < repeatDays) continue;
    }

    try {
      const result = await whatsapp.sendFeeReminder({
        student,
        course: inv.course,
        batch: inv.batch,
        invoice: inv
      });
      await FeeInvoice.updateOne(
        { id: inv.id },
        { reminder_sent_at: now, $inc: { reminder_count: 1 } }
      );
      if (result.ok) sent++;
    } catch (err) {
      console.error(`Fee reminder failed for invoice ${inv.invoice_code}:`, err.message);
    }
  }
  if (sent > 0) console.log(`📤 Fee scheduler: sent ${sent} reminder(s)`);
  return sent;
}

/* ---------------- Daily runner ---------------- */
async function runDaily() {
  try {
    console.log(`🔄 Fee scheduler running · mode=${getBillingMode()} · ${new Date().toISOString()}`);
    await generateAllDueInvoices();
    await markOverdue();
    await sendDueReminders();
  } catch (err) {
    console.error('Fee scheduler error:', err.message);
  }
}

function startScheduler() {
  const hours = parseInt(process.env.FEE_SCHEDULER_INTERVAL_HOURS, 10) || 6;
  const interval = hours * 60 * 60 * 1000;
  setTimeout(runDaily, 30000);
  setInterval(runDaily, interval);
  console.log(`🗓  Fee scheduler started · mode=${getBillingMode()} · every ${hours}h`);
}

module.exports = {
  getBillingMode,
  generateAllDueInvoices,
  generateInvoicesForEnrolment,
  markOverdue,
  sendDueReminders,
  runDaily,
  startScheduler,
  computeNextInvoice
};
