/* ==========================================================================
   AquaAlert - Frontend Application Logic (Vanilla JS + Fetch API + Maps)
   ========================================================================== */

const ISSUE_CATEGORIES = [
  'Pipeline Leakage',
  'Overflowing Water Tank',
  'Broken Water Pipe',
  'Irregular Water Supply',
  'Water Wastage',
  'Other Water-Related Issues',
];

const ALLOWED_STATUSES = ['Pending', 'In Progress', 'Resolved'];
const ALLOWED_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

const PROTECTED_PAGES = new Set(['dashboard', 'report', 'complaints', 'details']);
const GUEST_ONLY_PAGES = new Set(['login', 'register']);

const DEFAULT_MAP_CENTER = [40.7306, -73.9866];

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(dateInput) {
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

function getStatusBadgeHtml(status) {
  const safeStatus = ALLOWED_STATUSES.includes(status) ? status : 'Pending';
  let badgeClass = 'badge-pending';
  if (safeStatus === 'In Progress') badgeClass = 'badge-in-progress';
  if (safeStatus === 'Resolved') badgeClass = 'badge-resolved';
  return `<span class="badge ${badgeClass}"><span class="badge-dot"></span>${escapeHtml(safeStatus)}</span>`;
}

function getSeverityBadgeHtml(severity) {
  const safeSev = ALLOWED_SEVERITIES.includes(severity) ? severity : 'Medium';
  return `<span class="sev-badge sev-${safeSev.toLowerCase()}">${escapeHtml(safeSev)}</span>`;
}

function getStatusColor(status) {
  if (status === 'Resolved') return '#059669';
  if (status === 'In Progress') return '#0284c7';
  return '#d97706';
}

function showAlert(container, message, type = 'error') {
  if (!container) return;
  const typeClass =
    type === 'success' ? 'alert-success' : type === 'info' ? 'alert-info' : 'alert-error';
  container.className = `alert ${typeClass}`;
  container.textContent = message;
  container.classList.remove('hidden');
}

function clearAlert(container) {
  if (!container) return;
  container.classList.add('hidden');
  container.textContent = '';
}

function setButtonLoading(button, isLoading, loadingText = 'Please wait...') {
  if (!button) return;
  if (isLoading) {
    if (!button.dataset.originalHtml) {
      button.dataset.originalHtml = button.innerHTML;
    }
    button.disabled = true;
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
    }
  }
}

async function apiFetch(url, options = {}) {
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

function getSafeNextUrl(defaultUrl = 'dashboard.html') {
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');
  if (!next) return defaultUrl;
  const allowedPattern = /^[a-zA-Z0-9_-]+\.html(\?[a-zA-Z0-9_=&-]+)?$/;
  return allowedPattern.test(next) ? next : defaultUrl;
}

function renderDbStatusFooter(dbInfo) {
  const el = document.getElementById('dbStatusBadge');
  if (!el || !dbInfo) return;
  if (dbInfo.engine === 'mysql') {
    el.textContent = `DB: MySQL (${dbInfo.database})`;
    el.title = 'Connected to MySQL Server';
  } else if (dbInfo.engine === 'sqlite') {
    el.textContent = `DB: Local SQLite (${dbInfo.database})`;
    el.title = 'Using built-in local SQLite storage';
  }
}

function renderNavbar(authState, currentPage) {
  const navLinks = document.getElementById('navLinks');
  const navToggle = document.getElementById('navToggle');
  if (!navLinks) return;

  const isAuth = Boolean(authState?.authenticated && authState?.user);

  if (isAuth) {
    const fullName = authState.user.name || 'Citizen';
    const firstName = fullName.split(' ')[0];
    const initials = fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('');

    navLinks.innerHTML = `
      <a href="index.html" class="nav-link ${currentPage === 'index' ? 'active' : ''}">Community</a>
      <a href="dashboard.html" class="nav-link ${currentPage === 'dashboard' ? 'active' : ''}">Dashboard</a>
      <a href="report.html" class="nav-link ${currentPage === 'report' ? 'active' : ''}">Locate &amp; Report</a>
      <a href="complaints.html" class="nav-link ${currentPage === 'complaints' || currentPage === 'details' ? 'active' : ''}">Track Issues</a>
      <span class="nav-user-pill" title="${escapeHtml(authState.user.email || '')}">
        <span class="nav-avatar">${escapeHtml(initials || 'C')}</span>
        <span>${escapeHtml(firstName)}</span>
      </span>
      <button type="button" id="logoutBtn" class="btn btn-secondary btn-sm">Logout</button>
    `;

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        setButtonLoading(logoutBtn, true, 'Signing out...');
        try {
          await apiFetch('/api/logout', { method: 'POST' });
        } catch {
          // Redirect regardless
        }
        window.location.href = 'login.html';
      });
    }
  } else {
    navLinks.innerHTML = `
      <a href="index.html" class="nav-link ${currentPage === 'index' ? 'active' : ''}">Home</a>
      <a href="login.html" class="nav-link ${currentPage === 'login' ? 'active' : ''}">Login</a>
      <a href="register.html" class="btn btn-primary btn-sm">Create Account</a>
    `;
  }

  if (navToggle && !navToggle.dataset.bound) {
    navToggle.dataset.bound = 'true';
    navToggle.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(isOpen));
    });
  }
}

function populateCategorySelect(selectEl, includeAllOption = false) {
  if (!selectEl) return;
  const options = [
    includeAllOption
      ? '<option value="">All Categories</option>'
      : '<option value="">Select a water issue category...</option>',
  ];
  for (const category of ISSUE_CATEGORIES) {
    options.push(`<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`);
  }
  selectEl.innerHTML = options.join('');
}

/**
 * Creates a resilient interactive map using Leaflet when loaded, or a grid fallback offline.
 */
