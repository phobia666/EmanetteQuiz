# Technical & UI Specifications (`quiz-app`)

This document captures the implemented backend contracts, database schema, state machine, and player-facing UI specifications.

---

## 1. Database Schema & Migrations

### Tables (`server/src/sql/schema.sql`)
- **`quizzes`**: `id`, `title`, `instructions`, `time_per_question` (default 10), `created_at`
- **`questions`**: `id`, `quiz_id`, `text`, `type` (`'single' | 'multiple' | 'truefalse' | 'text'`), `points` (default 10), `time_limit` (nullable), `position`, `correct_answer` (JSON)
- **`options`**: `id`, `question_id`, `label`, `position`
- **`sessions`**: `id`, `quiz_id`, `code` (unique), `status` (`'lobby' | 'live' | 'finished'`), `leaderboard_published`, `started_at`, `ended_at`
- **`players`**: `id` (CHAR(36) UUID PK), `session_id`, `name` (VARCHAR 60), `participant_id` (VARCHAR 60), `contact` (VARCHAR 120), `joined_at`, `UNIQUE KEY uniq_session_participant (session_id, participant_id)`
- **`answers`**: `id`, `player_id`, `question_id`, `answer` (JSON NULL), `answered` (TINYINT(1)), `is_correct` (TINYINT(1)), `points` (INT), `response_ms` (INT), `UNIQUE KEY uniq_player_question (player_id, question_id)`
- **`leaderboard`**: `session_id`, `player_id`, `total_points`, `total_time_ms`, `rank`

### Applied Migration (`001_players_identity.sql`)
- Cleared dev rows in `answers`, `leaderboard`, `players`.
- Added `participant_id`, `contact`, and `uniq_session_participant (session_id, participant_id)` to `players`.
- Updated `questions.points` to `10` for the sample quiz.

---

## 2. Backend API & Socket Contracts

### REST Endpoints (`server/src/index.js`, `server/src/routes/admin.js`)
- `GET /api/health`: Checks server and MySQL connectivity (`{ server: 'up', db: true }`).
- `GET /api/sessions/:code/info` *(public, no admin key)*:
  - Returns `200`: `{ code, status, title, totalQuestions, timePerQuestion, marksPerCorrect, autoAdvanceSeconds }` (`marksPerCorrect` is `null` if questions have differing point values).
  - Returns `404`: `{ error: 'Session not found' }` for unknown codes. Never exposes questions or answers.
- `POST /api/admin/sessions` *(header `x-admin-key`)*:
  - Body `{ quizId }` -> creates session in MySQL and in-memory `sessions` Map, returns `{ sessionId, code }`.

### Socket.io Events (`server/src/sockets/handlers.js`, `server/src/services/sessionEngine.js`)
- **`player:join`**: `{ code, name, participantId, contact, playerId? }`
  - Trimmed, case-insensitive `participantId` match in the session triggers a **rejoin** in any phase (`lobby`, `countdown`, `question`, `result`, `finished`).
  - Fallback rejoin by `playerId` if present in `s.players`.
  - New players are only allowed in `lobby` phase (`countdown` or later throws `'Quiz already started'`).
  - Broadcasts `lobby:count { count }` to room `s:${code}` and `lobby:update` to `a:${code}`.
  - Ack returns `{ ok: true, playerId, state: snapshot(code, playerId) }`.
- **`admin:join`**: `{ code, adminKey }` -> joins `s:${code}` and `a:${code}` rooms.
- **`admin:start`**: Transitions `lobby` -> `countdown` for `COUNTDOWN_SECONDS` (default 5s), emits `session:countdown { startsAt, serverNow }`, then automatically triggers Question 1 (`showQuestion(s, 0)`).
- **`player:answer`**: `{ answer }`
  - Valid only during `question` phase before `endsAt`.
  - Empty array `[]` or empty/whitespace string clears the player's selection.
  - Stores `{ answer, changedAt: Date.now() }` in memory (`s.currentAnswers`). No DB write per tap.
  - Emits `answers:count { answered, total }` (non-empty count) to admins.
- **`question:show`**: `{ id, index, total, text, type, points, options, endsAt, serverNow }`.
- **`endQuestion(s)`**:
  - Runs when question timer expires (or `admin:endQuestion`).
  - Flat scoring via `calcPoints(q, correct)`: returns `q.points` if correct, else `0`. Ties broken by `total_time_ms`.
  - Blank answers record `answered = 0`, `is_correct = 0`, `points = 0`, `response_ms = limitMs`.
  - Answered entries record `response_ms = changedAt - s.startedAt` (clamped `[0, limitMs]`).
  - Bulk upserts all player rows into `answers` (`ON DUPLICATE KEY UPDATE`).
  - Emits `question:result` per player (`{ ...lastResult, you: { answered, correct, points, responseMs, answer }, nextAt }`) — **never includes `yourTotal`**.
  - If `AUTO_ADVANCE_SECONDS > 0`, schedules `next(s.code)` after `autoAdvanceSeconds`.
