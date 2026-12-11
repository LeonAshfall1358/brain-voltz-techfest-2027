import {
  child,
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { db } from './firebase.js';
import {
  buildLeaderboard,
  buildRoster,
  formatFirebaseError,
  generateId,
  generateRoomCode,
  validateMasterInput,
  validatePlayerInput,
} from './buzzerLogic.js';

const HOST_PIN = import.meta.env.VITE_HOST_PIN || '1358';

const roomRef = (roomCode) => ref(db, `rooms/${roomCode}`);
const roomMetaRef = (roomCode) => ref(db, `rooms/${roomCode}/meta`);
const roomPlayersRef = (roomCode) => ref(db, `rooms/${roomCode}/players`);
const roomPlayerRef = (roomCode, playerId) => ref(db, `rooms/${roomCode}/players/${playerId}`);
const roundBuzzesRef = (roomCode, roundNumber) =>
  ref(db, `rooms/${roomCode}/buzzes/${roundNumber}`);
const playerBuzzRef = (roomCode, roundNumber, playerId) =>
  ref(db, `rooms/${roomCode}/buzzes/${roundNumber}/${playerId}`);

/**
 * Subscribes to Firebase RTDB connection state via `.info/connected`.
 */
export function subscribeConnectionState(onChange) {
  return onValue(ref(db, '.info/connected'), (snap) => {
    onChange(Boolean(snap.val()));
  });
}

/**
 * Authenticates the Game Master PIN and atomically allocates a unique 6-digit room in RTDB.
 */
export async function createHostRoom({ masterName, pin }) {
  const validation = validateMasterInput({ masterName, pin, expectedPin: HOST_PIN });
  if (validation.error) {
    return { ok: false, error: validation.error };
  }

  const hostToken = generateId();

  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const code = generateRoomCode();
      const targetRef = roomRef(code);
      const tx = await runTransaction(
        targetRef,
        (existing) => {
          if (existing !== null) return undefined;
          return {
            meta: {
              roomCode: code,
              masterName: validation.masterName,
              hostToken,
              createdAt: serverTimestamp(),
              buzzerState: 'locked',
              roundNumber: 1,
              roundOpenedAtMs: null,
            },
          };
        },
        { applyLocally: false }
      );

      if (tx.committed) {
        const meta = tx.snapshot.val()?.meta;
        return {
          ok: true,
          roomCode: code,
          hostToken,
          snapshot: {
            roomCode: code,
            masterName: meta?.masterName || validation.masterName,
            buzzerState: meta?.buzzerState || 'locked',
            roundNumber: meta?.roundNumber || 1,
            roundOpenedAtMs: meta?.roundOpenedAtMs || null,
            roster: [],
            leaderboard: [],
          },
        };
      }
    }

    return { ok: false, error: 'Unable to allocate a unique Room No. Please try again.' };
  } catch (err) {
    return { ok: false, error: formatFirebaseError(err, 'Failed to create room.') };
  }
}

/**
 * Verifies a persisted host session against RTDB and returns a full host snapshot.
 */
export async function attachHostRoom({ roomCode, hostToken }) {
  if (!roomCode || !hostToken) {
    return { ok: false, error: 'Host session expired or invalid.' };
  }

  try {
    const metaSnap = await get(roomMetaRef(roomCode));
    const meta = metaSnap.val();
    if (!meta || meta.hostToken !== hostToken) {
      return { ok: false, error: 'Host session expired or invalid.' };
    }

    const roundNumber = meta.roundNumber || 1;
    const [playersSnap, buzzesSnap] = await Promise.all([
      get(roomPlayersRef(roomCode)),
      get(roundBuzzesRef(roomCode, roundNumber)),
    ]);

    return {
      ok: true,
      snapshot: {
        roomCode: meta.roomCode,
        masterName: meta.masterName,
        buzzerState: meta.buzzerState || 'locked',
        roundNumber,
        roundOpenedAtMs: meta.roundOpenedAtMs || null,
        roster: buildRoster(playersSnap.val()),
        leaderboard: buildLeaderboard(buzzesSnap.val()),
      },
    };
  } catch (err) {
    return { ok: false, error: formatFirebaseError(err, 'Failed to attach to host room.') };
  }
}

/**
 * Joins or reconnects a player into a live RTDB room.
 */
