let markPaidModal;
let currentPage = 1, currentStatus = '', currentMonth = '', currentSearch = '';
let activeInvoice = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'fees.html',
    title: 'Fees',
    subtitle: 'Monthly invoices, dues and reminders'
  });

  markPaidModal = new bootstrap.Modal(document.getElementById('markPaidModal'));

  document.getElementById('monthFilter').addEventListener('change', (e) => {
    currentMonth = e.target.value; currentPage = 1; loadInvoices();
  });
  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim(); currentPage = 1; loadInvoices();
  }, 350));
  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value; currentPage = 1; loadInvoices();
  });
  document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('monthFilter').value = '';
    document.getElementById('searchInput').value = '';
    document.getElementById('statusFilter').value = '';
    currentMonth = ''; currentSearch = ''; currentStatus = ''; currentPage = 1;
    loadInvoices();
  });

  document.getElementById('generateBtn').addEventListener('click', generateAll);
  document.getElementById('markPaidForm').addEventListener('submit', submitPaid);

  loadStats();
  loadInvoices();
});

/* ================ STATS ================ */
async function loadStats() {
  try {
    const s = await apiRequest('/fees/stats');
    document.getElementById('statPendingCount').textContent = s.pendingCount;
    document.getElementById('statOverdueCount').textContent = s.overdueCount;
    document.getElementById('statPendingAmount').textContent = formatCurrency(s.totalPendingAmount);
    document.getElementById('statCollected').textContent = formatCurrency(s.collectedThisMonth);
    document.getElementById('billingModeLabel').textContent =
      s.billingMode === 'anniversary' ? 'Anniversary (join date)' : 'Fixed (1st of month)';
  } catch (err) { /* silent */ }
}