- **`admin:next`**: Cancels any `autoTimer`, advances to next question or calls `finish(s)`.
- **`session:finished`**: Writes `leaderboard` ranks sorted by `total_points DESC, total_time_ms ASC`, updates `sessions.status = 'finished'`, emits `session:finished {}`.

---

## 3. Design System & Tokens (`client/src/index.css`)
- **Font**: `Urbanist` (Google Fonts), light weight (`300`) for large headings with one bold (`700`) wavy-underlined word (`.wavy-underline` in `#26BA9A`).
- **Colors**:
  - Primary: `#0B7C68` (dark hover `#096655`)
  - Mint accent: `#26BA9A`
  - Big numbers: `#0F9579`
  - Heading text: `#0E201A`, Body text: `#3F534D`, Subtle borders: `#7B968F`
  - Selected option: bg `#E2F3ED`, border `#32907E`, filled `#0B7C68` chip
  - Normal letter chip: `#EEF4F2`, Empty progress segment: `#C9DAD4`, Unselected chart bar: `#CFE0DA`, Tag pill bg: `#E3F3ED`
  - Wrong banner: `#BE123C`, No-answer banner: `#475569`, Warning timer (<3s): `#EF4444`
  - Page background: `linear-gradient(135deg, #F8FAF9 0%, #E7F0ED 100%)`
  - Decoration: `PolyDecoration.jsx` bottom-right cluster (`#119178`, `#6DD5BE`, `#6ED8C1`, `#7EC9DC`), `pointer-events-none`.
- **Mobile-first**: `100dvh`, responsive stacking below 640px, tap targets `min-h-[56px]`.

---

## 4. Player Screens & Full-Screen Behavior

1. **Join Details (`/join/:code`)**:
   - Nav visible. Loads `GET /api/sessions/:code/info` (shows friendly invalid/ended card on 404 or `finished`).
   - Validates non-empty name, participant ID, and email/phone format.
   - Saves details to `sessionStorage` (`quiz:join:<CODE>`) and navigates to `/instructions/:code` without opening a socket connection.
2. **Instructions (`/instructions/:code`)**:
   - Nav visible. Displays 4 stat cards, "How it works" (adapts step 4 based on `autoAdvanceSeconds`), and "Marking and results".
   - Agreement checkbox enables "Join the quiz".
   - Clicking "Join the quiz" triggers `fullscreen.enter()` + Wake Lock inside the user gesture, emits `player:join`, saves identity to `localStorage` (`quiz:player:<CODE>`), and navigates to `/play/:code`.
3. **Lobby & Countdown (`/play/:code`, phase `lobby` / `countdown`)**:
   - Nav visible. Shows `{count} PLAYERS IN THE LOBBY` (count only, never names).
   - `lobby`: "Waiting for the host to start" with pulsing ring.
   - `countdown`: "Your Quiz Will Start in" with depleting mint ring synced to `startsAt` + `serverNow`.
4. **Question (`/play/:code`, phase `question`)**:
   - **Nav hidden**, full screen, `select-none` (except text input), `overscroll-behavior: none`, `beforeunload` reload warning, floating `"Tap to return to full screen"` pill if fullscreen is exited.
   - Top-left segment progress bar; top-right circular timer (turns red at ≤ 3s).
   - Instant optimistic option highlighting; `single` / `truefalse` replace selection, `multiple` toggles, `text` debounces (300ms). No submit button; inputs lock at 0s.
5. **Answer / Result (`/play/:code`, phase `result`)**:
   - **Nav hidden**, full screen. Header shows `"Question X of Y · Answer"` and `"{n} answers"` pill.
   - Banner: Correct (`+10 marks`, response time), Wrong (`Not quite. 0 marks`, your pick + correct answer), or No answer (`Time's up. No answer`). Never shows running score/rank.
   - Animated vertical CSS bar chart with percentage labels, `"Correct answer"` pill, and `"Your pick"` outlined pill (3-bar Correct/Wrong/No answer chart for `text` questions).
   - Bottom status card: auto-advance progress bar or `"Waiting for the host..."` or `"That was the last question."`
6. **Exit (`/play/:code`, phase `finished`)**:
   - **Nav visible**. Exits full screen and releases wake lock.
   - Card: `"Thanks for playing"`, `"Your answers have been recorded."`, `"The leaderboard will be published in a few days."`
