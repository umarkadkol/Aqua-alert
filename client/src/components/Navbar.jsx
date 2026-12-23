import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SpinnerButton } from './Badges';

export default function Navbar() {
  const { authenticated, user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const path = location.pathname;
  const fullName = user?.name || 'Citizen';
  const firstName = fullName.split(' ')[0];
  const initials =
    fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join('') || 'C';

  async function handleLogout() {
    setSigningOut(true);
    await logout();
    setSigningOut(false);
    setMenuOpen(false);
    navigate('/login');
  }

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
          <span className="brand-icon" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
            </svg>
          </span>
          <span>AquaAlert</span>
          <span className="sdg-pill">UN SDG 6</span>
        </Link>

        <button
          type="button"
          id="navToggle"
          className="nav-toggle"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <nav
          id="navLinks"
          className={`nav-links${menuOpen ? ' open' : ''}`}
          aria-label="Primary navigation"
        >
          {authenticated && user ? (
            <>
              <Link
                to="/"
                className={`nav-link ${path === '/' || path === '/index.html' ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Community
              </Link>
              <Link
                to="/dashboard"
                className={`nav-link ${path === '/dashboard' ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Dashboard
              </Link>
              <Link
                to="/report"
                className={`nav-link ${path === '/report' ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Locate &amp; Report
              </Link>
              <Link
                to="/complaints"
                className={`nav-link ${
                  path === '/complaints' || path.startsWith('/details') ? 'active' : ''
                }`}
                onClick={() => setMenuOpen(false)}
              >
                Track Issues
              </Link>
              <span className="nav-user-pill" title={user.email || ''}>
                <span className="nav-avatar">{initials}</span>
                <span>{firstName}</span>
              </span>
              <SpinnerButton
                id="logoutBtn"
                loading={signingOut}
                loadingText="Signing out..."
                className="btn btn-secondary btn-sm"
                onClick={handleLogout}
              >
                Logout
              </SpinnerButton>
            </>
          ) : (
            <>
              <Link
                to="/"
                className={`nav-link ${path === '/' || path === '/index.html' ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Home
              </Link>
              <Link
                to="/login"
                className={`nav-link ${path === '/login' ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Login
              </Link>
              <Link
                to="/register"
                className="btn btn-primary btn-sm"
                onClick={() => setMenuOpen(false)}
              >
                Create Account
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
