require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const multer = require('multer');

const { pool, testConnection, getDbStatus } = require('./config/db');
const { requireAuth } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_CATEGORIES = [
  'Pipeline Leakage',
  'Overflowing Water Tank',
  'Broken Water Pipe',
  'Irregular Water Supply',
  'Water Wastage',
  'Other Water-Related Issues',
];

const ALLOWED_STATUSES = ['Pending', 'In Progress', 'Resolved'];
const ALLOWED_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

const DEMO_USER_EMAIL = 'demo@aquaalert.org';
const DEMO_USER_NAME = 'Maya Lin (Demo Citizen)';

// Ensure uploads directory exists on startup
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Body parsers
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(
  session({
    name: 'aquaalert.sid',
    secret: process.env.SESSION_SECRET || 'aquaalert-dev-session-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  })
);

// Static files (React SPA build when available, fallback to public/) & uploaded images
const clientDistDir = path.join(__dirname, 'client', 'dist');
const publicDir = path.join(__dirname, 'public');
const frontendDir = fs.existsSync(path.join(clientDistDir, 'index.html'))
  ? clientDistDir
  : publicDir;

app.use(express.static(frontendDir));
app.use('/uploads', express.static(uploadsDir));

// Multer configuration for complaint photos
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : '.jpg';
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `complaint-${uniqueSuffix}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || !ALLOWED_IMAGE_MIMES.has(mime)) {
      const err = new Error('Invalid file type. Only JPG, JPEG, and PNG images are allowed.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

function handlePhotoUpload(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Uploaded photo must be 5MB or smaller.' });
      }
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    return res.status(err.status || 400).json({
      error: err.message || 'Invalid photo upload.',
    });
  });
}

async function cleanupUploadedFile(fileOrPath) {
  let targetPath = null;
  if (typeof fileOrPath === 'string' && fileOrPath.startsWith('/uploads/')) {
    targetPath = path.join(uploadsDir, path.basename(fileOrPath));
  } else if (fileOrPath && fileOrPath.path) {
    targetPath = fileOrPath.path;
  }
  if (!targetPath) return;

  try {
    await fs.promises.unlink(targetPath);
  } catch (unlinkErr) {
    if (unlinkErr.code !== 'ENOENT') {
      console.warn('[Upload] Failed to clean up file:', unlinkErr.message);
    }
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parsePositiveInt(raw) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseCoordinate(raw, min, max) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { valid: true, value: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Number(num.toFixed(7)) };
}

function escapeLikePattern(value) {
  return value.replace(/[!%_]/g, '!$&');
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Seeds initial demo user & realistic water complaints once when the database has 0 users.
 */
async function ensureDemoSeedData() {
  const [userCountRows] = await pool.query('SELECT COUNT(*) AS count FROM users');
  const totalUsers = Number(userCountRows[0]?.count || 0);
  if (totalUsers > 0) {
    const [existingDemo] = await pool.query(
      'SELECT user_id, name, email FROM users WHERE email = ? LIMIT 1',
      [DEMO_USER_EMAIL]
    );
    return existingDemo[0] || null;
  }

  const demoPasswordHash = await bcrypt.hash('demo1234', 10);
  const [insertUser] = await pool.query(
    'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
    [DEMO_USER_NAME, DEMO_USER_EMAIL, demoPasswordHash]
  );
  const demoUserId = insertUser.insertId;

  const sampleComplaints = [
    {
      issue_type: 'Pipeline Leakage',
      severity: 'High',
      location: 'Oak Street & 5th Avenue, Central Ward',
      latitude: 40.73061,
      longitude: -73.986614,
      description:
        'Steady pressurized clean water leak surfacing along the sidewalk curb near the junction valve. Water has been pooling across two blocks since early morning.',
      status: 'In Progress',
      resolution_note: 'Municipal field crew dispatched for valve isolation and gasket replacement.',
    },
    {
      issue_type: 'Overflowing Water Tank',
      severity: 'Critical',
      location: 'Harbor View Community Overhead Tank, Block B',
      latitude: 40.72285,
      longitude: -73.99712,
      description:
        'Main residential overhead tank float sensor appears stuck; treated water has been overflowing down the service stairway for over 3 hours.',
      status: 'Pending',
      resolution_note: null,
    },
    {
      issue_type: 'Broken Water Pipe',
      severity: 'High',
      location: 'Greenway Park Drinking Fountain & Line',
      latitude: 40.73512,
      longitude: -73.99124,
      description:
        'Exposed lateral supply pipe cracked near the south park entrance, dropping pressure for nearby residential taps.',
      status: 'Resolved',
      resolution_note: 'Damaged 2-inch PVC segment replaced and pressure tested back to normal.',
    },
    {
      issue_type: 'Irregular Water Supply',
      severity: 'Medium',
      location: 'Riverside Colony Lane 4',
      latitude: 40.72791,
      longitude: -73.97845,
      description:
        'Morning supply window reduced to under 25 minutes with noticeably low pressure on upper floors over the past 3 days.',
      status: 'Pending',
      resolution_note: null,
    },
  ];

  for (const item of sampleComplaints) {
    await pool.query(
      `INSERT INTO complaints (user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        demoUserId,
        item.issue_type,
        item.severity,
        item.description,
        item.location,
        item.latitude,
        item.longitude,
        item.status,
        item.resolution_note,
      ]
    );
  }

  return { user_id: demoUserId, name: DEMO_USER_NAME, email: DEMO_USER_EMAIL };
}

