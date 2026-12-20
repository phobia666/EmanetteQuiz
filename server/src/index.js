import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { pool } from './db.js';
import { registerSockets, emitHostDataRefresh, startPresenceSweeper } from './sockets/handlers.js';
import { adminRouter } from './routes/admin.js';
import { participantRouter } from './routes/participant.js';
import { startAttemptScheduler } from './services/attemptEngine.js';

const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

if (!process.env.ADMIN_PASSWORD) {
  console.warn('[WARN] ADMIN_PASSWORD is not set in environment; host login will fail.');
}

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

app.use('/api/admin', adminRouter);
app.use('/api', participantRouter);

app.get('/api/health', async (req, res) => {
  const [rows] = await pool.query('SELECT 1 AS ok');
  res.json({ server: 'up', db: rows[0].ok === 1 });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, credentials: true },
});

app.set('io', io);
registerSockets(io);
startAttemptScheduler(() => emitHostDataRefresh(io), 5000);
startPresenceSweeper(io, 10000);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () =>
  console.log(`Server on http://localhost:${PORT}`)
);
