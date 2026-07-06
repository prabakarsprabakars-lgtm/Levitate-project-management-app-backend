const express = require('express');
const router = express.Router();
const {
  getDashboardOverview,
  getDashboardStats,
  getProjectMetrics,
  getUpcomingDeadlines,
  getTeamOverview,
} = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

// All dashboard routes require authentication
router.use(authenticate);

// Dashboard endpoints
router.get('/overview', getDashboardOverview);
router.get('/stats', getDashboardStats);
router.get('/project-metrics', getProjectMetrics);
router.get('/upcoming-deadlines', getUpcomingDeadlines);
router.get('/team-overview', getTeamOverview);

module.exports = router;
