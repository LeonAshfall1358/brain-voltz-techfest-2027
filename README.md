# Brain Voltz 2027 — Live TechFest Buzzer System

A real-time, serverless quiz buzzer web application built with **React**, **Tailwind CSS**, and **Firebase Realtime Database**, featuring atomic Firebase `serverTimestamp()` ranking and synthesized Web Audio sound effects.

---

## Features

- **Serverless Real-Time Sync**: Powered by **Firebase Realtime Database** (`rooms/{roomCode}`) with `.info/connected` connection tracking and `onDisconnect()` player presence.
- **Dual Login Flows**:
  - **Join as Player**: Instant entry with **Room No**, **Team Name**, and **College Name** (no password required).
  - **Game Master Login**: **Master Name** and **PIN** authentication; creates a live session with a unique 6-digit Room No for players to join.
- **Mobile-First Player Buzzer**:
  - Zero-scroll, touch-optimized single-screen layout (`h-dvh`, `touch-action: manipulation`) displaying **Team Name**, **College Name**, **Room No**, and a massive central **BUZZ** button.
  - Three clear visual states: **Locked** (Red / `"Wait for Host..."`), **Active** (Glowing Cyan-Emerald / `"PRESS NOW!"`), and **Buzzed** (Gold for `#1`, Blue for `#2+` with `"You buzzed #1!"` / rank & delta).
  - Client + atomic transaction double-tap prevention per round.
- **Game Master Dashboard**:
  - **Logoff Button**: Logs the host out cleanly and returns to the login/entry screen.
  - **#1 Fastest Player Spotlight** highlighting who gets to answer immediately.
  - **Real-Time Buzzer Leaderboard** ranked strictly by Firebase `serverTimestamp()` showing Rank (`#1`, `#2`, `#3...`), Team Name, College Name, Room No, Exact Timestamp, and Relative Time Difference (`+0.000s`, `+0.142s`, `+0.389s`).
  - **Live Player Roster** displaying Room No, Team Name, College Name, online status, and one-click Kick.
  - **Host Controls**: Start / Unlock Buzzer, Lock / Pause Buzzer, Reset Round, Kick Player, and End Session.
  - **Synthesized Web Audio Alerts**: Distinct `#1` fastest-buzz chime for the Host and rank-aware feedback for players.

---

## Setup & Running Locally

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Host PIN (Optional)
Copy `.env.example` to `.env` if you want to customize `VITE_HOST_PIN` (defaults to `1358`):
```bash
cp .env.example .env
```

### 3. Ensure Firebase Realtime Database Rules Allow Room Access
In Firebase Console → **Realtime Database** → **Rules**, ensure `rooms` allows read/write access during your event (for example, in test/event mode):
```json
{
  "rules": {
    "rooms": {
      ".read": true,
      ".write": true
    }
  }
}
```

### 4. Run in Development Mode
Starts the Vite React dev server (`:5173`):
```bash
npm run dev
```

### 5. Build & Preview Production Bundle
```bash
npm run build
npm run preview
```

### 6. Run Unit Tests
```bash
npm test
```