/* ================ LIST ================ */
async function loadInvoices() {
  const body = document.getElementById('feesBody');
  body.innerHTML = `<tr><td colspan="8"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      status: currentStatus, month: currentMonth, search: currentSearch,
      page: currentPage, limit: 10
    });
    const res = await apiRequest('/fees?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} invoice${res.pagination.total !== 1 ? 's' : ''} found`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="8">
        <div class="empty-state">
          <i data-lucide="receipt"></i>
          <p>No invoices found. Click <strong>Generate Invoices</strong> to bill active enrolments.</p>
        </div></td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(inv => `
      <tr>
        <td><span class="badge-soft neutral">${escapeHtml(inv.invoice_code)}</span></td>
        <td>
          <div class="d-flex align-items-center gap-2">
            ${avatarHtml(inv.student_photo, inv.student_name)}
            <div>
              <div style="font-weight:600">${escapeHtml(inv.student_name || '—')}</div>
              <small style="color:var(--text-muted)">${escapeHtml(inv.student_code || '')}</small>
            </div>
          </div>
        </td>
        <td>
          <div>${escapeHtml(inv.course_name || '—')}</div>
          <small style="color:var(--text-muted)">${escapeHtml(inv.batch_name || '')}</small>
        </td>
        <td style="font-size:.82rem;color:var(--text-muted)">
          ${formatDate(inv.period_start)} → ${formatDate(inv.period_end)}
          ${inv.proration_factor < 1
            ? `<span class="badge-soft warning" style="margin-left:4px">${Math.round(inv.proration_factor * 100)}%</span>`
            : ''}
        </td>
        <td style="font-weight:700">${formatCurrency(inv.amount)}</td>
        <td style="color:var(--text-muted)">${formatDate(inv.due_date)}</td>
        <td>${feeStatusBadge(inv.status)}</td>
        <td class="text-end">
          ${(inv.status === 'Pending' || inv.status === 'Overdue') ? `
            <button class="btn-icon" title="Mark Paid"
                    onclick="openMarkPaid(${inv.id})"
                    style="color:var(--success)">
              <i data-lucide="check-circle"></i>
            </button>
            <button class="btn-icon" title="Send Reminder"
                    onclick="sendReminder(${inv.id})"
                    style="color:var(--info)">
              <i data-lucide="send"></i>
            </button>
          ` : ''}
          ${inv.status !== 'Paid' ? `
            <button class="btn-icon" title="Cancel"
                    onclick="cancelInvoice(${inv.id})"
                    style="color:var(--warning)">
              <i data-lucide="x-circle"></i>
            </button>
          ` : ''}
          <button class="btn-icon delete" title="Delete"
                  onclick="deleteInvoice(${inv.id})">
            <i data-lucide="trash-2"></i>
          </button>
        </td>
      </tr>`).join('');

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadInvoices(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

function feeStatusBadge(status) {
  const map = {
    Paid: 'success', Pending: 'warning', Overdue: 'danger', Cancelled: 'neutral'
  };
  return `<span class="badge-soft ${map[status] || 'neutral'}">${escapeHtml(status)}</span>`;
}

/* ================ GENERATE ================ */
async function generateAll() {
  const btn = document.getElementById('generateBtn');
  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = 'Generating…';
  try {
    const r = await apiRequest('/fees/generate', { method: 'POST' });
    toast(`Generated ${r.generated} invoice${r.generated !== 1 ? 's' : ''}`, 'success');
    loadInvoices(); loadStats();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
    refreshIcons();
  }
}

/* ================ MARK PAID ================ */
async function openMarkPaid(id) {
  try {
    /* We fetch by fetching list and finding — cheaper than adding a /:id route */
    const res = await apiRequest(`/fees?limit=200&page=1`);
    let inv = res.data.find(x => x.id === id);
    /* If not on page 1, try more pages */
    if (!inv) {
      for (let p = 2; p <= res.pagination.pages; p++) {
        const next = await apiRequest(`/fees?limit=200&page=${p}`);
        inv = next.data.find(x => x.id === id);
        if (inv) break;
      }
    }
    if (!inv) return toast('Invoice not found', 'error');
    activeInvoice = inv;

    document.getElementById('markPaidSummary').innerHTML = `
      <div class="mb-1"><strong>${escapeHtml(inv.invoice_code)}</strong> · ${escapeHtml(inv.student_name)}</div>
      <div style="color:var(--text-muted)">${escapeHtml(inv.course_name)} · Due ${formatDate(inv.due_date)}</div>
      <div style="margin-top:6px">Amount due: <strong>${formatCurrency(inv.amount)}</strong></div>`;
    document.getElementById('paidAmount').value = inv.amount;
    document.getElementById('paidDate').value = new Date().toISOString().slice(0, 10);
    document.getElementById('paymentMethod').value = 'Cash';
    document.getElementById('paymentNotes').value = '';
    document.getElementById('markPaidError').classList.add('d-none');
    markPaidModal.show();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function submitPaid(e) {
  e.preventDefault();
  if (!activeInvoice) return;
  const errBox = document.getElementById('markPaidError');
  errBox.classList.add('d-none');
  const fail = (m) => { errBox.textContent = m; errBox.classList.remove('d-none'); };

  const paidAmount = parseFloat(document.getElementById('paidAmount').value);
  const paidDate = document.getElementById('paidDate').value;
  const paymentMethod = document.getElementById('paymentMethod').value;
  const paymentNotes = document.getElementById('paymentNotes').value.trim();

  if (isNaN(paidAmount) || paidAmount < 0) return fail('Please enter a valid amount.');
  if (!paidDate) return fail('Please select the paid date.');

  const btn = document.getElementById('markPaidBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  try {
    await apiRequest(`/fees/${activeInvoice.id}/mark-paid`, {
      method: 'POST',
      body: { paid_amount: paidAmount, paid_date: paidDate, payment_method: paymentMethod, payment_notes: paymentNotes }
    });
    toast('Invoice marked as paid');
    markPaidModal.hide();
    loadInvoices(); loadStats();
  } catch (err) {
    fail(err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Confirm Payment';
  }
}

/* ================ REMIND ================ */
async function sendReminder(id) {
  const ok = await confirmDialog({
    title: 'Send WhatsApp reminder?',
    message: 'A fee reminder will be sent to the parent immediately.',
    confirmText: 'Send',
    variant: 'primary'
  });
  if (!ok) return;
  try {
    const r = await apiRequest(`/fees/${id}/remind`, { method: 'POST' });
    if (r.ok) toast('WhatsApp reminder sent', 'success');
    else toast(`Failed: ${r.error || 'Unknown error'}`, 'error');
    loadInvoices(); loadStats();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ================ CANCEL ================ */
async function cancelInvoice(id) {
  const ok = await confirmDialog({
    title: 'Cancel invoice?',
    message: 'The invoice will be marked as Cancelled. It will not be billed again.',
    confirmText: 'Cancel Invoice',
    variant: 'danger'
  });
  if (!ok) return;
  try {
    await apiRequest(`/fees/${id}/cancel`, { method: 'POST' });
    toast('Invoice cancelled');
    loadInvoices(); loadStats();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ================ DELETE ================ */
async function deleteInvoice(id) {
  const ok = await confirmDialog({
    title: 'Delete invoice?',
    message: 'This will permanently remove the invoice. Use "Cancel" instead to keep a record.',
    confirmText: 'Delete',
    variant: 'danger'
  });
  if (!ok) return;
  try {
    await apiRequest(`/fees/${id}`, { method: 'DELETE' });
    toast('Invoice deleted');
    loadInvoices(); loadStats();
  } catch (err) {
    toast(err.message, 'error');
  }
}
