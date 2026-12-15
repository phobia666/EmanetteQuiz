# Agents & Developer Guide (`quiz-app`)

This document is the working reference for AI agents and developers operating in `quiz-app`, a live, synchronized multiplayer quiz application.

## Tech Stack
- **Client (`/client`)**: React 19, Vite 7, React Router v7, Tailwind CSS v4 (`@tailwindcss/vite`), `socket.io-client`
- **Server (`/server`)**: Node.js (ES Modules), Express 5, Socket.io 4, `mysql2/promise`, `dotenv`, `cors`
- **Database**: MySQL (`quizapp` database)
- **OS / Shell**: Windows (PowerShell 5.1 — use `;` instead of `&&` when chaining commands)

## Repository Structure
```text
quiz-app/
├── client/
│   ├── index.html                    # Loads Google Fonts (Urbanist) & sets 100dvh body
│   ├── vite.config.js                # Vite + React + Tailwind v4 plugin config
│   ├── package.json
│   └── src/
│       ├── App.jsx                   # Routes: /, /about, /contact, /login, /join/:code, /instructions/:code, /play/:code
│       ├── index.css                 # Tailwind v4 @theme design tokens, .wavy-underline, softPulse animation
│       ├── socket.js                 # Singleton Socket.io client (VITE_SERVER_URL || http://localhost:4000)
│       ├── components/
│       │   ├── Navbar.jsx            # Top nav (LiveQuiz logo, links, mobile menu)
│       │   └── PolyDecoration.jsx    # Bottom-right low-poly SVG cluster (pointer-events-none)
│       ├── hooks/
│       │   ├── useSession.js         # Socket lifecycle, rejoin by participantId/playerId, optimistic answer
│       │   ├── useCountdown.js       # requestAnimationFrame timer corrected for serverNow clock skew
│       │   └── useFullscreen.js      # Fullscreen API (with webkit fallback) + Screen Wake Lock API
│       └── pages/
│           ├── Join.jsx              # /join/:code — fetches session info, validates form, saves to sessionStorage
│           ├── Instructions.jsx      # /instructions/:code — rules, stats, user-gesture fullscreen + player:join
│           ├── Play.jsx              # /play/:code — Lobby, Countdown, Question, Result (chart), Exit screens
│           └── Placeholders.jsx      # /, /about, /contact, /login placeholder pages
├── server/
│   ├── .env                          # Local environment config (not committed)
│   ├── .env.example                  # Template for required env vars
│   ├── package.json
│   ├── test-admin.js                 # CLI host controller (admin:join, admin:start, admin:next)
│   ├── test-flow.js                  # Automated socket flow smoke test
│   └── src/
│       ├── index.js                  # Express app, CORS, /api/health, /api/admin, /api/sessions/:code/info
│       ├── db.js                     # MySQL connection pool
│       ├── routes/
│       │   └── admin.js              # POST /api/admin/sessions (x-admin-key protected)
│       ├── services/
│       │   ├── sessionEngine.js      # In-memory live session state machine & MySQL persistence
│       │   └── scoring.js            # Answer correctness & flat scoring (calcPoints)
│       ├── sockets/
│       │   └── handlers.js           # Socket.io event registration & ack error wrapper
│       └── sql/
│           ├── schema.sql            # Full DB schema for fresh installs
│           └── migrations/
│               └── 001_players_identity.sql  # Adds participant_id, contact, unique key, 10pt questions
├── docs/
│   └── Live Quiz App UI.pdf          # Reference UI design (5 screens)
└── test-e2e.js                       # Puppeteer + Socket.io + MySQL end-to-end verification script
```

## Non-Negotiable Architectural Invariants
1. **Server owns the clock**: All timed transitions (`countdown` -> `question` -> `result` -> `finished`) are driven by server `setTimeout` timers. Clients receive `endsAt` / `startsAt` / `nextAt` plus `serverNow` and compute `offset = serverNow - Date.now()` to correct for clock skew.
2. **No early answer leaks**: `publicQuestion(s)` strips `correct_answer` before emitting `question:show` or returning `snapshot()`. Correct answers are only revealed in `question:result`.
3. **Server-only scoring**: Client never computes scores or totals. `isCorrect()` and `calcPoints()` run only on the server inside `endQuestion()`.
4. **In-memory live state, bulk DB persistence**: Live selections (`currentAnswers`) are held in memory during a question (supporting rapid answer changes with zero DB writes per tap) and bulk-written to MySQL `answers` once in `endQuestion()`. Final rankings are written to `leaderboard` in `finish()`.
5. **Resilient Reconnects**: Players can rejoin in any phase using their trimmed, case-insensitive `participantId` (or stored UUID `playerId`). `snapshot(code, playerId)` restores the exact phase, timer, and `currentAnswer`.

## Environment Variables
### `server/.env` (see `server/.env.example`)
- `PORT` (default `4000`)
- `CLIENT_ORIGIN` (default `http://localhost:5173`)
- `ADMIN_KEY` (e.g. `change-me`)
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (`quizapp`)
- `COUNTDOWN_SECONDS` (default `5`)
- `AUTO_ADVANCE_SECONDS` (default `0`; `0` = host manually triggers `admin:next`)

### `client/.env`
- `VITE_SERVER_URL` (default `http://localhost:4000`)

## Common Commands (PowerShell)
- **Start backend**: `cd server; npm run dev`
- **Start frontend**: `cd client; npm run dev`
- **Build frontend**: `cd client; npm run build`
- **Create a session**:
  ```powershell
  Invoke-RestMethod -Uri "http://localhost:4000/api/admin/sessions" -Method POST -Headers @{"Content-Type"="application/json"; "x-admin-key"="change-me"} -Body '{"quizId":1}'
  ```
- **Run CLI host controller**: `cd server; node test-admin.js <CODE>`
- **Run E2E browser + DB verification**: `node test-e2e.js` (requires both dev servers running and Chrome installed at `C:\Program Files\Google\Chrome\Application\chrome.exe`)
