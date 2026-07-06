const express = require('express');
const router = express.Router();
const { getAllUsers, searchUsers } = require('../controllers/userController');
const { authenticate } = require('../middleware/auth');

router.get('/get-all', authenticate, getAllUsers);
router.get('/search', authenticate, searchUsers);

module.exports = router;
