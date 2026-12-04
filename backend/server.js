'use strict';

const express = require('express');
const { Pool } = require('pg');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

const port = Number(process.env.PORT) || 3000;

// Fixed SQL statements. User input only ever travels as bound parameters.
const SQL = Object.freeze({
  ping: 'SELECT 1',
  createTable:
    'CREATE TABLE IF NOT EXISTS tasks (id SERIAL PRIMARY KEY, title TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ DEFAULT now())',
  listTasks: 'SELECT id, title, done, created_at FROM tasks ORDER BY id DESC LIMIT 100',
  insertTask: 'INSERT INTO tasks (title) VALUES ($1) RETURNING id, title, done, created_at',
  toggleTask: 'UPDATE tasks SET done = NOT done WHERE id = $1 RETURNING id, title, done, created_at',
  deleteTask: 'DELETE FROM tasks WHERE id = $1',
});

// ---- Data access layer -------------------------------------------------
let pool = null;

function dbSettings() {
  const base = { connectionTimeoutMillis: 3000, max: 5 };
  if (process.env.DATABASE_URL) {
    return { ...base, connectionString: process.env.DATABASE_URL };
  }
  if (process.env.DB_HOST) {
    return {
      ...base,
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    };
  }
  return null;
}

function getPool() {
  const settings = dbSettings();
  if (!settings) return null;
  if (!pool) {
    pool = new Pool(settings);
    pool.on('error', (err) => console.error('db pool error:', err.message));
  }
  return pool;
}

async function pingDatabase(db) {
  await db.query(SQL.ping);
}

async function createTasksTable(db) {
  await db.query(SQL.createTable);
}

async function fetchTasks(db) {
  const result = await db.query(SQL.listTasks);
  return result.rows;
}

async function storeTask(db, title) {
  const result = await db.query(SQL.insertTask, [title]);
  return result.rows[0];
}

async function flipTask(db, id) {
  const result = await db.query(SQL.toggleTask, [id]);
  return result.rows[0] || null;
}

async function removeTask(db, id) {
  const result = await db.query(SQL.deleteTask, [id]);
  return result.rowCount > 0;
}

function parseId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ---- HTTP layer ---------------------------------------------------------
// The API stays healthy even if the database is not reachable yet.
app.get('/health', (req, res) => {
  res.json({ status: 'ok', tier: 'api' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', tier: 'api' });
});

app.get('/api/db-status', async (req, res) => {
  const db = getPool();
  if (!db) return res.json({ database: 'not configured' });
  try {
    await pingDatabase(db);
    return res.json({ database: 'connected' });
  } catch (err) {
    console.error('db-status failed:', err.message);
    return res.status(503).json({ database: 'unreachable' });
  }
});

app.get('/api/tasks', async (req, res) => {
  const db = getPool();
  if (!db) return res.status(503).json({ error: 'database not configured' });
  try {
    await createTasksTable(db);
    return res.json(await fetchTasks(db));
  } catch (err) {
    console.error('list tasks failed:', err.message);
    return res.status(503).json({ error: 'database unreachable' });
  }
});

app.post('/api/tasks', async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title || title.length > 120) {
    return res.status(400).json({ error: 'title is required (max 120 characters)' });
  }
  const db = getPool();
  if (!db) return res.status(503).json({ error: 'database not configured' });
  try {
    await createTasksTable(db);
    return res.status(201).json(await storeTask(db, title));
  } catch (err) {
    console.error('create task failed:', err.message);
    return res.status(503).json({ error: 'database unreachable' });
  }
});

app.patch('/api/tasks/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid id' });
  const db = getPool();
  if (!db) return res.status(503).json({ error: 'database not configured' });
  try {
    const task = await flipTask(db, id);
    return task ? res.json(task) : res.status(404).json({ error: 'not found' });
  } catch (err) {
    console.error('toggle task failed:', err.message);
    return res.status(503).json({ error: 'database unreachable' });
  }
});

app.delete('/api/tasks/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'invalid id' });
  const db = getPool();
  if (!db) return res.status(503).json({ error: 'database not configured' });
  try {
    const removed = await removeTask(db, id);
    return removed ? res.status(204).end() : res.status(404).json({ error: 'not found' });
  } catch (err) {
    console.error('delete task failed:', err.message);
    return res.status(503).json({ error: 'database unreachable' });
  }
});

app.listen(port, () => {
  console.log(`api listening on ${port}`);
});
