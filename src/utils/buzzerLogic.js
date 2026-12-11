/**
 * Pure validation, ID generation, and leaderboard/roster formatting helpers
 * shared by the Firebase Realtime Database service and unit tests.
 */

export function generateId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function generateRoomCode() {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function validateRoomCode(roomCode) {
  const cleanCode = String(roomCode || '').trim();
  if (!/^\d{4,6}$/.test(cleanCode)) {
    return { error: 'Please enter a valid 4-to-6-digit Room No.' };
  }
  return { roomCode: cleanCode };
}

export function validateMasterInput({ masterName, pin, expectedPin }) {
  const cleanMaster = String(masterName || '').trim().slice(0, 50);
  if (!cleanMaster) {
    return { error: 'Master Name is required.' };
  }
  if (String(pin || '').trim() !== String(expectedPin || '').trim()) {
    return { error: 'Invalid Game Master PIN.' };
  }
  return { masterName: cleanMaster };
}

export function validatePlayerInput({ roomCode, teamName, collegeName }) {
  const codeResult = validateRoomCode(roomCode);
  if (codeResult.error) return codeResult;

  const cleanTeam = String(teamName || '').trim().slice(0, 50);
  if (!cleanTeam) {
    return { error: 'Team Name is required.' };
  }

  const cleanCollege = String(collegeName || '').trim().slice(0, 80);
  if (!cleanCollege) {
    return { error: 'College Name is required.' };
  }

  return {
    roomCode: codeResult.roomCode,
    teamName: cleanTeam,
    collegeName: cleanCollege,
  };
}

/**
 * Converts a round buzz map ({ [playerId]: buzzRecord }) into a deterministically
 * ranked leaderboard ordered by Firebase serverTimestamp() and playerId tie-break.
 */
export function buildLeaderboard(buzzesMap) {
  if (!buzzesMap || typeof buzzesMap !== 'object') return [];

  const valid = Object.values(buzzesMap)
    .filter((b) => b && typeof b.serverEpochMs === 'number' && Number.isFinite(b.serverEpochMs))
    .sort((a, b) => {
      if (a.serverEpochMs !== b.serverEpochMs) {
        return a.serverEpochMs - b.serverEpochMs;
      }
      return String(a.playerId || '').localeCompare(String(b.playerId || ''));
    });

  if (valid.length === 0) return [];

  const firstMs = valid[0].serverEpochMs;
  return valid.map((entry, idx) => ({
    playerId: entry.playerId,
    roomNo: entry.roomNo,
    teamName: entry.teamName,
    collegeName: entry.collegeName,
    rank: idx + 1,
    serverEpochMs: entry.serverEpochMs,
    deltaMs: idx === 0 ? 0 : Math.max(0, entry.serverEpochMs - firstMs),
  }));
}

/**
 * Converts a room players map ({ [playerId]: playerRecord }) into a sorted roster.
 */
export function buildRoster(playersMap) {
  if (!playersMap || typeof playersMap !== 'object') return [];

  return Object.values(playersMap)
    .filter((p) => p && p.playerId)
    .map((p) => ({
      playerId: p.playerId,
      roomNo: p.roomNo,
      teamName: p.teamName,
      collegeName: p.collegeName,
      online: Boolean(p.online),
      joinedAt: Number(p.joinedAt || 0),
    }))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.joinedAt - b.joinedAt);
}

export function formatFirebaseError(err, fallback = 'Database operation failed.') {
  const raw = String(err?.code || err?.message || '');
  if (/permission[_ ]denied/i.test(raw)) {
    return 'Firebase Realtime Database permission denied. Check your RTDB rules in the Firebase Console.';
  }
  if (/network|offline|unavailable/i.test(raw)) {
    return 'Unable to reach Firebase Realtime Database. Check your internet connection.';
  }
  return err?.message || fallback;
}
