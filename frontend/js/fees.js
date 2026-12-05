let collectModal;
let allStudents = [];
let selectedStudent = null;
let currentCalc = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({ active: 'fees.html', title: 'Fee Collection', subtitle: 'Manage student payments easily' });
  collectModal = new bootstrap.Modal(document.getElementById('collectModal'));

  document.getElementById('searchInput').addEventListener('input', debounce(loadDashboard, 300));
  
  // Modal listeners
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
    // Re-uses the /billing/dashboard endpoint
    const res = await apiRequest('/billing/dashboard');
    allStudents = res;

    const filtered = res.filter(s => 
      s.name.toLowerCase().includes(q) || 
      (s.student_code && s.student_code.toLowerCase().includes(q))
    );

    let totalCollected = 0, totalOutstanding = 0;
    
    body.innerHTML = filtered.map(s => {
      totalCollected += s.totalPaid;
      totalOutstanding += s.balanceDue;

      // Try to guess class from their course, or default to '-'
      const classDetails = s.grade ? `Class ${s.grade} ${s.board ? `(${s.board})` : ''}` : 'Not set';
      
      // Get their monthly fee (default 0 if no enrollment yet)
      // In a real scenario, you'd fetch this from FeeEnrollment, but we simplify here
      const monthlyFee = s.class_level ? getMonthlyRate(s.class_level) : 0; 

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
          <td><span class="badge-soft neutral">${classDetails}</span></td>
          <td style="font-weight:700">${formatCurrency(monthlyFee)}</td>
          <td>${formatCurrency(s.totalBilled)}</td>
          <td style="font-weight:700;color:${s.balanceDue > 0 ? 'var(--danger)' : 'var(--success)'}">
            ${formatCurrency(s.balanceDue)}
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

// Map class level to default rate (fallback if not enrolled yet)
function getMonthlyRate(cls) {
  const rates = { '6': 3500, '7': 4000, '8': 4500, '9': 5500, '10': 7000, '11': 6500, '12': 7000 };
  return rates[cls] || 0;
}

function openCollectModal(student) {
  selectedStudent = student;
  document.getElementById('modalStudentName').textContent = student.name;
  document.getElementById('feeMonths').value = '1';
  document.getElementById('manualDiscount').value = 0;
  document.getElementById('gstToggle').checked = false;
  document.getElementById('amountReceived').value = 0;
  document.getElementById('payRef').value = '';
  
  calculatePreview();
  collectModal.show();
}

async function calculatePreview() {
  if (!selectedStudent) return;
  
  const months = parseInt(document.getElementById('feeMonths').value);
  const discount = parseFloat(document.getElementById('manualDiscount').value) || 0;
  const gst = document.getElementById('gstToggle').checked;
  const baseRate = getMonthlyRate(selectedStudent.grade || '6'); // Default to class 6 if unknown

  try {
    const calc = await apiRequest('/billing/calculate', {
      method: 'POST',
      body: { monthly_rate: baseRate, months, manual_discount: discount, gst_enabled: gst }
    });
    currentCalc = calc;

    // Auto-fill amount received to the total
    document.getElementById('amountReceived').value = calc.grand_total;

    // Render receipt
    document.getElementById('receiptPreview').innerHTML = `
      <div class="text-center mb-2" style="font-weight:800;font-size:1.1rem">VIPRAALEARNING</div>
      <div style="font-size:.8rem;text-align:center;margin-bottom:10px">Fee Receipt Preview</div>
      <div style="font-size:.85rem;line-height:1.5">
        <div><strong>Student:</strong> ${escapeHtml(selectedStudent.name)}</div>
        <div><strong>Duration:</strong> ${months} Month(s)</div>
        <hr style="margin:8px 0">
        <div class="d-flex justify-content-between"><span>Base Fee</span> <span>₹${calc.gross_amount}</span></div>
        ${calc.tenure_discount > 0 ? `<div class="d-flex justify-content-between text-danger"><span>Tenure Discount</span> <span>-₹${calc.tenure_discount}</span></div>` : ''}
        ${calc.manual_discount > 0 ? `<div class="d-flex justify-content-between text-danger"><span>Discount</span> <span>-₹${calc.manual_discount}</span></div>` : ''}
        ${gst ? `
          <div class="d-flex justify-content-between"><span>CGST (9%)</span> <span>₹${calc.cgst}</span></div>
          <div class="d-flex justify-content-between"><span>SGST (9%)</span> <span>₹${calc.sgst}</span></div>
        ` : ''}
        <hr style="margin:8px 0">
        <div class="d-flex justify-content-between" style="font-weight:800;font-size:1rem"><span>Total</span> <span>₹${calc.grand_total}</span></div>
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
  const months = parseInt(document.getElementById('feeMonths').value);
  const discount = parseFloat(document.getElementById('manualDiscount').value) || 0;
  const gst = document.getElementById('gstToggle').checked;
  const baseRate = getMonthlyRate(selectedStudent.grade || '6');

  try {
    await apiRequest('/billing/collect', {
      method: 'POST',
      body: {
        student_id: selectedStudent.id,
        class_level: selectedStudent.grade || '6',
        monthly_rate: baseRate,
        months: months,
        manual_discount: discount,
        gst_enabled: gst,
        amount_received: amount,
        payment_mode: mode,
        reference_no: ref
      }
    });
    
    toast('Payment collected successfully!');
    collectModal.hide();
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Confirm Payment';
  }
}
