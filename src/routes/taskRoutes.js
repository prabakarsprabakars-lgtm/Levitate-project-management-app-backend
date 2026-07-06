const express = require('express');
const router = express.Router();
const {
  createTask,
  getProjectTasks,
  getTaskById,
  updateTask,
  createSubtask,
  updateSubtask,
  addTaskComment,
  getTaskComments,
  addSubtaskComment,
  getSubtaskComments,
} = require('../controllers/taskController');
const { authenticate } = require('../middleware/auth');

// All task routes require authentication
router.use(authenticate);

// Task Routes
router.post('/', createTask);
router.get('/project/:projectId', getProjectTasks);
router.get('/:taskId', getTaskById);
router.patch('/:taskId', updateTask);

// Subtask Routes
router.post('/:taskId/subtasks', createSubtask);
router.patch('/subtasks/:subtaskId', updateSubtask);

// Comment Routes
router.post('/:taskId/comments', addTaskComment);
router.get('/:taskId/comments', getTaskComments);
router.post('/subtasks/:subtaskId/comments', addSubtaskComment);
router.get('/subtasks/:subtaskId/comments', getSubtaskComments);

module.exports = router;
