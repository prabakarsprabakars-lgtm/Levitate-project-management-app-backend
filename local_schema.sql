-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table (Main user table for local PostgreSQL)
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name text NOT NULL,
  email text UNIQUE NOT NULL,
  password_hash text, -- Added for local authentication
  avatar_url text,
  role text CHECK (role IN ('manager', 'user')) DEFAULT 'user',
  requires_password_change boolean DEFAULT false,
  updated_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);

-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  title text NOT NULL,
  description text,
  status text CHECK (status IN ('active', 'completed')) DEFAULT 'active',

  created_by uuid REFERENCES users(id) NOT NULL,
  start_date timestamptz,
  due_date timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Project Members table
CREATE TABLE IF NOT EXISTS project_members (
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  role_in_project text DEFAULT 'contributor',
  PRIMARY KEY (project_id, user_id)
);

-- Tasks table
CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  status text CHECK (status IN ('todo', 'in_progress', 'done')) DEFAULT 'todo',
  priority text CHECK (priority IN ('low', 'medium', 'high', 'critical')) DEFAULT 'low',
  assigned_to uuid REFERENCES users(id),
  progress integer DEFAULT 0,
  duration_hours integer DEFAULT 0,
  start_date timestamptz,
  due_date timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Subtasks table
CREATE TABLE IF NOT EXISTS subtasks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  task_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  is_completed boolean DEFAULT false,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

-- Comments table
CREATE TABLE IF NOT EXISTS comments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  task_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
  subtask_id uuid REFERENCES subtasks(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  content text, -- Nullable to allow attachment-only comments
  attachments jsonb DEFAULT '[]'::jsonb, -- Added to store file attachment info
  created_at timestamptz DEFAULT now(),
  CONSTRAINT comments_target_check CHECK (
    (task_id IS NOT NULL AND subtask_id IS NULL) OR
    (task_id IS NULL AND subtask_id IS NOT NULL)
  )
);

--mock user data
select * from users;

INSERT INTO users (full_name, email, password_hash, role, requires_password_change)
VALUES 
(
  'Jane Manager', 
  'manager@example.com', 
  '$2b$10$vzFxHxaYvrLIzs3rF4qe1emwgIe72KOOKkEILVBTYzzYN4YHp0qha', 
  'manager', 
  false
),
(
  'John User', 
  'user@example.com', 
  '$2b$10$vzFxHxaYvrLIzs3rF4qe1emwgIe72KOOKkEILVBTYzzYN4YHp0qha', 
  'user', 
  false
);

--Role	Email	Password
--Manager	manager@example.com	password123
--User	user@example.com	password123

-- Alter tasks table to add start_date column if it doesn't exist
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date timestamptz;

-- Disable referential integrity check temporarily (optional, but clean)
-- Drop tables in order of dependency, using CASCADE to clean up constraints
DROP TABLE IF EXISTS comments CASCADE;
DROP TABLE IF EXISTS subtasks CASCADE;
DROP TABLE IF EXISTS tasks CASCADE;
DROP TABLE IF EXISTS project_members CASCADE;
DROP TABLE IF EXISTS projects CASCADE;
DROP TABLE IF EXISTS users CASCADE;

TRUNCATE TABLE comments, subtasks, tasks, project_members, projects, users CASCADE;

-- Optional: Drop the UUID extension if you want a complete reset
-- DROP EXTENSION IF EXISTS "uuid-ossp" CASCADE;