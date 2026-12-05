document.addEventListener('DOMContentLoaded', () => {
  buildLayout({ active: 'settings.html', title: 'Settings', subtitle: 'Manage master data' });
  loadSettings();
});

async function loadSettings() {
  const body = document.getElementById('settingsBody');
  try {
    const rules = await apiRequest('/settings/fees');
    body.innerHTML = rules.map(r => `
      <tr>
        <td><strong>Class ${escapeHtml(r.class_level)}</strong></td>
        <td>${escapeHtml(r.board)}</td>
        <td>${escapeHtml(r.subjects)}</td>
        <td>
          <input type="number" class="form-control form-control-sm" 
                 id="fee_${r.id}" value="${r.monthly_fee}" style="max-width:120px">
        </td>
        <td class="text-end">
          <button class="btn btn-sm btn-primary" onclick="saveRule(${r.id})">Save</button>
        </td>
      </tr>
    `).join('');
    refreshIcons();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function saveRule(id) {
  const val = document.getElementById(`fee_${id}`).value;
  try {
    await apiRequest(`/settings/fees/${id}`, { method: 'PUT', body: { monthly_fee: Number(val) } });
    toast('Fee updated successfully');
  } catch (err) {
    toast(err.message, 'error');
  }
}
