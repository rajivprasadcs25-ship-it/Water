const express = require('express');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
const port = Number(process.env.PORT) || 3000;
const siteRoot = path.resolve(__dirname, '..', 'frontend');
const pgPool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false }
    : {
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'jalmitra',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    },
);

function normalizePostgresSql(sql) {
  let normalized = sql
    .replace(/UTC_TIMESTAMP\(\)/g, 'CURRENT_TIMESTAMP')
    .replace(/TIME_FORMAT\(([^,]+),\s*'%H:%i'\)/g, "TO_CHAR($1, 'HH24:MI')")
    .replace(/DAYOFWEEK\(CURRENT_DATE\)\s*-\s*1/g, 'EXTRACT(DOW FROM CURRENT_DATE)::integer')
    .replace(/DATE_SUB\(([^,]+),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, "$1 - INTERVAL '$2 $3'")
    .replace(/DATE_ADD\(([^,]+),\s*INTERVAL\s+(\d+)\s+(SECOND|MINUTE|HOUR|DAY)\)/gi, "$1 + INTERVAL '$2 $3'")
    .replace(/LIMIT\s+1\s+FOR\s+UPDATE/gi, 'FOR UPDATE LIMIT 1');
  let parameterIndex = 0;
  normalized = normalized.replace(/\?/g, () => `$${++parameterIndex}`);
  return normalized;
}

function adaptQueryResult(result) {
  return [result.rows, {
    affectedRows: result.rowCount,
    insertId: result.rows[0]?.id,
  }];
}

const pool = {
  async query(sql, params = []) {
    const result = await pgPool.query(normalizePostgresSql(sql), params);
    return adaptQueryResult(result);
  },
  async execute(sql, params = []) {
    const result = await pgPool.query(normalizePostgresSql(sql), params);
    return adaptQueryResult(result);
  },
  async getConnection() {
    const client = await pgPool.connect();
    return {
      async execute(sql, params = []) {
        const result = await client.query(normalizePostgresSql(sql), params);
        return adaptQueryResult(result);
      },
      async beginTransaction() { await client.query('BEGIN'); },
      async commit() { await client.query('COMMIT'); },
      async rollback() { await client.query('ROLLBACK'); },
      release() { client.release(); },
    };
  },
};
const resetOtpSecret = process.env.RESET_OTP_SECRET || '';
const smtpPort = Number(process.env.SMTP_PORT);
const resetMailConfigured = Boolean(
  process.env.SMTP_HOST
  && Number.isInteger(smtpPort)
  && smtpPort > 0
  && smtpPort <= 65535
  && process.env.SMTP_USER
  && process.env.SMTP_PASSWORD
  && process.env.SMTP_FROM
  && resetOtpSecret.length >= 32,
);
const resetMailTransport = resetMailConfigured
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: smtpPort,
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  })
  : null;
const resetEmailRequests = new Map();
const passwordResetRequestMessage = 'If an account exists for this address, a six-digit code has been sent. Codes expire in 10 minutes. If you requested a code in the last minute, wait before requesting another.';

app.use(express.json({ limit: '15mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-development-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 },
}));

const rolePages = { user: '/user/index.html', staff: '/staff/index.html', admin: '/Admin/index.html' };

async function requireUser(request, response, next) {
  if (!request.session.user) return response.status(401).json({ error: 'Please sign in to submit a request.' });
  if (request.session.user.role !== 'user') return response.status(403).json({ error: 'A user account is required.' });
  try {
    const [rows] = await pool.execute('SELECT is_active FROM users WHERE id = ? LIMIT 1', [request.session.user.id]);
    if (!rows[0]?.is_active) {
      request.session.destroy(() => {});
      return response.status(403).json({ error: 'This account is deactivated. Please contact support.' });
    }
    next();
  } catch (error) {
    console.error('User status check failed:', error.message);
    response.status(503).json({ error: 'Could not verify the user account status.' });
  }
}

async function requireStaff(request, response, next) {
  if (!request.session.user) return response.status(401).json({ error: 'Please sign in to view assigned work.' });
  if (request.session.user.role !== 'staff') return response.status(403).json({ error: 'A staff account is required.' });
  try {
    const [rows] = await pool.execute('SELECT is_active FROM users WHERE id = ? AND role = \'staff\' LIMIT 1', [request.session.user.id]);
    if (!rows[0]?.is_active) {
      request.session.destroy(() => {});
      return response.status(403).json({ error: 'This staff account is deactivated. Please contact an administrator.' });
    }
    next();
  } catch (error) {
    console.error('Staff status check failed:', error.message);
    response.status(503).json({ error: 'Could not verify the staff account status.' });
  }
}

async function requireAdmin(request, response, next) {
  if (!request.session.user || request.session.user.role !== 'admin') {
    return response.status(403).json({ error: 'Administrator access is required.' });
  }
  try {
    const [rows] = await pool.execute(
      'SELECT is_active FROM users WHERE id = ? AND role = \'admin\' LIMIT 1',
      [request.session.user.id],
    );
    if (!rows[0]?.is_active) {
      request.session.destroy(() => {});
      return response.status(403).json({ error: 'This administrator account is deactivated.' });
    }
    next();
  } catch (error) {
    console.error('Administrator status check failed:', error.message);
    response.status(503).json({ error: 'Could not verify the administrator account.' });
  }
}

