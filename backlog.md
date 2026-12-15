# Project Backlog & Progress Tracker (`quiz-app`)

Last updated: 2026-12-15

---

## Completed (Done)

### Backend Changes (B1–B9)
- [x] **B1 — Player Identity Migration**: Created [`001_players_identity.sql`](file:///d:/ab_software/Emanete/quiz-app/server/src/sql/migrations/001_players_identity.sql) and updated [`schema.sql`](file:///d:/ab_software/Emanete/quiz-app/server/src/sql/schema.sql) with `participant_id`, `contact`, and `UNIQUE (session_id, participant_id)`. Executed migration against MySQL `quizapp` DB and added sample questions 2 & 3 for testing.
- [x] **B2 — Rejoin & Lobby Gate**: Updated [`joinPlayer`](file:///d:/ab_software/Emanete/quiz-app/server/src/services/sessionEngine.js) for trimmed case-insensitive `participantId` rejoin in any phase, lobby-only restriction for new joins, and removal of the unique-name rule.
- [x] **B3 — Public Session Info Route**: Added `GET /api/sessions/:code/info` in [`server/src/index.js`](file:///d:/ab_software/Emanete/quiz-app/server/src/index.js) returning sanitized quiz metadata and 404 on unknown codes.
- [x] **B4 — Flat Scoring**: Updated [`calcPoints`](file:///d:/ab_software/Emanete/quiz-app/server/src/services/scoring.js) to return `q.points` (10) on correct or `0` otherwise, removing speed bonus while preserving `total_time_ms` tie-breaking.
- [x] **B5 — Changeable In-Memory Answers**: Updated `submitAnswer` and `endQuestion` in [`sessionEngine.js`](file:///d:/ab_software/Emanete/quiz-app/server/src/services/sessionEngine.js) to keep latest selections in memory, allow clearing, include `currentAnswer` in snapshots, and bulk-upsert 1 row per player per question on question end.
- [x] **B6 — Result Payload**: Added `you.answer` and `nextAt`, and removed `yourTotal` from player result payloads.
- [x] **B7 — Countdown Phase & Lobby Count**: Added `countdown` phase (`COUNTDOWN_SECONDS`, default 5) on `admin:start`, `session:countdown` event, snapshot support, and `lobby:count` broadcasts.
- [x] **B8 — Auto-Advance Support**: Added `AUTO_ADVANCE_SECONDS` (default 0) timer in `endQuestion` with cancellation on manual `admin:next`.
- [x] **B9 — Env & Test Scripts**: Created [`server/.env.example`](file:///d:/ab_software/Emanete/quiz-app/server/.env.example), updated `server/.env`, [`test-flow.js`](file:///d:/ab_software/Emanete/quiz-app/server/test-flow.js), and [`test-admin.js`](file:///d:/ab_software/Emanete/quiz-app/server/test-admin.js).

### Client UI & Full-Screen Rebuild
- [x] **Theme & Layout Foundation**: Configured Urbanist font, Tailwind v4 `@theme` design tokens, `.wavy-underline`, `100dvh`, [`Navbar.jsx`](file:///d:/ab_software/Emanete/quiz-app/client/src/components/Navbar.jsx), [`PolyDecoration.jsx`](file:///d:/ab_software/Emanete/quiz-app/client/src/components/PolyDecoration.jsx), and placeholder routes (`/`, `/about`, `/contact`, `/login`).
- [x] **Hooks**: Implemented [`useFullscreen.js`](file:///d:/ab_software/Emanete/quiz-app/client/src/hooks/useFullscreen.js) (Fullscreen + Wake Lock), [`useCountdown.js`](file:///d:/ab_software/Emanete/quiz-app/client/src/hooks/useCountdown.js) (clock-skew corrected timer), and updated [`useSession.js`](file:///d:/ab_software/Emanete/quiz-app/client/src/hooks/useSession.js).
- [x] **All 6 Player Screens**:
  - [x] Join Details ([`Join.jsx`](file:///d:/ab_software/Emanete/quiz-app/client/src/pages/Join.jsx))
  - [x] Instructions ([`Instructions.jsx`](file:///d:/ab_software/Emanete/quiz-app/client/src/pages/Instructions.jsx))
  - [x] Lobby & Countdown ([`Play.jsx`](file:///d:/ab_software/Emanete/quiz-app/client/src/pages/Play.jsx))
  - [x] Question Screen (full screen, nav hidden, progress segments, 3s warning ring, optimistic selection)
  - [x] Answer / Result Screen (full screen, nav hidden, 3 banner variants, animated vertical bar chart)
  - [x] Exit Screen (nav restored, fullscreen/wake lock released, no scores shown)

### Verification Completed
- [x] Production client build (`npm run build` in `/client`) passed cleanly.
- [x] End-to-end automated browser + MySQL verification (`test-e2e.js`) passed across 2 concurrent players (1280px desktop & 390px private mobile), covering:
  - Invalid quiz code (`404` friendly error screen)
  - Join -> Instructions -> Lobby -> Countdown -> Questions 1–3 -> Exit flow
  - Changing an answer before timer end (`Venus` -> `Mars`)
  - Mid-question page reload & rejoin with same participant ID
  - Leaving a question blank (`answered = 0`, `response_ms = 10000`)
  - Multi-select question scoring (full match vs partial match)
  - MySQL `answers` and `leaderboard` row verification

---

## Future Backlog / Out of Scope Items

### Planned Features (Out of Scope for Current Milestone)
- [ ] **Host / Admin Web UI**: Dedicated host dashboard with QR code display (`qrcode.react`), live player count, Start / Next / End Question controls.
- [ ] **Leaderboard Page**: Public/delayed leaderboard view gated by `sessions.leaderboard_published`.
- [ ] **Quiz Creation Form**: Admin UI to author quizzes, questions, options, and time limits.
- [ ] **Authentication**: Real host login flow replacing `/login` placeholder.

### Housekeeping & Extended Testing
- [ ] **Text Question UI E2E Case**: Add a `'text'` type question to the sample quiz or test suite to exercise the debounced text input and 3-bar (`Correct` / `Wrong` / `No answer`) result chart in browser E2E.
- [ ] **Auto-Advance E2E Case**: Test `AUTO_ADVANCE_SECONDS > 0` in `test-e2e.js` to verify the countdown progress bar on the Result screen.
- [ ] **Repo Cleanup**: Remove temporary `client/screenshot-*.png` verification artifacts before committing to git (or add `client/screenshot-*.png` to `.gitignore`).
