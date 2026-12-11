import React, { useState } from 'react';
import {
  Play,
  Lock,
  RotateCcw,
  Users,
  Trophy,
  Copy,
  Check,
  Volume2,
  VolumeX,
  UserX,
  Power,
  LogOut,
  Wifi,
  WifiOff,
  Clock,
  Zap,
  Bell,
  Link2,
} from 'lucide-react';
import { soundEngine } from '../utils/soundEngine.js';

function formatDeltaSeconds(deltaMs) {
  return `+${(Number(deltaMs || 0) / 1000).toFixed(3)}s`;
}

export default function HostDashboard({
  hostState,
  connected,
  onUnlock,
  onLock,
  onResetRound,
  onKickPlayer,
  onEndSession,
  onLogoff,
}) {
  const { roomCode, masterName, buzzerState, roundNumber, roster = [], leaderboard = [] } = hostState;

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [muted, setMuted] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS LAN origins
    }
  };

  const joinBaseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const shareJoinUrl = joinBaseUrl ? `${joinBaseUrl}/?room=${roomCode}` : '';

  const copyJoinLink = async () => {
    if (!shareJoinUrl) return;
    try {
      await navigator.clipboard.writeText(shareJoinUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS LAN origins
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleTestSound = () => {
    soundEngine.unlock();
    soundEngine.playHostFirstBuzz();
  };

  const fastestPlayer = leaderboard[0] || null;
  const onlineCount = roster.filter((p) => p.online).length;

  return (
    <div className="min-h-dvh bg-cyber-grid text-slate-100 px-4 py-4 sm:px-6 sm:py-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Top Header Bar */}
        <header className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/15 border border-fuchsia-400/30 text-fuchsia-300 text-[11px] font-bold uppercase tracking-wider">
                  Game Master
                </span>
                <span className="font-mono-tech text-xs text-slate-400">ROUND #{roundNumber}</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
                {masterName}
              </h1>
            </div>

            {/* Room No Pill */}
            <button
              type="button"
              onClick={copyRoomCode}
              title="Click to copy Room No"
              className="flex items-center gap-2.5 rounded-xl bg-slate-950 border border-cyan-500/40 hover:border-cyan-400 px-3.5 py-2 transition cursor-pointer"
            >
              <div className="text-left">
                <div className="text-[10px] uppercase tracking-widest text-slate-400">
                  Room No
                </div>
                <div className="font-mono-tech text-lg sm:text-xl font-extrabold text-cyan-300 tracking-[0.2em]">
                  {roomCode}
                </div>
              </div>
              {copiedCode ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {shareJoinUrl && (
              <button
                type="button"
                onClick={copyJoinLink}
                title="Copy direct player join link"
                className="hidden sm:flex items-center gap-2.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-cyan-400/50 px-3 py-1.5 text-xs text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Direct Player Join Link
                  </div>
                  <div className="font-mono-tech text-slate-300">{shareJoinUrl}</div>
                </div>
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>
            )}
          </div>

          {/* Right Status + Utility Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                connected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300 animate-pulse'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {connected ? 'Firebase Live' : 'Reconnecting...'}
            </span>

            <button
              type="button"
              onClick={handleTestSound}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-amber-300" />
              Test Sound
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer"
              title={muted ? 'Unmute host alerts' : 'Mute host alerts'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-cyan-300" />
              )}
            </button>

            {!confirmEnd ? (
              <button
                type="button"
                onClick={() => setConfirmEnd(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold transition cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                End Session
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-rose-950/70 border border-rose-500/50 rounded-xl px-2.5 py-1">
                <span className="text-xs text-rose-200 font-medium">Close room?</span>
                <button
                  type="button"
                  onClick={onEndSession}
                  className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEnd(false)}
                  className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onLogoff}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-fuchsia-300" />
              Logoff
            </button>
          </div>
        </header>

        {/* Host Buzzer Control Deck */}
        <section className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-3.5 h-3.5 rounded-full ${
                buzzerState === 'active'
                  ? 'bg-emerald-400 shadow-[0_0_16px_#34d399] animate-pulse'
                  : 'bg-rose-500 shadow-[0_0_12px_#f43f5e]'
              }`}
            />
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                Arena Status
              </div>
              <div className="font-display text-lg font-bold text-white">
                {buzzerState === 'active' ? (
                  <span className="text-emerald-300">BUZZERS UNLOCKED — LIVE</span>
                ) : (
                  <span className="text-rose-300">BUZZERS LOCKED</span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playHostUnlock();
                onUnlock();
              }}
              disabled={buzzerState === 'active'}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm transition cursor-pointer bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 shadow-[0_0_24px_rgba(52,211,153,0.3)] disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none"
            >
              <Play className="w-4 h-4 fill-current" />
              Start / Unlock Buzzer
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playHostLock();
                onLock();
              }}
              disabled={buzzerState === 'locked'}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm transition cursor-pointer bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Lock className="w-4 h-4" />
              Lock / Pause Buzzer
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playHostLock();
                onResetRound();
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm transition cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white"
            >
              <RotateCcw className="w-4 h-4 text-cyan-300" />
              Reset Round
            </button>
          </div>
        </section>

        {/* Main Grid: Leaderboard + Roster */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 8 Cols: Fastest Winner Spotlight + Real-Time Leaderboard */}
          <div className="lg:col-span-8 space-y-5">
            {/* #1 Fastest Player Spotlight */}
            <div
              className={`rounded-2xl border p-5 transition-all ${
                fastestPlayer
                  ? 'bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-cyan-500/15 border-amber-400/60 shadow-[0_0_35px_rgba(251,191,36,0.2)]'
                  : 'bg-slate-900/75 border-slate-800'
              }`}
            >
              {fastestPlayer ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-amber-400 text-slate-950 flex flex-col items-center justify-center shrink-0 shadow-[0_0_20px_rgba(251,191,36,0.5)]">
                      <Trophy className="w-5 h-5" />
                      <span className="font-display text-xs font-black">#1</span>
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-widest text-amber-300">
                        Fastest Buzzer — Gets to Answer
                      </div>
                      <div className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
                        {fastestPlayer.teamName}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-300">
                        <span className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-amber-400/30 text-amber-200 font-medium">
                          {fastestPlayer.collegeName}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-slate-700 text-slate-300 font-mono-tech">
                          Room No: {fastestPlayer.roomNo}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <div className="font-mono-tech text-xl font-extrabold text-amber-300">
                      {formatDeltaSeconds(fastestPlayer.deltaMs)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between py-2 text-slate-400">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-slate-800/80 flex items-center justify-center">
                      <Zap className="w-5 h-5 text-slate-500" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-200">
                        {buzzerState === 'active'
                          ? 'Buzzers are LIVE! Waiting for first press...'
                          : 'Round ready. Click "Start / Unlock Buzzer" to begin.'}
                      </div>
                      <div className="text-xs text-slate-500">
                        Firebase server timestamps rank teams in exact chronological order
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Real-Time Buzzer Leaderboard */}
            <div className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-cyan-400" />
                  <h2 className="font-semibold text-white">Real-Time Buzzer Leaderboard</h2>
                </div>
                <span className="font-mono-tech text-xs text-slate-400">
                  {leaderboard.length} {leaderboard.length === 1 ? 'buzz' : 'buzzes'}
                </span>
              </div>

              {leaderboard.length === 0 ? (
                <div className="px-6 py-12 text-center text-slate-500 text-sm">
                  No buzzes recorded in Round #{roundNumber} yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70">
                  {leaderboard.map((entry) => {
                    const isFirst = entry.rank === 1;
                    return (
                      <div
                        key={entry.playerId}
                        className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition ${
                          isFirst ? 'bg-amber-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl font-display font-black text-sm flex items-center justify-center shrink-0 ${
                              isFirst
                                ? 'bg-amber-400 text-slate-950 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
                                : entry.rank === 2
                                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                                  : entry.rank === 3
                                    ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/40'
                                    : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            #{entry.rank}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-bold truncate ${
                                  isFirst ? 'text-amber-200 text-base' : 'text-white text-sm sm:text-base'
                                }`}
                              >
                                {entry.teamName}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 text-[11px] font-medium">
                                {entry.collegeName}
                              </span>
                              <span className="font-mono-tech text-[11px] text-slate-400">
                                Room {entry.roomNo}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`font-mono-tech text-sm sm:text-base font-bold px-2.5 py-1 rounded-lg ${
                              isFirst
                                ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                                : 'bg-slate-950 text-cyan-300 border border-slate-800'
                            }`}
                          >
                            {formatDeltaSeconds(entry.deltaMs)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Cols: Live Player Roster */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-fuchsia-400" />
                  <h2 className="font-semibold text-white">Live Player Roster</h2>
                </div>
                <span className="font-mono-tech text-xs px-2 py-0.5 rounded-md bg-slate-800 text-emerald-300">
                  {onlineCount}/{roster.length} online
                </span>
              </div>

              {roster.length === 0 ? (
                <div className="px-5 py-12 text-center text-slate-500 text-sm">
                  Share Room No <span className="font-mono-tech text-cyan-300 font-bold">{roomCode}</span> with players to join.
                </div>
              ) : (
                <div className="divide-y divide-slate-800/70 max-h-[540px] overflow-y-auto">
                  {roster.map((p) => (
                    <div
                      key={p.playerId}
                      className="px-4 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-800/35 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            p.online
                              ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                              : 'bg-slate-600'
                          }`}
                          title={p.online ? 'Online' : 'Offline'}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-white truncate">
                              {p.teamName}
                            </span>
                            {!p.online && (
                              <span className="text-[10px] uppercase tracking-wider text-slate-500">
                                (offline)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {p.collegeName} • <span className="font-mono-tech">Room {p.roomNo}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onKickPlayer(p.playerId)}
                        title={`Kick ${p.teamName}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 transition shrink-0 cursor-pointer"
                      >
                        <UserX className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
