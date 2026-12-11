import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim();
    const val = rawVal.replace(/^(['"])(.*)\1$/, '$2');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a ?? ''));
  const bufB = Buffer.from(String(b ?? ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getLanUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createAppServer({
  hostPin = process.env.HOST_PIN || '1358',
  corsOrigin = process.env.CORS_ORIGIN || '*',
} = {}) {
  const app = express();
  const server = http.createServer(app);

  const corsOptions = {
    origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  };

  app.use(cors(corsOptions));
  app.use(express.json());

  const io = new Server(server, {
    cors: corsOptions,
    pingInterval: 10000,
    pingTimeout: 5000,
    transports: ['websocket', 'polling'],
  });

  const roomManager = new RoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      activeRooms: roomManager.rooms.size,
      serverTime: Date.now(),
    });
  });

  app.get('/api/server-info', (req, res) => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : process.env.PORT || 3001;
    res.json({
      lanUrls: getLanUrls(activePort),
      hostHeader: req.headers.host || null,
    });
  });

  // Game Master authentication (Master Name + PIN validated against 1358) & room creation
  app.post('/api/host/create-room', (req, res) => {
    const { masterName, pin } = req.body || {};

    if (!String(masterName || '').trim()) {
      return res.status(400).json({ error: 'Master Name is required.' });
    }

    if (!safeCompare(String(pin || '').trim(), String(hostPin).trim())) {
      return res.status(401).json({ error: 'Invalid Game Master PIN.' });
    }

    const result = roomManager.createRoom({ masterName });
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({
      roomCode: result.room.roomCode,
      hostToken: result.room.hostToken,
      snapshot: roomManager.getHostSnapshot(result.room),
    });
  });

  // Lightweight room existence check for players
  app.get('/api/rooms/:code', (req, res) => {
    const room = roomManager.getRoom(req.params.code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found.' });
    }
    return res.json({
      roomCode: room.roomCode,
      masterName: room.masterName,
      playerCount: room.players.size,
    });
  });

  const hostRoomChannel = (roomCode) => `host:${roomCode}`;
  const roomChannel = (roomCode) => `room:${roomCode}`;

  io.on('connection', (socket) => {
    // Host attaches to their room
    socket.on('host:attach', ({ roomCode, hostToken } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Host session expired or invalid.' });
        return;
      }

      room.hostSocketId = socket.id;
      socket.data.role = 'host';
      socket.data.roomCode = room.roomCode;
      socket.join(roomChannel(room.roomCode));
      socket.join(hostRoomChannel(room.roomCode));

      ack?.({ ok: true, snapshot: roomManager.getHostSnapshot(room) });
    });

    // Player joins (or rejoins) a room with Room No, Team Name, and College Name
    socket.on('player:join', ({ roomCode, playerId, teamName, collegeName } = {}, ack) => {
      const cleanCode = String(roomCode || '').trim();
      if (!/^\d{4,6}$/.test(cleanCode)) {
        ack?.({ ok: false, error: 'Please enter a valid 4-to-6-digit Room No.' });
        return;
      }

      const result = roomManager.joinPlayer(cleanCode, {
        playerId,
        teamName,
        collegeName,
        socketId: socket.id,
      });

      if (result.error) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      const { room, player } = result;
      socket.data.role = 'player';
      socket.data.roomCode = room.roomCode;
      socket.data.playerId = player.playerId;

      socket.join(roomChannel(room.roomCode));

      io.to(hostRoomChannel(room.roomCode)).emit('host:roster_update', {
        roster: roomManager.getRoster(room),
      });

      ack?.({
        ok: true,
        snapshot: roomManager.getPlayerSnapshot(room, player.playerId),
      });
    });

    // Player presses the buzzer (server timestamps immediately!)
    socket.on('player:buzz', ({ roomCode, playerId } = {}, ack) => {
      const nowHrNs = process.hrtime.bigint();
      const nowEpochMs = Date.now();

      const targetCode = roomCode || socket.data.roomCode;
      const targetPlayerId = playerId || socket.data.playerId;

      const room = roomManager.getRoom(targetCode);
      if (!room) {
        ack?.({ ok: false, error: 'Room no longer exists.' });
        return;
      }

      const result = roomManager.recordBuzz(room, targetPlayerId, nowHrNs, nowEpochMs);
      if (result.error) {
        ack?.({ ok: false, error: result.error });
        return;
      }

      if (result.duplicate) {
        ack?.({ ok: true, duplicate: true, buzz: result.entry });
        return;
      }

      ack?.({ ok: true, duplicate: false, buzz: result.entry });

      io.to(hostRoomChannel(room.roomCode)).emit('host:leaderboard_update', {
        leaderboard: result.leaderboard,
        latestBuzz: result.entry,
        isFirst: result.isFirst,
      });
    });

    // Host: Start / Unlock buzzer for all players
    socket.on('host:unlock', ({ roomCode, hostToken } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized host action.' });
        return;
      }

      const state = roomManager.unlockBuzzer(room);
      io.to(roomChannel(room.roomCode)).emit('room:buzzer_state', state);
      ack?.({ ok: true, state });
    });

    // Host: Lock / Pause buzzer for all players
    socket.on('host:lock', ({ roomCode, hostToken } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized host action.' });
        return;
      }

      const state = roomManager.lockBuzzer(room);
      io.to(roomChannel(room.roomCode)).emit('room:buzzer_state', state);
      ack?.({ ok: true, state });
    });

    // Host: Reset round (clears leaderboard & resets players to Locked)
    socket.on('host:reset_round', ({ roomCode, hostToken } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized host action.' });
        return;
      }

      const state = roomManager.resetRound(room);
      io.to(roomChannel(room.roomCode)).emit('room:round_reset', state);
      ack?.({ ok: true, state });
    });

    // Host: Kick player
    socket.on('host:kick_player', ({ roomCode, hostToken, playerId } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized host action.' });
        return;
      }

      const kicked = roomManager.kickPlayer(room, playerId);
      if (!kicked) {
        ack?.({ ok: false, error: 'Player not found.' });
        return;
      }

      if (kicked.socketId) {
        const playerSocket = io.sockets.sockets.get(kicked.socketId);
        if (playerSocket) {
          playerSocket.emit('player:kicked', {
            reason: 'You were removed from the room by the Game Master.',
          });
          playerSocket.leave(roomChannel(room.roomCode));
          playerSocket.data.roomCode = null;
          playerSocket.data.playerId = null;
        }
      }

      const roster = roomManager.getRoster(room);
      io.to(hostRoomChannel(room.roomCode)).emit('host:roster_update', { roster });
      ack?.({ ok: true, roster });
    });

    // Host: End session / close room
    socket.on('host:end_session', ({ roomCode, hostToken } = {}, ack) => {
      const room = roomManager.verifyHost(roomCode, hostToken);
      if (!room) {
        ack?.({ ok: false, error: 'Unauthorized host action.' });
        return;
      }

      io.to(roomChannel(room.roomCode)).emit('room:ended', {
        reason: 'The Game Master has ended this quiz session.',
      });

      roomManager.endRoom(room.roomCode);
      io.in(roomChannel(room.roomCode)).socketsLeave(roomChannel(room.roomCode));
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const disconnected = roomManager.markSocketDisconnected(socket.id);
      if (disconnected?.role === 'player') {
        io.to(hostRoomChannel(disconnected.room.roomCode)).emit('host:roster_update', {
          roster: roomManager.getRoster(disconnected.room),
        });
      }
    });
  });

  // Serve built frontend in production when dist/ exists
  const distPath = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      return res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return { app, server, io, roomManager };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  const { server } = createAppServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`\n⚡ Brain Voltz 2027 Buzzer Server running on port ${port}`);
    console.log(`   Local:   http://localhost:${port}`);
    for (const url of getLanUrls(port)) {
      console.log(`   Network: ${url}`);
    }
    console.log('');
  });
}
