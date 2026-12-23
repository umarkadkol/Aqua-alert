export const ISSUE_CATEGORIES = [
  'Pipeline Leakage',
  'Overflowing Water Tank',
  'Broken Water Pipe',
  'Irregular Water Supply',
  'Water Wastage',
  'Other Water-Related Issues',
];

export const ALLOWED_STATUSES = ['Pending', 'In Progress', 'Resolved'];
export const ALLOWED_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
export const DEFAULT_MAP_CENTER = [40.7306, -73.9866];

export function formatDate(dateInput) {
  if (!dateInput) return 'N/A';
  const normalized =
    typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateInput)
      ? dateInput.replace(' ', 'T') + 'Z'
      : dateInput;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getStatusColor(status) {
  if (status === 'Resolved') return '#059669';
  if (status === 'In Progress') return '#0284c7';
  return '#d97706';
}

export async function apiFetch(url, options = {}) {
  const fetchOptions = {
    credentials: 'same-origin',
    ...options,
  };

  if (
    fetchOptions.body &&
    !(fetchOptions.body instanceof FormData) &&
    !fetchOptions.headers?.['Content-Type']
  ) {
    fetchOptions.headers = {
      'Content-Type': 'application/json',
      ...(fetchOptions.headers || {}),
    };
  }

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch {
    const err = new Error('Unable to reach the AquaAlert server. Ensure the server is running.');
    err.status = 0;
    throw err;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data?.error || data?.message || `Request failed with status ${response.status}.`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

const LEGACY_PAGE_MAP = {
  'index.html': '/',
  'register.html': '/register',
  'login.html': '/login',
  'dashboard.html': '/dashboard',
  'report.html': '/report',
  'complaints.html': '/complaints',
};

export function getSafeNextUrl(searchString, defaultUrl = '/dashboard') {
  const params = new URLSearchParams(searchString);
  const rawNext = params.get('next');
  if (!rawNext) return defaultUrl;

  if (/^\/[a-zA-Z0-9_/-]*(\?[a-zA-Z0-9_=&-]+)?$/.test(rawNext)) {
    return rawNext;
  }

  const [file, query] = rawNext.split('?');
  if (file === 'details.html') {
    const qParams = new URLSearchParams(query || '');
    const id = qParams.get('id');
    return id && /^\d+$/.test(id) ? `/details/${id}` : '/complaints';
  }
  if (LEGACY_PAGE_MAP[file]) {
    return query ? `${LEGACY_PAGE_MAP[file]}?${query}` : LEGACY_PAGE_MAP[file];
  }

  return defaultUrl;
}