// ==========================================
// Health & Public Community Routes
// ==========================================

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    db: getDbStatus(),
  });
});

app.get(
  '/api/public/overview',
  asyncHandler(async (req, res) => {
    await ensureDemoSeedData();

    const [statsRows] = await pool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS inProgress,
        COALESCE(SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END), 0) AS resolved
      FROM complaints
    `);

    const [recentPublic] = await pool.query(`
      SELECT complaint_id, issue_type, severity, location, latitude, longitude, status, created_at
      FROM complaints
      ORDER BY created_at DESC, complaint_id DESC
      LIMIT 12
    `);

    const stats = statsRows[0] || {};
    return res.json({
      counts: {
        total: Number(stats.total) || 0,
        pending: Number(stats.pending) || 0,
        inProgress: Number(stats.inProgress) || 0,
        resolved: Number(stats.resolved) || 0,
      },
      recentIssues: recentPublic,
      db: getDbStatus(),
    });
  })
);

// ==========================================
// Authentication Routes
// ==========================================

app.post(
  '/api/register',
  asyncHandler(async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!name || name.length < 2 || name.length > 100) {
      return res.status(400).json({
        error: 'Full name must be between 2 and 100 characters.',
      });
    }

    if (!email || email.length > 100 || !isValidEmail(email)) {
      return res.status(400).json({
        error: 'Please enter a valid email address (max 100 characters).',
      });
    }

    if (!password || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters long.',
      });
    }

    const [existingUsers] = await pool.query(
      'SELECT user_id FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    if (existingUsers.length > 0) {
      return res.status(409).json({
        error: 'An account with this email address already exists.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    try {
      const [result] = await pool.query(
        'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
        [name, email, hashedPassword]
      );

      return res.status(201).json({
        message: 'Registration successful! You can now log in.',
        user: {
          userId: result.insertId,
          name,
          email,
        },
      });
    } catch (dbErr) {
      if (dbErr.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          error: 'An account with this email address already exists.',
        });
      }
      throw dbErr;
    }
  })
);

app.post(
  '/api/login',
  asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({
        error: 'Please enter both email and password.',
      });
    }

    const [rows] = await pool.query(
      'SELECT user_id, name, email, password FROM users WHERE email = ? LIMIT 1',
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    req.session.userId = user.user_id;
    req.session.userName = user.name;
    req.session.userEmail = user.email;

    await new Promise((resolve, reject) => {
      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        return resolve();
      });
    });

    return res.json({
      message: 'Login successful.',
      user: {
        userId: user.user_id,
        name: user.name,
        email: user.email,
      },
    });
  })
);

app.post(
  '/api/demo-login',
  asyncHandler(async (req, res) => {
    await ensureDemoSeedData();

    let [rows] = await pool.query(
      'SELECT user_id, name, email FROM users WHERE email = ? LIMIT 1',
      [DEMO_USER_EMAIL]
    );

    if (rows.length === 0) {
      const demoPasswordHash = await bcrypt.hash('demo1234', 10);
      const [inserted] = await pool.query(
        'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
        [DEMO_USER_NAME, DEMO_USER_EMAIL, demoPasswordHash]
      );
      rows = [{ user_id: inserted.insertId, name: DEMO_USER_NAME, email: DEMO_USER_EMAIL }];
    }

    const user = rows[0];
    req.session.userId = user.user_id;
    req.session.userName = user.name;
    req.session.userEmail = user.email;

    await new Promise((resolve, reject) => {
      req.session.save((saveErr) => {
        if (saveErr) return reject(saveErr);
        return resolve();
      });
    });

    return res.json({
      message: 'Signed in with Demo Citizen Account.',
      user: {
        userId: user.user_id,
        name: user.name,
        email: user.email,
      },
    });
  })
);

app.post('/api/logout', (req, res) => {
  if (!req.session) {
    res.clearCookie('aquaalert.sid');
    return res.json({ message: 'Logged out successfully.' });
  }

  return req.session.destroy((err) => {
    res.clearCookie('aquaalert.sid');
    if (err) {
      console.error('[Auth] Session destroy error:', err);
      return res.status(500).json({ error: 'Failed to log out cleanly.' });
    }
    return res.json({ message: 'Logged out successfully.' });
  });
});

app.get(
  '/api/me',
  asyncHandler(async (req, res) => {
    if (!req.session || !req.session.userId) {
      return res.json({ authenticated: false, user: null, db: getDbStatus() });
    }

    const [rows] = await pool.query(
      'SELECT user_id, name, email, created_at FROM users WHERE user_id = ? LIMIT 1',
      [req.session.userId]
    );

    if (rows.length === 0) {
      req.session.destroy(() => {});
      res.clearCookie('aquaalert.sid');
      return res.json({ authenticated: false, user: null, db: getDbStatus() });
    }

    const user = rows[0];
    return res.json({
      authenticated: true,
      user: {
        userId: user.user_id,
        name: user.name,
        email: user.email,
        createdAt: user.created_at,
      },
      db: getDbStatus(),
    });
  })
);

// ==========================================
// Protected Dashboard & Complaint Routes
// ==========================================

app.get(
  '/api/dashboard',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.session.userId;

    const [countRows] = await pool.query(
      `SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
        COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS inProgress,
        COALESCE(SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END), 0) AS resolved
       FROM complaints
       WHERE user_id = ?`,
      [userId]
    );

    const [recentComplaints] = await pool.query(
      `SELECT complaint_id, user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note, created_at, updated_at
       FROM complaints
       WHERE user_id = ?
       ORDER BY created_at DESC, complaint_id DESC
       LIMIT 5`,
      [userId]
    );

    const [allComplaints] = await pool.query(
      `SELECT complaint_id, issue_type, severity, location, latitude, longitude, status, created_at
       FROM complaints
       WHERE user_id = ?
       ORDER BY created_at DESC, complaint_id DESC`,
      [userId]
    );

    const categoryMap = new Map(ALLOWED_CATEGORIES.map((cat) => [cat, 0]));
    for (const row of allComplaints) {
      if (categoryMap.has(row.issue_type)) {
        categoryMap.set(row.issue_type, categoryMap.get(row.issue_type) + 1);
      }
    }

    const stats = countRows[0] || {};
    return res.json({
      counts: {
        total: Number(stats.total) || 0,
        pending: Number(stats.pending) || 0,
        inProgress: Number(stats.inProgress) || 0,
        resolved: Number(stats.resolved) || 0,
      },
      categoryBreakdown: Array.from(categoryMap.entries()).map(([category, count]) => ({
        category,
        count,
      })),
      mapComplaints: allComplaints.filter(
        (c) => c.latitude !== null && c.longitude !== null
      ),
      recentComplaints,
      db: getDbStatus(),
    });
  })
);

app.post(
  '/api/complaints',
  requireAuth,
  handlePhotoUpload,
  asyncHandler(async (req, res) => {
    const issueType = typeof req.body?.issue_type === 'string' ? req.body.issue_type.trim() : '';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim() : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const rawSeverity = typeof req.body?.severity === 'string' ? req.body.severity.trim() : 'Medium';
    const severity = ALLOWED_SEVERITIES.includes(rawSeverity) ? rawSeverity : null;

    const latCheck = parseCoordinate(req.body?.latitude, -90, 90);
    const lngCheck = parseCoordinate(req.body?.longitude, -180, 180);

    if (!ALLOWED_CATEGORIES.includes(issueType)) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'Please select a valid water issue category.',
      });
    }

    if (!severity) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'Invalid severity level. Allowed: Low, Medium, High, Critical.',
      });
    }

    if (!location || location.length < 3 || location.length > 255) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'Location must be between 3 and 255 characters.',
      });
    }

    if (!description || description.length < 5 || description.length > 5000) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'Description must be between 5 and 5000 characters.',
      });
    }

    if (!latCheck.valid || !lngCheck.valid) {
      await cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: 'Invalid map coordinates provided.',
      });
    }

    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;

    try {
      const [result] = await pool.query(
        `INSERT INTO complaints (user_id, issue_type, severity, description, location, latitude, longitude, photo, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
        [
          req.session.userId,
          issueType,
          severity,
          description,
          location,
          latCheck.value,
          lngCheck.value,
          photoPath,
        ]
      );

      const [rows] = await pool.query(
        `SELECT complaint_id, user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note, created_at, updated_at
         FROM complaints
         WHERE complaint_id = ? LIMIT 1`,
        [result.insertId]
      );

      return res.status(201).json({
        message: 'Water issue complaint submitted successfully.',
        complaint: rows[0],
      });
    } catch (err) {
      await cleanupUploadedFile(req.file);
      throw err;
    }
  })
);

