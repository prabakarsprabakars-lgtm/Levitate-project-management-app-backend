const { query } = require('../config/db');
const { z } = require('zod');

const {
  taskCreateSchema,
  taskUpdateSchema,
  subtaskCreateSchema,
  subtaskUpdateSchema,
  commentSchema,
  formatZodErrors,
} = require('../validations/validations');

const mapTaskWithAssignee = (t) => {
  if (!t) return null;
  return {
    ...t,
    assignee: t.assigned_to ? {
      id: t.assignee_id,
      full_name: t.assignee_name,
      email: t.assignee_email,
      avatar_url: t.assignee_avatar_url,
      role: t.assignee_role
    } : null
  };
};

const mapSubtaskWithAssignee = (s) => {
  if (!s) return null;
  return {
    ...s,
    assignee: s.assigned_to ? {
      id: s.assignee_id,
      full_name: s.assignee_name,
      email: s.assignee_email,
      avatar_url: s.assignee_avatar_url,
      role: s.assignee_role
    } : null
  };
};

/**
 * Create a new task
 */
const createTask = async (req, res) => {
  try {
    const validatedData = taskCreateSchema.parse(req.body);

    if (validatedData.assigned_to) {
      const { rows: memberCheck } = await query(
        'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
        [validatedData.project_id, validatedData.assigned_to]
      );
      if (memberCheck.length === 0) {
        return res.status(400).json({
          status: 'failed',
          success: false,
          message: 'Assigned user is not a member of the project'
        });
      }
    }

    const { rows } = await query(`
      INSERT INTO tasks (
        project_id, title, description, status, priority,
        assigned_to, progress, duration_hours, start_date, due_date
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `, [
      validatedData.project_id,
      validatedData.title,
      validatedData.description || null,
      validatedData.status,
      validatedData.priority,
      validatedData.assigned_to || null,
      validatedData.progress,
      validatedData.duration_hours,
      validatedData.start_date || null,
      validatedData.due_date || null
    ]);

    const task = rows[0];
    await recalculateProjectStatus(validatedData.project_id);

    const { rows: fullTaskRows } = await query(`
      SELECT t.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.id = $1
    `, [task.id]);

    const taskWithAssignee = mapTaskWithAssignee(fullTaskRows[0]);

    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Task created successfully',
      data: taskWithAssignee
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: error.errors
      });
    }
    console.error('Create Task Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Get all tasks for a project, including subtasks
 */
const getProjectTasks = async (req, res) => {
  const { projectId } = req.params;

  try {
    // 1. Get tasks with assignee details
    const { rows: tasks } = await query(`
      SELECT t.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.project_id = $1
    `, [projectId]);

    // 2. Get subtasks for these tasks with assignee details
    const taskIds = tasks.map(t => t.id);

    let subtasks = [];
    if (taskIds.length > 0) {
      const { rows: subtaskRows } = await query(`
        SELECT s.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
        FROM subtasks s
        LEFT JOIN users u ON s.assigned_to = u.id
        WHERE s.task_id = ANY($1)
      `, [taskIds]);
      subtasks = subtaskRows;
    }

    // 3. Merge and map assignees
    const tasksWithSubtasks = tasks.map(task => {
      const mappedSubtasks = subtasks
        .filter(st => st.task_id === task.id)
        .map(mapSubtaskWithAssignee);

      return {
        ...mapTaskWithAssignee(task),
        subtasks: mappedSubtasks
      };
    });

    return res.json({
      status: 'success',
      success: true,
      message: 'Tasks retrieved successfully',
      data: tasksWithSubtasks
    });
  } catch (error) {
    console.error('Get Project Tasks Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Get a single task by ID with assignee details and subtasks
 */
const getTaskById = async (req, res) => {
  const { taskId } = req.params;

  try {
    const { rows } = await query(`
      SELECT t.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.id = $1
    `, [taskId]);

    if (rows.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Task not found'
      });
    }

    const task = rows[0];

    const { rows: subtasks } = await query(`
      SELECT s.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM subtasks s
      LEFT JOIN users u ON s.assigned_to = u.id
      WHERE s.task_id = $1
    `, [taskId]);

    const taskWithAssignee = {
      ...mapTaskWithAssignee(task),
      subtasks: subtasks.map(mapSubtaskWithAssignee)
    };

    return res.json({
      status: 'success',
      success: true,
      data: taskWithAssignee
    });
  } catch (error) {
    console.error('Get Task By Id Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Update a task (status, progress, etc.)
 */
const updateTask = async (req, res) => {
  const { taskId } = req.params;

  try {
    const validatedData = taskUpdateSchema.parse(req.body);

    if (Object.keys(validatedData).length === 0) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'No fields to update'
      });
    }

    // Fetch the task first to check existency and current assignee
    const { rows: taskRows } = await query(
      'SELECT assigned_to, project_id FROM tasks WHERE id = $1',
      [taskId]
    );

    if (taskRows.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Task not found'
      });
    }

    const task = taskRows[0];

    // Fetch the logged-in user's role to check permissions
    const { rows: userRows } = await query(
      'SELECT role FROM users WHERE id = $1',
      [req.user.id]
    );

    const currentUser = userRows[0];
    if (!currentUser) {
      return res.status(401).json({
        status: 'failed',
        success: false,
        message: 'User not found'
      });
    }

    // Authorization Rules:
    // 1. Manager role can update any task
    // 2. User role can only update if they are the current assignee of the task
    if (currentUser.role !== 'manager' && task.assigned_to !== req.user.id) {
      return res.status(403).json({
        status: 'failed',
        success: false,
        message: 'Access denied: Insufficient permissions'
      });
    }

    // Validate that new assignee belongs to the project
    if (validatedData.assigned_to) {
      const { rows: memberCheck } = await query(
        'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
        [task.project_id, validatedData.assigned_to]
      );
      if (memberCheck.length === 0) {
        return res.status(400).json({
          status: 'failed',
          success: false,
          message: 'Assigned user is not a member of the project'
        });
      }
    }

    // Construct dynamic update query
    const keys = Object.keys(validatedData);
    const values = Object.values(validatedData);
    const setClause = keys.map((key, index) => `${key} = $${index + 1}`).join(', ');

    const { rows } = await query(`
      UPDATE tasks 
      SET ${setClause} 
      WHERE id = $${keys.length + 1}
      RETURNING *
    `, [...values, taskId]);

    const updatedTask = rows[0];

    await recalculateProjectStatus(updatedTask.project_id);

    const { rows: fullTaskRows } = await query(`
      SELECT t.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.id = $1
    `, [updatedTask.id]);

    const taskWithAssignee = mapTaskWithAssignee(fullTaskRows[0]);

    return res.json({
      status: 'success',
      success: true,
      message: 'Task updated successfully',
      data: taskWithAssignee
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(error),
      });
    }
    console.error('Update Task Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Create a new subtask
 */
const createSubtask = async (req, res) => {
  const { taskId } = req.params;

  try {
    const { title, assigned_to } = subtaskCreateSchema.parse(req.body);
    // Verify task exists
    const { rows: tasks } = await query('SELECT id, status, project_id FROM tasks WHERE id = $1', [taskId]);
    if (tasks.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Task not found'
      });
    }

    const task = tasks[0];

    if (assigned_to) {
      const { rows: memberCheck } = await query(
        'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
        [task.project_id, assigned_to]
      );
      if (memberCheck.length === 0) {
        return res.status(400).json({
          status: 'failed',
          success: false,
          message: 'Assigned user is not a member of the project'
        });
      }
    }

    const { rows } = await query(`
      INSERT INTO subtasks (task_id, title, assigned_to)
      VALUES ($1, $2, $3)
      RETURNING *
    `, [taskId, title, assigned_to || null]);

    const subtask = rows[0];

    // Recalculate progress for the parent task
    await recalculateTaskProgress(taskId);

    // If the task was previously completed, ensure its status is changed to 'in_progress'
    if (task.status === 'done') {
      await query(
        `UPDATE tasks SET status = 'in_progress' WHERE id = $1`,
        [taskId]
      );
      await recalculateProjectStatus(task.project_id);
    }

    const { rows: fullSubtaskRows } = await query(`
      SELECT s.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM subtasks s
      LEFT JOIN users u ON s.assigned_to = u.id
      WHERE s.id = $1
    `, [subtask.id]);

    const subtaskWithAssignee = mapSubtaskWithAssignee(fullSubtaskRows[0]);

    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Subtask created successfully',
      data: subtaskWithAssignee
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(error),
      });
    }
    console.error('Create Subtask Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Update subtask details (assignment, completion status, title)
 */
const updateSubtask = async (req, res) => {
  const { subtaskId } = req.params;

  try {
    const validatedData = subtaskUpdateSchema.parse(req.body);

    if (Object.keys(validatedData).length === 0) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'No fields to update'
      });
    }

    if (validatedData.assigned_to) {
      const { rows: subtaskTaskRows } = await query(
        'SELECT t.project_id FROM subtasks s JOIN tasks t ON s.task_id = t.id WHERE s.id = $1',
        [subtaskId]
      );
      if (subtaskTaskRows.length === 0) {
        return res.status(404).json({
          status: 'failed',
          success: false,
          message: 'Subtask not found'
        });
      }
      const { rows: memberCheck } = await query(
        'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
        [subtaskTaskRows[0].project_id, validatedData.assigned_to]
      );
      if (memberCheck.length === 0) {
        return res.status(400).json({
          status: 'failed',
          success: false,
          message: 'Assigned user is not a member of the project'
        });
      }
    }

    const keys = Object.keys(validatedData);
    const values = Object.values(validatedData);
    const setClause = keys.map((key, index) => `${key} = $${index + 1}`).join(', ');

    const { rows } = await query(`
      UPDATE subtasks
      SET ${setClause}
      WHERE id = $${keys.length + 1}
      RETURNING *
    `, [...values, subtaskId]);

    if (rows.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Subtask not found'
      });
    }

    const updatedSubtask = rows[0];

    // After successful subtask update, recalculate task progress
    try {
      const { rows: taskRows } = await query('SELECT task_id FROM subtasks WHERE id = $1', [subtaskId]);
      const parentTaskId = taskRows[0].task_id;
      await recalculateTaskProgress(parentTaskId);
    } catch (err) {
      console.error('Error recalculating task progress:', err);
    }

    const { rows: fullSubtaskRows } = await query(`
      SELECT s.*, u.id as assignee_id, u.full_name as assignee_name, u.email as assignee_email, u.avatar_url as assignee_avatar_url, u.role as assignee_role
      FROM subtasks s
      LEFT JOIN users u ON s.assigned_to = u.id
      WHERE s.id = $1
    `, [updatedSubtask.id]);

    const subtaskWithAssignee = mapSubtaskWithAssignee(fullSubtaskRows[0]);

    return res.json({
      status: 'success',
      success: true,
      message: 'Subtask updated successfully',
      data: subtaskWithAssignee
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(error),
      });
    }
    console.error('Update Subtask Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Add comment to task
 */
const addTaskComment = async (req, res) => {
  const { taskId } = req.params;
  const author_id = req.user.id;

  try {
    const { content, attachments } = commentSchema.parse(req.body);
    // Verify task exists
    const { rows: tasks } = await query('SELECT id FROM tasks WHERE id = $1', [taskId]);
    if (tasks.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Task not found'
      });
    }

    const { rows } = await query(`
      INSERT INTO comments (task_id, author_id, content, attachments)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [taskId, author_id, content || null, JSON.stringify(attachments || [])]);

    const { rows: commentRows } = await query(`
      SELECT c.*, u.full_name as author_name, u.email as author_email, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.id = $1
    `, [rows[0].id]);

    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Comment added to task successfully',
      data: commentRows[0]
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(error),
      });
    }
    console.error('Add Task Comment Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Get comments for task
 */
const getTaskComments = async (req, res) => {
  const { taskId } = req.params;

  try {
    const { rows } = await query(`
      SELECT c.*, u.full_name as author_name, u.email as author_email, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.task_id = $1
      ORDER BY c.created_at ASC
    `, [taskId]);

    return res.json({
      status: 'success',
      success: true,
      message: 'Comments retrieved successfully',
      data: rows
    });
  } catch (error) {
    console.error('Get Task Comments Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Add comment to subtask
 */
const addSubtaskComment = async (req, res) => {
  const { subtaskId } = req.params;
  const author_id = req.user.id;

  try {
    const { content, attachments } = commentSchema.parse(req.body);
    // Verify subtask exists
    const { rows: subtasks } = await query('SELECT id FROM subtasks WHERE id = $1', [subtaskId]);
    if (subtasks.length === 0) {
      return res.status(404).json({
        status: 'failed',
        success: false,
        message: 'Subtask not found'
      });
    }

    const { rows } = await query(`
      INSERT INTO comments (subtask_id, author_id, content, attachments)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [subtaskId, author_id, content || null, JSON.stringify(attachments || [])]);

    const { rows: commentRows } = await query(`
      SELECT c.*, u.full_name as author_name, u.email as author_email, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.id = $1
    `, [rows[0].id]);

    return res.status(201).json({
      status: 'success',
      success: true,
      message: 'Comment added to subtask successfully',
      data: commentRows[0]
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'failed',
        success: false,
        message: 'Validation failed',
        errors: formatZodErrors(error),
      });
    }
    console.error('Add Subtask Comment Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

/**
 * Get comments for subtask
 */
const getSubtaskComments = async (req, res) => {
  const { subtaskId } = req.params;

  try {
    const { rows } = await query(`
      SELECT c.*, u.full_name as author_name, u.email as author_email, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.subtask_id = $1
      ORDER BY c.created_at ASC
    `, [subtaskId]);

    return res.json({
      status: 'success',
      success: true,
      message: 'Comments retrieved successfully',
      data: rows
    });
  } catch (error) {
    console.error('Get Subtask Comments Error:', error);
    return res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message
    });
  }
};

