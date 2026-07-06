const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT || 5432,
});

const query = async (text, params) => {
  try {
    const start = Date.now();
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    // console.log('executed query', { text, duration, rows: res.rowCount });
    return res;
  } catch (error) {
    console.error('Database Query Error:', error.message);
    throw error;
  }
};

// const runMigrations = async () => {
//   try {
//     console.log('Running database migrations...');
//     await query(`
//       ALTER TABLE comments 
//       ADD COLUMN IF NOT EXISTS attachments jsonb DEFAULT '[]'::jsonb;
//     `);
//     await query(`
//       ALTER TABLE comments 
//       ALTER COLUMN content DROP NOT NULL;
//     `);
//     console.log('Database migrations completed successfully.');
//   } catch (error) {
//     console.error('Migration Error:', error.message);
//   }
// };

// runMigrations();

module.exports = {
  query,
  pool,
};