app.get(
  '/api/complaints',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const search = typeof req.query?.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query?.category === 'string' ? req.query.category.trim() : '';
    const status = typeof req.query?.status === 'string' ? req.query.status.trim() : '';
    const severity = typeof req.query?.severity === 'string' ? req.query.severity.trim() : '';

    const conditions = ['user_id = ?'];
    const params = [userId];

    if (category && category.toLowerCase() !== 'all') {
      if (!ALLOWED_CATEGORIES.includes(category)) {
        return res.status(400).json({ error: 'Invalid category filter.' });
      }
      conditions.push('issue_type = ?');
      params.push(category);
    }

    if (status && status.toLowerCase() !== 'all') {
      if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Invalid status filter.' });
      }
      conditions.push('status = ?');
      params.push(status);
    }

    if (severity && severity.toLowerCase() !== 'all') {
      if (!ALLOWED_SEVERITIES.includes(severity)) {
        return res.status(400).json({ error: 'Invalid severity filter.' });
      }
      conditions.push('severity = ?');
      params.push(severity);
    }

    if (search) {
      const numericSearch = search.replace(/^#/, '');
      const pattern = `%${escapeLikePattern(search)}%`;
      if (/^\d+$/.test(numericSearch)) {
        conditions.push(
          "(complaint_id = ? OR location LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR issue_type LIKE ? ESCAPE '!')"
        );
        params.push(Number(numericSearch), pattern, pattern, pattern);
      } else {
        conditions.push(
          "(location LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR issue_type LIKE ? ESCAPE '!')"
        );
        params.push(pattern, pattern, pattern);
      }
    }

    const sql = `
      SELECT complaint_id, user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note, created_at, updated_at
      FROM complaints
      WHERE ${conditions.join(' AND ')}
      ORDER BY created_at DESC, complaint_id DESC
    `;

    const [complaints] = await pool.query(sql, params);
    return res.json({ complaints });
  })
);

