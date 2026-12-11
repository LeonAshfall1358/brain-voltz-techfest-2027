import React, { useEffect, useRef, useState } from 'react';
import LandingScreen from './components/LandingScreen.jsx';
import PlayerBuzzerView from './components/PlayerBuzzerView.jsx';
import HostDashboard from './components/HostDashboard.jsx';
import {
  attachHostRoom,
  buzzInRoom,
  createHostRoom,
  endHostSession,
  joinPlayerRoom,
  kickPlayer,
  leavePlayerRoom,
  lockBuzzer,
  resetRound,
  subscribeConnectionState,
  subscribeHostRoom,
  subscribePlayerRoom,
  unlockBuzzer,
} from './utils/buzzerDb.js';
import { soundEngine } from './utils/soundEngine.js';

const STORAGE_KEY = 'brain_voltz_session_v2';

function readStoredSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredSession(data) {
  try {
    if (!data) {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export default function App() {
  const [connected, setConnected] = useState(false);

  const [view, setView] = useState('landing'); // 'landing' | 'player' | 'host'
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');

  const [playerState, setPlayerState] = useState(null);
  const [hostState, setHostState] = useState(null);

  const hostCredsRef = useRef(null); // { roomCode, hostToken }
  const playerCredsRef = useRef(null); // { roomCode, playerId, teamName, collegeName }
  const hostRoundSoundRef = useRef({ roundNumber: null, count: 0 });
  const playerStateRef = useRef(null);

  useEffect(() => {
    playerStateRef.current = playerState;
  }, [playerState]);

  // Monitor RTDB connection status and reattach any saved session on mount
  useEffect(() => {
    let cancelled = false;
    const unsubConn = subscribeConnectionState(setConnected);

    const reattach = async () => {
      const saved = readStoredSession();
      if (!saved || cancelled) return;

      if (saved.role === 'host' && saved.roomCode && saved.hostToken) {
        const res = await attachHostRoom({
          roomCode: saved.roomCode,
          hostToken: saved.hostToken,
        });
        if (cancelled) return;
        if (res?.ok) {
          hostCredsRef.current = { roomCode: saved.roomCode, hostToken: saved.hostToken };
          hostRoundSoundRef.current = {
            roundNumber: res.snapshot.roundNumber,
            count: res.snapshot.leaderboard.length,
          };
          setHostState(res.snapshot);
          setView('host');
        } else {
          writeStoredSession(null);
        }
      } else if (saved.role === 'player' && saved.roomCode && saved.teamName) {
        const res = await joinPlayerRoom(saved);
        if (cancelled) return;
        if (res?.ok) {
          playerCredsRef.current = {
            ...saved,
            playerId: res.snapshot.player.playerId,
          };
          setPlayerState(res.snapshot);
          setView('player');
        } else {
          writeStoredSession(null);
        }
      }
    };

    reattach();

    return () => {
      cancelled = true;
      unsubConn();
    };
  }, []);

  // Subscribe to live host updates when in host view
  useEffect(() => {
    if (view !== 'host' || !hostState?.roomCode) return undefined;

    return subscribeHostRoom({
      roomCode: hostState.roomCode,
      initialRoundNumber: hostState.roundNumber,
      onMetaChange: (meta) => {
        if (hostRoundSoundRef.current.roundNumber !== meta.roundNumber) {
          hostRoundSoundRef.current = { roundNumber: meta.roundNumber, count: 0 };
        }
        setHostState((prev) =>
          prev
            ? {
                ...prev,
                masterName: meta.masterName,
                buzzerState: meta.buzzerState,
                roundNumber: meta.roundNumber,
                roundOpenedAtMs: meta.roundOpenedAtMs,
              }
            : prev
        );
      },
      onRosterChange: (roster) => {
        setHostState((prev) => (prev ? { ...prev, roster } : prev));
      },
      onLeaderboardChange: (leaderboard, roundNum) => {
        setHostState((prev) => {
          if (!prev || prev.roundNumber !== roundNum) return prev;
          return { ...prev, leaderboard };
        });

        const tracker = hostRoundSoundRef.current;
        if (tracker.roundNumber !== roundNum) {
          hostRoundSoundRef.current = { roundNumber: roundNum, count: leaderboard.length };
          return;
        }

        if (leaderboard.length > tracker.count) {
          if (tracker.count === 0) {
            soundEngine.playHostFirstBuzz();
          } else {
            soundEngine.playHostSubsequentBuzz();
          }
        }
        tracker.count = leaderboard.length;
      },
      onRoomEnded: (reason) => {
        writeStoredSession(null);
        hostCredsRef.current = null;
        setHostState(null);
        setView('landing');
        setNotice(reason);
      },
      onError: (msg) => {
        setNotice(msg);
      },
    });
  }, [view, hostState?.roomCode]);

  // Subscribe to live player updates & presence when in player view
  useEffect(() => {
    const activePlayerId = playerState?.player?.playerId;
    if (view !== 'player' || !playerState?.roomCode || !activePlayerId) return undefined;

    return subscribePlayerRoom({
      roomCode: playerState.roomCode,
      playerId: activePlayerId,
      initialRoundNumber: playerState.roundNumber,
      onMetaChange: (meta) => {
        setPlayerState((prev) => {
          if (!prev) return prev;
          const roundChanged = prev.roundNumber !== meta.roundNumber;
          return {
            ...prev,
            masterName: meta.masterName,
            buzzerState: meta.buzzerState,
            roundNumber: meta.roundNumber,
            myBuzz: roundChanged ? null : prev.myBuzz,
          };
        });
      },
      onMyBuzzChange: (myBuzz, roundNum) => {
        setPlayerState((prev) => {
          if (!prev || prev.roundNumber !== roundNum) return prev;
          return { ...prev, myBuzz };
        });
      },
      onKicked: (reason) => {
        writeStoredSession(null);
        playerCredsRef.current = null;
        setPlayerState(null);
        setView('landing');
        setNotice(reason);
      },
      onRoomEnded: (reason) => {
        writeStoredSession(null);
        playerCredsRef.current = null;
        setPlayerState(null);
        setView('landing');
        setNotice(reason);
      },
      onError: (msg) => {
        setNotice(msg);
      },
    });
  }, [view, playerState?.roomCode, playerState?.player?.playerId]);

  const handleJoinPlayer = async ({ roomCode, teamName, collegeName }) => {
    setErrorMessage('');
    setNotice('');
    setIsSubmitting(true);

    const res = await joinPlayerRoom({ roomCode, teamName, collegeName });
    setIsSubmitting(false);

    if (!res?.ok) {
      setErrorMessage(res?.error || 'Could not join room.');
      return;
    }

    const saved = {
      role: 'player',
      roomCode: res.snapshot.roomCode,
      playerId: res.snapshot.player.playerId,
      teamName: res.snapshot.player.teamName,
      collegeName: res.snapshot.player.collegeName,
    };
    playerCredsRef.current = saved;
    writeStoredSession(saved);
    setPlayerState(res.snapshot);
    setView('player');
  };

  const handleCreateHostRoom = async ({ masterName, pin }) => {
    setErrorMessage('');
    setNotice('');
    setIsSubmitting(true);

    const res = await createHostRoom({ masterName, pin });
    setIsSubmitting(false);

    if (!res?.ok) {
      setErrorMessage(res?.error || 'Host authentication failed.');
      return;
    }

    const saved = {
      role: 'host',
      roomCode: res.roomCode,
      hostToken: res.hostToken,
    };
    hostCredsRef.current = { roomCode: res.roomCode, hostToken: res.hostToken };
    hostRoundSoundRef.current = {
      roundNumber: res.snapshot.roundNumber,
      count: 0,
    };
    writeStoredSession(saved);
    setHostState(res.snapshot);
    setView('host');
  };

  const handlePlayerBuzz = async () => {
    const current = playerStateRef.current;
    if (!current || current.buzzerState !== 'active' || !current.player) {
      return false;
    }

    const targetRound = current.roundNumber;
    const res = await buzzInRoom({
      roomCode: current.roomCode,
      roundNumber: targetRound,
      player: current.player,
    });

    if (res?.ok && res.buzz) {
      if (!res.duplicate) {
        soundEngine.playPlayerBuzz(res.buzz.rank);
      }
      setPlayerState((prev) => {
        if (!prev || prev.roundNumber !== targetRound) return prev;
        return { ...prev, myBuzz: res.buzz };
      });
      return true;
    }

    return false;
  };

  const handlePlayerLeave = async () => {
    const creds = playerCredsRef.current;
    writeStoredSession(null);
    playerCredsRef.current = null;
    setPlayerState(null);
    setView('landing');
    if (creds) {
      await leavePlayerRoom({ roomCode: creds.roomCode, playerId: creds.playerId });
    }
  };

  const handleHostUnlock = () => {
    if (!hostCredsRef.current) return;
    unlockBuzzer(hostCredsRef.current);
  };

  const handleHostLock = () => {
    if (!hostCredsRef.current) return;
    lockBuzzer(hostCredsRef.current);
  };

  const handleHostResetRound = () => {
    if (!hostCredsRef.current) return;
    resetRound(hostCredsRef.current);
  };

  const handleKickPlayer = (playerId) => {
    if (!hostCredsRef.current) return;
    kickPlayer({ ...hostCredsRef.current, playerId });
  };

  const handleEndSession = async () => {
    const creds = hostCredsRef.current;
    writeStoredSession(null);
    hostCredsRef.current = null;
    setHostState(null);
    setView('landing');
    if (creds) {
      await endHostSession(creds);
    }
  };

  const handleHostLogoff = () => {
    writeStoredSession(null);
    hostCredsRef.current = null;
    setHostState(null);
    setErrorMessage('');
    setNotice('You have logged off from the Game Master dashboard.');
    setView('landing');
  };

  if (view === 'player' && playerState) {
    return (
      <PlayerBuzzerView
        playerState={playerState}
        connected={connected}
        onBuzz={handlePlayerBuzz}
        onLeave={handlePlayerLeave}
      />
    );
  }

  if (view === 'host' && hostState) {
    return (
      <HostDashboard
        hostState={hostState}
        connected={connected}
        onUnlock={handleHostUnlock}
        onLock={handleHostLock}
        onResetRound={handleHostResetRound}
        onKickPlayer={handleKickPlayer}
        onEndSession={handleEndSession}
        onLogoff={handleHostLogoff}
      />
    );
  }

  return (
    <LandingScreen
      onJoinPlayer={handleJoinPlayer}
      onCreateHostRoom={handleCreateHostRoom}
      notice={notice}
      onDismissNotice={() => setNotice('')}
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
    />
  );
}