function createReference(prefix) {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function allowPasswordResetRequest(ip) {
  const now = Date.now();
  const windowStart = now - 15 * 60 * 1000;
  const requests = (resetEmailRequests.get(ip) || []).filter((requestedAt) => requestedAt > windowStart);
  if (requests.length >= 10) {
    resetEmailRequests.set(ip, requests);
    return false;
  }
  requests.push(now);
  resetEmailRequests.set(ip, requests);
  if (resetEmailRequests.size > 10000) {
    for (const [address, timestamps] of resetEmailRequests) {
      if (!timestamps.some((timestamp) => timestamp > windowStart)) resetEmailRequests.delete(address);
    }
  }
  return true;
}

function hashResetCode(code) {
  return crypto.createHmac('sha256', resetOtpSecret).update(code).digest('hex');
}

function resetCodeMatches(code, storedHash) {
  const submittedHash = Buffer.from(hashResetCode(code), 'hex');
  const expectedHash = Buffer.from(storedHash, 'hex');
  return submittedHash.length === expectedHash.length && crypto.timingSafeEqual(submittedHash, expectedHash);
}

app.get('/api/health/database', async (_request, response) => {
  try {
    await pool.query('SELECT 1');
    response.json({ connected: true });
  } catch (error) {
    console.error('Database health check failed:', error.code || error.message);
    response.status(503).json({ connected: false });
  }
});

app.post('/api/auth/login', async (request, response) => {
  const email = String(request.body.email || '').trim().toLowerCase();
  const password = String(request.body.password || '');
  if (!email || !password) return response.status(400).json({ error: 'Email and password are required.' });
  try {
    const [rows] = await pool.execute('SELECT id, full_name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1', [email]);
    const account = rows[0];
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      return response.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!account.is_active) return response.status(403).json({ error: 'This account is deactivated. Please contact support.' });
    const redirect = rolePages[account.role];
    if (!redirect) return response.status(403).json({ error: 'This account has no valid dashboard role.' });
    await new Promise((resolve, reject) => request.session.regenerate((error) => error ? reject(error) : resolve()));
    request.session.user = { id: account.id, fullName: account.full_name, email: account.email, role: account.role };
    return response.json({ user: request.session.user, redirect });
  } catch (error) {
    console.error('Login failed:', error.message);
    return response.status(503).json({ error: 'Login service is unavailable. Check the PostgreSQL connection.' });
  }
});

