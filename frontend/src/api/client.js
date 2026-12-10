const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getAuthToken() {
  return localStorage.getItem('pp_token');
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem('pp_token', token);
  } else {
    localStorage.removeItem('pp_token');
  }
}

export async function apiRequest(path, { method = 'GET', body, isFormData = false } = {}) {
  const token = getAuthToken();
  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Unexpected response format' };
  }

  if (!response.ok) {
    if (response.status === 401 && !path.includes('/auth/login')) {
      setAuthToken(null);
      window.dispatchEvent(new CustomEvent('pp:unauthorized'));
    }
    const err = new Error(data.error || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.details = data.details;
    throw err;
  }

  return data;
}
