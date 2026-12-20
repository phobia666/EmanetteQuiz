import { pool } from './src/db.js';

try {
  const [rows] = await pool.query(
    'SELECT VERSION() AS version, DATABASE() AS database_name'
  );

  console.log('Database connected successfully!');
  console.log(rows[0]);
} catch (error) {
  console.error('Database connection failed:', error.message);
} finally {
  await pool.end();
}