app.get(
  '/api/complaints/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const complaintId = parsePositiveInt(req.params.id);
    if (!complaintId) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }

    const [rows] = await pool.query(
      `SELECT complaint_id, user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note, created_at, updated_at
       FROM complaints
       WHERE complaint_id = ? LIMIT 1`,
      [complaintId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const complaint = rows[0];
    if (complaint.user_id !== req.session.userId) {
      return res.status(403).json({
        error: 'Access denied. You do not own this complaint.',
      });
    }

    return res.json({ complaint });
  })
);

app.patch(
  '/api/complaints/:id/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const complaintId = parsePositiveInt(req.params.id);
    if (!complaintId) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }

    const nextStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
    if (!ALLOWED_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        error: 'Invalid status. Allowed values are: Pending, In Progress, Resolved.',
      });
    }

    const hasResolutionNote = req.body && Object.prototype.hasOwnProperty.call(req.body, 'resolution_note');
    const resolutionNote = hasResolutionNote
      ? (typeof req.body.resolution_note === 'string' ? req.body.resolution_note.trim() : '')
      : undefined;

    if (resolutionNote !== undefined && resolutionNote.length > 1000) {
      return res.status(400).json({
        error: 'Resolution note cannot exceed 1000 characters.',
      });
    }

    const [rows] = await pool.query(
      'SELECT complaint_id, user_id, status, resolution_note FROM complaints WHERE complaint_id = ? LIMIT 1',
      [complaintId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const existing = rows[0];
    if (existing.user_id !== req.session.userId) {
      return res.status(403).json({
        error: 'Access denied. You do not have permission to update this complaint.',
      });
    }

    const finalNote =
      resolutionNote !== undefined ? (resolutionNote || null) : existing.resolution_note;

    await pool.query(
      'UPDATE complaints SET status = ?, resolution_note = ?, updated_at = CURRENT_TIMESTAMP WHERE complaint_id = ? AND user_id = ?',
      [nextStatus, finalNote, complaintId, req.session.userId]
    );

    const [updatedRows] = await pool.query(
      `SELECT complaint_id, user_id, issue_type, severity, description, location, latitude, longitude, photo, status, resolution_note, created_at, updated_at
       FROM complaints
       WHERE complaint_id = ? LIMIT 1`,
      [complaintId]
    );

    return res.json({
      message: `Complaint status updated to "${nextStatus}".`,
      complaint: updatedRows[0],
    });
  })
);

