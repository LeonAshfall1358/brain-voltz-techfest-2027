import crypto from 'node:crypto';

/**
 * Manages live quiz rooms, player rosters, and high-precision server-timestamped buzzes.
 */
export class RoomManager {
  constructor() {
    /** @type {Map<string, object>} */
    this.rooms = new Map();
  }

  /**
   * Generates a unique 6-digit numeric Room No not currently in use.
   * @returns {string}
   */
  generateRoomCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const code = String(crypto.randomInt(100000, 1000000));
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Unable to allocate a unique room code');
  }

  /**
   * Creates a new quiz session room for a Game Master.
   * @param {{ masterName?: string }} options
   */
  createRoom({ masterName = 'Game Master' } = {}) {
    const cleanMaster = String(masterName || '').trim().slice(0, 50);
    if (!cleanMaster) {
      return { error: 'Master Name is required.' };
    }

    const roomCode = this.generateRoomCode();
    const hostToken = crypto.randomBytes(24).toString('hex');

    const room = {
      roomCode,
      masterName: cleanMaster,
      hostToken,
      hostSocketId: null,
      createdAt: Date.now(),
      buzzerState: 'locked', // 'locked' | 'active'
      roundNumber: 1,
      roundOpenedAtMs: null,
      roundOpenedHrNs: null,
      /** @type {Map<string, object>} */
      players: new Map(),
      /** @type {Array<object>} */
      buzzes: [],
    };

    this.rooms.set(roomCode, room);
    return { room };
  }

  getRoom(roomCode) {
    return this.rooms.get(String(roomCode || '').trim()) || null;
  }

  verifyHost(roomCode, hostToken) {
    const room = this.getRoom(roomCode);
    if (!room || !hostToken) return null;
    const a = Buffer.from(room.hostToken);
    const b = Buffer.from(String(hostToken));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    return room;
  }

  /**
   * Adds or reconnects a player into a room with Room No, Team Name, and College Name.
   */
  joinPlayer(roomCode, { playerId, teamName = '', collegeName = '', socketId }) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { error: 'Room not found. Check the Room No with your Game Master.' };
    }

    const cleanTeam = String(teamName || '').trim().slice(0, 50);
    if (!cleanTeam) {
      return { error: 'Team Name is required.' };
    }

    const cleanCollege = String(collegeName || '').trim().slice(0, 80);
    if (!cleanCollege) {
      return { error: 'College Name is required.' };
    }

    // Reconnect existing player if playerId matches a current member
    if (playerId && room.players.has(playerId)) {
      const existing = room.players.get(playerId);
      existing.socketId = socketId;
      existing.online = true;
      existing.teamName = cleanTeam;
      existing.collegeName = cleanCollege;
      existing.lastSeenAt = Date.now();
      return { room, player: existing, reconnected: true };
    }

    const newPlayer = {
      playerId: playerId || crypto.randomUUID(),
      socketId,
      roomNo: room.roomCode,
      teamName: cleanTeam,
      collegeName: cleanCollege,
      online: true,
      joinedAt: Date.now(),
      lastSeenAt: Date.now(),
    };

    room.players.set(newPlayer.playerId, newPlayer);
    return { room, player: newPlayer, reconnected: false };
  }

  markSocketDisconnected(socketId) {
    for (const room of this.rooms.values()) {
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
        return { role: 'host', room };
      }
      for (const player of room.players.values()) {
        if (player.socketId === socketId) {
          player.online = false;
          player.lastSeenAt = Date.now();
          return { role: 'player', room, player };
        }
      }
    }
    return null;
  }

  unlockBuzzer(room) {
    room.buzzerState = 'active';
    room.roundOpenedAtMs = Date.now();
    room.roundOpenedHrNs = process.hrtime.bigint();
    return {
      buzzerState: room.buzzerState,
      roundNumber: room.roundNumber,
      roundOpenedAtMs: room.roundOpenedAtMs,
    };
  }

  lockBuzzer(room) {
    room.buzzerState = 'locked';
    return {
      buzzerState: room.buzzerState,
      roundNumber: room.roundNumber,
    };
  }

  resetRound(room) {
    room.buzzerState = 'locked';
    room.roundNumber += 1;
    room.roundOpenedAtMs = null;
    room.roundOpenedHrNs = null;
    room.buzzes = [];
    return {
      buzzerState: room.buzzerState,
      roundNumber: room.roundNumber,
      buzzes: [],
    };
  }

  /**
   * Registers a buzzer press using monotonic server hrtime captured immediately on arrival.
   */
  recordBuzz(room, playerId, nowHrNs = process.hrtime.bigint(), nowEpochMs = Date.now()) {
    const player = room.players.get(playerId);
    if (!player) {
      return { error: 'You are no longer registered in this room.' };
    }
    if (room.buzzerState !== 'active') {
      return { error: 'Buzzer is currently locked.' };
    }

    const existing = room.buzzes.find((b) => b.playerId === playerId);
    if (existing) {
      return { duplicate: true, entry: this.serializeBuzz(existing) };
    }

    const rank = room.buzzes.length + 1;
    const firstHrNs = rank === 1 ? nowHrNs : room.buzzes[0].hrTimeNs;
    const deltaMs = rank === 1 ? 0 : Math.max(0, Number(nowHrNs - firstHrNs) / 1_000_000);

    const entry = {
      playerId: player.playerId,
      roomNo: room.roomCode,
      teamName: player.teamName,
      collegeName: player.collegeName,
      rank,
      serverEpochMs: nowEpochMs,
      serverTimestampIso: new Date(nowEpochMs).toISOString(),
      hrTimeNs: nowHrNs,
      deltaMs: Number(deltaMs.toFixed(3)),
    };

    room.buzzes.push(entry);

    return {
      duplicate: false,
      isFirst: rank === 1,
      entry: this.serializeBuzz(entry),
      leaderboard: this.getLeaderboard(room),
    };
  }

  kickPlayer(room, playerId) {
    const player = room.players.get(playerId);
    if (!player) return null;
    room.players.delete(playerId);
    return player;
  }

  endRoom(roomCode) {
    const room = this.getRoom(roomCode);
    if (!room) return null;
    this.rooms.delete(room.roomCode);
    return room;
  }

  serializeBuzz(entry) {
    return {
      playerId: entry.playerId,
      roomNo: entry.roomNo,
      teamName: entry.teamName,
      collegeName: entry.collegeName,
      rank: entry.rank,
      serverEpochMs: entry.serverEpochMs,
      serverTimestampIso: entry.serverTimestampIso,
      deltaMs: entry.deltaMs,
    };
  }

  getLeaderboard(room) {
    return room.buzzes.map((entry) => this.serializeBuzz(entry));
  }

  getRoster(room) {
    return Array.from(room.players.values())
      .map((p) => ({
        playerId: p.playerId,
        roomNo: p.roomNo,
        teamName: p.teamName,
        collegeName: p.collegeName,
        online: p.online,
        joinedAt: p.joinedAt,
      }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.joinedAt - b.joinedAt);
  }

  getHostSnapshot(room) {
    return {
      roomCode: room.roomCode,
      masterName: room.masterName,
      buzzerState: room.buzzerState,
      roundNumber: room.roundNumber,
      roundOpenedAtMs: room.roundOpenedAtMs,
      roster: this.getRoster(room),
      leaderboard: this.getLeaderboard(room),
    };
  }

  getPlayerSnapshot(room, playerId) {
    const player = room.players.get(playerId);
    const myBuzz = room.buzzes.find((b) => b.playerId === playerId);
    return {
      roomCode: room.roomCode,
      masterName: room.masterName,
      buzzerState: room.buzzerState,
      roundNumber: room.roundNumber,
      player: player
        ? {
            playerId: player.playerId,
            roomNo: player.roomNo,
            teamName: player.teamName,
            collegeName: player.collegeName,
          }
        : null,
      myBuzz: myBuzz ? this.serializeBuzz(myBuzz) : null,
    };
  }
}