export async function joinPlayerRoom({ roomCode, playerId, teamName, collegeName }) {
  const validation = validatePlayerInput({ roomCode, teamName, collegeName });
  if (validation.error) {
    return { ok: false, error: validation.error };
  }

  const cleanCode = validation.roomCode;

  try {
    const metaSnap = await get(roomMetaRef(cleanCode));
    if (!metaSnap.exists()) {
      return { ok: false, error: 'Room not found. Check the Room No with your Game Master.' };
    }

    const meta = metaSnap.val();
    const roundNumber = meta.roundNumber || 1;
    const resolvedPlayerId = playerId || generateId();
    const pRef = roomPlayerRef(cleanCode, resolvedPlayerId);

    const existingSnap = await get(pRef);
    const joinedAt = existingSnap.exists()
      ? Number(existingSnap.val()?.joinedAt || Date.now())
      : Date.now();

    await set(pRef, {
      playerId: resolvedPlayerId,
      roomNo: cleanCode,
      teamName: validation.teamName,
      collegeName: validation.collegeName,
      online: true,
      joinedAt,
      lastSeenAt: serverTimestamp(),
    });

    const buzzesSnap = await get(roundBuzzesRef(cleanCode, roundNumber));
    const leaderboard = buildLeaderboard(buzzesSnap.val());
    const myBuzz = leaderboard.find((b) => b.playerId === resolvedPlayerId) || null;

    return {
      ok: true,
      snapshot: {
        roomCode: cleanCode,
        masterName: meta.masterName,
        buzzerState: meta.buzzerState || 'locked',
        roundNumber,
        player: {
          playerId: resolvedPlayerId,
          roomNo: cleanCode,
          teamName: validation.teamName,
          collegeName: validation.collegeName,
        },
        myBuzz,
      },
    };
  } catch (err) {
    return { ok: false, error: formatFirebaseError(err, 'Could not join room.') };
  }
}

/**
 * Subscribes to live host room metadata, player roster, and current-round buzzes.
 */
export function subscribeHostRoom({
  roomCode,
  initialRoundNumber = 1,
  onMetaChange,
  onRosterChange,
  onLeaderboardChange,
  onRoomEnded,
  onError,
}) {
  let active = true;
  let activeRound = initialRoundNumber;
  let unsubBuzzes = null;

  const attachBuzzListener = (roundNumber) => {
    if (unsubBuzzes) {
      unsubBuzzes();
      unsubBuzzes = null;
    }
    unsubBuzzes = onValue(
      roundBuzzesRef(roomCode, roundNumber),
      (snap) => {
        if (!active) return;
        onLeaderboardChange(buildLeaderboard(snap.val()), roundNumber);
      },
      (err) => onError?.(formatFirebaseError(err))
    );
  };

  attachBuzzListener(activeRound);

  const unsubMeta = onValue(
    roomMetaRef(roomCode),
    (snap) => {
      if (!active) return;
      const meta = snap.val();
      if (!meta) {
        onRoomEnded?.('The Game Master has ended this quiz session.');
        return;
      }

      const nextRound = meta.roundNumber || 1;
      onMetaChange({
        masterName: meta.masterName,
        buzzerState: meta.buzzerState || 'locked',
        roundNumber: nextRound,
        roundOpenedAtMs: meta.roundOpenedAtMs || null,
      });

      if (nextRound !== activeRound) {
        activeRound = nextRound;
        attachBuzzListener(activeRound);
      }
    },
    (err) => onError?.(formatFirebaseError(err))
  );

  const unsubPlayers = onValue(
    roomPlayersRef(roomCode),
    (snap) => {
      if (!active) return;
      onRosterChange(buildRoster(snap.val()));
    },
    (err) => onError?.(formatFirebaseError(err))
  );

  return () => {
    active = false;
    unsubMeta();
    unsubPlayers();
    if (unsubBuzzes) unsubBuzzes();
  };
}

/**
 * Subscribes to live room metadata, kick/end detection, presence (`onDisconnect`),
 * and current-round buzz rankings for a connected player.
 */
export function subscribePlayerRoom({
  roomCode,
  playerId,
  initialRoundNumber = 1,
  onMetaChange,
  onMyBuzzChange,
  onKicked,
  onRoomEnded,
  onError,
}) {
  let active = true;
  let activeRound = initialRoundNumber;
  let unsubBuzzes = null;
  let terminated = false;

  const attachBuzzListener = (roundNumber) => {
    if (unsubBuzzes) {
      unsubBuzzes();
      unsubBuzzes = null;
    }
    unsubBuzzes = onValue(
      roundBuzzesRef(roomCode, roundNumber),
      (snap) => {
        if (!active) return;
        const leaderboard = buildLeaderboard(snap.val());
        const myBuzz = leaderboard.find((b) => b.playerId === playerId) || null;
        onMyBuzzChange(myBuzz, roundNumber);
      },
      (err) => onError?.(formatFirebaseError(err))
    );
  };

  attachBuzzListener(activeRound);

  const pRef = roomPlayerRef(roomCode, playerId);
  const unsubConnected = onValue(ref(db, '.info/connected'), async (snap) => {
    if (!active || !snap.val() || terminated) return;
    try {
      const playerSnap = await get(pRef);
      if (!active || terminated || !playerSnap.exists()) return;
      await onDisconnect(child(pRef, 'online')).set(false);
      await onDisconnect(child(pRef, 'lastSeenAt')).set(serverTimestamp());
      await update(pRef, {
        online: true,
        lastSeenAt: serverTimestamp(),
      });
    } catch {
      // Ignore transient presence setup errors
    }
  });

  const unsubMeta = onValue(
    roomMetaRef(roomCode),
    (snap) => {
      if (!active || terminated) return;
      const meta = snap.val();
      if (!meta) {
        terminated = true;
        onRoomEnded?.('The Game Master has ended this quiz session.');
        return;
      }

      const nextRound = meta.roundNumber || 1;
      onMetaChange({
        masterName: meta.masterName,
        buzzerState: meta.buzzerState || 'locked',
        roundNumber: nextRound,
      });

      if (nextRound !== activeRound) {
        activeRound = nextRound;
        attachBuzzListener(activeRound);
      }
    },
    (err) => onError?.(formatFirebaseError(err))
  );

  const unsubSelf = onValue(
    pRef,
    async (snap) => {
      if (!active || terminated || snap.exists()) return;
      terminated = true;
      try {
        const metaSnap = await get(roomMetaRef(roomCode));
        if (!active) return;
        if (!metaSnap.exists()) {
          onRoomEnded?.('The Game Master has ended this quiz session.');
        } else {
          onKicked?.('You were removed from the room by the Game Master.');
        }
      } catch {
        if (active) {
          onKicked?.('You were removed from the room by the Game Master.');
        }
      }
    },
    (err) => onError?.(formatFirebaseError(err))
  );

  return () => {
    active = false;
    unsubConnected();
    unsubMeta();
    unsubSelf();
    if (unsubBuzzes) unsubBuzzes();
  };
}

