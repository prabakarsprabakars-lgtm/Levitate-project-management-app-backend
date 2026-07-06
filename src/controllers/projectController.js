const { query } = require('../config/db');
const { z } = require('zod');

const { projectSchema, formatZodErrors } = require('../validations/validations');

const appendMembersToProjects = async (projects) => {
  if (!projects || projects.length === 0) return projects;
  
  const projectIds = projects.map(p => p.id);
  const { rows: members } = await query(
    `SELECT pm.project_id, u.id, u.full_name, u.email, u.avatar_url, u.role
     FROM project_members pm
     JOIN users u ON pm.user_id = u.id
     WHERE pm.project_id = ANY($1)`,
    [projectIds]
  );

  const membersMap = {};
  for (const m of members) {
    if (!membersMap[m.project_id]) {
      membersMap[m.project_id] = [];
    }
    membersMap[m.project_id].push({
      id: m.id,
      full_name: m.full_name,
      email: m.email,
      avatar_url: m.avatar_url,
      role: m.role
    });
  }

  return projects.map(p => ({
    ...p,
    members: membersMap[p.id] || []
  }));
};


/**
 * Get all projects where the user is an owner or member
 */
const getProjects = async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT p.*,
              COALESCE(t.total_count, 0)::integer AS tasks_count,
              COALESCE(t.completed_count, 0)::integer AS completed_tasks_count
       FROM projects p
       JOIN project_members pm ON p.id = pm.project_id
       LEFT JOIN (
         SELECT project_id,
                COUNT(*) AS total_count,
                COUNT(*) FILTER (WHERE status = 'done') AS completed_count
         FROM tasks
         GROUP BY project_id
       ) t ON p.id = t.project_id
       WHERE pm.user_id = $1
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );

    const projectsWithMembers = await appendMembersToProjects(rows);

    res.json({
      status: 'success',
      success: true,
      message: 'Projects retrieved successfully',
      data: projectsWithMembers,
    });
  } catch (error) {
    console.error('Get Projects Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

/**
 * Create a new project and add the creator as a member
 * Expected body: { title, create_by, description?, status?, due_date?, date?: { start?, end? } }
 */
const createProject = async (req, res) => {
  try {
    const validatedData = projectSchema.parse({
      ...req.body,
      create_by: req.body.create_by ?? req.user.id,
    });

    const dueDate =
      validatedData.due_date ?? validatedData.date?.end ?? null;
    const startDate =
      validatedData.start_date ?? validatedData.date?.start ?? null;

    // 1. Create the project
    const { rows: projectRows } = await query(
      `INSERT INTO projects (title, description, status, start_date, due_date, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
      [
        validatedData.title,
        validatedData.description ?? null,
        validatedData.status,
        startDate,
        dueDate,
        validatedData.create_by,
      ]
    );

    const project = projectRows[0];

    // 2. Add creator to project_members as owner
    await query(
      `INSERT INTO project_members (project_id, user_id, role_in_project)
       VALUES ($1, $2, 'owner')`,
      [project.id, validatedData.create_by]
    );

    // 3. Add other members
    if (validatedData.members && validatedData.members.length > 0) {
      for (const memberId of validatedData.members) {
        if (memberId !== validatedData.create_by) {
          await query(
            `INSERT INTO project_members (project_id, user_id, role_in_project)
             VALUES ($1, $2, 'contributor')
             ON CONFLICT DO NOTHING`,
            [project.id, memberId]
          );
        }
      }
    }

    const projectsWithMembers = await appendMembersToProjects([project]);

    res.status(201).json({
      status: 'success',
      success: true,
      message: 'Project created successfully',
      data: projectsWithMembers[0],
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

    console.error('Create Project Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};
// Get all projects (admin)
// Returns all projects without user filtering
const getAllProjects = async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT p.*,
              COALESCE(t.total_count, 0)::integer AS tasks_count,
              COALESCE(t.completed_count, 0)::integer AS completed_tasks_count
       FROM projects p
       LEFT JOIN (
         SELECT project_id,
                COUNT(*) AS total_count,
                COUNT(*) FILTER (WHERE status = 'done') AS completed_count
         FROM tasks
         GROUP BY project_id
       ) t ON p.id = t.project_id
       ORDER BY p.created_at DESC`
    );
    const projectsWithMembers = await appendMembersToProjects(rows);

    res.json({
      status: 'success',
      success: true,
      message: 'All projects retrieved successfully',
      data: projectsWithMembers,
    });
  } catch (error) {
    console.error('Get All Projects Error:', error);
    res.status(500).json({
      status: 'failed',
      success: false,
      message: error.message,
    });
  }
};

module.exports = {
  getProjects,
  createProject,
  getAllProjects,
};