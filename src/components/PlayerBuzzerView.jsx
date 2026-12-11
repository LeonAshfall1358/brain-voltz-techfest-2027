import React, { useEffect, useRef, useState } from 'react';
import { Lock, Zap, Trophy, Volume2, VolumeX, LogOut, Wifi, WifiOff } from 'lucide-react';
import { soundEngine } from '../utils/soundEngine.js';

export default function PlayerBuzzerView({
  playerState,
  connected,
  onBuzz,
  onLeave,
}) {
  const { roomCode, buzzerState, roundNumber, player, myBuzz } = playerState;
  const [muted, setMuted] = useState(false);
  const [pressing, setPressing] = useState(false);

  // Strict ref guard to prevent double-taps within the same round before state settles
  const buzzedRoundRef = useRef(null);

  useEffect(() => {
    if (!myBuzz) {
      buzzedRoundRef.current = null;
      setPressing(false);
    } else {
      buzzedRoundRef.current = roundNumber;
    }
  }, [myBuzz, roundNumber]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const triggerBuzz = async () => {
    if (buzzerState !== 'active') return;
    if (myBuzz) return;
    if (buzzedRoundRef.current === roundNumber) return;

    buzzedRoundRef.current = roundNumber;
    setPressing(true);
    soundEngine.unlock();
    soundEngine.playTapFeedback();
    const ok = await onBuzz();
    if (!ok) {
      buzzedRoundRef.current = null;
      setPressing(false);
    }
  };

  // Allow Space or Enter on desktop keyboards
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        if (buzzerState === 'active' && !myBuzz) {
          e.preventDefault();
          triggerBuzz();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Determine visual state: 'buzzed' | 'active' | 'locked'
  const visualState = myBuzz ? 'buzzed' : buzzerState === 'active' ? 'active' : 'locked';
  const isFirst = myBuzz?.rank === 1;

  return (
    <div className="h-dvh w-full overflow-hidden bg-cyber-grid flex flex-col justify-between px-4 py-4 sm:px-6 sm:py-6 select-none">
      {/* Top Minimal HUD: Team Name, College Name, Room No */}
      <header className="w-full max-w-2xl mx-auto flex items-center justify-between gap-2 bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-2xl px-3.5 py-2.5 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-white text-sm sm:text-base truncate">
              {player?.teamName}
            </span>
            <span className="font-mono-tech px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-semibold">
              ROOM {roomCode}
            </span>
          </div>
          <div className="text-xs text-slate-400 truncate mt-0.5">
            {player?.collegeName}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span
            title={connected ? 'Connected' : 'Reconnecting...'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
              connected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300 animate-pulse'
            }`}
          >
            {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{connected ? 'LIVE' : 'SYNC...'}</span>
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
          </button>

          <button
            type="button"
            onClick={onLeave}
            aria-label="Leave room"
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Center Massive Responsive Buzzer */}
      <main className="flex-1 flex flex-col items-center justify-center relative my-2">
        {/* Status Pill Above Buzzer */}
        <div className="mb-5 sm:mb-7">
          {visualState === 'locked' && (
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs sm:text-sm font-bold tracking-wider uppercase">
              <Lock className="w-3.5 h-3.5" />
              Wait for Host...
            </span>
          )}
          {visualState === 'active' && (
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 text-xs sm:text-sm font-bold tracking-wider uppercase animate-pulse">
              <Zap className="w-4 h-4 text-cyan-300" />
              PRESS NOW!
            </span>
          )}
          {visualState === 'buzzed' && (
            <span
              className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs sm:text-sm font-bold tracking-wider uppercase ${
                isFirst
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  : 'bg-blue-500/20 border-blue-400/60 text-blue-200'
              }`}
            >
              <Trophy className="w-4 h-4" />
              {isFirst ? 'You buzzed #1!' : `You buzzed #${myBuzz.rank}`}
            </span>
          )}
        </div>

        {/* Massive Touch Buzzer Button */}
        <div className="relative flex items-center justify-center">
          {visualState === 'active' && (
            <div className="absolute inset-0 rounded-full border-4 border-cyan-400/60 animate-pulse-ring pointer-events-none" />
          )}

          <button
            type="button"
            disabled={visualState !== 'active' || pressing}
            onPointerDown={(e) => {
              e.preventDefault();
              triggerBuzz();
            }}
            className={`touch-buzzer relative flex flex-col items-center justify-center rounded-full transition-all duration-150 focus:outline-none w-[min(74vw,320px)] h-[min(74vw,320px)] sm:w-[350px] sm:h-[350px] ${
              visualState === 'locked'
                ? 'bg-gradient-to-b from-rose-950/90 to-slate-950 border-4 border-rose-600/50 text-rose-300/80 shadow-[0_0_40px_rgba(225,29,72,0.18)] cursor-not-allowed'
                : visualState === 'active'
                  ? 'bg-gradient-to-b from-emerald-400 via-cyan-400 to-teal-500 border-4 border-cyan-200 text-slate-950 shadow-[0_0_70px_rgba(34,211,238,0.55),inset_0_-10px_25px_rgba(0,0,0,0.28)] active:scale-95 cursor-pointer'
                  : isFirst
                    ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 border-4 border-amber-100 text-slate-950 shadow-[0_0_70px_rgba(251,191,36,0.5)] cursor-default'
                    : 'bg-gradient-to-b from-blue-500 via-indigo-600 to-slate-900 border-4 border-blue-300/80 text-white shadow-[0_0_55px_rgba(59,130,246,0.4)] cursor-default'
            }`}
          >
            {visualState === 'locked' && (
              <>
                <Lock className="w-12 h-12 sm:w-14 sm:h-14 mb-3 text-rose-400/90" />
                <span className="font-display text-2xl sm:text-3xl font-extrabold tracking-wider">
                  LOCKED
                </span>
                <span className="text-xs sm:text-sm text-rose-300/75 mt-1.5 font-medium">
                  Wait for Host...
                </span>
              </>
            )}

            {visualState === 'active' && (
              <>
                <Zap className="w-14 h-14 sm:w-16 sm:h-16 mb-2 text-slate-950 fill-slate-950/20" />
                <span className="font-display text-4xl sm:text-5xl font-black tracking-wider">
                  BUZZ
                </span>
                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-widest mt-1.5 text-slate-900/90">
                  {pressing ? 'Registering...' : 'PRESS NOW!'}
                </span>
              </>
            )}

            {visualState === 'buzzed' && (
              <>
                <span className="text-xs sm:text-sm font-bold uppercase tracking-widest opacity-85">
                  You Buzzed
                </span>
                <span className="font-display text-5xl sm:text-6xl font-black my-1 tracking-tight">
                  #{myBuzz.rank}{isFirst ? '!' : ''}
                </span>
                <span
                  className={`font-mono-tech text-sm sm:text-base font-bold px-3 py-1 rounded-full mt-1 ${
                    isFirst ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-950/40 text-blue-100'
                  }`}
                >
                  +{(myBuzz.deltaMs / 1000).toFixed(3)}s
                </span>
              </>
            )}
          </button>
        </div>
      </main>

      {/* Bottom Round Indicator */}
      <footer className="w-full max-w-2xl mx-auto flex items-center justify-between text-xs text-slate-400 px-2 pb-1">
        <span className="font-mono-tech font-semibold text-slate-300">
          ROUND #{roundNumber}
        </span>
        <span className="truncate ml-3">
          {visualState === 'active'
            ? 'Tap button or press Spacebar'
            : visualState === 'buzzed'
              ? `You buzzed #${myBuzz.rank}${isFirst ? '!' : ''} Wait for next round.`
              : 'Buzzer locked by Game Master'}
        </span>
      </footer>
    </div>
  );
}