// Helper to recalculate task progress based on subtasks
async function recalculateTaskProgress(taskId) {
  // Get total subtasks count
  const { rows: totalRows } = await query(
    'SELECT COUNT(*) FROM subtasks WHERE task_id = $1',
    [taskId]
  );
  const total = parseInt(totalRows[0].count, 10);
  if (total === 0) {
    // No subtasks, set progress to 0 and status to todo if not already set
    await query(
      `UPDATE tasks SET progress = 0, status = 'todo' WHERE id = $1 AND (progress <> 0 OR status <> 'todo')`,
      [taskId]
    );
    try {
      const { rows: taskRows } = await query('SELECT project_id FROM tasks WHERE id = $1', [taskId]);
      if (taskRows.length > 0) {
        await recalculateProjectStatus(taskRows[0].project_id);
      }
    } catch (err) {
      console.error('Error recalculating project status inside recalculateTaskProgress:', err);
    }
    return;
  }

  // Get completed subtasks count
  const { rows: completedRows } = await query(
    'SELECT COUNT(*) FROM subtasks WHERE task_id = $1 AND is_completed = true',
    [taskId]
  );
  const completed = parseInt(completedRows[0].count, 10);

  const progress = Math.round((completed / total) * 100);
  const status = completed === total ? 'done' : progress > 0 ? 'in_progress' : 'todo';

  await query(
    'UPDATE tasks SET progress = $1, status = $2 WHERE id = $3',
    [progress, status, taskId]
  );

  try {
    const { rows: taskRows } = await query('SELECT project_id FROM tasks WHERE id = $1', [taskId]);
    if (taskRows.length > 0) {
      await recalculateProjectStatus(taskRows[0].project_id);
    }
  } catch (err) {
    console.error('Error recalculating project status inside recalculateTaskProgress:', err);
  }
}

// Helper to recalculate project status based on tasks
async function recalculateProjectStatus(projectId) {
  try {
    // Get total tasks count
    const { rows: totalRows } = await query(
      'SELECT COUNT(*) FROM tasks WHERE project_id = $1',
      [projectId]
    );
    const total = parseInt(totalRows[0].count, 10);

    if (total === 0) {
      // No tasks, set status to active
      await query(
        "UPDATE projects SET status = 'active' WHERE id = $1 AND status <> 'active'",
        [projectId]
      );
      return;
    }

    // Get completed tasks count
    const { rows: completedRows } = await query(
      "SELECT COUNT(*) FROM tasks WHERE project_id = $1 AND status = 'done'",
      [projectId]
    );
    const completed = parseInt(completedRows[0].count, 10);

    const status = completed === total ? 'completed' : 'active';

    await query(
      'UPDATE projects SET status = $1 WHERE id = $2',
      [status, projectId]
    );
  } catch (err) {
    console.error('Error recalculating project status:', err);
  }
}

// `getUserTasks` feature removed: no backend route for my-tasks is exposed.

module.exports = {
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
  // expose helper for direct route if needed
  recalculateTaskProgress,
  recalculateProjectStatus,
};
