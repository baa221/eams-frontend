const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Auto-create tables and default Admin/Employee on startup
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS employees (
        id SERIAL PRIMARY KEY,
        user_id VARCHAR(50) UNIQUE NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        department VARCHAR(50),
        role VARCHAR(20) DEFAULT 'employee',
        password VARCHAR(255) NOT NULL
      );
      CREATE TABLE IF NOT EXISTS attendance (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
        date DATE DEFAULT CURRENT_DATE,
        check_in TIME,
        check_out TIME,
        status VARCHAR(20) DEFAULT 'Present',
        UNIQUE(employee_id, date)
      );
      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
        user_id VARCHAR(50),
        full_name VARCHAR(100),
        subject VARCHAR(150),
        message TEXT,
        reply TEXT,
        created_at VARCHAR(50)
      );
    `);

    const adminCheck = await pool.query("SELECT * FROM employees WHERE user_id = 'ADM001'");
    if (adminCheck.rows.length === 0) {
      const adminPass = await bcrypt.hash('admin123', 10);
      await pool.query(
        "INSERT INTO employees (user_id, full_name, department, role, password) VALUES ($1, $2, $3, $4, $5)",
        ['ADM001', 'System Admin', 'Management', 'admin', adminPass]
      );
    }

    const empCheck = await pool.query("SELECT * FROM employees WHERE user_id = 'EMP001'");
    if (empCheck.rows.length === 0) {
      const empPass = await bcrypt.hash('emp123', 10);
      await pool.query(
        "INSERT INTO employees (user_id, full_name, department, role, password) VALUES ($1, $2, $3, $4, $5)",
        ['EMP001', 'Abebe Kebede', 'IT', 'employee', empPass]
      );
    }
    console.log('Neon PostgreSQL Database connected and ready!');
  } catch (err) {
    console.error('Database initialization error:', err.message);
  }
}
initDB();

// 1. Login
app.post('/api/auth/login', async (req, res) => {
  const { user_id, password } = req.body;
  try {
    const result = await pool.query('SELECT * FROM employees WHERE UPPER(user_id) = UPPER($1)', [user_id]);
    if (result.rows.length === 0) return res.status(401).json({ error: 'Invalid User ID or Password' });
    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: 'Invalid User ID or Password' });

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET || 'secret', { expiresIn: '1d' });
    res.json({
      token,
      user: { id: user.id, user_id: user.user_id, full_name: user.full_name, department: user.department, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Admin: Create Employee
app.post('/api/employees', async (req, res) => {
  const { user_id, full_name, department, password } = req.body;
  try {
    const hashed = await bcrypt.hash(password, 10);
    await pool.query(
      'INSERT INTO employees (user_id, full_name, department, role, password) VALUES (UPPER($1), $2, $3, $4, $5)',
      [user_id, full_name, department, 'employee', hashed]
    );
    res.status(201).json({ message: 'Employee created successfully' });
  } catch (err) {
    res.status(400).json({ error: 'Employee ID already exists' });
  }
});

// 3. Admin: Get All Employees
app.get('/api/employees', async (req, res) => {
  try {
    const result = await pool.query('SELECT user_id, full_name, department, role FROM employees ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Admin: Delete Employee
app.delete('/api/employees/:user_id', async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM employees WHERE UPPER(user_id) = UPPER($1) AND role != 'admin'", [req.params.user_id]);
    if (result.rowCount === 0) return res.status(400).json({ error: 'Cannot delete admin or not found' });
    res.json({ message: 'Employee deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// Helper: Get Ethiopia Date & Time
function getEthiopiaDateTime() {
  const now = new Date();
  const ethDate = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' });
  const ethTime = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Addis_Ababa', hour12: false });
  const [hours, minutes] = ethTime.split(':').map(Number);
  return { ethDate, ethTime, hours, minutes };
}

// 5. Employee Check-In
app.post('/api/attendance/checkin', async (req, res) => {
  const { employee_id } = req.body;
  const { ethDate, ethTime, hours, minutes } = getEthiopiaDateTime();
  const isLate = hours > 8 || (hours === 8 && minutes > 30);
  const status = isLate ? 'Late' : 'Present';

  try {
    const result = await pool.query(
      `INSERT INTO attendance (employee_id, date, check_in, status)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [employee_id, ethDate, ethTime, status]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: 'Already checked in today' });
  }
});

// 6. Employee Check-Out
app.put('/api/attendance/checkout', async (req, res) => {
  const { employee_id } = req.body;
  const { ethDate, ethTime } = getEthiopiaDateTime();
  try {
    const result = await pool.query(
      `UPDATE attendance SET check_out = $1
       WHERE employee_id = $2 AND date = $3 RETURNING *`,
      [ethTime, employee_id, ethDate]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'No check-in record found for today' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// 7. Employee: Own Attendance
app.get('/api/attendance/my/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT TO_CHAR(date, 'YYYY-MM-DD') as date, check_in, check_out, status
       FROM attendance WHERE employee_id = $1 ORDER BY date DESC`,
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Admin: All Attendance
app.get('/api/attendance', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.user_id, e.full_name, e.department, TO_CHAR(a.date, 'YYYY-MM-DD') as date, a.check_in, a.check_out, a.status
       FROM attendance a JOIN employees e ON a.employee_id = e.id
       ORDER BY a.date DESC, a.check_in DESC`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Employee: Send Request
app.post('/api/messages', async (req, res) => {
  const { employee_id, user_id, full_name, subject, message } = req.body;
  const createdAt = new Date().toLocaleDateString();
  try {
    const result = await pool.query(
      `INSERT INTO messages (employee_id, user_id, full_name, subject, message, created_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [employee_id, user_id, full_name, subject, message, createdAt]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Employee: Own Messages
app.get('/api/messages/my/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM messages WHERE employee_id = $1 ORDER BY id DESC', [req.params.id]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 11. Admin: All Messages
app.get('/api/messages', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM messages ORDER BY id DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 12. Admin: Reply to Message
app.put('/api/messages/:id/reply', async (req, res) => {
  try {
    const result = await pool.query('UPDATE messages SET reply = $1 WHERE id = $2 RETURNING *', [req.body.reply, req.params.id]);
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 13. Admin: Send Notice to Employee(s)
app.post('/api/admin-messages', async (req, res) => {
  const { target_user_id, subject, message } = req.body;
  const createdAt = new Date().toLocaleDateString();
  try {
    const empRes = target_user_id.toUpperCase() === 'ALL'
      ? await pool.query("SELECT * FROM employees WHERE role = 'employee'")
      : await pool.query("SELECT * FROM employees WHERE UPPER(user_id) = UPPER($1)", [target_user_id]);

    if (empRes.rows.length === 0) return res.status(404).json({ error: 'Employee ID not found' });

    for (const emp of empRes.rows) {
      await pool.query(
        `INSERT INTO messages (employee_id, user_id, full_name, subject, message, reply, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [emp.id, emp.user_id, emp.full_name, `[Admin Notice] ${subject}`, 'Sent by Admin', message, createdAt]
      );
    }
    res.status(201).json({ message: 'Notice sent to employee(s)' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 14. Delete Message
app.delete('/api/messages/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM messages WHERE id = $1', [req.params.id]);
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
