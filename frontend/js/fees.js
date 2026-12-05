let collectModal;
let allStudents = [];
let selectedStudent = null;
let currentCalc = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({ active: 'fees.html', title: 'Fee Collection', subtitle: 'Manage student payments easily' });
  collectModal = new bootstrap.Modal(document.getElementById('collectModal'));

  document.getElementById('searchInput').addEventListener('input', debounce(loadDashboard, 300));

  document.getElementById('feeMonths').addEventListener('change', calculatePreview);
  document.getElementById('manualDiscount').addEventListener('input', calculatePreview);
  document.getElementById('gstToggle').addEventListener('change', calculatePreview);
  document.getElementById('confirmPayBtn').addEventListener('click', submitPayment);

  loadDashboard();
});

async function loadDashboard() {
  const body = document.getElementById('studentList');
  const q = document.getElementById('searchInput').value.trim().toLowerCase();

  try {
    const res = await apiRequest('/billing/dashboard');
    allStudents = res;

    const filtered = res.filter(s =>
      s.name.toLowerCase().includes(q) ||
      (s.student_code && s.student_code.toLowerCase().includes(q))
    );

    let totalCollected = 0, totalOutstanding = 0;

    body.innerHTML = filtered.map(s => {
      totalCollected += s.totalPaid || 0;
      totalOutstanding += s.balanceDue || 0;

      const classDetails = s.grade
        ? `Class ${s.grade}${s.board ? ` (${s.board})` : ''}`
        : 'Not set';

      const monthlyFee = s.monthly_fee || 0;

      return `
        <tr>
          <td>
            <div class="d-flex align-items-center gap-2">
              ${avatarHtml(s.photo, s.name)}
              <div>
                <div style="font-weight:600">${escapeHtml(s.name)}</div>
                <small style="color:var(--text-muted)">${escapeHtml(s.student_code)}</small>
              </div>
            </div>
          </td>
          <td><span class="badge-soft neutral">${escapeHtml(classDetails)}</span></td>
          <td style="font-weight:700">${formatCurrency(monthlyFee)}</td>
          <td>${formatCurrency(s.totalBilled || 0)}</td>
          <td style="font-weight:700;color:${(s.balanceDue || 0) > 0 ? 'var(--danger)' : 'var(--success)'}">
            ${formatCurrency(s.balanceDue || 0)}
          </td>
          <td class="text-end">
            <button class="btn btn-sm btn-primary" onclick='openCollectModal(${JSON.stringify(s).replace(/'/g, "&#39;")})'>
              Collect Fee
            </button>
          </td>
        </tr>
      `;
    }).join('');

    document.getElementById('statCollected').textContent = formatCurrency(totalCollected);
    document.getElementById('statOutstanding').textContent = formatCurrency(totalOutstanding);
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="6"><p class="text-danger">${err.message}</p></td></tr>`;
  }
}

function openCollectModal(student) {
  selectedStudent = student;
  document.getElementById('modalStudentName').textContent = student.name;

  // Default cycle from enrollment if available
  const cycle = student.fee_cycle || 3;
  document.getElementById('feeMonths').value = String(cycle);
  document.getElementById('manualDiscount').value = 0;
  document.getElementById('gstToggle').checked = false;
  document.getElementById('amountReceived').value = 0;
  document.getElementById('payRef').value = '';

  // Show outstanding hint
  const hint = document.getElementById('outstandingHint');
  if (hint) {
    if ((student.balanceDue || 0) > 0) {
      hint.innerHTML = `<div class="alert alert-warning py-2 px-3 mb-3" style="font-size:.82rem;border-radius:10px">
        Outstanding balance: <strong>${formatCurrency(student.balanceDue)}</strong><br>
        <small>Payment will be applied to existing unpaid invoices first.</small>
      </div>`;
    } else {
      hint.innerHTML = '';
    }
  }

  calculatePreview();
  collectModal.show();
}

async function calculatePreview() {
  if (!selectedStudent) return;

  const months = parseInt(document.getElementById('feeMonths').value, 10) || 3;
  const discount = parseFloat(document.getElementById('manualDiscount').value) || 0;
  const gst = document.getElementById('gstToggle').checked;

  // Prefer locked monthly fee from enrollment, else fallback by grade
  let baseRate = selectedStudent.monthly_fee || 0;
  if (!baseRate) {
    const rates = { '6': 3500, '7': 4000, '8': 4500, '9': 5500, '10': 7000, '11': 6500, '12': 7000 };
    baseRate = rates[selectedStudent.grade] || 3500;
  }

  try {
    const calc = await apiRequest('/billing/calculate', {
      method: 'POST',
      body: { monthly_rate: baseRate, months, manual_discount: discount, gst_enabled: gst }
    });
    currentCalc = { ...calc, monthly_rate: baseRate, months };

    // If student has outstanding, default amount to outstanding; else to cycle total
    const defaultAmt = (selectedStudent.balanceDue || 0) > 0
      ? selectedStudent.balanceDue
      : calc.grand_total;
    document.getElementById('amountReceived').value = defaultAmt;

    document.getElementById('receiptPreview').innerHTML = `
      <div class="text-center mb-2" style="font-weight:800;font-size:1.1rem">VIPRAALEARNING</div>
      <div style="font-size:.8rem;text-align:center;margin-bottom:10px">Fee Receipt Preview</div>
      <div style="font-size:.85rem;line-height:1.5">
        <div><strong>Student:</strong> ${escapeHtml(selectedStudent.name)}</div>
        <div><strong>Duration:</strong> ${months} Month(s)</div>
        <div><strong>Monthly Rate:</strong> ${formatCurrency(baseRate)}</div>
        ${(selectedStudent.balanceDue || 0) > 0 ? `<div style="color:var(--danger)"><strong>Outstanding:</strong> ${formatCurrency(selectedStudent.balanceDue)}</div>` : ''}
        <hr style="margin:8px 0">
        <div class="d-flex justify-content-between"><span>Base Fee</span> <span>₹${calc.gross_amount}</span></div>
        ${calc.tenure_discount > 0 ? `<div class="d-flex justify-content-between text-danger"><span>Tenure Discount</span> <span>-₹${calc.tenure_discount}</span></div>` : ''}
        ${calc.manual_discount > 0 ? `<div class="d-flex justify-content-between text-danger"><span>Discount</span> <span>-₹${calc.manual_discount}</span></div>` : ''}
        ${gst ? `
          <div class="d-flex justify-content-between"><span>CGST (9%)</span> <span>₹${calc.cgst}</span></div>
          <div class="d-flex justify-content-between"><span>SGST (9%)</span> <span>₹${calc.sgst}</span></div>
        ` : ''}
        <hr style="margin:8px 0">
        <div class="d-flex justify-content-between" style="font-weight:800;font-size:1rem"><span>Cycle Total</span> <span>₹${calc.grand_total}</span></div>
        <div style="font-size:.75rem;color:var(--text-muted);margin-top:6px">
          Payment is applied to unpaid invoices first. Extra amount creates a new receipt.
        </div>
      </div>
    `;
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function submitPayment() {
  if (!selectedStudent || !currentCalc) return;
  const btn = document.getElementById('confirmPayBtn');
  btn.disabled = true; btn.textContent = 'Processing...';

  const amount = parseFloat(document.getElementById('amountReceived').value);
  const mode = document.getElementById('payMode').value;
  const ref = document.getElementById('payRef').value.trim();
  const months = parseInt(document.getElementById('feeMonths').value, 10) || 3;
  const discount = parseFloat(document.getElementById('manualDiscount').value) || 0;
  const gst = document.getElementById('gstToggle').checked;
  const baseRate = currentCalc.monthly_rate || selectedStudent.monthly_fee || 0;

  if (!amount || amount <= 0) {
    toast('Enter a valid amount', 'error');
    btn.disabled = false; btn.textContent = 'Confirm Payment';
    return;
  }

  try {
    const res = await apiRequest('/billing/collect', {
      method: 'POST',
      body: {
        student_id: selectedStudent.id,
        class_level: selectedStudent.grade || '6',
        monthly_rate: baseRate,
        months,
        manual_discount: discount,
        gst_enabled: gst,
        amount_received: amount,
        payment_mode: mode,
        reference_no: ref || null
      }
    });

    const paidCount = (res.paid_invoices || []).length;
    toast(`Payment successful · ${paidCount} invoice(s) updated`);
    collectModal.hide();
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Confirm Payment';
  }
}
