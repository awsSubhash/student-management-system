document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'dashboard.html',
    title: 'Dashboard',
    subtitle: 'Overview of your institute at a glance'
  });
  loadDashboard();
});

async function loadDashboard() {
  try {
    const { counts, recentStudents, recentEnrolments } = await apiRequest('/dashboard/stats');

    document.getElementById('statTotalStudents').textContent   = counts.totalStudents;
    document.getElementById('statActiveStudents').textContent  = counts.activeStudents;
    document.getElementById('statTotalCourses').textContent    = counts.totalCourses;
    document.getElementById('statTotalBatches').textContent    = counts.totalBatches;
    document.getElementById('statTotalEnrolments').textContent = counts.totalEnrolments;
    document.getElementById('statRevenue').textContent         = formatCurrency(counts.totalRevenue);
    document.getElementById('statTodayAttendance').textContent = counts.todayAttendance ?? 0;
    document.getElementById('statPendingFees').textContent     = formatCurrency(counts.pendingFeesAmount || 0);

    /* Recent students */
    const sBody = document.getElementById('recentStudentsBody');
    if (!recentStudents.length) {
      sBody.innerHTML = `<tr><td colspan="4">
        <div class="empty-state"><i data-lucide="users"></i><p>No students registered yet</p></div>
      </td></tr>`;
    } else {
      sBody.innerHTML = recentStudents.map(s => `
        <tr>
          <td>
            <div class="d-flex align-items-center gap-2">
              ${avatarHtml(s.photo, s.name)}
              <div>
                <div style="font-weight:600">${escapeHtml(s.name)}</div>
                <small style="color:var(--text-muted)">${escapeHtml(s.email)}</small>
              </div>
            </div>
          </td>
          <td><span class="badge-soft neutral">${escapeHtml(s.student_code)}</span></td>
          <td style="color:var(--text-muted)">${formatDate(s.registration_date)}</td>
          <td>${statusBadge(s.status)}</td>
        </tr>`).join('');
    }

    /* Recent enrolments */
    const eBody = document.getElementById('recentEnrolmentsBody');
    if (!recentEnrolments.length) {
      eBody.innerHTML = `<tr><td colspan="3">
        <div class="empty-state"><i data-lucide="clipboard-list"></i><p>No enrolments yet</p></div>
      </td></tr>`;
    } else {
      eBody.innerHTML = recentEnrolments.map(e => `
        <tr>
          <td>
            <div style="font-weight:600">${escapeHtml(e.student_name)}</div>
            <small style="color:var(--text-muted)">${escapeHtml(e.enrolment_code)}</small>
          </td>
          <td>
            <div>${escapeHtml(e.course_name)}</div>
            <small style="color:var(--text-muted)">${escapeHtml(e.batch_name)}</small>
          </td>
          <td style="font-weight:700;color:var(--success)">${formatCurrency(e.final_amount)}</td>
        </tr>`).join('');
    }

    refreshIcons();
  } catch (err) {
    toast(err.message, 'error');
  }
}