app.post('/api/auth/forgot-password', async (request, response) => {
  const email = String(request.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return response.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (!resetMailTransport) {
    return response.status(503).json({ error: 'Email OTP is not configured. Add SMTP settings and RESET_OTP_SECRET to the server environment.' });
  }
  if (!allowPasswordResetRequest(request.ip)) return response.json({ message: passwordResetRequestMessage });

  try {
    const [accounts] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    const account = accounts[0];
    if (!account) return response.json({ message: passwordResetRequestMessage });

    const [recentRequests] = await pool.execute(
      'SELECT requested_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 SECOND) AS isRecent FROM password_reset_otps WHERE user_id = ? LIMIT 1',
      [account.id],
    );
    if (recentRequests[0]?.isRecent) return response.json({ message: passwordResetRequestMessage });

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashResetCode(code);
    await pool.execute(
      `INSERT INTO password_reset_otps (user_id, code_hash, expires_at, attempts, verified_at, requested_at)
       VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL '10 MINUTE', 0, NULL, UTC_TIMESTAMP())
       ON CONFLICT (user_id) DO UPDATE SET
         code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at,
         attempts = 0, verified_at = NULL, requested_at = UTC_TIMESTAMP()`,
      [account.id, codeHash],
    );

    try {
      await resetMailTransport.sendMail({
        from: process.env.SMTP_FROM,
        to: email,
        subject: 'Your Jal Sewa password reset code',
        text: `Your Jal Sewa password reset code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
        html: `<p>Your Jal Sewa password reset code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in 10 minutes. If you did not request this, you can ignore this email.</p>`,
      });
    } catch (error) {
      await pool.execute('DELETE FROM password_reset_otps WHERE user_id = ? AND code_hash = ?', [account.id, codeHash]);
      throw error;
    }
    return response.json({ message: passwordResetRequestMessage });
  } catch (error) {
    console.error('Password reset email request failed:', error.message);
    return response.status(503).json({ error: 'Could not send the verification code. Check the email and database service configuration.' });
  }
});

app.post('/api/auth/verify-reset-otp', async (request, response) => {
  const email = String(request.body.email || '').trim().toLowerCase();
  const code = String(request.body.code || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) {
    return response.status(400).json({ error: 'Enter a valid email address and six-digit code.' });
  }
  if (!resetOtpSecret || resetOtpSecret.length < 32) {
    return response.status(503).json({ error: 'Email OTP is not configured. Add RESET_OTP_SECRET to the server environment.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [codes] = await connection.execute(
      `SELECT otp.user_id AS userId, otp.code_hash AS codeHash
       FROM password_reset_otps AS otp
       JOIN users AS account ON account.id = otp.user_id
       WHERE account.email = ? AND otp.expires_at > UTC_TIMESTAMP() AND otp.attempts < 5
       LIMIT 1 FOR UPDATE`,
      [email],
    );
    const reset = codes[0];
    if (!reset) {
      await connection.rollback();
      return response.status(400).json({ error: 'The code is invalid or expired. Request a new code and try again.' });
    }
    if (!resetCodeMatches(code, reset.codeHash)) {
      await connection.execute('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE user_id = ?', [reset.userId]);
      await connection.commit();
      return response.status(400).json({ error: 'The code is invalid or expired. Request a new code and try again.' });
    }
    await connection.execute('UPDATE password_reset_otps SET verified_at = UTC_TIMESTAMP() WHERE user_id = ?', [reset.userId]);
    await connection.commit();
    return response.json({ message: 'Code verified.' });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Password reset code verification failed:', error.message);
    return response.status(503).json({ error: 'Could not verify the code. Please try again.' });
  } finally {
    connection?.release();
  }
});

app.post('/api/auth/reset-password', async (request, response) => {
  const email = String(request.body.email || '').trim().toLowerCase();
  const code = String(request.body.code || '').trim();
  const password = String(request.body.password || '');
  const strongPassword = [...password].length >= 8 && /\p{L}/u.test(password)
    && /\p{N}/u.test(password) && /[\p{P}\p{S}]/u.test(password);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
    || !/^\d{6}$/.test(code) || !strongPassword) {
    return response.status(400).json({
      error: 'Enter a valid email and six-digit code, and choose a password with at least 8 characters including a letter, number, and symbol.',
    });
  }
  if (!resetOtpSecret || resetOtpSecret.length < 32) {
    return response.status(503).json({ error: 'Password recovery is not configured on the server.' });
  }

  let connection;
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [codes] = await connection.execute(
      `SELECT otp.user_id AS userId, otp.code_hash AS codeHash
       FROM password_reset_otps AS otp
       JOIN users AS account ON account.id = otp.user_id
       WHERE account.email = ? AND otp.expires_at > UTC_TIMESTAMP()
         AND otp.verified_at IS NOT NULL AND otp.attempts < 5
       LIMIT 1 FOR UPDATE`,
      [email],
    );
    const reset = codes[0];
    if (!reset || !resetCodeMatches(code, reset.codeHash)) {
      await connection.rollback();
      return response.status(400).json({ error: 'Verify a valid, unexpired code before resetting your password.' });
    }
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, reset.userId]);
    await connection.execute('DELETE FROM password_reset_otps WHERE user_id = ?', [reset.userId]);
    await connection.commit();
    return response.json({ message: 'Password updated.', redirect: '/login' });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Password reset failed:', error.message);
    return response.status(503).json({ error: 'Could not update your password. Please try again.' });
  } finally {
    connection?.release();
  }
});

app.post('/api/auth/signup', async (request, response) => {
  const fullName = String(request.body.fullName || '').trim();
  const email = String(request.body.email || '').trim().toLowerCase();
  const password = String(request.body.password || '');
  const phone = String(request.body.phone || '').trim();
  if (!fullName || !email || password.length < 8) return response.status(400).json({ error: 'Name, valid email, and a password of at least 8 characters are required.' });
  // Public account creation is always a regular user. Admin and staff accounts must be provisioned by an administrator.
  try {
    const hash = await bcrypt.hash(password, 12);
    await pool.execute('INSERT INTO users (full_name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)', [fullName, email, hash, 'user', phone || null]);
    return response.status(201).json({ message: 'Account created. Please log in.', redirect: '/login' });
  } catch (error) {
    if (error.code === '23505') return response.status(409).json({ error: 'An account with that email already exists.' });
    console.error('Signup failed:', error.message);
    return response.status(503).json({ error: 'Account service is unavailable. Check the PostgreSQL connection.' });
  }
});

app.post('/api/admin/accounts', requireAdmin, async (request, response) => {
  const fullName = String(request.body.fullName || '').trim();
  const email = String(request.body.email || '').trim().toLowerCase();
  const password = String(request.body.password || '');
  const phone = String(request.body.phone || '').trim();
  const role = String(request.body.role || '');
  const strongPassword = [...password].length >= 8 && /\p{L}/u.test(password)
    && /\p{N}/u.test(password) && /[\p{P}\p{S}]/u.test(password);
  if (!fullName || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || email.length > 254 || !strongPassword || phone.length > 20
    || !['staff', 'admin'].includes(role)) {
    return response.status(400).json({
      error: 'Enter a valid name and email, a password with at least 8 characters including a letter, number, and symbol, an optional phone (up to 20 characters), and a valid account role.',
    });
  }
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      'INSERT INTO users (full_name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [fullName, email, passwordHash, role, phone || null],
    );
    return response.status(201).json({
      user: { id: result.insertId, fullName, email, role, phone: phone || null },
    });
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({ error: 'An account with that email already exists.' });
    }
    console.error('Admin account creation failed:', error.message);
    return response.status(503).json({ error: 'Could not create the account. Check the database connection.' });
  }
});

app.get('/api/auth/me', (request, response) => {
  if (!request.session.user) return response.status(401).json({ error: 'Not signed in.' });
  response.json({ user: request.session.user });
});

app.get('/api/user/google-maps-config', requireUser, (_request, response) => {
  response.json({
    googleMapsJavaScriptApiKey: process.env.GOOGLE_MAPS_JS_API_KEY || '',
    googleMapsEmbedApiKey: process.env.GOOGLE_MAPS_EMBED_API_KEY || '',
  });
});

app.get('/api/admin/users', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  try {
    const [users] = await pool.execute(
      "SELECT id, full_name AS fullName, email, role, phone, is_active AS isActive, CASE WHEN is_active = TRUE AND last_seen_at >= CURRENT_TIMESTAMP - INTERVAL '2 MINUTE' THEN TRUE ELSE FALSE END AS isOnline, created_at AS createdAt FROM users WHERE role = 'user' ORDER BY created_at DESC, id DESC",
    );
    response.json({ users });
  } catch (error) {
    console.error('Admin user list failed:', error.message);
    response.status(503).json({ error: 'Could not load user accounts. Check the database connection.' });
  }
});

app.patch('/api/admin/users/:id/status', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  const id = String(request.params.id);
  const isActive = request.body.isActive;
  if (!/^\d+$/.test(id) || typeof isActive !== 'boolean') return response.status(400).json({ error: 'Choose a valid user status.' });
  try {
    const [result] = await pool.execute('UPDATE users SET is_active = ?, last_seen_at = CASE WHEN ? = FALSE THEN NULL ELSE last_seen_at END WHERE id = ? AND role = \'user\'', [isActive, isActive, id]);
    if (!result.affectedRows) return response.status(404).json({ error: 'User account not found.' });
    response.json({ id, isActive });
  } catch (error) {
    console.error('Admin user status update failed:', error.message);
    response.status(503).json({ error: 'Could not update the user account.' });
  }
});

app.post('/api/user/presence', requireUser, async (request, response) => {
  try {
    await pool.execute('UPDATE users SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ? AND role = \'user\'', [request.session.user.id]);
    response.status(204).end();
  } catch (error) {
    console.error('User presence update failed:', error.message);
    response.status(503).json({ error: 'Could not update user presence.' });
  }
});

app.get('/api/user/dashboard', requireUser, async (request, response) => {
  const userId = request.session.user.id;
  try {
    await pool.execute(
      `INSERT INTO user_dashboard_profiles (user_id, service_area_id)
       SELECT ?, id FROM service_areas WHERE is_default = TRUE ORDER BY id LIMIT 1
       ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
    const [areas] = await pool.execute(
      `SELECT area.id, area.area_code AS areaCode, area.name, area.zone_name AS zoneName
       FROM user_dashboard_profiles AS profile
       JOIN service_areas AS area ON area.id = profile.service_area_id
       WHERE profile.user_id = ? LIMIT 1`,
      [userId],
    );
    const area = areas[0];
    if (!area) return response.status(404).json({ error: 'No service area is assigned to this account.' });

    const [schedules, qualityRows, services, issues, sanitationRequests] = await Promise.all([
      pool.execute(
        `SELECT weekday, TIME_FORMAT(start_time, '%H:%i') AS startTime,
                TIME_FORMAT(end_time, '%H:%i') AS endTime, status, note
         FROM water_supply_schedules
         WHERE service_area_id = ? AND is_active = TRUE
         ORDER BY weekday, start_time`,
        [area.id],
      ).then(([rows]) => rows),
      pool.execute(
        `SELECT id, tested_at AS testedAt, free_chlorine_mg_l AS freeChlorine,
                ph_level AS phLevel, result, notes, source
         FROM water_quality_reports
         WHERE service_area_id = ?
         ORDER BY tested_at DESC, id DESC LIMIT 1`,
        [area.id],
      ).then(([rows]) => rows),
      pool.execute(
        `SELECT service_code AS serviceCode, service_name AS serviceName, category,
                description, status, last_serviced_at AS lastServicedAt,
                next_service_at AS nextServiceAt
         FROM community_services
         WHERE service_area_id = ? AND is_active = TRUE
         ORDER BY service_code`,
        [area.id],
      ).then(([rows]) => rows),
      pool.execute(
        `SELECT reference_code AS referenceCode, issue_type AS issueType, status, created_at AS createdAt
         FROM issue_reports WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 5`,
        [userId],
      ).then(([rows]) => rows),
      pool.execute(
        `SELECT reference_code AS referenceCode, service_type AS serviceType, status, created_at AS createdAt
         FROM sanitation_requests WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 5`,
        [userId],
      ).then(([rows]) => rows),
    ]);

    response.json({
      area,
      schedules,
      quality: qualityRows[0] || null,
      services,
      recentIssues: issues,
      recentSanitationRequests: sanitationRequests,
    });
  } catch (error) {
    console.error('User dashboard data failed:', error.message);
    response.status(503).json({ error: 'Could not load dashboard data. Check the database setup.' });
  }
});

app.get('/api/staff/work', requireStaff, async (request, response) => {
  response.set('Cache-Control', 'no-store');
  try {
    const [[items], [statsRows]] = await Promise.all([pool.execute(
      `SELECT assignment.id AS assignmentId, 'complaint' AS workType,
          report.reference_code AS id, report.issue_type AS type, report.issue_type AS title,
          report.description, report.location AS address, report.status,
          CASE WHEN LOWER(report.issue_type) LIKE '%leak%' OR LOWER(report.issue_type) LIKE '%quality%' THEN 'high' ELSE 'medium' END AS priority,
          report.created_at AS reportedAt, assignment.assigned_at AS assignedAt, assignment.due_at AS dueAt
       FROM staff_work_assignments AS assignment
       JOIN issue_reports AS report ON report.id = assignment.issue_report_id
       WHERE assignment.staff_id = ? AND assignment.is_active = TRUE
       UNION ALL
       SELECT assignment.id AS assignmentId, 'request' AS workType,
          request.reference_code AS id, request.service_type AS type, request.service_type AS title,
          COALESCE(request.details, request.service_type) AS description, request.address,
          request.status, 'low' AS priority, request.created_at AS reportedAt,
          assignment.assigned_at AS assignedAt, assignment.due_at AS dueAt
       FROM staff_work_assignments AS assignment
       JOIN sanitation_requests AS request ON request.id = assignment.sanitation_request_id
       WHERE assignment.staff_id = ? AND assignment.is_active = TRUE
       ORDER BY assignedAt DESC, id DESC`,
      [request.session.user.id, request.session.user.id],
    ), pool.execute(
      `SELECT COUNT(DISTINCT assignment_id) AS completedThisWeek FROM staff_field_reports
       WHERE staff_id = ? AND outcome = 'Work completed'
         AND created_at >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 7 DAY)`,
      [request.session.user.id],
    )]);
    const mapped = items.map((item) => ({
      ...item,
      status: ['resolved', 'closed', 'completed', 'cancelled'].includes(item.status) ? 'resolved'
        : item.status === 'in_progress' ? 'in-progress' : 'pending',
    }));
    response.json({ items: mapped, stats: { completedThisWeek: Number(statsRows[0]?.completedThisWeek || 0) } });
  } catch (error) {
    console.error('Staff work list failed:', error.message);
    response.status(503).json({ error: 'Could not load assigned work. Check the staff database setup.' });
  }
});

app.patch('/api/staff/work/:reference/status', requireStaff, async (request, response) => {
  const reference = String(request.params.reference || '');
  const status = String(request.body.status || '');
  if (!['pending', 'in-progress', 'resolved'].includes(status)) return response.status(400).json({ error: 'Choose a valid work status.' });
  try {
    const [rows] = await pool.execute(
      `SELECT assignment.issue_report_id AS issueReportId, assignment.sanitation_request_id AS sanitationRequestId
       FROM staff_work_assignments AS assignment
       LEFT JOIN issue_reports AS issue ON issue.id = assignment.issue_report_id
       LEFT JOIN sanitation_requests AS service ON service.id = assignment.sanitation_request_id
       WHERE assignment.staff_id = ? AND assignment.is_active = TRUE
         AND (issue.reference_code = ? OR service.reference_code = ?) LIMIT 1`,
      [request.session.user.id, reference, reference],
    );
    const item = rows[0];
    if (!item) return response.status(404).json({ error: 'Assigned work item not found.' });
    if (item.issueReportId) {
      const dbStatus = status === 'pending' ? 'assigned' : status === 'in-progress' ? 'in_progress' : 'resolved';
      await pool.execute('UPDATE issue_reports SET status = ? WHERE id = ?', [dbStatus, item.issueReportId]);
    } else {
      const dbStatus = status === 'pending' ? 'assigned' : status === 'in-progress' ? 'in_progress' : 'completed';
      await pool.execute('UPDATE sanitation_requests SET status = ? WHERE id = ?', [dbStatus, item.sanitationRequestId]);
    }
    response.json({ id: reference, status });
  } catch (error) {
    console.error('Staff work status update failed:', error.message);
    response.status(503).json({ error: 'Could not update work status.' });
  }
});

app.post('/api/staff/field-reports', requireStaff, async (request, response) => {
  const reference = String(request.body.reference || '').trim();
  const outcome = String(request.body.outcome || '').trim();
  const remarks = String(request.body.remarks || '').trim();
  const allowedOutcomes = ['Work completed', 'Follow-up required', 'Unable to access site', 'Parts or equipment needed'];
  const photos = Array.isArray(request.body.photos) ? request.body.photos : [];
  if (!reference || !allowedOutcomes.includes(outcome) || !remarks || remarks.length > 2000 || photos.length > 6) {
    return response.status(400).json({ error: 'Choose assigned work and an outcome, enter remarks up to 2,000 characters, and attach no more than 6 photos.' });
  }
  const parsedPhotos = [];
  let totalPhotoBytes = 0;
  for (const photo of photos) {
    const match = /^data:(image\/(?:jpeg|png|webp|gif|heic|heif));base64,([A-Za-z0-9+/]+=*)$/.exec(String(photo.dataUrl || ''));
    if (!match) return response.status(400).json({ error: 'A field photo uses an unsupported image format.' });
    const data = Buffer.from(match[2], 'base64');
    totalPhotoBytes += data.length;
    if (data.length > 5 * 1024 * 1024 || totalPhotoBytes > 10 * 1024 * 1024) return response.status(400).json({ error: 'Field photos must be 5 MB each and 10 MB total or smaller.' });
    parsedPhotos.push({ data, mime: match[1], name: String(photo.name || '').slice(0, 255) || null });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [assignments] = await connection.execute(
      `SELECT id, issue_report_id AS issueReportId, sanitation_request_id AS sanitationRequestId
       FROM staff_work_assignments WHERE staff_id = ? AND is_active = TRUE
         AND (issue_report_id IN (SELECT id FROM issue_reports WHERE reference_code = ?)
           OR sanitation_request_id IN (SELECT id FROM sanitation_requests WHERE reference_code = ?)) LIMIT 1`,
      [request.session.user.id, reference, reference],
    );
    const assignment = assignments[0];
    if (!assignment) {
      await connection.rollback();
      return response.status(404).json({ error: 'That item is not assigned to your account.' });
    }
    const [result] = await connection.execute(
      'INSERT INTO staff_field_reports (assignment_id, staff_id, outcome, remarks) VALUES (?, ?, ?, ?) RETURNING id',
      [assignment.id, request.session.user.id, outcome, remarks],
    );
    for (const photo of parsedPhotos) {
      await connection.execute(
        'INSERT INTO staff_field_report_photos (field_report_id, file_name, mime_type, photo_data) VALUES (?, ?, ?, ?)',
        [result.insertId, photo.name, photo.mime, photo.data],
      );
    }
    if (outcome === 'Work completed') {
      if (assignment.issueReportId) await connection.execute("UPDATE issue_reports SET status = 'resolved' WHERE id = ?", [assignment.issueReportId]);
      else await connection.execute("UPDATE sanitation_requests SET status = 'completed' WHERE id = ?", [assignment.sanitationRequestId]);
    }
    await connection.commit();
    response.status(201).json({ id: result.insertId });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Staff field report failed:', error.message);
    response.status(503).json({ error: 'Could not save the field report.' });
  } finally {
    connection?.release();
  }
});

app.get('/api/admin/dashboard', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  try {
    const [counts, qualityRows, areaRows, zones] = await Promise.all([
      pool.execute(
        `SELECT
           (SELECT COUNT(*) FROM users WHERE role = 'user') AS userCount,
           (SELECT COUNT(*) FROM users WHERE role = 'user' AND is_active = TRUE) AS activeUserCount,
           (SELECT COUNT(*) FROM users WHERE role = 'staff') AS staffCount,
           (SELECT COUNT(*) FROM issue_reports WHERE status NOT IN ('resolved', 'closed')) AS openComplaints,
           (SELECT COUNT(*) FROM sanitation_requests WHERE status NOT IN ('completed', 'cancelled')) AS openRequests`,
      ).then(([rows]) => rows[0]),
      pool.execute(
        `SELECT result, tested_at AS testedAt, free_chlorine_mg_l AS freeChlorine, ph_level AS phLevel
         FROM water_quality_reports ORDER BY tested_at DESC, id DESC LIMIT 1`,
      ).then(([rows]) => rows[0] || null),
      pool.execute(
        `SELECT COUNT(DISTINCT area.id) AS areaCount,
           COUNT(DISTINCT CASE WHEN schedule.id IS NOT NULL THEN area.id END) AS coveredAreas
         FROM service_areas AS area
         LEFT JOIN water_supply_schedules AS schedule
           ON schedule.service_area_id = area.id AND schedule.is_active = TRUE
           AND schedule.weekday = DAYOFWEEK(CURRENT_DATE) - 1 AND schedule.status <> 'cancelled'`,
      ).then(([rows]) => rows[0]),
      pool.execute('SELECT DISTINCT zone_name AS name FROM service_areas WHERE zone_name IS NOT NULL ORDER BY zone_name').then(([rows]) => rows),
    ]);
    const areaCount = Number(areaRows.areaCount || 0);
    const coveredAreas = Number(areaRows.coveredAreas || 0);
    response.json({
      counts: {
        ...counts,
        coverage: areaCount ? Math.round(coveredAreas / areaCount * 100) : 0,
      },
      quality: qualityRows,
      zones,
    });
  } catch (error) {
    console.error('Admin dashboard summary failed:', error.message);
    response.status(503).json({ error: 'Could not load dashboard data. Check the database setup.' });
  }
});

app.get('/api/admin/sanitation-requests', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  try {
    const [requests] = await pool.execute(
      `SELECT request.id, request.reference_code AS referenceCode, request.service_type AS serviceType,
          request.address, request.details, request.status, request.created_at AS createdAt,
          reporter.full_name AS requestedBy, staff.id AS assignedStaffId, staff.full_name AS assignedStaff
       FROM sanitation_requests AS request JOIN users AS reporter ON reporter.id = request.user_id
       LEFT JOIN staff_work_assignments AS assignment
         ON assignment.sanitation_request_id = request.id AND assignment.is_active = TRUE
       LEFT JOIN users AS staff ON staff.id = assignment.staff_id
       ORDER BY request.created_at DESC, request.id DESC`,
    );
    response.json({ requests });
  } catch (error) {
    console.error('Admin sanitation list failed:', error.message);
    response.status(503).json({ error: 'Could not load sanitation requests. Check the database setup.' });
  }
});

app.patch('/api/admin/sanitation-requests/:id/assignment', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  const requestId = String(request.params.id);
  const staffId = String(request.body.staffId || '');
  if (!/^\d+$/.test(requestId) || !/^\d+$/.test(staffId)) {
    return response.status(400).json({ error: 'Choose a valid sanitation request and staff member.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [staffRows] = await connection.execute(
      'SELECT id, full_name AS fullName FROM users WHERE id = ? AND role = \'staff\' AND is_active = TRUE LIMIT 1',
      [staffId],
    );
    if (!staffRows[0]) {
      await connection.rollback();
      return response.status(400).json({ error: 'The selected staff account is inactive or unavailable.' });
    }

    const [requestRows] = await connection.execute(
      'SELECT status FROM sanitation_requests WHERE id = ? LIMIT 1 FOR UPDATE',
      [requestId],
    );
    const sanitationRequest = requestRows[0];
    if (!sanitationRequest) {
      await connection.rollback();
      return response.status(404).json({ error: 'Sanitation request not found.' });
    }
    if (!['received', 'assigned'].includes(sanitationRequest.status)) {
      await connection.rollback();
      return response.status(409).json({ error: 'This sanitation request can no longer be assigned.' });
    }

    await connection.execute(
      `INSERT INTO staff_work_assignments (staff_id, sanitation_request_id, is_active)
      VALUES (?, ?, TRUE)
      ON CONFLICT (sanitation_request_id) DO UPDATE SET
        staff_id = EXCLUDED.staff_id, assigned_at = CURRENT_TIMESTAMP, is_active = TRUE`,
      [staffId, requestId],
    );
    await connection.execute(
      "UPDATE sanitation_requests SET status = 'assigned' WHERE id = ? AND status = 'received'",
      [requestId],
    );
    await connection.commit();
    response.json({
      id: requestId,
      status: 'assigned',
      staffId: staffRows[0].id,
      staffName: staffRows[0].fullName,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Admin sanitation assignment failed:', error.message);
    response.status(503).json({ error: 'Could not assign the sanitation request. Check the database setup.' });
  } finally {
    connection?.release();
  }
});

app.patch('/api/admin/sanitation-requests/:id/status', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  const id = String(request.params.id);
  const status = String(request.body.status || '');
  const allowedStatuses = ['received', 'assigned', 'in_progress', 'completed', 'cancelled'];
  if (!/^\d+$/.test(id) || !allowedStatuses.includes(status)) return response.status(400).json({ error: 'Choose a valid sanitation request status.' });
  try {
    const [result] = await pool.execute('UPDATE sanitation_requests SET status = ? WHERE id = ?', [status, id]);
    if (!result.affectedRows) return response.status(404).json({ error: 'Sanitation request not found.' });
    response.json({ id, status });
  } catch (error) {
    console.error('Admin sanitation status update failed:', error.message);
    response.status(503).json({ error: 'Could not update sanitation request status.' });
  }
});

app.get('/api/admin/staff', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  try {
    const [staff] = await pool.execute(
      "SELECT id, full_name AS fullName, email, role, phone, is_active AS isActive, created_at AS createdAt FROM users WHERE role = 'staff' ORDER BY created_at DESC, id DESC",
    );
    response.json({ users: staff });
  } catch (error) {
    console.error('Admin staff list failed:', error.message);
    response.status(503).json({ error: 'Could not load staff accounts. Check the database connection.' });
  }
});

app.get('/api/admin/complaints', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  try {
    const [complaints] = await pool.execute(
      `SELECT r.id, r.reference_code AS referenceCode, r.issue_type AS issueType,
        r.description, r.location, r.status, r.created_at AS createdAt,
        u.full_name AS reportedBy, u.email AS email,
        staff.id AS assignedStaffId, staff.full_name AS assignedStaff
       FROM issue_reports r JOIN users u ON u.id = r.user_id
       LEFT JOIN staff_work_assignments AS assignment
         ON assignment.issue_report_id = r.id AND assignment.is_active = TRUE
       LEFT JOIN users AS staff ON staff.id = assignment.staff_id
       ORDER BY r.created_at DESC, r.id DESC`,
    );
    response.json({ complaints });
  } catch (error) {
    console.error('Admin complaint list failed:', error.message);
    response.status(503).json({ error: 'Could not load complaints. Check the database connection.' });
  }
});

app.patch('/api/admin/complaints/:id/assignment', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  const complaintId = String(request.params.id);
  const staffId = String(request.body.staffId || '');
  if (!/^\d+$/.test(complaintId) || !/^\d+$/.test(staffId)) {
    return response.status(400).json({ error: 'Choose a valid complaint and staff member.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [staffRows] = await connection.execute(
      'SELECT id, full_name AS fullName FROM users WHERE id = ? AND role = \'staff\' AND is_active = TRUE LIMIT 1',
      [staffId],
    );
    if (!staffRows[0]) {
      await connection.rollback();
      return response.status(400).json({ error: 'The selected staff account is inactive or unavailable.' });
    }

    const [complaintRows] = await connection.execute(
      'SELECT status FROM issue_reports WHERE id = ? LIMIT 1 FOR UPDATE',
      [complaintId],
    );
    const complaint = complaintRows[0];
    if (!complaint) {
      await connection.rollback();
      return response.status(404).json({ error: 'Complaint not found.' });
    }
    if (!['received', 'assigned'].includes(complaint.status)) {
      await connection.rollback();
      return response.status(409).json({ error: 'This complaint can no longer be assigned.' });
    }

    await connection.execute(
      `INSERT INTO staff_work_assignments (staff_id, issue_report_id, is_active)
      VALUES (?, ?, TRUE)
      ON CONFLICT (issue_report_id) DO UPDATE SET
        staff_id = EXCLUDED.staff_id, assigned_at = CURRENT_TIMESTAMP, is_active = TRUE`,
      [staffId, complaintId],
    );
    await connection.execute(
      "UPDATE issue_reports SET status = 'assigned' WHERE id = ? AND status = 'received'",
      [complaintId],
    );
    await connection.commit();
    response.json({
      id: complaintId,
      status: 'assigned',
      staffId: staffRows[0].id,
      staffName: staffRows[0].fullName,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Admin complaint assignment failed:', error.message);
    response.status(503).json({ error: 'Could not assign the complaint. Check the database setup.' });
  } finally {
    connection?.release();
  }
});

app.patch('/api/admin/complaints/:id/status', async (request, response) => {
  if (request.session.user?.role !== 'admin') return response.status(403).json({ error: 'Administrator access is required.' });
  const id = String(request.params.id);
  const status = String(request.body.status || '');
  const allowedStatuses = ['received', 'assigned', 'in_progress', 'resolved', 'closed'];
  if (!/^\d+$/.test(id) || !allowedStatuses.includes(status)) return response.status(400).json({ error: 'Choose a valid complaint status.' });
  try {
    const [result] = await pool.execute('UPDATE issue_reports SET status = ? WHERE id = ?', [status, id]);
    if (!result.affectedRows) return response.status(404).json({ error: 'Complaint not found.' });
    response.json({ id, status });
  } catch (error) {
    console.error('Admin complaint status update failed:', error.message);
    response.status(503).json({ error: 'Could not update complaint status.' });
  }
});

app.post('/api/user/issues', requireUser, async (request, response) => {
  const type = String(request.body.type || '').trim();
  const description = String(request.body.description || '').trim();
  const location = String(request.body.location || '').trim();
  const allowedTypes = ['Water supply interruption', 'Leaking pipe', 'Low water pressure', 'Water quality concern', 'Blocked drain / standing water', 'Waste collection missed', 'Public toilet needs attention', 'Other'];
  if (!allowedTypes.includes(type) || !description || description.length > 500 || !location || location.length > 255) {
    return response.status(400).json({ error: 'Choose an issue type and enter a description (up to 500 characters) and location (up to 255 characters).' });
  }
  let photo = null;
  if (request.body.imageDataUrl) {
    const match = /^data:(image\/(?:jpeg|png|webp|gif|heic|heif));base64,([A-Za-z0-9+/]+=*)$/.exec(String(request.body.imageDataUrl));
    if (!match) return response.status(400).json({ error: 'The photo format is not supported.' });
    const data = Buffer.from(match[2], 'base64');
    if (data.length > 10 * 1024 * 1024) return response.status(400).json({ error: 'The photo must be 10 MB or smaller.' });
    photo = { mime: match[1], data, name: String(request.body.imageName || '').slice(0, 255) || null };
  }
  const reference = createReference('JM');
  try {
    await pool.execute(
      'INSERT INTO issue_reports (user_id, reference_code, issue_type, description, location, photo_name, photo_mime, photo_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [request.session.user.id, reference, type, description, location, photo?.name || null, photo?.mime || null, photo?.data || null],
    );
    return response.status(201).json({ reference });
  } catch (error) {
    console.error('Issue report failed:', error.message);
    return response.status(503).json({ error: 'Could not save your report. Please try again.' });
  }
});

app.post('/api/user/sanitation-requests', requireUser, async (request, response) => {
  const service = String(request.body.service || '').trim();
  const address = String(request.body.address || '').trim();
  const details = String(request.body.details || '').trim();
  const allowedServices = ['Public toilet cleaning', 'Household waste collection', 'Bulk waste pickup', 'Blocked drain maintenance', 'Standing water removal', 'Other sanitation concern'];
  if (!allowedServices.includes(service) || !address || address.length > 255 || details.length > 300) {
    return response.status(400).json({ error: 'Choose a service, enter an address (up to 255 characters), and keep details under 300 characters.' });
  }
  const reference = createReference('WS');
  try {
    await pool.execute(
      'INSERT INTO sanitation_requests (user_id, reference_code, service_type, address, details) VALUES (?, ?, ?, ?, ?)',
      [request.session.user.id, reference, service, address, details || null],
    );
    return response.status(201).json({ reference });
  } catch (error) {
    console.error('Sanitation request failed:', error.message);
    return response.status(503).json({ error: 'Could not save your service request. Please try again.' });
  }
});

app.post('/api/auth/logout', (request, response) => {
  request.session.destroy(() => {
    response.clearCookie('connect.sid');
    response.status(204).end();
  });
});
app.get('/logout', (request, response) => request.session.destroy(() => response.redirect('/login')));

app.use(['/Admin', '/staff', '/user'], async (request, response, next) => {
  // Pages require a matching session role. Shared CSS, JS, and image files are public assets
  // and must remain reachable across dashboards (Admin imports Staff's shared stylesheet).
  if (/\.(?:css|js|svg|png|jpe?g|webp|ico|woff2?)$/i.test(request.path)) return next();
  const requiredRole = request.baseUrl === '/Admin' ? 'admin'
    : request.baseUrl === '/staff' ? 'staff' : 'user';
  const signedInRole = request.session.user?.role;
  if (!signedInRole) return response.redirect('/login');
  if (signedInRole !== requiredRole) return response.redirect(rolePages[signedInRole] || '/login');
  if (requiredRole === 'user') {
    try {
      const [rows] = await pool.execute('SELECT is_active FROM users WHERE id = ? LIMIT 1', [request.session.user.id]);
      if (!rows[0]?.is_active) {
        request.session.destroy(() => response.redirect('/login'));
        return;
      }
    } catch (error) {
      console.error('User page status check failed:', error.message);
      return response.status(503).send('Could not verify the user account status. Please try again.');
    }
  }
  next();
});

app.get('/', (_request, response) => response.redirect('/homepage/index.html'));
app.get('/login', (_request, response) => response.redirect('/loginpage/index.html'));
app.get('/signup', (_request, response) => response.redirect('/loginpage/create-account.html'));
app.get('/user', (_request, response) => response.redirect('/user/index.html'));
app.get('/staff', (_request, response) => response.redirect('/staff/index.html'));
app.get('/admin', (_request, response) => response.redirect('/Admin/index.html'));

app.use(express.static(siteRoot));

app.use('/api', (request, response) => {
  response.status(404).json({ error: `API endpoint not found: ${request.method} ${request.path}` });
});

app.use((request, response) => {
  response.status(404).send(`Page not found: ${path.basename(request.path)}`);
});

// Bind on all interfaces so Codespaces/IDE port forwarding and container proxies
// can reach the server; the default listen behavior can otherwise be loopback-only.
app.listen(port, '0.0.0.0', () => {
  console.log(`Jal Sewa homepage: http://localhost:${port}/`);
});
