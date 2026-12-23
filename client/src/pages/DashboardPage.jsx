import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatDate } from '../utils/api';
import { AlertBanner, SeverityBadge, StatusBadge } from '../components/Badges';
import InteractiveMap from '../components/InteractiveMap';

export default function DashboardPage() {
  const { user, refreshAuth, updateDbStatus } = useAuth();
  const navigate = useNavigate();

  const [quickTrackId, setQuickTrackId] = useState('');
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState({
    counts: { total: 0, pending: 0, inProgress: 0, resolved: 0 },
    categoryBreakdown: [],
    mapComplaints: [],
    recentComplaints: [],
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiFetch('/api/dashboard');
        if (!active) return;
        updateDbStatus(data.db);
        setDashboard({
          counts: data.counts || { total: 0, pending: 0, inProgress: 0, resolved: 0 },
          categoryBreakdown: Array.isArray(data.categoryBreakdown) ? data.categoryBreakdown : [],
          mapComplaints: Array.isArray(data.mapComplaints) ? data.mapComplaints : [],
          recentComplaints: Array.isArray(data.recentComplaints) ? data.recentComplaints : [],
        });
        setLoading(false);
      } catch (err) {
        if (!active) return;
        if (err.status === 401) {
          await refreshAuth();
          navigate('/login?next=/dashboard');
          return;
        }
        setAlert({ type: 'error', message: err.message || 'Failed to load dashboard summary.' });
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate, refreshAuth, updateDbStatus]);

  function handleQuickTrack(e) {
    e.preventDefault();
    const rawId = quickTrackId.trim().replace(/^#/, '');
    if (!/^\d+$/.test(rawId)) {
      setAlert({
        type: 'error',
        message: 'Enter a valid numeric complaint ID (e.g., 1 or #2) to track.',
      });
      return;
    }
    navigate(`/details/${rawId}`);
  }

  const maxCategoryCount = Math.max(
    1,
    ...dashboard.categoryBreakdown.map((item) => item.count || 0)
  );

  return (
    <main className="main-content">
      <div className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">
              Welcome back, <span id="welcomeUserName">{user?.name || 'Citizen'}</span>
            </h1>
            <p className="page-subtitle">
              Monitor your reported water issues, track resolution stages, and jump straight to any
              incident.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <form
              id="quickTrackForm"
              onSubmit={handleQuickTrack}
              style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}
            >
              <input
                type="text"
                id="quickTrackInput"
                className="form-control"
                style={{ width: '155px', padding: '0.55rem 0.75rem' }}
                placeholder="Track ID (e.g. #1)"
                aria-label="Track complaint by ID"
                value={quickTrackId}
                onChange={(e) => setQuickTrackId(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Track
              </button>
            </form>
            <Link to="/report" className="btn btn-primary">
              + Locate &amp; Report Issue
            </Link>
          </div>
        </div>

        <AlertBanner alert={alert} />

        <section className="stats-grid" aria-label="Complaint summary statistics">
          <div className="stat-card">
            <div className="stat-label">Total Complaints</div>
            <div id="statTotal" className="stat-value">
              {dashboard.counts.total ?? 0}
            </div>
          </div>
          <div className="stat-card stat-pending">
            <div className="stat-label">Pending</div>
            <div id="statPending" className="stat-value">
              {dashboard.counts.pending ?? 0}
            </div>
          </div>
          <div className="stat-card stat-progress">
            <div className="stat-label">In Progress</div>
            <div id="statInProgress" className="stat-value">
              {dashboard.counts.inProgress ?? 0}
            </div>
          </div>
          <div className="stat-card stat-resolved">
            <div className="stat-label">Resolved</div>
            <div id="statResolved" className="stat-value">
              {dashboard.counts.resolved ?? 0}
            </div>
          </div>
        </section>

        <section className="dashboard-split">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Your Incident Map</h2>
              <span className="sdg-pill">Interactive Pins</span>
            </div>
            <div className="map-frame">
              <InteractiveMap
                id="dashboardMap"
                className="map-canvas"
                markers={dashboard.mapComplaints}
                linkDetails
              />
              <div className="map-coords-bar">
                <span>Click a pin to inspect or update complaint status</span>
                <span>Amber: Pending · Blue: In Progress · Green: Resolved</span>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Reports by Category</h2>
              <Link to="/complaints" className="btn btn-ghost btn-sm">
                Filter All &rarr;
              </Link>
            </div>
            <div id="categoryBreakdownContainer">
              {loading ? (
                <p style={{ color: 'var(--slate-500)', margin: 0 }}>Loading analytics...</p>
              ) : (
                dashboard.categoryBreakdown.map((item) => {
                  const pct = Math.round((item.count / maxCategoryCount) * 100);
                  return (
                    <div key={item.category} className="analytics-row">
                      <div className="analytics-label-row">
                        <span>{item.category}</span>
                        <span>{item.count}</span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{ width: `${item.count === 0 ? 0 : Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="recentHeading">
          <div className="card-header">
            <h2 id="recentHeading" className="card-title">
              Recent Complaints (Last 5)
            </h2>
            <Link to="/complaints" className="btn btn-secondary btn-sm">
              View &amp; Track All
            </Link>
          </div>
          <div id="recentComplaintsContainer">
            {loading ? (
              <p style={{ color: 'var(--slate-500)', margin: 0 }}>
                Loading your recent complaints...
              </p>
            ) : alert?.type === 'error' && dashboard.recentComplaints.length === 0 ? (
              <div className="empty-state">
                <p>Unable to load recent complaints.</p>
              </div>
            ) : dashboard.recentComplaints.length === 0 ? (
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
                    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                  </svg>
                </div>
                <h3>No water issues reported yet</h3>
                <p>
                  Locate a pipe leak, tank overflow, or supply disruption on the map and submit your
                  first report.
                </p>
                <Link to="/report" className="btn btn-primary">
                  Locate &amp; Report Issue
                </Link>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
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
                    {dashboard.recentComplaints.map((item) => (
                      <tr key={item.complaint_id}>
                        <td>
                          <strong>#{item.complaint_id}</strong>
                        </td>
                        <td>{item.issue_type}</td>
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
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
