const { z } = require("zod");

const uuid = z.string().uuid();

const optionalDatetime = z
  .string()
  .datetime({ offset: true })
  .nullable()
  .optional();

// --- Entity schemas (match local_schema.sql) ---

const UserSchema = z.object({
  id: uuid,
  full_name: z.string().min(1),
  email: z.string().email(),
  password_hash: z.string(),
  avatar_url: z.string().nullable().optional(),
  role: z.enum(["manager", "user"]),
  requires_password_change: z.boolean(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
});

const ProjectSchema = z.object({
  id: uuid,
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: z.enum(["active", "completed"]),
  created_by: uuid,
  start_date: optionalDatetime,
  due_date: optionalDatetime,
  created_at: z.string().datetime({ offset: true }),
});

const ProjectMemberSchema = z.object({
  project_id: uuid,
  user_id: uuid,
  role_in_project: z.string(),
});

const TaskSchema = z.object({
  id: uuid,
  project_id: uuid,
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  status: z.enum(["todo", "in_progress", "done"]),
  priority: z.enum(["low", "medium", "high", "critical"]),
  assigned_to: uuid.nullable().optional(),
  progress: z.number().int().min(0).max(100),
  duration_hours: z.number().int().min(0),
  due_date: optionalDatetime,
  created_at: z.string().datetime({ offset: true }),
});

const SubtaskSchema = z.object({
  id: uuid,
  task_id: uuid,
  title: z.string().min(1),
  is_completed: z.boolean(),
  assigned_to: uuid.nullable().optional(),
  created_at: z.string().datetime({ offset: true }),
});

// --- Request schemas (match controller req.body / req.query) ---

/** authController.createUser */
const createUserSchema = z.object({
  email: z.string().email(),
  full_name: z.string().optional(),
  role: z.enum(["manager", "user"]).optional().default("user"),
});

/** authController.login */
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, "Password is required"),
});

/** authController.changePassword */
const changePasswordSchema = z.object({
  newPassword: z.string().min(6, "New password must be at least 6 characters long"),
});

/** authController.sendCustomEmail */
const sendEmailSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, "Password is required"),
});

/** projectController.createProject */
const projectSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().min(1, "Description is required"),
  status: z.enum(["active", "completed"]).optional().default("active"),
  create_by: uuid,
  start_date: z.string().datetime({ offset: true }),
  due_date: z.string().datetime({ offset: true }),
  date: z
    .object({
      start: z.string().datetime({ offset: true }).optional(),
      end: z.string().datetime({ offset: true }).optional(),
    })
    .optional(),
  members: z.array(uuid).min(1, "At least one team member must be assigned"),
});

/** taskController.createTask */
const taskCreateSchema = z.object({
  project_id: uuid,
  title: z.string().min(1, "Title is required"),
  description: z.string().nullable().optional(),
  status: z.enum(["todo", "in_progress", "done"]).optional().default("todo"),
  priority: z
    .enum(["low", "medium", "high", "critical"])
    .optional()
    .default("low"),
  assigned_to: uuid.nullable().optional(),
  progress: z.number().int().min(0).max(100).optional().default(0),
  duration_hours: z.number().int().min(0).optional().default(0),
  start_date: optionalDatetime,
  due_date: optionalDatetime,
});

/** taskController.updateTask */
const taskUpdateSchema = taskCreateSchema
  .omit({ project_id: true })
  .partial()
  .strict();

/** taskController.createSubtask */
const subtaskCreateSchema = z.object({
  title: z.string().min(1, "Subtask title is required"),
  assigned_to: uuid.nullable().optional(),
});

/** taskController.updateSubtask */
const subtaskUpdateSchema = z
  .object({
    title: z.string().min(1).optional(),
    is_completed: z.boolean().optional(),
    assigned_to: uuid.nullable().optional(),
  })
  .strict();

/** taskController.addTaskComment / addSubtaskComment */
const commentSchema = z.object({
  content: z.string().optional().default(''),
  attachments: z.array(
    z.object({
      name: z.string(),
      url: z.string(),
      type: z.string(),
    })
  ).optional().default([]),
}).refine(data => {
  return (data.content && data.content.trim().length > 0) || (data.attachments && data.attachments.length > 0);
}, {
  message: "Comment must have either content or attachments",
  path: ["content"]
});

/** userController.searchUsers */
const searchUsersQuerySchema = z.object({
  q: z.string().min(1, 'Search query parameter "q" is required'),
});

const formatZodErrors = (error) =>
  error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    message: issue.message,
  }));

module.exports = {
  // Entity (DB row shape)
  UserSchema,
  ProjectSchema,
  ProjectMemberSchema,
  TaskSchema,
  SubtaskSchema,
  // Request validation (used by controllers)
  createUserSchema,
  loginSchema,
  changePasswordSchema,
  sendEmailSchema,
  projectSchema,
  taskCreateSchema,
  taskUpdateSchema,
  subtaskCreateSchema,
  subtaskUpdateSchema,
  commentSchema,
  searchUsersQuerySchema,
  formatZodErrors,
};
