import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaderboard,
  buildRoster,
  formatFirebaseError,
  generateId,
  generateRoomCode,
  validateMasterInput,
  validatePlayerInput,
  validateRoomCode,
} from './buzzerLogic.js';

describe('buzzerLogic', () => {
  it('generates valid 6-digit room codes and unique IDs', () => {
    for (let i = 0; i < 20; i += 1) {
      assert.match(generateRoomCode(), /^\d{6}$/);
    }
    const ids = new Set(Array.from({ length: 20 }, () => generateId()));
    assert.equal(ids.size, 20);
  });

  it('validates 4-to-6-digit room codes', () => {
    assert.deepEqual(validateRoomCode(' 482913 '), { roomCode: '482913' });
    assert.deepEqual(validateRoomCode('1234'), { roomCode: '1234' });
    assert.ok(validateRoomCode('123').error);
    assert.ok(validateRoomCode('abc123').error);
    assert.ok(validateRoomCode('').error);
  });

  it('validates master name and host PIN', () => {
    assert.ok(validateMasterInput({ masterName: '  ', pin: '1358', expectedPin: '1358' }).error);
    assert.ok(validateMasterInput({ masterName: 'Dr. Nair', pin: '0000', expectedPin: '1358' }).error);
    assert.deepEqual(
      validateMasterInput({ masterName: ' Dr. Nair ', pin: ' 1358 ', expectedPin: '1358' }),
      { masterName: 'Dr. Nair' }
    );
  });

  it('validates player join inputs and trims fields', () => {
    assert.ok(validatePlayerInput({ roomCode: '999', teamName: 'Alpha', collegeName: 'NIT' }).error);
    assert.ok(validatePlayerInput({ roomCode: '123456', teamName: ' ', collegeName: 'NIT' }).error);
    assert.ok(validatePlayerInput({ roomCode: '123456', teamName: 'Alpha', collegeName: '' }).error);
    assert.deepEqual(
      validatePlayerInput({
        roomCode: ' 654321 ',
        teamName: ' Volt Squad ',
        collegeName: ' Tech Institute ',
      }),
      {
        roomCode: '654321',
        teamName: 'Volt Squad',
        collegeName: 'Tech Institute',
      }
    );
  });

  it('ranks buzzes chronologically with deterministic tie-breaking and deltaMs', () => {
    const leaderboard = buildLeaderboard({
      p3: {
        playerId: 'p3',
        roomNo: '482913',
        teamName: 'Gamma',
        collegeName: 'C3',
        serverEpochMs: 1700000000500,
      },
      p2: {
        playerId: 'p2',
        roomNo: '482913',
        teamName: 'Beta',
        collegeName: 'C2',
        serverEpochMs: 1700000000100,
      },
      p1: {
        playerId: 'p1',
        roomNo: '482913',
        teamName: 'Alpha',
        collegeName: 'C1',
        serverEpochMs: 1700000000100,
      },
      pending: {
        playerId: 'pending',
        roomNo: '482913',
        teamName: 'Pending',
        collegeName: 'C4',
        serverEpochMs: { '.sv': 'timestamp' },
      },
    });

    assert.equal(leaderboard.length, 3);
    assert.deepEqual(
      leaderboard.map((e) => ({ playerId: e.playerId, rank: e.rank, deltaMs: e.deltaMs })),
      [
        { playerId: 'p1', rank: 1, deltaMs: 0 },
        { playerId: 'p2', rank: 2, deltaMs: 0 },
        { playerId: 'p3', rank: 3, deltaMs: 400 },
      ]
    );
  });

  it('sorts roster with online players first and oldest joinedAt first', () => {
    const roster = buildRoster({
      a: { playerId: 'a', roomNo: '111111', teamName: 'A', collegeName: 'CA', online: false, joinedAt: 10 },
      b: { playerId: 'b', roomNo: '111111', teamName: 'B', collegeName: 'CB', online: true, joinedAt: 30 },
      c: { playerId: 'c', roomNo: '111111', teamName: 'C', collegeName: 'CC', online: true, joinedAt: 20 },
    });

    assert.deepEqual(
      roster.map((p) => p.playerId),
      ['c', 'b', 'a']
    );
  });

  it('formats Firebase permission and network errors clearly', () => {
    assert.match(
      formatFirebaseError({ code: 'PERMISSION_DENIED', message: 'Permission denied' }),
      /permission denied/i
    );
    assert.match(
      formatFirebaseError({ message: 'Client is offline' }),
      /internet connection/i
    );
  });
});
