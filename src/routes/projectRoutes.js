const express = require('express');
const router = express.Router();
const { createProject, getAllProjects } = require('../controllers/projectController');
const { authenticate } = require('../middleware/auth');

// All project routes require authentication
router.use(authenticate);

// router.get('/get', getProjects);
router.get('/get-all', getAllProjects);
router.post('/create-project', createProject);

module.exports = router;

