import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import { AlertBanner, SpinnerButton } from '../components/Badges';

export default function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [alert, setAlert] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setAlert(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setAlert({ type: 'error', message: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAlert({ type: 'error', message: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      setAlert({ type: 'error', message: 'Password must be at least 6 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      setAlert({ type: 'error', message: 'Passwords do not match.' });
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch('/api/register', {
        method: 'POST',
        body: JSON.stringify({ name: trimmedName, email: trimmedEmail, password }),
      });

      setAlert({
        type: 'success',
        message: data.message || 'Account created successfully! Redirecting to login...',
      });
      setName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        navigate('/login?registered=1');
      }, 750);
    } catch (err) {
      setAlert({ type: 'error', message: err.message || 'Registration failed. Please try again.' });
      setSubmitting(false);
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
              UN SDG 6 · Citizen Portal
            </span>
            <h2>Report Leaks &amp; Save Clean Water</h2>
            <p>
              Create your free AquaAlert account to file geo-located water issues, attach photos,
              and track repairs in real time.
            </p>
            <ul className="auth-checklist">
              <li>&#10003; Pinpoint problem locations via GPS or interactive map</li>
              <li>&#10003; Track status across Pending, In Progress &amp; Resolved</li>
              <li>&#10003; Export personal reports and print status summaries</li>
            </ul>
          </div>
          <div style={{ fontSize: '0.82rem', color: '#93c5fd' }}>
            Supporting UN Sustainable Development Goal 6: Clean Water &amp; Sanitation
          </div>
        </aside>

        <section className="auth-card" aria-labelledby="registerTitle">
          <div className="auth-header">
            <h1 id="registerTitle" className="auth-title">
              Create Account
            </h1>
            <p className="auth-subtitle">
              Enter your details below to register as an AquaAlert citizen
            </p>
          </div>

          <AlertBanner alert={alert} />

          <form id="registerForm" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="name" className="form-label">
                Full Name
              </label>
              <input
                type="text"
                id="name"
                name="name"
                className="form-control"
                placeholder="e.g. Amina Patel"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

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
                placeholder="At least 6 characters"
                autoComplete="new-password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="confirmPassword" className="form-label">
                Confirm Password
              </label>
              <input
                type="password"
                id="confirmPassword"
                name="confirmPassword"
                className="form-control"
                placeholder="Re-enter your password"
                autoComplete="new-password"
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            <SpinnerButton
              type="submit"
              id="registerSubmitBtn"
              loading={submitting}
              loadingText="Creating account..."
              className="btn btn-primary btn-block btn-lg"
            >
              Create Citizen Account
            </SpinnerButton>
          </form>

          <div className="auth-footer">
            Already have an account?{' '}
            <Link to="/login">
              <strong>Sign in here</strong>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
