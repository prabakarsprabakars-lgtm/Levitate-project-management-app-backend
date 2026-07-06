const { query } = require('../config/db');

/**
 * Get dashboard overview data for manager
 * Returns: active projects, tasks due today, team velocity, team progress
 */
const getDashboardOverview = async (req, res) => {
  try {
    const userId = req.user.id;

    // 1. Get active projects where user is owner or member
    const { rows: activeProjects } = await query(
      `SELECT p.id, p.title, p.description, p.status, p.due_date, p.created_by,
              COUNT(DISTINCT pm.user_id) as team_members,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks,
              COALESCE(COUNT(DISTINCT t.id), 0)::integer as total_tasks,
              u.full_name as created_by_name
       FROM projects p
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN tasks t ON p.id = t.project_id
       JOIN users u ON p.created_by = u.id
       WHERE pm.user_id = $1 AND p.status = 'active'
       GROUP BY p.id, p.title, p.description, p.status, p.due_date, p.created_by, u.full_name
       ORDER BY p.created_at DESC
       LIMIT 10`,
      [userId]
    );

    // 2. Get tasks due today with high priority
    const { rows: tasksDueToday } = await query(
      `SELECT t.id, t.title, t.status, t.priority, t.due_date, p.title as project_title,
              u.full_name as assigned_to_name, u.id as assigned_to
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE pm.user_id = $1 
             AND DATE(t.due_date) = CURRENT_DATE
             AND t.status != 'done'
       ORDER BY t.priority DESC, t.due_date ASC`,
      [userId]
    );

    // 3. Get team velocity (completion rate this week)
    const { rows: teamVelocity } = await query(
      `SELECT 
        COALESCE(COUNT(DISTINCT t.id), 0)::integer as total_tasks_this_week,
        COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks_this_week
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       WHERE pm.user_id = $1 
             AND t.created_at >= CURRENT_DATE - INTERVAL '7 days'
             AND t.created_at <= CURRENT_DATE + INTERVAL '1 day'`,
      [userId]
    );

    const teamVelocityPercent = teamVelocity[0].total_tasks_this_week > 0
      ? Math.round((teamVelocity[0].completed_tasks_this_week / teamVelocity[0].total_tasks_this_week) * 100)
      : 0;

    // 4. Get team progress (all tasks completion rate)
    const { rows: teamProgress } = await query(
      `SELECT 
        COALESCE(COUNT(DISTINCT t.id), 0)::integer as total_tasks,
        COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks,
        COALESCE(SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END), 0)::integer as in_progress_tasks
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       WHERE pm.user_id = $1`,
      [userId]
    );

    const teamProgressPercent = teamProgress[0].total_tasks > 0
      ? Math.round((teamProgress[0].completed_tasks / teamProgress[0].total_tasks) * 100)
      : 0;

    // 5. Get urgent tasks count (due today, high or critical priority)
    const { rows: urgentTasksCount } = await query(
      `SELECT COALESCE(COUNT(DISTINCT t.id), 0)::integer as urgent_count
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       WHERE pm.user_id = $1 
             AND DATE(t.due_date) = CURRENT_DATE
             AND t.priority IN ('high', 'critical')
             AND t.status != 'done'`,
      [userId]
    );

    // 6. Get project count with growth
    const { rows: projectCountData } = await query(
      `SELECT 
        (SELECT COALESCE(COUNT(*), 0)::integer FROM projects p
         JOIN project_members pm ON p.id = pm.project_id
         WHERE pm.user_id = $1 AND p.status = 'active') as active_projects,
        (SELECT COALESCE(COUNT(*), 0)::integer FROM projects p
         JOIN project_members pm ON p.id = pm.project_id
         WHERE pm.user_id = $1 
               AND p.status = 'active'
               AND p.created_at >= CURRENT_DATE - INTERVAL '30 days') as new_projects_this_month`,
      [userId]
    );

    const activeProjectsCount = projectCountData[0].active_projects;
    const newProjectsThisMonth = projectCountData[0].new_projects_this_month;
    const projectGrowth = newProjectsThisMonth > 0 ? `+${newProjectsThisMonth}` : '0';

    res.json({
      status: 'success',
      success: true,
      message: 'Dashboard overview retrieved successfully',
      data: {
        stats: {
          activeProjects: activeProjectsCount,
          projectGrowth: projectGrowth,
          tasksDueToday: tasksDueToday.length,
          urgentTasks: urgentTasksCount[0].urgent_count,
          teamVelocity: teamVelocityPercent,
          teamProgress: teamProgressPercent,
          completedTasks: teamProgress[0].completed_tasks,
          pendingTasks: teamProgress[0].total_tasks - teamProgress[0].completed_tasks,
        },
        activeProjects,
        tasksDueToday,
      },
    });
  } catch (error) {
    console.error('Get Dashboard Overview Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get detailed dashboard stats
 * Returns: tasks breakdown by status and priority, team members performance
 */
const getDashboardStats = async (req, res) => {
  try {
    const userId = req.user.id;

    // 1. Get tasks breakdown by status
    const { rows: tasksByStatus } = await query(
      `SELECT t.status, COALESCE(COUNT(*), 0)::integer as count
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       WHERE pm.user_id = $1
       GROUP BY t.status`,
      [userId]
    );

    // 2. Get tasks breakdown by priority
    const { rows: tasksByPriority } = await query(
      `SELECT t.priority, COALESCE(COUNT(*), 0)::integer as count
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       WHERE pm.user_id = $1
       GROUP BY t.priority`,
      [userId]
    );

    // 3. Get team members and their task assignments
    const { rows: teamMembersPerformance } = await query(
      `SELECT u.id, u.full_name, u.email, u.avatar_url,
              COALESCE(COUNT(DISTINCT t.id), 0)::integer as assigned_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END), 0)::integer as in_progress_tasks
       FROM users u
       JOIN project_members pm ON u.id = pm.user_id
       LEFT JOIN tasks t ON u.id = t.assigned_to
       WHERE pm.project_id IN (
         SELECT p.id FROM projects p
         JOIN project_members pm2 ON p.id = pm2.project_id
         WHERE pm2.user_id = $1
       )
       GROUP BY u.id, u.full_name, u.email, u.avatar_url
       ORDER BY assigned_tasks DESC`,
      [userId]
    );

    // 4. Get overdue tasks
    const { rows: overdueTasks } = await query(
      `SELECT t.id, t.title, t.status, t.priority, t.due_date, p.title as project_title,
              u.full_name as assigned_to_name
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE pm.user_id = $1 
             AND t.due_date < CURRENT_DATE
             AND t.status != 'done'
       ORDER BY t.due_date ASC`,
      [userId]
    );

    res.json({
      status: 'success',
      success: true,
      message: 'Dashboard stats retrieved successfully',
      data: {
        tasksByStatus,
        tasksByPriority,
        teamMembersPerformance,
        overdueTasks,
      },
    });
  } catch (error) {
    console.error('Get Dashboard Stats Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get project performance metrics
 */
const getProjectMetrics = async (req, res) => {
  try {
    const userId = req.user.id;

    const { rows: projectMetrics } = await query(
      `SELECT p.id, p.title, p.status, p.due_date,
              COALESCE(COUNT(DISTINCT t.id), 0)::integer as total_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'in_progress' THEN 1 ELSE 0 END), 0)::integer as in_progress_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'todo' THEN 1 ELSE 0 END), 0)::integer as todo_tasks,
              COALESCE(COUNT(DISTINCT pm.user_id), 0)::integer as team_size,
              CASE 
                WHEN COALESCE(COUNT(DISTINCT t.id), 0) = 0 THEN 0
                ELSE ROUND(100.0 * COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) / COALESCE(COUNT(DISTINCT t.id), 0))
              END::integer as completion_percentage
       FROM projects p
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN tasks t ON p.id = t.project_id
       WHERE pm.user_id = $1
       GROUP BY p.id, p.title, p.status, p.due_date
       ORDER BY p.created_at DESC`,
      [userId]
    );

    res.json({
      status: 'success',
      success: true,
      message: 'Project metrics retrieved successfully',
      data: projectMetrics,
    });
  } catch (error) {
    console.error('Get Project Metrics Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get upcoming tasks/deadlines
 */
const getUpcomingDeadlines = async (req, res) => {
  try {
    const userId = req.user.id;
    const daysAhead = req.query.days || 7;

    const { rows: upcomingDeadlines } = await query(
      `SELECT t.id, t.title, t.status, t.priority, t.due_date, p.title as project_title,
              p.id as project_id, u.full_name as assigned_to_name,
              EXTRACT(DAY FROM t.due_date - CURRENT_DATE)::integer as days_until_due
       FROM tasks t
       JOIN projects p ON t.project_id = p.id
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE pm.user_id = $1 
             AND t.due_date IS NOT NULL
             AND t.due_date >= CURRENT_DATE
             AND t.due_date <= CURRENT_DATE + ($2::integer || ' days')::interval
             AND t.status != 'done'
       ORDER BY t.due_date ASC`,
      [userId, daysAhead]
    );

    res.json({
      status: 'success',
      success: true,
      message: 'Upcoming deadlines retrieved successfully',
      data: upcomingDeadlines,
    });
  } catch (error) {
    console.error('Get Upcoming Deadlines Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

/**
 * Get team members overview
 */
const getTeamOverview = async (req, res) => {
  try {
    const userId = req.user.id;

    const { rows: teamMembers } = await query(
      `SELECT DISTINCT u.id, u.full_name, u.email, u.avatar_url,
              COALESCE(COUNT(DISTINCT t.id), 0)::integer as assigned_tasks,
              COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0)::integer as completed_tasks,
              CASE 
                WHEN COALESCE(COUNT(DISTINCT t.id), 0) = 0 THEN 0
                ELSE ROUND(100.0 * COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) / COALESCE(COUNT(DISTINCT t.id), 0))
              END::integer as completion_rate
       FROM users u
       JOIN project_members pm ON u.id = pm.user_id
       LEFT JOIN tasks t ON u.id = t.assigned_to AND t.project_id = pm.project_id
       WHERE pm.project_id IN (
         SELECT p.id FROM projects p
         JOIN project_members pm2 ON p.id = pm2.project_id
         WHERE pm2.user_id = $1
       )
       GROUP BY u.id, u.full_name, u.email, u.avatar_url
       ORDER BY assigned_tasks DESC`,
      [userId]
    );

    res.json({
      status: 'success',
      success: true,
      message: 'Team overview retrieved successfully',
      data: teamMembers,
    });
  } catch (error) {
    console.error('Get Team Overview Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  getDashboardOverview,
  getDashboardStats,
  getProjectMetrics,
  getUpcomingDeadlines,
  getTeamOverview,
};
