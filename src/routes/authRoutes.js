const express = require('express');
const router = express.Router();
const { createUser, login, changePassword, sendCustomEmail, } = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');




router.post('/send-email', sendCustomEmail);

// Public route
router.post('/login', login);

// Protected routes
router.post('/change-password', authenticate, changePassword);

// Manager only routes
router.post('/create-user', authenticate, authorize(['manager']), createUser);
router.post('/send-email', sendCustomEmail);

module.exports = router;
