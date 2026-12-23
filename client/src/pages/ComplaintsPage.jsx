import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ALLOWED_SEVERITIES, ALLOWED_STATUSES, ISSUE_CATEGORIES, apiFetch, formatDate } from '../utils/api';
import { AlertBanner, SeverityBadge, StatusBadge } from '../components/Badges';

export default function ComplaintsPage() {
  const { refreshAuth } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [viewMode, setViewMode] = useState('cards');

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const loadComplaints = useCallback(async () => {
    setAlert(null);
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    if (severity) params.set('severity', severity);

    const qs = params.toString();
    const url = qs ? `/api/complaints?${qs}` : '/api/complaints';

    try {
      const data = await apiFetch(url);
      setComplaints(Array.isArray(data.complaints) ? data.complaints : []);
      setLoading(false);
    } catch (err) {
      if (err.status === 401) {
        await refreshAuth();
        navigate('/login?next=/complaints');
        return;
      }
      setAlert({ type: 'error', message: err.message || 'Failed to load complaints.' });
      setLoading(false);
    }
  }, [debouncedSearch, category, status, severity, navigate, refreshAuth]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  function resetFilters() {
    setSearch('');
    setDebouncedSearch('');
    setCategory('');
    setStatus('');
    setSeverity('');
  }

  function handleExportCsv() {
    if (complaints.length === 0) {
      setAlert({ type: 'info', message: 'No complaints available to export.' });
      return;
    }
    const headers = [
      'ID',
      'Category',
      'Severity',
      'Location',
      'Status',
      'Latitude',
      'Longitude',
      'Created At',
      'Description',
      'Resolution Note',
    ];
    const csvRows = [headers.join(',')];
    for (const c of complaints) {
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
  }

  const hasFilters = Boolean(search.trim() || category || status || severity);

  return (
    <main className="main-content">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Track Reported Complaints</h1>
            <p className="page-subtitle">
              Search by ID or keyword, filter by status or severity, export CSV, and monitor repair
              progress.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="exportCsvBtn"
              className="btn btn-secondary"
              onClick={handleExportCsv}
            >
              Export CSV
            </button>
            <Link to="/report" className="btn btn-primary">
              + Locate &amp; Report Issue
            </Link>
          </div>
        </div>

        <AlertBanner alert={alert} />

        <section className="card" style={{ marginBottom: '1.35rem' }} aria-label="Filter complaints">
          <div className="filter-bar">
            <div>
              <label htmlFor="searchInput" className="form-label">
                Search
              </label>
              <input
                type="search"
                id="searchInput"
                className="form-control"
                placeholder="Search ID (#1), location, or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="categoryFilter" className="form-label">
                Category
              </label>
              <select
                id="categoryFilter"
                className="form-control"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">All Categories</option>
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="statusFilter" className="form-label">
                Status
              </label>
              <select
                id="statusFilter"
                className="form-control"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All Statuses</option>
                {ALLOWED_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="severityFilter" className="form-label">
                Severity
              </label>
              <select
                id="severityFilter"
                className="form-control"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="">All Levels</option>
                {ALLOWED_SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                id="resetFiltersBtn"
                className="btn btn-secondary"
                onClick={resetFilters}
              >
                Reset
              </button>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h2 className="card-title">Complaint Tracker</h2>
              <span id="resultsCountLabel" className="sdg-pill">
                {loading
                  ? 'Loading...'
                  : `${complaints.length} ${complaints.length === 1 ? 'complaint' : 'complaints'}`}
              </span>
            </div>
            <div className="view-toggle" role="group" aria-label="Switch layout view">
              <button
                type="button"
                id="viewCardsBtn"
                className={viewMode === 'cards' ? 'active' : ''}
                onClick={() => setViewMode('cards')}
              >
                Cards
              </button>
              <button
                type="button"
                id="viewTableBtn"
                className={viewMode === 'table' ? 'active' : ''}
                onClick={() => setViewMode('table')}
              >
                Table
              </button>
            </div>
          </div>

          <div id="complaintsListContainer">
            {loading ? (
              <p style={{ color: 'var(--slate-500)', margin: 0 }}>Loading your complaints...</p>
            ) : alert?.type === 'error' && complaints.length === 0 ? (
              <div className="empty-state">
                <p>Could not load complaints.</p>
              </div>
            ) : complaints.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </div>
                <h3>{hasFilters ? 'No matching complaints found' : 'No complaints submitted yet'}</h3>
                <p>
                  {hasFilters
                    ? 'Try clearing or adjusting your filters.'
                    : 'Locate and submit your first water issue report to begin tracking.'}
                </p>
                {hasFilters ? (
                  <button
                    type="button"
                    id="emptyResetBtn"
                    className="btn btn-secondary"
                    onClick={resetFilters}
                  >
                    Clear Filters
                  </button>
                ) : (
                  <Link to="/report" className="btn btn-primary">
                    Locate &amp; Report Issue
                  </Link>
                )}
              </div>
            ) : viewMode === 'table' ? (
              <div className="table-responsive">
                <table className="data-table">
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
                  <tbody>
                    {complaints.map((item) => (
                      <tr key={item.complaint_id}>
                        <td>
                          {item.photo ? (
                            <img
                              src={item.photo}
                              alt={`Issue #${item.complaint_id}`}
                              className="thumb-img"
                              loading="lazy"
                            />
                          ) : (
                            <div className="thumb-placeholder">No Photo</div>
                          )}
                        </td>
                        <td>
                          <strong>#{item.complaint_id}</strong>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--ocean-950)' }}>
                            {item.issue_type}
                          </div>
                          <div
                            className="text-truncate-2"
                            style={{
                              fontSize: '0.83rem',
                              color: 'var(--slate-500)',
                              marginTop: '0.2rem',
                              maxWidth: '260px',
                            }}
                          >
                            {item.description}
                          </div>
                        </td>
                        <td>
                          <SeverityBadge severity={item.severity} />
                        </td>
                        <td>{item.location}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                        <td>{formatDate(item.created_at)}</td>
                        <td>
                          <Link
                            to={`/details/${item.complaint_id}`}
                            className="btn btn-secondary btn-sm"
                          >
                            Track &amp; View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="complaints-cards-grid">
                {complaints.map((item) => {
                  const isPinned = item.latitude !== null && item.longitude !== null;
                  return (
                    <article key={item.complaint_id} className="complaint-card">
                      <div className="complaint-card-media">
                        {item.photo ? (
                          <img
                            src={item.photo}
                            alt={`Photo for #${item.complaint_id}`}
                            loading="lazy"
                          />
                        ) : (
                          <div style={{ textAlign: 'center', padding: '1rem' }}>
                            <svg
                              width="32"
                              height="32"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                            >
                              <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                            </svg>
                            <div
                              style={{
                                fontSize: '0.78rem',
                                color: 'var(--slate-500)',
                                marginTop: '0.3rem',
                              }}
                            >
                              No photo attached
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="complaint-card-body">
                        <div className="complaint-card-top">
                          <span
                            style={{
                              fontWeight: 800,
                              color: 'var(--ocean-900)',
                              fontSize: '0.86rem',
                            }}
                          >
                            #{item.complaint_id}
                          </span>
                          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                            <SeverityBadge severity={item.severity} />
                            <StatusBadge status={item.status} />
                          </div>
                        </div>
                        <h3 style={{ margin: 0, fontSize: '1.03rem', color: 'var(--ocean-950)' }}>
                          {item.issue_type}
                        </h3>
                        <div
                          style={{
                            fontSize: '0.83rem',
                            color: 'var(--sky-700)',
                            fontWeight: 600,
                          }}
                        >
                          {item.location}
                          {isPinned ? ' · Map Pinned' : ''}
                        </div>
                        <p
                          className="text-truncate-2"
                          style={{ margin: 0, fontSize: '0.87rem', color: 'var(--slate-600)' }}
                        >
                          {item.description}
                        </p>
                      </div>
                      <div className="complaint-card-footer">
                        <span style={{ fontSize: '0.78rem', color: 'var(--slate-500)' }}>
                          {formatDate(item.created_at)}
                        </span>
                        <Link to={`/details/${item.complaint_id}`} className="btn btn-primary btn-sm">
                          Track Status &rarr;
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