app.delete(
  '/api/complaints/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const complaintId = parsePositiveInt(req.params.id);
    if (!complaintId) {
      return res.status(400).json({ error: 'Invalid complaint ID.' });
    }

    const [rows] = await pool.query(
      'SELECT complaint_id, user_id, photo FROM complaints WHERE complaint_id = ? LIMIT 1',
      [complaintId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    const existing = rows[0];
    if (existing.user_id !== req.session.userId) {
      return res.status(403).json({
        error: 'Access denied. You do not have permission to delete this complaint.',
      });
    }

    await pool.query(
      'DELETE FROM complaints WHERE complaint_id = ? AND user_id = ?',
      [complaintId, req.session.userId]
    );

    if (existing.photo) {
      await cleanupUploadedFile(existing.photo);
    }

    return res.json({
      message: `Complaint #${complaintId} deleted successfully.`,
    });
  })
);

// Unmatched API routes return JSON 404
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// React SPA fallback for client-side routes (dashboard, report, complaints, details/:id, etc.)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path === '/api' || req.path.startsWith('/uploads/')) {
    return next();
  }
  const indexPath = path.join(frontendDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return next();
});

// Global JSON error handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }

  console.error('[Server Error]', err);

  const dbErrorCodes = new Set([
    'ECONNREFUSED',
    'ENOTFOUND',
    'ETIMEDOUT',
    'ER_ACCESS_DENIED_ERROR',
    'ER_BAD_DB_ERROR',
    'ER_NO_SUCH_TABLE',
    'PROTOCOL_CONNECTION_LOST',
  ]);

  if (err.code && dbErrorCodes.has(err.code)) {
    return res.status(503).json({
      error: 'Database service unavailable. Please check database configuration.',
    });
  }

  return res.status(err.status || 500).json({
    error: err.message || 'An internal server error occurred.',
  });
});

async function startServer(listenPort = PORT) {
  await testConnection();
  try {
    await ensureDemoSeedData();
  } catch (seedErr) {
    console.warn('[Seed] Skipped initial demo seed:', seedErr.message || seedErr);
  }

  return new Promise((resolve, reject) => {
    const server = app.listen(listenPort, () => {
      const dbStatus = getDbStatus();
      const activePort = server.address()?.port || listenPort;
      console.log('');
      console.log('====================================================');
      console.log('  AquaAlert - Clean Water Reporting System (SDG 6)');
      console.log(`  App URL  : http://localhost:${activePort}`);
      console.log(`  Database : ${dbStatus.engine.toUpperCase()} (${dbStatus.database})`);
      console.log('====================================================');
      console.log('');
      resolve(server);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(
          `[AquaAlert] Port ${listenPort} is already in use. Stop the existing server or change PORT in .env.`
        );
      } else {
        console.error('[AquaAlert] Failed to start HTTP server:', err.message || err);
      }
      reject(err);
    });
  });
}

if (require.main === module) {
  startServer().catch(() => process.exit(1));
}

module.exports = { app, startServer };
