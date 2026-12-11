import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from './index.js';

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function emitWithAck(socket, eventName, payload) {
  return new Promise((resolve) => {
    socket.emit(eventName, payload, (res) => resolve(res));
  });
}

async function runTests() {
  // Default PIN should be 1358 when not overridden
  const { server } = createAppServer();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const sockets = [];
  const connectClient = () => {
    const s = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    return waitForEvent(s, 'connect').then(() => s);
  };

  try {
    // 1. Reject bad host PIN
    const badAuth = await fetch(`${baseUrl}/api/host/create-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterName: 'Prof. Rao', pin: '0000' }),
    });
    assert.equal(badAuth.status, 401, 'Invalid PIN should return 401');

    // 2. Reject missing Master Name
    const noNameAuth = await fetch(`${baseUrl}/api/host/create-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterName: '   ', pin: '1358' }),
    });
    assert.equal(noNameAuth.status, 400, 'Missing Master Name should return 400');

    // 3. Accept valid PIN (1358) + Master Name -> auto-generated 6-digit Room No
    const pinAuth = await fetch(`${baseUrl}/api/host/create-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterName: 'Dr. Nair', pin: '1358' }),
    });
    assert.equal(pinAuth.status, 200);
    const { roomCode, hostToken, snapshot } = await pinAuth.json();
    assert.match(roomCode, /^\d{6}$/, 'Auto-generated Room No should be 6 digits');
    assert.equal(snapshot.masterName, 'Dr. Nair');

    // 4. Connect Host & 3 Players
    const hostSocket = await connectClient();
    const attachRes = await emitWithAck(hostSocket, 'host:attach', { roomCode, hostToken });
    assert.equal(attachRes.ok, true);
    assert.equal(attachRes.snapshot.buzzerState, 'locked');

    const p1Socket = await connectClient();
    const p2Socket = await connectClient();
    const p3Socket = await connectClient();

    // Invalid Room No should fail
    const badJoin = await emitWithAck(p1Socket, 'player:join', {
      roomCode: '000000',
      teamName: 'Ghost',
      collegeName: 'MIT',
    });
    assert.equal(badJoin.ok, false);

    // Missing College Name should fail
    const missingCollege = await emitWithAck(p1Socket, 'player:join', {
      roomCode,
      teamName: 'Neon Core',
      collegeName: '',
    });
    assert.equal(missingCollege.ok, false);

    const j1 = await emitWithAck(p1Socket, 'player:join', {
      roomCode,
      teamName: 'Neon Core',
      collegeName: 'NIT Trichy',
    });
    const j2 = await emitWithAck(p2Socket, 'player:join', {
      roomCode,
      teamName: 'Quantum',
      collegeName: 'IIT Madras',
    });
    const j3 = await emitWithAck(p3Socket, 'player:join', {
      roomCode,
      teamName: 'ByteForce',
      collegeName: 'PSG Tech',
    });

    assert.equal(j1.ok && j2.ok && j3.ok, true);
    const p1Id = j1.snapshot.player.playerId;
    const p2Id = j2.snapshot.player.playerId;
    const p3Id = j3.snapshot.player.playerId;

    // 5. Buzz while locked must be rejected
    const lockedBuzz = await emitWithAck(p1Socket, 'player:buzz', { roomCode, playerId: p1Id });
    assert.equal(lockedBuzz.ok, false);

    // 6. Unlock buzzer -> all players receive room:buzzer_state active
    const p1UnlockEvt = waitForEvent(p1Socket, 'room:buzzer_state');
    const p2UnlockEvt = waitForEvent(p2Socket, 'room:buzzer_state');
    const unlockRes = await emitWithAck(hostSocket, 'host:unlock', { roomCode, hostToken });
    assert.equal(unlockRes.ok, true);
    assert.equal((await p1UnlockEvt).buzzerState, 'active');
    assert.equal((await p2UnlockEvt).buzzerState, 'active');

    // 7. Buzz in strict order: Team 2 -> Team 1 -> Team 3
    const b2 = await emitWithAck(p2Socket, 'player:buzz', { roomCode, playerId: p2Id });
    await new Promise((r) => setTimeout(r, 15));
    const b1 = await emitWithAck(p1Socket, 'player:buzz', { roomCode, playerId: p1Id });
    await new Promise((r) => setTimeout(r, 15));
    const b3 = await emitWithAck(p3Socket, 'player:buzz', { roomCode, playerId: p3Id });

    assert.equal(b2.buzz.rank, 1);
    assert.equal(b2.buzz.deltaMs, 0);
    assert.equal(b2.buzz.teamName, 'Quantum');
    assert.equal(b2.buzz.collegeName, 'IIT Madras');
    assert.equal(b2.buzz.roomNo, roomCode);
    assert.equal(b1.buzz.rank, 2);
    assert.ok(b1.buzz.deltaMs > 0, '2nd place deltaMs must be > 0');
    assert.equal(b3.buzz.rank, 3);
    assert.ok(b3.buzz.deltaMs > b1.buzz.deltaMs, '3rd place deltaMs must exceed 2nd place');

    // Double-tap prevention
    const dupB2 = await emitWithAck(p2Socket, 'player:buzz', { roomCode, playerId: p2Id });
    assert.equal(dupB2.ok, true);
    assert.equal(dupB2.duplicate, true);
    assert.equal(dupB2.buzz.rank, 1);

    // 8. Lock buzzer
    const lockRes = await emitWithAck(hostSocket, 'host:lock', { roomCode, hostToken });
    assert.equal(lockRes.ok, true);
    assert.equal(lockRes.state.buzzerState, 'locked');

    // 9. Reset round -> roundNumber becomes 2 & leaderboard clears
    const p1ResetEvt = waitForEvent(p1Socket, 'room:round_reset');
    const resetRes = await emitWithAck(hostSocket, 'host:reset_round', { roomCode, hostToken });
    assert.equal(resetRes.ok, true);
    assert.equal(resetRes.state.roundNumber, 2);
    assert.deepEqual(resetRes.state.buzzes, []);
    assert.equal((await p1ResetEvt).roundNumber, 2);

    // 10. Kick Team 3
    const p3KickEvt = waitForEvent(p3Socket, 'player:kicked');
    const kickRes = await emitWithAck(hostSocket, 'host:kick_player', {
      roomCode,
      hostToken,
      playerId: p3Id,
    });
    assert.equal(kickRes.ok, true);
    assert.equal(kickRes.roster.length, 2);
    await p3KickEvt;

    // 11. End session -> remaining players receive room:ended
    const p1EndEvt = waitForEvent(p1Socket, 'room:ended');
    const endRes = await emitWithAck(hostSocket, 'host:end_session', { roomCode, hostToken });
    assert.equal(endRes.ok, true);
    await p1EndEvt;

    console.log('✅ All Brain Voltz 2027 Socket.io & RoomManager tests passed!');
  } finally {
    for (const s of sockets) {
      s.disconnect();
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

runTests().catch((err) => {
  console.error('❌ Test failure:', err);
  process.exit(1);
});
