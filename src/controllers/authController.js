const { query } = require('../config/db');
const { sendWelcomeEmail } = require('../utils/mailer');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const {
  createUserSchema,
  loginSchema,
  changePasswordSchema,
  sendEmailSchema,
  formatZodErrors,
} = require('../validations/validations');

const saltRounds = 10;

/**
 * Generate a JWT token
 */
const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, email: user.email },
    process.env.JWT_SECRET,
  );
};

/**
 * Create a new user (Admin/Manager functionality)
 */
const createUser = async (req, res) => {
  try {
    const { email, full_name, role } = createUserSchema.parse(req.body);

    const generatedPassword = crypto.randomBytes(8).toString('hex');

    const { rows: existingUsers } = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUsers.length > 0) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'User already exists'
      });
    }

    const hashedPassword = await bcrypt.hash(generatedPassword, saltRounds);

    const { rows: newUsers } = await query(
      `INSERT INTO users (id, full_name, email, role, password_hash, requires_password_change)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, true)
       RETURNING id, email, full_name, role, created_at`,
      [full_name || '', email, role, hashedPassword]
    );

    const newUser = newUsers[0];

    await sendWelcomeEmail(email, generatedPassword);

    res.status(201).json({
      status: 'success',
      success: true,
      message: 'User created successfully and credentials sent to email.',
      user: {
        ...newUser,
        password: generatedPassword
      }
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(err),
      });
    }
    console.error('Create User Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: err.message || 'Failed to create user'
    });
  }
};

/**
 * Login user
 */
const login = async (req, res) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const { rows } = await query(
      'SELECT id, email, full_name, password_hash, role, requires_password_change FROM users WHERE email = $1',
      [email]
    );

    const user = rows[0];

    if (!user) {
      return res.status(401).json({
        status: 'failed',
        success: false,
        message: 'Invalid credentials'
      });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({
        status: 'failed',
        success: false,
        message: 'Invalid credentials'
      });
    }

    const token = generateToken(user);

    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Login successful',
      access_token: token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        requiresPasswordChange: user.requires_password_change
      }
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Email and password are required',
        errors: formatZodErrors(err),
      });
    }
    console.error('Login Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: 'Internal server error during login'
    });
  }
};

/**
 * Change password
 */
const changePassword = async (req, res) => {
  try {
    const { newPassword } = changePasswordSchema.parse(req.body);

    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await query(
      'UPDATE users SET password_hash = $1, requires_password_change = false WHERE id = $2',
      [hashedPassword, req.user.id]
    );

    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Password updated successfully'
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'New password must be at least 6 characters long',
        errors: formatZodErrors(err),
      });
    }
    console.error('Change Password Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: err.message || 'Failed to update password'
    });
  }
};

/**
 * Send welcome email manually (Admin only)
 */
const sendCustomEmail = async (req, res) => {
  try {
    const { email, password } = sendEmailSchema.parse(req.body);

    await sendWelcomeEmail(email, password);

    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Welcome email sent successfully'
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Missing required fields (email, password)',
        errors: formatZodErrors(err),
      });
    }
    console.error('Send Email Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: err.message || 'Failed to send email'
    });
  }
};


module.exports = {
  createUser,
  login,
  changePassword,
  sendCustomEmail,
};
