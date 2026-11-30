const NotificationLog = require('../models/NotificationLog');
const { nextId } = require('./counters');

const PROVIDER = (process.env.WHATSAPP_PROVIDER || 'log').toLowerCase();

/* ---------------- Helpers ---------------- */
function normalizeNumber(num) {
  if (!num) return null;
  let n = String(num).replace(/[^\d+]/g, '');
  if (!n) return null;
  if (!n.startsWith('+')) {
    if (n.length === 10) n = '+91' + n;
    else n = '+' + n;
  }
  return n;
}

function formatTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
  if (Number.isNaN(h)) return '';
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 || 12;
  return `${hr}:${String(m || 0).padStart(2, '0')} ${ampm}`;
}

function duration(checkInTime, checkOutTime) {
  if (!checkInTime || !checkOutTime) return '';
  const [ih, im] = String(checkInTime).slice(0, 5).split(':').map(Number);
  const [oh, om] = String(checkOutTime).slice(0, 5).split(':').map(Number);
  if ([ih, im, oh, om].some(Number.isNaN)) return '';
  const mins = Math.max(0, (oh * 60 + om) - (ih * 60 + im));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatDate(ymd) {
  if (!ymd) return '';
  const [y, m, d] = String(ymd).split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${d} ${months[parseInt(m, 10) - 1]} ${y}`;
}

function formatMonth(ym) {
  if (!ym) return '';
  const [y, m] = String(ym).split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m, 10) - 1]} ${y}`;
}

function formatCurrency(n) {
  const num = Number(n || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/* ---------------- Send (low-level) ---------------- */
async function sendRaw(to, message, template = null) {
  if (!to) return { ok: false, error: 'No recipient number' };

  if (PROVIDER === 'log') {
    console.log('\n══════════ WhatsApp (LOG MODE) ══════════');
    console.log('To     :', to);
    if (template) console.log('Template:', template.contentSid, JSON.stringify(template.variables));
    console.log('------ message ------');
    console.log(message);
    console.log('═════════════════════════════════════════\n');
    return { ok: true, provider: 'log' };
  }

  if (PROVIDER === 'meta') {
    if (!process.env.WA_PHONE_ID || !process.env.WA_TOKEN) {
      return { ok: false, error: 'Missing WA_PHONE_ID or WA_TOKEN', provider: 'meta' };
    }
    try {
      const res = await fetch(`https://graph.facebook.com/v20.0/${process.env.WA_PHONE_ID}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: to.replace(/^\+/, ''),
          type: 'text',
          text: { body: message }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, provider: 'meta', error: data.error?.message || `Meta error ${res.status}`, code: data.error?.code };
      return { ok: true, provider: 'meta', message_id: data.messages?.[0]?.id };
    } catch (err) {
      return { ok: false, provider: 'meta', error: err.message };
    }
  }

  if (PROVIDER === 'twilio') {
    if (!process.env.TWILIO_SID || !process.env.TWILIO_TOKEN || !process.env.TWILIO_WA_FROM) {
      return { ok: false, provider: 'twilio', error: 'Missing Twilio env vars' };
    }
    try {
      const auth = Buffer.from(`${process.env.TWILIO_SID}:${process.env.TWILIO_TOKEN}`).toString('base64');
      const params = {
        From: `whatsapp:${process.env.TWILIO_WA_FROM}`,
        To: `whatsapp:${to}`
      };
      if (template && template.contentSid) {
        params.ContentSid = template.contentSid;
        params.ContentVariables = JSON.stringify(template.variables || {});
      } else {
        params.Body = message;
      }
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams(params)
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const friendly = {
          63015: 'Recipient has not joined the sandbox',
          63007: 'Sandbox number mismatch',
          63016: 'Free-form message blocked — must use an approved template',
          21610: 'Recipient opted out'
        };
        return { ok: false, provider: 'twilio', code: data.code, error: friendly[data.code] || data.message || `Twilio error ${res.status}` };
      }
      return { ok: true, provider: 'twilio', message_id: data.sid };
    } catch (err) {
      return { ok: false, provider: 'twilio', error: err.message };
    }
  }

  return { ok: false, error: `Unknown provider: ${PROVIDER}` };
}

/* ---------------- Log ---------------- */
async function logNotification(payload) {
  try {
    const id = await nextId('notificationId');
    await NotificationLog.create({ id, channel: 'WhatsApp', ...payload });
  } catch (e) {
    console.error('Failed to log notification:', e.message);
  }
}

/* ---------------- Attendance events ---------------- */
async function sendCheckIn({ student, batch, attendance }) {
  const to = normalizeNumber(student.parent_mobile);
  if (!to) {
    console.log(`⚠️  No parent_mobile for ${student.student_code} — check-in notification skipped`);
    return { ok: false, error: 'No parent mobile number' };
  }
  const parentName = student.parent_name || 'Parent';
  const arrivedTime = formatTime(attendance.check_in_time);
  const startTime = formatTime(batch.start_time);
  const endTime = formatTime(batch.end_time);

  const message =
`🎓 *vipraalearning*

Dear ${parentName},
Your child *${student.name}* has reached the institute.

📚 Batch: ${batch.name}
🕐 Timing: ${startTime} – ${endTime}
✅ Arrived: ${arrivedTime}

— vipraalearning`;

  const template = process.env.TWILIO_CONTENT_SID_IN
    ? { contentSid: process.env.TWILIO_CONTENT_SID_IN, variables: {
        '1': parentName, '2': student.name, '3': arrivedTime,
        '4': batch.name, '5': startTime, '6': endTime } }
    : null;

  const result = await sendRaw(to, message, template);
  await logNotification({ event: 'check_in', to, student_id: student.id, attendance_id: attendance.id, message, status: result.ok ? 'Sent' : 'Failed', provider: result.provider || PROVIDER, provider_message_id: result.message_id || null, error: result.error || null });
  return result;
}

async function sendCheckOut({ student, batch, attendance }) {
  const to = normalizeNumber(student.parent_mobile);
  if (!to) {
    console.log(`⚠️  No parent_mobile for ${student.student_code} — check-out notification skipped`);
    return { ok: false, error: 'No parent mobile number' };
  }
  const parentName = student.parent_name || 'Parent';
  const arrivedTime = formatTime(attendance.check_in_time);
  const departedTime = formatTime(attendance.check_out_time);
  const startTime = formatTime(batch.start_time);
  const endTime = formatTime(batch.end_time);
  const stay = duration(attendance.check_in_time, attendance.check_out_time);

  const message =
`🎓 *vipraalearning*

Dear ${parentName},
Your child *${student.name}* has left the institute.

📚 Batch: ${batch.name}
🕐 Timing: ${startTime} – ${endTime}
✅ Arrived: ${arrivedTime}
🔔 Departed: ${departedTime}
⏳ Stay: ${stay}

— vipraalearning`;

  const template = process.env.TWILIO_CONTENT_SID_OUT
    ? { contentSid: process.env.TWILIO_CONTENT_SID_OUT, variables: {
        '1': parentName, '2': student.name, '3': departedTime,
        '4': batch.name, '5': startTime, '6': endTime, '7': stay } }
    : null;

  const result = await sendRaw(to, message, template);
  await logNotification({ event: 'check_out', to, student_id: student.id, attendance_id: attendance.id, message, status: result.ok ? 'Sent' : 'Failed', provider: result.provider || PROVIDER, provider_message_id: result.message_id || null, error: result.error || null });
  return result;
}

/* ---------------- Fee reminder ---------------- */
async function sendFeeReminder({ student, course, batch, invoice }) {
  const to = normalizeNumber(student.parent_mobile);
  if (!to) {
    console.log(`⚠️  No parent_mobile for ${student.student_code} — fee reminder skipped`);
    return { ok: false, error: 'No parent mobile number' };
  }

  const parentName = student.parent_name || 'Parent';
  const monthLabel = formatMonth(invoice.billing_month);
  const amountLabel = formatCurrency(invoice.amount);
  const dueDateLabel = formatDate(invoice.due_date);
  const isOverdue = invoice.status === 'Overdue';

  const heading = isOverdue
    ? `The monthly fee for *${student.name}* is now *overdue*.`
    : `This is a friendly reminder that the monthly fee for *${student.name}* is due soon.`;

  const message =
`🎓 *vipraalearning — Fee ${isOverdue ? 'Overdue' : 'Reminder'}*

Dear ${parentName},
${heading}

📚 Course: ${course?.name || '—'}
🗓 Billing Month: ${monthLabel}
💰 Amount: ${amountLabel}
📅 Due Date: ${dueDateLabel}
🧾 Invoice: ${invoice.invoice_code}

${isOverdue
  ? 'Kindly clear the dues at your earliest to avoid interruption in classes.'
  : 'Please pay on time to avoid any interruption in classes.'}

— vipraalearning`;

  const template = process.env.TWILIO_CONTENT_SID_FEE
    ? { contentSid: process.env.TWILIO_CONTENT_SID_FEE, variables: {
        '1': parentName,
        '2': student.name,
        '3': course?.name || '',
        '4': monthLabel,
        '5': amountLabel,
        '6': dueDateLabel,
        '7': invoice.invoice_code,
        '8': isOverdue ? 'overdue' : 'due'
      } }
    : null;

  const result = await sendRaw(to, message, template);
  await logNotification({
    event: 'fee_reminder',
    to,
    student_id: student.id,
    invoice_id: invoice.id,
    message,
    status: result.ok ? 'Sent' : 'Failed',
    provider: result.provider || PROVIDER,
    provider_message_id: result.message_id || null,
    error: result.error || null
  });
  return result;
}

module.exports = {
  sendCheckIn, sendCheckOut, sendFeeReminder,
  normalizeNumber, formatTime, PROVIDER
};