function createInteractiveMap(containerEl, options = {}) {
  if (!containerEl) return null;
  const {
    center = DEFAULT_MAP_CENTER,
    zoom = 13,
    markers = [],
    picker = false,
    initialPin = null,
    onPick = null,
    linkDetails = false,
  } = options;

  containerEl.innerHTML = '';

  if (typeof window.L !== 'undefined') {
    const map = window.L.map(containerEl, { scrollWheelZoom: false }).setView(center, zoom);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    let activeMarker = null;

    function setPickerPin(lat, lng, pan = true) {
      const latNum = Number(lat);
      const lngNum = Number(lng);
      if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

      if (activeMarker) {
        activeMarker.setLatLng([latNum, lngNum]);
      } else {
        activeMarker = window.L.marker([latNum, lngNum], { draggable: true }).addTo(map);
        activeMarker.on('dragend', (ev) => {
          const pos = ev.target.getLatLng();
          if (onPick) onPick(pos.lat, pos.lng);
        });
      }
      if (pan) {
        map.setView([latNum, lngNum], Math.max(map.getZoom(), 15));
      }
      if (onPick) onPick(latNum, lngNum);
    }

    function clearPickerPin() {
      if (activeMarker) {
        map.removeLayer(activeMarker);
        activeMarker = null;
      }
    }

    if (picker) {
      if (initialPin && initialPin.lat !== null && initialPin.lng !== null) {
        setPickerPin(initialPin.lat, initialPin.lng, true);
      }
      map.on('click', (e) => {
        setPickerPin(e.latlng.lat, e.latlng.lng, false);
      });
    }

    const plottedMarkers = [];
    for (const item of markers) {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const color = getStatusColor(item.status);
      const marker = window.L.circleMarker([lat, lng], {
        radius: 9,
        fillColor: color,
        color: '#ffffff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.92,
      }).addTo(map);

      const actionHtml = linkDetails
        ? `<div style="margin-top:6px;"><a href="details.html?id=${encodeURIComponent(item.complaint_id)}" style="font-weight:700;color:#0284c7;">Track #${escapeHtml(item.complaint_id)} &rarr;</a></div>`
        : '';

      marker.bindPopup(`
        <div style="min-width:170px;font-family:inherit;">
          <div style="font-weight:700;color:#0c4a6e;">#${escapeHtml(item.complaint_id)} · ${escapeHtml(item.issue_type)}</div>
          <div style="font-size:12px;color:#475569;margin:3px 0;">${escapeHtml(item.location)}</div>
          <div style="font-size:12px;font-weight:700;color:${color};">${escapeHtml(item.status)}</div>
          ${actionHtml}
        </div>
      `);
      plottedMarkers.push(marker);
    }

    if (!picker && plottedMarkers.length > 0) {
      const group = window.L.featureGroup(plottedMarkers);
      map.fitBounds(group.getBounds().pad(0.25), { maxZoom: 15 });
    }

    setTimeout(() => map.invalidateSize(), 120);
    return { setPin: setPickerPin, clearPin: clearPickerPin, isLeaflet: true };
  }

  // Offline / fallback interactive grid sector selector
  const grid = document.createElement('div');
  grid.className = 'offline-sector-map';
  grid.title = picker ? 'Click anywhere on the sector grid to place a location pin' : 'Sector pin overview';
  containerEl.appendChild(grid);

  let pinEl = null;
  function placeGridPin(lat, lng) {
    if (!pinEl) {
      pinEl = document.createElement('div');
      pinEl.className = 'offline-pin';
      grid.appendChild(pinEl);
    }
    const xPct = Math.min(95, Math.max(5, ((lng - DEFAULT_MAP_CENTER[1]) * 1800) + 50));
    const yPct = Math.min(95, Math.max(5, 50 - ((lat - DEFAULT_MAP_CENTER[0]) * 1800)));
    pinEl.style.left = `${xPct}%`;
    pinEl.style.top = `${yPct}%`;
    if (onPick) onPick(lat, lng);
  }

  if (picker) {
    grid.addEventListener('click', (e) => {
      const rect = grid.getBoundingClientRect();
      const xRatio = (e.clientX - rect.left) / rect.width;
      const yRatio = (e.clientY - rect.top) / rect.height;
      const lat = DEFAULT_MAP_CENTER[0] + (0.5 - yRatio) * 0.04;
      const lng = DEFAULT_MAP_CENTER[1] + (xRatio - 0.5) * 0.04;
      placeGridPin(lat, lng);
    });
  }

  for (const item of markers) {
    const lat = Number(item.latitude);
    const lng = Number(item.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const dot = document.createElement('div');
    dot.className = 'offline-pin';
    dot.style.background = getStatusColor(item.status);
    dot.title = `#${item.complaint_id} ${item.issue_type} (${item.status}) - ${item.location}`;
    dot.style.left = `${Math.min(92, Math.max(8, ((lng - DEFAULT_MAP_CENTER[1]) * 1800) + 50))}%`;
    dot.style.top = `${Math.min(92, Math.max(8, 50 - ((lat - DEFAULT_MAP_CENTER[0]) * 1800)))}%`;
    grid.appendChild(dot);
  }

  return {
    setPin: placeGridPin,
    clearPin: () => {
      if (pinEl) {
        pinEl.remove();
        pinEl = null;
      }
    },
    isLeaflet: false,
  };
}

async function handleDemoLogin(button, alertBox) {
  clearAlert(alertBox);
  setButtonLoading(button, true, 'Launching Demo...');
  try {
    await apiFetch('/api/demo-login', { method: 'POST' });
    window.location.href = 'dashboard.html';
  } catch (err) {
    showAlert(alertBox, err.message || 'Unable to start demo session.');
    setButtonLoading(button, false);
  }
}

// ==========================================================================
// Page Initializers
// ==========================================================================

async function initIndexPage(authState) {
  const heroActions = document.getElementById('heroActions');
  const feedEl = document.getElementById('publicFeedList');
  const mapEl = document.getElementById('publicCommunityMap');
  const totalEl = document.getElementById('publicTotal');
  const activeEl = document.getElementById('publicActive');
  const resolvedEl = document.getElementById('publicResolved');
  const indexAlert = document.getElementById('indexAlert');

  if (heroActions) {
    if (authState?.authenticated) {
      heroActions.innerHTML = `
        <a href="report.html" class="btn btn-teal btn-lg">Locate &amp; Report Issue</a>
        <a href="dashboard.html" class="btn btn-secondary btn-lg">Open My Dashboard</a>
      `;
    } else {
      heroActions.innerHTML = `
        <a href="register.html" class="btn btn-teal btn-lg">Create Citizen Account</a>
        <a href="login.html" class="btn btn-secondary btn-lg">Sign In</a>
        <button type="button" id="heroDemoBtn" class="btn btn-primary btn-lg">Explore Live Demo</button>
      `;
      const demoBtn = document.getElementById('heroDemoBtn');
      if (demoBtn) {
        demoBtn.addEventListener('click', () => handleDemoLogin(demoBtn, indexAlert));
      }
    }
  }

  try {
    const data = await apiFetch('/api/public/overview');
    const counts = data.counts || {};
    if (totalEl) totalEl.textContent = String(counts.total ?? 0);
    if (activeEl) activeEl.textContent = String((counts.pending ?? 0) + (counts.inProgress ?? 0));
    if (resolvedEl) resolvedEl.textContent = String(counts.resolved ?? 0);

    renderDbStatusFooter(data.db);

    const issues = Array.isArray(data.recentIssues) ? data.recentIssues : [];
    if (feedEl) {
      if (issues.length === 0) {
        feedEl.innerHTML = '<div class="empty-state"><p>No community issues reported yet.</p></div>';
      } else {
        feedEl.innerHTML = issues
          .slice(0, 5)
          .map(
            (item) => `
            <div class="preview-item">
              <div>
                <div class="preview-item-title">${escapeHtml(item.issue_type)}</div>
                <div class="preview-item-meta">${escapeHtml(item.location)} · ${escapeHtml(formatDate(item.created_at))}</div>
              </div>
              <div style="display:flex;align-items:center;gap:0.45rem;">
                ${getSeverityBadgeHtml(item.severity)}
                ${getStatusBadgeHtml(item.status)}
              </div>
            </div>
          `
          )
          .join('');
      }
    }

    if (mapEl) {
      createInteractiveMap(mapEl, {
        markers: issues,
        linkDetails: Boolean(authState?.authenticated),
      });
    }
  } catch (err) {
    if (feedEl) {
      feedEl.innerHTML = '<div class="preview-item"><div class="preview-item-meta">Community feed unavailable right now.</div></div>';
    }
  }
}

function initRegisterPage() {
  const form = document.getElementById('registerForm');
  const alertBox = document.getElementById('registerAlert');
  const submitBtn = document.getElementById('registerSubmitBtn');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const confirmPasswordEl = document.getElementById('confirmPassword');
    const confirmPassword = confirmPasswordEl ? confirmPasswordEl.value : password;

    if (name.length < 2) {
      showAlert(alertBox, 'Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAlert(alertBox, 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      showAlert(alertBox, 'Password must be at least 6 characters long.');
      return;
    }
    if (confirmPasswordEl && password !== confirmPassword) {
      showAlert(alertBox, 'Passwords do not match.');
      return;
    }

    setButtonLoading(submitBtn, true, 'Creating account...');

    try {
      const data = await apiFetch('/api/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });

      showAlert(
        alertBox,
        data.message || 'Account created successfully! Redirecting to login...',
        'success'
      );
      form.reset();
      setTimeout(() => {
        window.location.href = 'login.html?registered=1';
      }, 750);
    } catch (err) {
      showAlert(alertBox, err.message || 'Registration failed. Please try again.');
      setButtonLoading(submitBtn, false);
    }
  });
}

function initLoginPage() {
  const form = document.getElementById('loginForm');
  const alertBox = document.getElementById('loginAlert');
  const submitBtn = document.getElementById('loginSubmitBtn');
  const demoBtn = document.getElementById('demoLoginBtn');
  if (!form) return;

  const params = new URLSearchParams(window.location.search);
  if (params.get('registered') === '1') {
    showAlert(alertBox, 'Account created! Sign in below to access your dashboard.', 'success');
  }

  if (demoBtn) {
    demoBtn.addEventListener('click', () => handleDemoLogin(demoBtn, alertBox));
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    if (!email || !password) {
      showAlert(alertBox, 'Please enter both your email and password.');
      return;
    }

    setButtonLoading(submitBtn, true, 'Signing in...');

    try {
      await apiFetch('/api/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      showAlert(alertBox, 'Signed in successfully! Opening dashboard...', 'success');
      window.location.href = getSafeNextUrl('dashboard.html');
    } catch (err) {
      showAlert(alertBox, err.message || 'Invalid email or password.');
      setButtonLoading(submitBtn, false);
    }
  });
}

async function initDashboardPage(authState) {
  const welcomeNameEl = document.getElementById('welcomeUserName');
  const alertBox = document.getElementById('dashboardAlert');
  const totalEl = document.getElementById('statTotal');
  const pendingEl = document.getElementById('statPending');
  const inProgressEl = document.getElementById('statInProgress');
  const resolvedEl = document.getElementById('statResolved');
  const tableContainer = document.getElementById('recentComplaintsContainer');
  const analyticsContainer = document.getElementById('categoryBreakdownContainer');
  const dashboardMapEl = document.getElementById('dashboardMap');
  const quickTrackForm = document.getElementById('quickTrackForm');

  if (welcomeNameEl && authState?.user?.name) {
    welcomeNameEl.textContent = authState.user.name;
  }

  if (quickTrackForm) {
    quickTrackForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawId = document.getElementById('quickTrackInput')?.value.trim().replace(/^#/, '') || '';
      if (!/^\d+$/.test(rawId)) {
        showAlert(alertBox, 'Enter a valid numeric complaint ID (e.g., 1 or #2) to track.');
        return;
      }
      window.location.href = `details.html?id=${encodeURIComponent(rawId)}`;
    });
  }

  try {
    const data = await apiFetch('/api/dashboard');
    const counts = data.counts || {};

    if (totalEl) totalEl.textContent = String(counts.total ?? 0);
    if (pendingEl) pendingEl.textContent = String(counts.pending ?? 0);
    if (inProgressEl) inProgressEl.textContent = String(counts.inProgress ?? 0);
    if (resolvedEl) resolvedEl.textContent = String(counts.resolved ?? 0);

    renderDbStatusFooter(data.db);

    // Category Breakdown Bars
    if (analyticsContainer) {
      const breakdown = Array.isArray(data.categoryBreakdown) ? data.categoryBreakdown : [];
      const maxCount = Math.max(1, ...breakdown.map((b) => b.count));
      analyticsContainer.innerHTML = breakdown
        .map((item) => {
          const pct = Math.round((item.count / maxCount) * 100);
          return `
            <div class="analytics-row">
              <div class="analytics-label-row">
                <span>${escapeHtml(item.category)}</span>
                <span>${escapeHtml(item.count)}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${item.count === 0 ? 0 : Math.max(8, pct)}%;"></div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Personal Issue Map
    if (dashboardMapEl) {
      const mapItems = Array.isArray(data.mapComplaints) ? data.mapComplaints : [];
      createInteractiveMap(dashboardMapEl, {
        markers: mapItems,
        linkDetails: true,
      });
    }

    const recent = Array.isArray(data.recentComplaints) ? data.recentComplaints : [];
    if (!tableContainer) return;

    if (recent.length === 0) {
      tableContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
          </div>
          <h3>No water issues reported yet</h3>
          <p>Locate a pipe leak, tank overflow, or supply disruption on the map and submit your first report.</p>
          <a href="report.html" class="btn btn-primary">Locate &amp; Report Issue</a>
        </div>
      `;
      return;
    }

    const rowsHtml = recent
      .map(
        (item) => `
        <tr>
          <td><strong>#${escapeHtml(item.complaint_id)}</strong></td>
          <td>${escapeHtml(item.issue_type)}</td>
          <td>${getSeverityBadgeHtml(item.severity)}</td>
          <td>${escapeHtml(item.location)}</td>
          <td>${getStatusBadgeHtml(item.status)}</td>
          <td>${escapeHtml(formatDate(item.created_at))}</td>
          <td>
            <a href="details.html?id=${encodeURIComponent(item.complaint_id)}" class="btn btn-secondary btn-sm">Track &amp; View</a>
          </td>
        </tr>
      `
      )
      .join('');

    tableContainer.innerHTML = `
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Issue Category</th>
              <th>Severity</th>
              <th>Location</th>
              <th>Status</th>
              <th>Reported On</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    if (err.status === 401) {
      window.location.href = 'login.html?next=dashboard.html';
      return;
    }
    showAlert(alertBox, err.message || 'Failed to load dashboard summary.');
    if (tableContainer) {
      tableContainer.innerHTML = '<div class="empty-state"><p>Unable to load recent complaints.</p></div>';
    }
  }
}

function initReportPage() {
  const form = document.getElementById('reportForm');
  const categorySelect = document.getElementById('issue_type');
  const locationInput = document.getElementById('location');
  const latInput = document.getElementById('latitude');
  const lngInput = document.getElementById('longitude');
  const coordsDisplay = document.getElementById('coordsDisplay');
  const locateMeBtn = document.getElementById('locateMeBtn');
  const geocodeBtn = document.getElementById('geocodeBtn');
  const clearPinBtn = document.getElementById('clearPinBtn');
  const mapEl = document.getElementById('reportMap');
  const descriptionInput = document.getElementById('description');
  const charCountEl = document.getElementById('descriptionCharCount');
  const photoInput = document.getElementById('photo');
  const previewBox = document.getElementById('photoPreviewBox');
  const previewImg = document.getElementById('photoPreviewImg');
  const previewMeta = document.getElementById('photoPreviewMeta');
  const removePhotoBtn = document.getElementById('removePhotoBtn');
  const alertBox = document.getElementById('reportAlert');
  const submitBtn = document.getElementById('reportSubmitBtn');

  populateCategorySelect(categorySelect, false);

  function updateCoordsUI(lat, lng) {
    if (lat === null || lng === null) {
      if (latInput) latInput.value = '';
      if (lngInput) lngInput.value = '';
      if (coordsDisplay) coordsDisplay.textContent = 'No map pin placed yet (optional — click the map or use GPS)';
      return;
    }
    const fLat = Number(lat).toFixed(6);
    const fLng = Number(lng).toFixed(6);
    if (latInput) latInput.value = fLat;
    if (lngInput) lngInput.value = fLng;
    if (coordsDisplay) coordsDisplay.textContent = `Pinned Coordinates: ${fLat}, ${fLng}`;
  }

  async function tryReverseGeocode(lat, lng) {
    if (!locationInput || locationInput.value.trim().length > 0) return;
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
      );
      if (!resp.ok) return;
      const geo = await resp.json();
      if (geo && geo.display_name && !locationInput.value.trim()) {
        locationInput.value = geo.display_name.slice(0, 240);
      }
    } catch {
      // Optional reverse geocoding; fail silently if offline
    }
  }

  const mapController = createInteractiveMap(mapEl, {
    picker: true,
    onPick: (lat, lng) => {
      updateCoordsUI(lat, lng);
      tryReverseGeocode(lat, lng);
    },
  });

  if (clearPinBtn && mapController) {
    clearPinBtn.addEventListener('click', () => {
      mapController.clearPin();
      updateCoordsUI(null, null);
    });
  }

  if (locateMeBtn) {
    locateMeBtn.addEventListener('click', () => {
      clearAlert(alertBox);
      if (!navigator.geolocation) {
        showAlert(alertBox, 'Geolocation is not supported by your browser. Please click the map or enter your address.');
        return;
      }
      setButtonLoading(locateMeBtn, true, 'Locating...');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setButtonLoading(locateMeBtn, false);
          const { latitude, longitude } = pos.coords;
          if (mapController) {
            mapController.setPin(latitude, longitude, true);
          } else {
            updateCoordsUI(latitude, longitude);
          }
          if (locationInput && !locationInput.value.trim()) {
            locationInput.value = `GPS Location (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;
          }
        },
        (geoErr) => {
          setButtonLoading(locateMeBtn, false);
          showAlert(
            alertBox,
            `Could not detect GPS location (${geoErr.message}). You can still click directly on the map or type the location.`
          );
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }

  if (geocodeBtn) {
    geocodeBtn.addEventListener('click', async () => {
      clearAlert(alertBox);
      const query = locationInput?.value.trim() || '';
      if (query.length < 3) {
        showAlert(alertBox, 'Type a street, neighborhood, or landmark first, then click Locate on Map.');
        return;
      }
      setButtonLoading(geocodeBtn, true, 'Searching...');
      try {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`
        );
        const results = await resp.json();
        if (Array.isArray(results) && results.length > 0) {
          const hit = results[0];
          if (mapController) {
            mapController.setPin(Number(hit.lat), Number(hit.lon), true);
          } else {
            updateCoordsUI(hit.lat, hit.lon);
          }
        } else {
          showAlert(alertBox, 'Address not found on map. Click directly on the map to drop a pin.', 'info');
        }
      } catch {
        showAlert(alertBox, 'Map lookup is unavailable offline. Click directly on the map to drop a pin.', 'info');
      } finally {
        setButtonLoading(geocodeBtn, false);
      }
    });
  }

  if (descriptionInput && charCountEl) {
    descriptionInput.addEventListener('input', () => {
      charCountEl.textContent = `${descriptionInput.value.length} / 5000`;
    });
  }

  let currentObjectUrl = null;
  function clearPhotoSelection() {
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
    if (photoInput) photoInput.value = '';
    if (previewBox) previewBox.classList.add('hidden');
    if (previewImg) previewImg.removeAttribute('src');
    if (previewMeta) previewMeta.textContent = '';
  }

  if (removePhotoBtn) {
    removePhotoBtn.addEventListener('click', clearPhotoSelection);
  }

  if (photoInput) {
    photoInput.addEventListener('change', () => {
      clearAlert(alertBox);
      const file = photoInput.files?.[0];
      if (!file) {
        clearPhotoSelection();
        return;
      }

      const validTypes = ['image/jpeg', 'image/jpg', 'image/png'];
      const extValid = /\.(jpe?g|png)$/i.test(file.name);
      if (!validTypes.includes(file.type.toLowerCase()) || !extValid) {
        showAlert(alertBox, 'Please choose a valid JPG, JPEG, or PNG image file.');
        clearPhotoSelection();
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        showAlert(alertBox, 'Photo size must not exceed 5MB.');
        clearPhotoSelection();
        return;
      }

      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = URL.createObjectURL(file);
      if (previewImg) previewImg.src = currentObjectUrl;
      if (previewMeta) {
        const sizeLabel =
          file.size >= 1024 * 1024
            ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
            : `${(file.size / 1024).toFixed(1)} KB`;
        previewMeta.textContent = `${file.name} (${sizeLabel})`;
      }
      if (previewBox) previewBox.classList.remove('hidden');
    });
  }

  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlert(alertBox);

    const issueType = categorySelect.value.trim();
    const location = locationInput.value.trim();
    const description = descriptionInput.value.trim();
    const severity =
      document.querySelector('input[name="severity"]:checked')?.value || 'Medium';

    if (!ISSUE_CATEGORIES.includes(issueType)) {
      showAlert(alertBox, 'Please select a valid water issue category.');
      return;
    }
    if (location.length < 3) {
      showAlert(alertBox, 'Please provide a clear location (at least 3 characters).');
      return;
    }
    if (description.length < 5) {
      showAlert(alertBox, 'Please describe the issue (at least 5 characters).');
      return;
    }

    const formData = new FormData();
    formData.append('issue_type', issueType);
    formData.append('severity', severity);
    formData.append('location', location);
    formData.append('description', description);
    if (latInput?.value && lngInput?.value) {
      formData.append('latitude', latInput.value);
      formData.append('longitude', lngInput.value);
    }
    if (photoInput?.files?.[0]) {
      formData.append('photo', photoInput.files[0]);
    }

    setButtonLoading(submitBtn, true, 'Submitting report...');

    try {
      const data = await apiFetch('/api/complaints', {
        method: 'POST',
        body: formData,
      });

      showAlert(
        alertBox,
        data.message || 'Issue reported successfully! Redirecting to your tracker...',
        'success'
      );
      clearPhotoSelection();
      form.reset();
      updateCoordsUI(null, null);
      setTimeout(() => {
        window.location.href = 'complaints.html';
      }, 750);
    } catch (err) {
      if (err.status === 401) {
        window.location.href = 'login.html?next=report.html';
        return;
      }
      showAlert(alertBox, err.message || 'Failed to submit complaint. Please try again.');
      setButtonLoading(submitBtn, false);
    }
  });
}

function initComplaintsPage() {
  const searchInput = document.getElementById('searchInput');
  const categoryFilter = document.getElementById('categoryFilter');
  const statusFilter = document.getElementById('statusFilter');
  const severityFilter = document.getElementById('severityFilter');
  const resetBtn = document.getElementById('resetFiltersBtn');
  const countBadge = document.getElementById('resultsCountLabel');
  const listContainer = document.getElementById('complaintsListContainer');
  const alertBox = document.getElementById('complaintsAlert');
  const viewCardsBtn = document.getElementById('viewCardsBtn');
  const viewTableBtn = document.getElementById('viewTableBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');

  populateCategorySelect(categoryFilter, true);

  let currentView = 'cards';
  let latestComplaints = [];
  let debounceTimer = null;

  function renderResults() {
    if (!listContainer) return;
    const complaints = latestComplaints;
    const search = searchInput?.value.trim() || '';
    const category = categoryFilter?.value.trim() || '';
    const status = statusFilter?.value.trim() || '';
    const severity = severityFilter?.value.trim() || '';

    if (complaints.length === 0) {
      const hasFilters = Boolean(search || category || status || severity);
      listContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          <h3>${hasFilters ? 'No matching complaints found' : 'No complaints submitted yet'}</h3>
          <p>${hasFilters ? 'Try clearing or adjusting your filters.' : 'Locate and submit your first water issue report to begin tracking.'}</p>
          ${
            hasFilters
              ? '<button type="button" id="emptyResetBtn" class="btn btn-secondary">Clear Filters</button>'
              : '<a href="report.html" class="btn btn-primary">Locate &amp; Report Issue</a>'
          }
        </div>
      `;
      const emptyResetBtn = document.getElementById('emptyResetBtn');
      if (emptyResetBtn) emptyResetBtn.addEventListener('click', resetFilters);
      return;
    }

    if (currentView === 'table') {
      const rowsHtml = complaints
        .map((item) => {
          const thumbHtml = item.photo
            ? `<img src="${escapeHtml(item.photo)}" alt="Issue #${escapeHtml(item.complaint_id)}" class="thumb-img" loading="lazy">`
            : `<div class="thumb-placeholder">No Photo</div>`;

          return `
            <tr>
              <td>${thumbHtml}</td>
              <td><strong>#${escapeHtml(item.complaint_id)}</strong></td>
              <td>
                <div style="font-weight:700;color:var(--ocean-950);">${escapeHtml(item.issue_type)}</div>
                <div class="text-truncate-2" style="font-size:0.83rem;color:var(--slate-500);margin-top:0.2rem;max-width:260px;">${escapeHtml(item.description)}</div>
              </td>
              <td>${getSeverityBadgeHtml(item.severity)}</td>
              <td>${escapeHtml(item.location)}</td>
              <td>${getStatusBadgeHtml(item.status)}</td>
              <td>${escapeHtml(formatDate(item.created_at))}</td>
              <td>
                <a href="details.html?id=${encodeURIComponent(item.complaint_id)}" class="btn btn-secondary btn-sm">Track &amp; View</a>
              </td>
            </tr>
          `;
        })
        .join('');

      listContainer.innerHTML = `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th>ID</th>
                <th>Category &amp; Summary</th>
                <th>Severity</th>
                <th>Location</th>
                <th>Status</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
      return;
    }

    // Cards view
    listContainer.innerHTML = `
      <div class="complaints-cards-grid">
        ${complaints
          .map((item) => {
            const mediaHtml = item.photo
              ? `<img src="${escapeHtml(item.photo)}" alt="Photo for #${escapeHtml(item.complaint_id)}" loading="lazy">`
              : `<div style="text-align:center;padding:1rem;">
                   <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
                   <div style="font-size:0.78rem;color:var(--slate-500);margin-top:0.3rem;">No photo attached</div>
                 </div>`;

            const pinLabel =
              item.latitude !== null && item.longitude !== null
                ? ' · Map Pinned'
                : '';

            return `
              <article class="complaint-card">
                <div class="complaint-card-media">${mediaHtml}</div>
                <div class="complaint-card-body">
                  <div class="complaint-card-top">
                    <span style="font-weight:800;color:var(--ocean-900);font-size:0.86rem;">#${escapeHtml(item.complaint_id)}</span>
                    <div style="display:flex;gap:0.4rem;align-items:center;">
                      ${getSeverityBadgeHtml(item.severity)}
                      ${getStatusBadgeHtml(item.status)}
                    </div>
                  </div>
                  <h3 style="margin:0;font-size:1.03rem;color:var(--ocean-950);">${escapeHtml(item.issue_type)}</h3>
                  <div style="font-size:0.83rem;color:var(--sky-700);font-weight:600;">
                    ${escapeHtml(item.location)}${escapeHtml(pinLabel)}
                  </div>
                  <p class="text-truncate-2" style="margin:0;font-size:0.87rem;color:var(--slate-600);">
                    ${escapeHtml(item.description)}
                  </p>
                </div>
                <div class="complaint-card-footer">
                  <span style="font-size:0.78rem;color:var(--slate-500);">${escapeHtml(formatDate(item.created_at))}</span>
                  <a href="details.html?id=${encodeURIComponent(item.complaint_id)}" class="btn btn-primary btn-sm">Track Status &rarr;</a>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  async function loadComplaints() {
    clearAlert(alertBox);
    const params = new URLSearchParams();
    const search = searchInput?.value.trim() || '';
    const category = categoryFilter?.value.trim() || '';
    const status = statusFilter?.value.trim() || '';
    const severity = severityFilter?.value.trim() || '';

    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    if (severity) params.set('severity', severity);

    const qs = params.toString();
    const url = qs ? `/api/complaints?${qs}` : '/api/complaints';

    try {
      const data = await apiFetch(url);
      latestComplaints = Array.isArray(data.complaints) ? data.complaints : [];

      if (countBadge) {
        countBadge.textContent = `${latestComplaints.length} ${latestComplaints.length === 1 ? 'complaint' : 'complaints'}`;
      }
      renderResults();
    } catch (err) {
      if (err.status === 401) {
        window.location.href = 'login.html?next=complaints.html';
        return;
      }
      showAlert(alertBox, err.message || 'Failed to load complaints.');
      if (listContainer) {
        listContainer.innerHTML = '<div class="empty-state"><p>Could not load complaints.</p></div>';
      }
    }
  }

  function resetFilters() {
    if (searchInput) searchInput.value = '';
    if (categoryFilter) categoryFilter.value = '';
    if (statusFilter) statusFilter.value = '';
    if (severityFilter) severityFilter.value = '';
    loadComplaints();
  }

  if (viewCardsBtn && viewTableBtn) {
    viewCardsBtn.addEventListener('click', () => {
      currentView = 'cards';
      viewCardsBtn.classList.add('active');
      viewTableBtn.classList.remove('active');
      renderResults();
    });
    viewTableBtn.addEventListener('click', () => {
      currentView = 'table';
      viewTableBtn.classList.add('active');
      viewCardsBtn.classList.remove('active');
      renderResults();
    });
  }

  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', () => {
      if (latestComplaints.length === 0) {
        showAlert(alertBox, 'No complaints available to export.', 'info');
        return;
      }
      const headers = ['ID', 'Category', 'Severity', 'Location', 'Status', 'Latitude', 'Longitude', 'Created At', 'Description', 'Resolution Note'];
      const csvRows = [headers.join(',')];
      for (const c of latestComplaints) {
        const vals = [
          c.complaint_id,
          c.issue_type,
          c.severity || 'Medium',
          c.location,
          c.status,
          c.latitude ?? '',
          c.longitude ?? '',
          c.created_at,
          c.description,
          c.resolution_note ?? '',
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        csvRows.push(vals.join(','));
      }
      const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `aquaalert-complaints-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(loadComplaints, 220);
    });
  }
  if (categoryFilter) categoryFilter.addEventListener('change', loadComplaints);
  if (statusFilter) statusFilter.addEventListener('change', loadComplaints);
  if (severityFilter) severityFilter.addEventListener('change', loadComplaints);
  if (resetBtn) resetBtn.addEventListener('click', resetFilters);

  loadComplaints();
}

function buildStepperHtml(status) {
  const stepIndex = status === 'Resolved' ? 2 : status === 'In Progress' ? 1 : 0;
  const steps = [
    { title: 'Issue Reported', sub: 'Logged & queued (Pending)' },
    { title: 'Team In Progress', sub: 'Inspection & repair active' },
    { title: 'Problem Resolved', sub: 'Verified fixed & closed' },
  ];

  return `
    <div class="status-stepper" aria-label="Complaint tracking progress">
      ${steps
        .map((step, idx) => {
          let cls = '';
          let symbol = String(idx + 1);
          if (idx < stepIndex || (idx === 2 && stepIndex === 2)) {
            cls = 'completed';
            symbol = '✓';
          } else if (idx === stepIndex) {
            cls = 'current';
          }
          return `
            <div class="step-node ${cls}">
              <span class="step-circle">${symbol}</span>
              <div>
                <div class="step-title">${escapeHtml(step.title)}</div>
                <div class="step-sub">${escapeHtml(step.sub)}</div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

async function initDetailsPage() {
  const alertBox = document.getElementById('detailsAlert');
  const contentContainer = document.getElementById('complaintDetailsContent');

  const params = new URLSearchParams(window.location.search);
  const complaintId = params.get('id');

  if (!complaintId || !/^\d+$/.test(complaintId)) {
    showAlert(alertBox, 'Missing or invalid complaint ID.');
    if (contentContainer) {
      contentContainer.innerHTML = `
        <div class="card empty-state">
          <h3>Complaint not specified</h3>
          <p>Select a complaint from your tracker to view its details.</p>
          <a href="complaints.html" class="btn btn-primary">Back to Complaints</a>
        </div>
      `;
    }
    return;
  }

  try {
    const data = await apiFetch(`/api/complaints/${encodeURIComponent(complaintId)}`);
    const complaint = data.complaint;
    if (!contentContainer) return;

    const photoSection = complaint.photo
      ? `
        <div class="detail-photo-frame">
          <img src="${escapeHtml(complaint.photo)}" alt="Photo evidence for complaint #${escapeHtml(complaint.complaint_id)}">
          <div style="margin-top:0.65rem;" class="no-print">
            <a href="${escapeHtml(complaint.photo)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">Open Full Image</a>
          </div>
        </div>
      `
      : `
        <div class="detail-photo-frame" style="padding:1.75rem 1rem;color:var(--slate-500);">
          <p style="margin:0;">No photo evidence was attached to this report.</p>
        </div>
      `;

    const hasCoords = complaint.latitude !== null && complaint.longitude !== null;
    const coordsText = hasCoords
      ? `${Number(complaint.latitude).toFixed(5)}, ${Number(complaint.longitude).toFixed(5)}`
      : 'Not pinned';

    const statusOptionsHtml = ALLOWED_STATUSES.map(
      (st) =>
        `<option value="${escapeHtml(st)}" ${complaint.status === st ? 'selected' : ''}>${escapeHtml(st)}</option>`
    ).join('');

    contentContainer.innerHTML = `
      <div class="details-grid">
        <div class="card">
          <div class="card-header">
            <div>
              <div style="font-size:0.8rem;font-weight:700;color:var(--slate-500);text-transform:uppercase;letter-spacing:0.04em;">
                Complaint #${escapeHtml(complaint.complaint_id)}
              </div>
              <h2 class="card-title" style="font-size:1.42rem;margin-top:0.2rem;">
                ${escapeHtml(complaint.issue_type)}
              </h2>
            </div>
            <div style="display:flex;gap:0.5rem;align-items:center;" id="detailBadgesRow">
              ${getSeverityBadgeHtml(complaint.severity)}
              <span id="detailStatusBadge">${getStatusBadgeHtml(complaint.status)}</span>
            </div>
          </div>

          <div id="detailStepperHost">
            ${buildStepperHtml(complaint.status)}
          </div>

          <div class="detail-meta-grid">
            <div>
              <div class="detail-meta-label">Location</div>
              <div class="detail-meta-value">${escapeHtml(complaint.location)}</div>
            </div>
            <div>
              <div class="detail-meta-label">Map Coordinates</div>
              <div class="detail-meta-value">${escapeHtml(coordsText)}</div>
            </div>
            <div>
              <div class="detail-meta-label">Reported On</div>
              <div class="detail-meta-value">${escapeHtml(formatDate(complaint.created_at))}</div>
            </div>
            <div>
              <div class="detail-meta-label">Last Updated</div>
              <div class="detail-meta-value" id="detailUpdatedAt">${escapeHtml(formatDate(complaint.updated_at || complaint.created_at))}</div>
            </div>
          </div>

          <div id="resolutionNoteBanner" class="alert alert-info ${complaint.resolution_note ? '' : 'hidden'}">
            <div>
              <strong>Field / Resolution Note:</strong>
              <div id="resolutionNoteText" style="margin-top:0.2rem;">${escapeHtml(complaint.resolution_note || '')}</div>
            </div>
          </div>

          <div>
            <div class="detail-meta-label">Issue Description</div>
            <div class="detail-description">${escapeHtml(complaint.description)}</div>
          </div>

          ${
            hasCoords
              ? `
            <div style="margin-bottom:1.4rem;">
              <div class="detail-meta-label" style="margin-bottom:0.45rem;">Pinned Issue Location</div>
              <div class="map-frame">
                <div id="detailMap" class="map-canvas" style="height:240px;"></div>
              </div>
            </div>
          `
              : ''
          }

          <div>
            <div class="detail-meta-label" style="margin-bottom:0.5rem;">Photo Evidence</div>
            ${photoSection}
          </div>
        </div>

        <div class="card no-print">
          <h3 class="card-title" style="margin-bottom:0.4rem;">Track &amp; Update Status</h3>
          <p style="margin:0 0 1.1rem;font-size:0.89rem;color:var(--slate-600);">
            Update resolution stage or record a field inspection note for this complaint.
          </p>

          <div id="statusUpdateAlert" class="alert hidden" role="alert"></div>

          <form id="statusUpdateForm">
            <div class="form-group">
              <label for="statusSelect" class="form-label">Resolution Stage</label>
              <select id="statusSelect" class="form-control">
                ${statusOptionsHtml}
              </select>
            </div>

            <div class="form-group">
              <label for="resolutionNoteInput" class="form-label">Progress / Resolution Note (Optional)</label>
              <textarea
                id="resolutionNoteInput"
                class="form-control"
                style="min-height:92px;"
                maxlength="1000"
                placeholder="e.g. Crew dispatched to isolate leak, or pressure restored after valve repair."
              >${escapeHtml(complaint.resolution_note || '')}</textarea>
            </div>

            <button type="submit" id="updateStatusBtn" class="btn btn-primary btn-block">
              Save Status Update
            </button>
          </form>

          <hr style="border:none;border-top:1px solid var(--slate-200);margin:1.25rem 0;">

          <div style="display:flex;flex-direction:column;gap:0.65rem;">
            <button type="button" id="printReportBtn" class="btn btn-secondary btn-block">
              Print Summary Report
            </button>
            <a href="complaints.html" class="btn btn-secondary btn-block">
              &larr; Back to All Complaints
            </a>
            <button type="button" id="deleteComplaintBtn" class="btn btn-danger-outline btn-block">
              Delete This Complaint
            </button>
          </div>
        </div>
      </div>
    `;

    if (hasCoords) {
      const detailMapEl = document.getElementById('detailMap');
      createInteractiveMap(detailMapEl, {
        center: [Number(complaint.latitude), Number(complaint.longitude)],
        zoom: 15,
        markers: [complaint],
      });
    }

    const statusForm = document.getElementById('statusUpdateForm');
    const statusSelect = document.getElementById('statusSelect');
    const noteInput = document.getElementById('resolutionNoteInput');
    const updateStatusBtn = document.getElementById('updateStatusBtn');
    const statusAlert = document.getElementById('statusUpdateAlert');
    const badgeContainer = document.getElementById('detailStatusBadge');
    const stepperHost = document.getElementById('detailStepperHost');
    const updatedAtEl = document.getElementById('detailUpdatedAt');
    const noteBanner = document.getElementById('resolutionNoteBanner');
    const noteText = document.getElementById('resolutionNoteText');
    const printBtn = document.getElementById('printReportBtn');
    const deleteBtn = document.getElementById('deleteComplaintBtn');

    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }

    if (statusForm) {
      statusForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAlert(statusAlert);
        const newStatus = statusSelect.value;
        const resolution_note = noteInput.value.trim();

        setButtonLoading(updateStatusBtn, true, 'Updating...');

        try {
          const result = await apiFetch(
            `/api/complaints/${encodeURIComponent(complaint.complaint_id)}/status`,
            {
              method: 'PATCH',
              body: JSON.stringify({ status: newStatus, resolution_note }),
            }
          );

          const updated = result.complaint;
          if (badgeContainer && updated) {
            badgeContainer.innerHTML = getStatusBadgeHtml(updated.status);
          }
          if (stepperHost && updated) {
            stepperHost.innerHTML = buildStepperHtml(updated.status);
          }
          if (updatedAtEl && updated) {
            updatedAtEl.textContent = formatDate(updated.updated_at || updated.created_at);
          }
          if (noteBanner && noteText && updated) {
            if (updated.resolution_note) {
              noteText.textContent = updated.resolution_note;
              noteBanner.classList.remove('hidden');
            } else {
              noteBanner.classList.add('hidden');
            }
          }
          showAlert(
            statusAlert,
            result.message || `Status updated to ${newStatus}.`,
            'success'
          );
        } catch (err) {
          if (err.status === 401) {
            window.location.href = `login.html?next=${encodeURIComponent(`details.html?id=${complaint.complaint_id}`)}`;
            return;
          }
          showAlert(statusAlert, err.message || 'Failed to update complaint status.');
        } finally {
          setButtonLoading(updateStatusBtn, false);
        }
      });
    }

    if (deleteBtn) {
      let armedForDelete = false;
      deleteBtn.addEventListener('click', async () => {
        clearAlert(statusAlert);
        if (!armedForDelete) {
          armedForDelete = true;
          deleteBtn.textContent = 'Click Again to Confirm Delete';
          showAlert(statusAlert, 'Click "Confirm Delete" again to permanently withdraw this complaint.', 'info');
          setTimeout(() => {
            armedForDelete = false;
            deleteBtn.textContent = 'Delete This Complaint';
          }, 5000);
          return;
        }

        setButtonLoading(deleteBtn, true, 'Deleting...');
        try {
          await apiFetch(`/api/complaints/${encodeURIComponent(complaint.complaint_id)}`, {
            method: 'DELETE',
          });
          window.location.href = 'complaints.html';
        } catch (err) {
          showAlert(statusAlert, err.message || 'Could not delete complaint.');
          setButtonLoading(deleteBtn, false);
        }
      });
    }
  } catch (err) {
    if (err.status === 401) {
      window.location.href = `login.html?next=${encodeURIComponent(`details.html?id=${complaintId}`)}`;
      return;
    }
    showAlert(alertBox, err.message || 'Unable to load complaint details.');
    if (contentContainer) {
      contentContainer.innerHTML = `
        <div class="card empty-state">
          <h3>Unable to Display Complaint</h3>
          <p>${escapeHtml(err.message || 'This complaint could not be found or accessed.')}</p>
          <a href="complaints.html" class="btn btn-primary">Back to Complaints</a>
        </div>
      `;
    }
  }
}

// ==========================================================================
// App Bootstrap
// ==========================================================================

document.addEventListener('DOMContentLoaded', async () => {
  const currentPage = document.body.dataset.page || 'index';
  let authState = { authenticated: false, user: null, db: null };

  try {
    authState = await apiFetch('/api/me');
  } catch {
    authState = { authenticated: false, user: null, db: null };
  }

  if (PROTECTED_PAGES.has(currentPage) && !authState.authenticated) {
    const file = `${currentPage}.html${window.location.search || ''}`;
    window.location.href = `login.html?next=${encodeURIComponent(file)}`;
    return;
  }

  if (GUEST_ONLY_PAGES.has(currentPage) && authState.authenticated) {
    window.location.href = 'dashboard.html';
    return;
  }

  document.body.classList.remove('auth-guard-loading');
  renderNavbar(authState, currentPage);
  renderDbStatusFooter(authState.db);

  switch (currentPage) {
    case 'index':
      initIndexPage(authState);
      break;
    case 'register':
      initRegisterPage();
      break;
    case 'login':
      initLoginPage();
      break;
    case 'dashboard':
      initDashboardPage(authState);
      break;
    case 'report':
      initReportPage();
      break;
    case 'complaints':
      initComplaintsPage();
      break;
    case 'details':
      initDetailsPage();
      break;
    default:
      break;
  }
});
