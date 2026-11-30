/* ============================================================
   API client — handles JWT, FormData, error normalisation
   ============================================================ */
const API_BASE = (() => {
  if (window.location.protocol === 'file:') return 'http://localhost:5000/api';
  if (window.location.port === '5000' || window.location.port === '') return '/api';
  return 'http://localhost:5000/api';
})();

const API_ORIGIN = API_BASE.replace(/\/api$/, '');

const Auth = {
  getToken: () => localStorage.getItem('sms_token'),
  setToken: (t) => localStorage.setItem('sms_token', t),
  getAdmin: () => {
    try { return JSON.parse(localStorage.getItem('sms_admin') || 'null'); }
    catch { return null; }
  },
  setAdmin: (a) => localStorage.setItem('sms_admin', JSON.stringify(a)),
  clear: () => {
    localStorage.removeItem('sms_token');
    localStorage.removeItem('sms_admin');
  },
  isLoggedIn: () => !!localStorage.getItem('sms_token'),
  logout: () => {
    Auth.clear();
    window.location.href = 'index.html';
  },
  requireLogin: () => {
    if (!Auth.isLoggedIn()) {
      window.location.href = 'index.html';
      return false;
    }
    return true;
  }
};

async function apiRequest(path, { method = 'GET', body = null } = {}) {
  const headers = {};
  const token = Auth.getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body; // browser sets content-type
  } else if (body !== null && body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(API_BASE + path, { method, headers, body: payload });

  if (res.status === 401) {
    Auth.clear();
    if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
      window.location.href = 'index.html';
    }
    throw new Error('Session expired. Please log in again.');
  }

  let data = null;
  try { data = await res.json(); } catch { data = null; }

  if (!res.ok) {
    throw new Error((data && data.message) || `Request failed (${res.status})`);
  }
  return data;
}

/* Build a full photo URL */
function photoUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return API_ORIGIN + path;
}
