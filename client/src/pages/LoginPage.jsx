import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getSafeNextUrl } from '../utils/api';
import { AlertBanner, SpinnerButton } from '../components/Badges';

export default function LoginPage() {
  const { refreshAuth } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [alert, setAlert] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('registered') === '1') {
      setAlert({
        type: 'success',
        message: 'Account created! Sign in below to access your dashboard.',
      });
    }
  }, [location.search]);

  async function handleSubmit(e) {
    e.preventDefault();
    setAlert(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setAlert({ type: 'error', message: 'Please enter both your email and password.' });
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/login', {
        method: 'POST',
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      setAlert({ type: 'success', message: 'Signed in successfully! Opening dashboard...' });
      await refreshAuth();
      navigate(getSafeNextUrl(location.search, '/dashboard'));
    } catch (err) {
      setAlert({ type: 'error', message: err.message || 'Invalid email or password.' });
      setSubmitting(false);
    }
  }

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

  return (
    <main className="main-content auth-wrapper">
      <div className="auth-split">
        <aside className="auth-aside">
          <div>
            <span
              className="sdg-pill"
              style={{
                background: 'rgba(255,255,255,0.14)',
                color: '#e0f2fe',
                borderColor: 'rgba(186,230,253,0.3)',
              }}
            >
              Water Issue Command Center
            </span>
            <h2>Welcome Back to AquaAlert</h2>
            <p>
              Sign in to monitor your active water complaints, drop pins for new incidents, and
              verify completed repairs.
            </p>
            <ul className="auth-checklist">
              <li>&#10003; Real-time dashboard counts &amp; category analytics</li>
              <li>&#10003; Live 3-stage complaint progress tracker</li>
              <li>&#10003; Or try the 1-click Demo Citizen Account right away</li>
            </ul>
          </div>
          <div style={{ fontSize: '0.82rem', color: '#93c5fd' }}>
            Every drop saved brings communities closer to UN SDG 6.
          </div>
        </aside>

        <section className="auth-card" aria-labelledby="loginTitle">
          <div className="auth-header">
            <h1 id="loginTitle" className="auth-title">
              Citizen Sign In
            </h1>
            <p className="auth-subtitle">
              Access your dashboard, map tools, and complaint tracker
            </p>
          </div>

          <AlertBanner alert={alert} />

          <form id="loginForm" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="email" className="form-label">
                Email Address
              </label>
              <input
                type="email"
                id="email"
                name="email"
                className="form-control"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <input
                type="password"
                id="password"
                name="password"
                className="form-control"
                placeholder="Enter your password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <SpinnerButton
              type="submit"
              id="loginSubmitBtn"
              loading={submitting}
              loadingText="Signing in..."
              className="btn btn-primary btn-block btn-lg"
            >
              Sign In
            </SpinnerButton>
          </form>

          <div className="auth-divider">or instant preview</div>

          <SpinnerButton
            id="demoLoginBtn"
            loading={demoLoading}
            loadingText="Launching Demo..."
            className="btn btn-teal btn-block"
            onClick={handleDemoLogin}
          >
            Explore with Demo Citizen Account
          </SpinnerButton>

          <div className="auth-footer">
            New to AquaAlert?{' '}
            <Link to="/register">
              <strong>Create a free account</strong>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
