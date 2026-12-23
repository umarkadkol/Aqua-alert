import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatDate } from '../utils/api';
import { AlertBanner, SeverityBadge, SpinnerButton, StatusBadge } from '../components/Badges';
import InteractiveMap from '../components/InteractiveMap';

export default function HomePage() {
  const { authenticated, refreshAuth, updateDbStatus } = useAuth();
  const navigate = useNavigate();

  const [overview, setOverview] = useState({
    counts: { total: 0, pending: 0, inProgress: 0, resolved: 0 },
    recentIssues: [],
    loading: true,
    error: false,
  });
  const [alert, setAlert] = useState(null);
  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiFetch('/api/public/overview');
        if (!active) return;
        updateDbStatus(data.db);
        setOverview({
          counts: data.counts || { total: 0, pending: 0, inProgress: 0, resolved: 0 },
          recentIssues: Array.isArray(data.recentIssues) ? data.recentIssues : [],
          loading: false,
          error: false,
        });
      } catch {
        if (!active) return;
        setOverview((prev) => ({ ...prev, loading: false, error: true }));
      }
    })();
    return () => {
      active = false;
    };
  }, [updateDbStatus]);

  async function handleDemoLogin() {
    setAlert(null);
    setDemoLoading(true);
    try {
      await apiFetch('/api/demo-login', { method: 'POST' });
      await refreshAuth();
      navigate('/dashboard');
    } catch (err) {
      setAlert({ type: 'error', message: err.message || 'Unable to start demo session.' });
      setDemoLoading(false);
    }
  }

  const activeCount = (overview.counts.pending ?? 0) + (overview.counts.inProgress ?? 0);

  return (
    <main>
      <section className="hero-section">
        <div className="container">
          <AlertBanner alert={alert} />
          <div className="hero-grid">
            <div>
              <div className="hero-eyebrow">
                <span>UN SDG 6 · Clean Water &amp; Sanitation Command Center</span>
              </div>
              <h1 className="hero-title">
                Locate Water Problems. <span>Track Every Fix.</span>
              </h1>
              <p className="hero-subtitle">
                Pinpoint pipeline leaks, overflowing overhead tanks, broken supply pipes, and water
                wastage on an interactive map—upload field photos and follow live progress from
                Pending to Resolved.
              </p>

              <div id="heroActions" className="hero-actions">
                {authenticated ? (
                  <>
                    <Link to="/report" className="btn btn-teal btn-lg">
                      Locate &amp; Report Issue
                    </Link>
                    <Link to="/dashboard" className="btn btn-secondary btn-lg">
                      Open My Dashboard
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/register" className="btn btn-teal btn-lg">
                      Create Citizen Account
                    </Link>
                    <Link to="/login" className="btn btn-secondary btn-lg">
                      Sign In
                    </Link>
                    <SpinnerButton
                      id="heroDemoBtn"
                      loading={demoLoading}
                      loadingText="Launching Demo..."
                      className="btn btn-primary btn-lg"
                      onClick={handleDemoLogin}
                    >
                      Explore Live Demo
                    </SpinnerButton>
                  </>
                )}
              </div>

              <div className="hero-mini-stats">
                <div>
                  <div id="publicTotal" className="hero-stat-num">
                    {overview.counts.total ?? 0}
                  </div>
                  <div className="hero-stat-label">Community Reports</div>
                </div>
                <div>
                  <div id="publicActive" className="hero-stat-num">
                    {activeCount}
                  </div>
                  <div className="hero-stat-label">Active / In Progress</div>
                </div>
                <div>
                  <div id="publicResolved" className="hero-stat-num">
                    {overview.counts.resolved ?? 0}
                  </div>
                  <div className="hero-stat-label">Issues Resolved</div>
                </div>
              </div>
            </div>

            <div className="hero-live-panel" aria-label="Live community water issues">
              <div className="preview-header">
                <span className="preview-title">Live Community Water Feed</span>
                <span className="sdg-pill">Real-Time DB</span>
              </div>
              <div id="publicFeedList">
                {overview.loading ? (
                  <div className="preview-item">
                    <div className="preview-item-meta">Loading live reports...</div>
                  </div>
                ) : overview.error ? (
                  <div className="preview-item">
                    <div className="preview-item-meta">Community feed unavailable right now.</div>
                  </div>
                ) : overview.recentIssues.length === 0 ? (
                  <div className="empty-state">
                    <p>No community issues reported yet.</p>
                  </div>
                ) : (
                  overview.recentIssues.slice(0, 5).map((item) => (
                    <div key={item.complaint_id} className="preview-item">
                      <div>
                        <div className="preview-item-title">{item.issue_type}</div>
                        <div className="preview-item-meta">
                          {item.location} · {formatDate(item.created_at)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <SeverityBadge severity={item.severity} />
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">Live Community Water Issue Map</h2>
            <p className="section-subtitle">
              Color-coded pins show reported problems across neighborhoods: Amber (Pending), Blue (In
              Progress), and Green (Resolved).
            </p>
          </div>

          <div className="card" style={{ padding: '1rem' }}>
            <div className="map-frame">
              <InteractiveMap
                id="publicCommunityMap"
                className="map-canvas map-canvas-lg"
                markers={overview.recentIssues}
                linkDetails={authenticated}
              />
              <div className="map-coords-bar">
                <span>Interactive Incident Map · Click any marker to view status</span>
                <span>Amber: Pending · Blue: In Progress · Green: Resolved</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">Everything Needed to Protect Clean Water</h2>
            <p className="section-subtitle">
              Designed for citizens, campus stewards, and local water teams to coordinate faster
              repairs.
            </p>
          </div>

          <div className="features-grid">
            <article className="feature-card">
              <div className="feature-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </div>
              <h3>Map &amp; GPS Location Pinning</h3>
              <p>
                Drop a pin directly on the map, auto-detect GPS coordinates, or search by street
                name when filing a report.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <h3>3-Stage Resolution Timeline</h3>
              <p>
                Track whether each issue is Pending, In Progress, or Resolved—complete with field
                resolution notes and timestamps.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
              <h3>Photo Evidence &amp; Severity</h3>
              <p>
                Tag urgency from Low to Critical and attach JPG/PNG field photos with instant
                preview before submission.
              </p>
            </article>

            <article className="feature-card">
              <div className="feature-icon" aria-hidden="true">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </div>
              <h3>CSV Export &amp; Print Reports</h3>
              <p>
                Export filtered complaint logs to CSV or print formatted incident summaries for
                municipal follow-ups.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">Standardized Water Issue Categories</h2>
            <p className="section-subtitle">
              Every report maps to one of six clear categories for rapid dispatch.
            </p>
          </div>

          <div className="categories-strip">
            <div className="category-chip">
              <span className="category-dot" />
              Pipeline Leakage
            </div>
            <div className="category-chip">
              <span className="category-dot" />
              Overflowing Water Tank
            </div>
            <div className="category-chip">
              <span className="category-dot" />
              Broken Water Pipe
            </div>
            <div className="category-chip">
              <span className="category-dot" />
              Irregular Water Supply
            </div>
            <div className="category-chip">
              <span className="category-dot" />
              Water Wastage
            </div>
            <div className="category-chip">
              <span className="category-dot" />
              Other Water-Related Issues
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
