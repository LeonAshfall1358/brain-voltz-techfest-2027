import React, { useState } from 'react';
import {
  Zap,
  ShieldCheck,
  Users,
  Hash,
  User,
  KeyRound,
  Building2,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { soundEngine } from '../utils/soundEngine.js';

export default function LandingScreen({
  onJoinPlayer,
  onCreateHostRoom,
  notice,
  onDismissNotice,
  isSubmitting,
  errorMessage,
}) {
  const [role, setRole] = useState('player'); // 'player' | 'host'

  // Player fields (Room No, Team Name, College Name only)
  const [roomNo, setRoomNo] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').replace(/\D/g, '').slice(0, 6);
  });
  const [teamName, setTeamName] = useState('');
  const [collegeName, setCollegeName] = useState('');

  // Game Master fields (Master Name and PIN only)
  const [masterName, setMasterName] = useState('');
  const [pin, setPin] = useState('');

  const handlePlayerSubmit = (e) => {
    e.preventDefault();
    soundEngine.unlock();
    onJoinPlayer({
      roomCode: roomNo.trim(),
      teamName: teamName.trim(),
      collegeName: collegeName.trim(),
    });
  };

  const handleHostSubmit = (e) => {
    e.preventDefault();
    soundEngine.unlock();
    onCreateHostRoom({
      masterName: masterName.trim(),
      pin: pin.trim(),
    });
  };

  return (
    <div className="min-h-dvh bg-cyber-grid flex flex-col items-center justify-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-xl">
        {/* Brand Header */}
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-xs font-semibold tracking-widest uppercase mb-3">
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            Live TechFest Quiz System
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            BRAIN{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-emerald-400 to-fuchsia-400">
              VOLTZ
            </span>{' '}
            2027
          </h1>
          <p className="text-slate-400 text-sm sm:text-base mt-1.5">
            Ultra-low latency synchronized digital buzzer arena
          </p>
        </div>

        {/* Status Notice (Kicked / Ended Session) */}
        {notice && (
          <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-400/40 px-4 py-3 flex items-start justify-between gap-3 text-amber-200 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              className="text-amber-300/80 hover:text-amber-100 text-xs font-semibold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-3 mb-5">
          <button
            type="button"
            onClick={() => setRole('player')}
            className={`group relative rounded-2xl p-4 text-left border transition-all duration-200 cursor-pointer ${
              role === 'player'
                ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_25px_rgba(34,211,238,0.2)]'
                : 'bg-slate-900/75 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <div
                className={`p-2 rounded-xl ${
                  role === 'player' ? 'bg-cyan-400/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Users className="w-5 h-5" />
              </div>
              {role === 'player' && (
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
              )}
            </div>
            <div className="font-semibold text-white text-sm sm:text-base">Join as Player</div>
            <div className="text-xs text-slate-400 mt-0.5">Quick room entry</div>
          </button>

          <button
            type="button"
            onClick={() => setRole('host')}
            className={`group relative rounded-2xl p-4 text-left border transition-all duration-200 cursor-pointer ${
              role === 'host'
                ? 'bg-fuchsia-500/15 border-fuchsia-400 shadow-[0_0_25px_rgba(232,121,249,0.2)]'
                : 'bg-slate-900/75 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <div
                className={`p-2 rounded-xl ${
                  role === 'host'
                    ? 'bg-fuchsia-400/20 text-fuchsia-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <ShieldCheck className="w-5 h-5" />
              </div>
              {role === 'host' && (
                <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-400 shadow-[0_0_10px_#e879f9]" />
              )}
            </div>
            <div className="font-semibold text-white text-sm sm:text-base">Game Master Login</div>
            <div className="text-xs text-slate-400 mt-0.5">Host & control a live quiz</div>
          </button>
        </div>

        {/* Form Card */}
        <div className="rounded-3xl bg-slate-900/85 backdrop-blur-xl border border-slate-800/90 shadow-2xl p-5 sm:p-7">
          {errorMessage && (
            <div className="mb-5 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-rose-200 text-sm flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {role === 'player' ? (
            <form onSubmit={handlePlayerSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="player-room-no"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Room No <span className="text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <Hash className="w-4 h-4 text-cyan-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="player-room-no"
                    name="roomNo"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{4,6}"
                    maxLength={6}
                    required
                    value={roomNo}
                    onChange={(e) => setRoomNo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter Room No"
                    className="w-full rounded-xl bg-slate-950/90 border border-slate-700 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 pl-10 pr-4 py-3 text-white font-mono-tech text-lg tracking-[0.25em] placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-slate-500 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="player-team-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Team Name <span className="text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="player-team-name"
                    name="teamName"
                    type="text"
                    required
                    maxLength={50}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="Enter your team name"
                    className="w-full rounded-xl bg-slate-950/90 border border-slate-700 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 pl-10 pr-4 py-3 text-white placeholder:text-slate-500 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="player-college-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  College Name <span className="text-cyan-400">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="player-college-name"
                    name="collegeName"
                    type="text"
                    required
                    maxLength={80}
                    value={collegeName}
                    onChange={(e) => setCollegeName(e.target.value)}
                    placeholder="Enter your college name"
                    className="w-full rounded-xl bg-slate-950/90 border border-slate-700 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 pl-10 pr-4 py-3 text-white placeholder:text-slate-500 outline-none transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-50 text-slate-950 font-bold py-3.5 px-5 flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(34,211,238,0.35)] transition cursor-pointer"
              >
                <span>{isSubmitting ? 'Connecting to Room...' : 'Enter Buzzer Arena'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleHostSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="host-master-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Master Name <span className="text-fuchsia-400">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-fuchsia-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="host-master-name"
                    name="masterName"
                    type="text"
                    required
                    maxLength={50}
                    value={masterName}
                    onChange={(e) => setMasterName(e.target.value)}
                    placeholder="Enter Game Master name"
                    className="w-full rounded-xl bg-slate-950/90 border border-slate-700 focus:border-fuchsia-400 focus:ring-2 focus:ring-fuchsia-400/20 pl-10 pr-4 py-3 text-white placeholder:text-slate-500 outline-none transition"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="host-pin"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  PIN <span className="text-fuchsia-400">*</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-fuchsia-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="host-pin"
                    name="pin"
                    type="password"
                    inputMode="numeric"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter PIN"
                    autoComplete="off"
                    className="w-full rounded-xl bg-slate-950/90 border border-slate-700 focus:border-fuchsia-400 focus:ring-2 focus:ring-fuchsia-400/20 pl-10 pr-4 py-3 text-white font-mono-tech tracking-widest placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500 outline-none transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-cyan-500 hover:from-fuchsia-400 hover:to-cyan-400 disabled:opacity-50 text-slate-950 font-bold py-3.5 px-5 flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(232,121,249,0.3)] transition cursor-pointer"
              >
                <span>{isSubmitting ? 'Creating Live Room...' : 'Launch Game Master Room'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
