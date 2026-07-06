const { query } = require('../config/db');
const { z } = require('zod');
const { searchUsersQuerySchema, formatZodErrors } = require('../validations/validations');

// Get all users
const getAllUsers = async (req, res) => {
  try {
    const { rows } = await query('SELECT id, full_name, email, role, created_at FROM users');
    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Users retrieved successfully',
      data: rows,
    });
  } catch (err) {
    console.error('Get Users Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: err.message || 'Failed to fetch users',
    });
  }
};

// Search users by name or email
const searchUsers = async (req, res) => {
  try {
    const { q } = searchUsersQuerySchema.parse(req.query);

    const { rows } = await query(
      'SELECT id, full_name, email, role, avatar_url FROM users WHERE full_name ILIKE $1 OR email ILIKE $1 LIMIT 20',
      [`%${q}%`]
    );

    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Users searched successfully',
      data: rows,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Search query parameter "q" is required',
        errors: formatZodErrors(err),
      });
    }
    console.error('Search Users Error:', err);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: err.message || 'Failed to search users',
    });
  }
};

module.exports = {
  getAllUsers,
  searchUsers,
};
