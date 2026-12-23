import { useAuth } from '../context/AuthContext';

export default function Footer() {
  const { db } = useAuth();

  let dbText = 'Database Connected';
  let dbTitle = '';
  if (db?.engine === 'mysql') {
    dbText = `DB: MySQL (${db.database})`;
    dbTitle = 'Connected to MySQL Server';
  } else if (db?.engine === 'sqlite') {
    dbText = `DB: Local SQLite (${db.database})`;
    dbTitle = 'Using built-in local SQLite storage';
  }

  return (
    <footer className="footer">
      <div className="container footer-inner">
        <span>&copy; 2026 AquaAlert — Water Issue Reporting &amp; Management System (UN SDG 6)</span>
        <span id="dbStatusBadge" className="sdg-pill" title={dbTitle}>
          {dbText}
        </span>
      </div>
    </footer>
  );
}