/**
 * Atomically records a single buzz per player per round using Firebase `serverTimestamp()`.
 */
export async function buzzInRoom({ roomCode, roundNumber, player }) {
  if (!roomCode || !roundNumber || !player?.playerId) {
    return { ok: false, error: 'Missing player or room details.' };
  }

  try {
    const targetRef = playerBuzzRef(roomCode, roundNumber, player.playerId);
    const tx = await runTransaction(
      targetRef,
      (existing) => {
        if (existing !== null) return undefined;
        return {
          playerId: player.playerId,
          roomNo: roomCode,
          teamName: player.teamName,
          collegeName: player.collegeName,
          serverEpochMs: serverTimestamp(),
        };
      },
      { applyLocally: false }
    );

    const buzzesSnap = await get(roundBuzzesRef(roomCode, roundNumber));
    const leaderboard = buildLeaderboard(buzzesSnap.val());
    const myBuzz = leaderboard.find((b) => b.playerId === player.playerId) || null;

    if (!myBuzz) {
      return { ok: false, error: 'Buzz was not recorded.' };
    }

    return {
      ok: true,
      duplicate: !tx.committed,
      buzz: myBuzz,
    };
  } catch (err) {
    return { ok: false, error: formatFirebaseError(err, 'Failed to register buzz.') };
  }
}

export async function leavePlayerRoom({ roomCode, playerId }) {
  if (!roomCode || !playerId) return;
  const pRef = roomPlayerRef(roomCode, playerId);
  try {
    await onDisconnect(child(pRef, 'online')).cancel();
    await onDisconnect(child(pRef, 'lastSeenAt')).cancel();
    const snap = await get(pRef);
    if (snap.exists()) {
      await update(pRef, {
        online: false,
        lastSeenAt: serverTimestamp(),
      });
    }
  } catch {
    // Ignore cleanup errors when leaving
  }
}

async function mutateHostMeta(roomCode, hostToken, updater) {
  const tx = await runTransaction(
    roomMetaRef(roomCode),
    (meta) => {
      if (!meta || meta.hostToken !== hostToken) return undefined;
      return updater(meta);
    },
    { applyLocally: false }
  );
  return tx;
}

export async function unlockBuzzer({ roomCode, hostToken }) {
  const tx = await mutateHostMeta(roomCode, hostToken, (meta) => ({
    ...meta,
    buzzerState: 'active',
    roundOpenedAtMs: serverTimestamp(),
  }));
  return { ok: tx.committed };
}

export async function lockBuzzer({ roomCode, hostToken }) {
  const tx = await mutateHostMeta(roomCode, hostToken, (meta) => ({
    ...meta,
    buzzerState: 'locked',
  }));
  return { ok: tx.committed };
}

export async function resetRound({ roomCode, hostToken }) {
  const tx = await mutateHostMeta(roomCode, hostToken, (meta) => ({
    ...meta,
    buzzerState: 'locked',
    roundNumber: (meta.roundNumber || 1) + 1,
    roundOpenedAtMs: null,
  }));

  if (tx.committed) {
    const nextRound = tx.snapshot.val()?.roundNumber;
    if (nextRound && nextRound > 1) {
      await remove(roundBuzzesRef(roomCode, nextRound - 1)).catch(() => {});
    }
  }

  return { ok: tx.committed };
}

export async function kickPlayer({ roomCode, hostToken, playerId }) {
  const metaSnap = await get(roomMetaRef(roomCode));
  const meta = metaSnap.val();
  if (!meta || meta.hostToken !== hostToken) {
    return { ok: false, error: 'Unauthorized host action.' };
  }
  await remove(roomPlayerRef(roomCode, playerId));
  return { ok: true };
}

export async function endHostSession({ roomCode, hostToken }) {
  const metaSnap = await get(roomMetaRef(roomCode));
  const meta = metaSnap.val();
  if (!meta || meta.hostToken !== hostToken) {
    return { ok: false, error: 'Unauthorized host action.' };
  }
  await remove(roomRef(roomCode));
  return { ok: true };
}
