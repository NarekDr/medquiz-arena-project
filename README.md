# MedQuiz Arena v3

A full-stack multiplayer medical quiz app built with React, Vite, Express, and Socket.IO.

## What changed in v3

This version shifts the product toward live competitive play.

### Multiplayer arena
- real-time room creation with short room codes
- join flow for multiple players
- lobby with host controls
- ready-up system
- synchronized question delivery
- speed-based scoring
- live leaderboard after every question
- automatic reveal phase with explanation and fastest-correct highlight
- final podium and match recap
- local browser history of recent multiplayer matches

### Practice mode and study features still included
- solo timed mode and study mode
- bookmarks
- retry-incorrect flow
- searchable question bank
- custom question import and authoring
- persistent local solo history and stats

### Question bank
- 72 bundled MCQs across Clinical Medicine, Anatomy, Physiology, Pathology, Pharmacology, and Microbiology

## Stack

- React + Vite frontend
- Express server
- Socket.IO for multiplayer rooms and live events
- localStorage for user profile, practice history, and recent arena rooms

## Local development

### Prerequisites
- Node.js 20.19+ recommended
- npm

### Install

```bash
npm install
```

### Run frontend + backend together

```bash
npm run dev
```

Frontend runs on:

```text
http://localhost:5173
```

Backend runs on:

```text
http://localhost:3001
```

## Production build

Build the frontend:

```bash
npm run build
```

Start the production server:

```bash
npm start
```

By default the production Node server serves the built frontend from `dist/` and also hosts the Socket.IO arena server.

## Environment variables

See `.env.example`.

Main values:

- `PORT` — backend port in production
- `CLIENT_ORIGIN` — allowed frontend origin in development for CORS
- `VITE_SERVER_URL` — optional frontend override for the arena server URL

## Docker

Build:

```bash
docker build -t medquiz-arena-v3 .
```

Run:

```bash
docker run -p 3001:3001 medquiz-arena-v3
```

Then open:

```text
http://localhost:3001
```

## Deploy

This version is intended for a Node host because multiplayer requires a persistent Socket.IO server.

Good deployment options:
- Docker on any VPS
- Render web service
- Railway
- Fly.io

A basic `render.yaml` is included for convenience.

## Notes on multiplayer behavior

- the host configures topic, difficulty, number of questions, and time per question
- all players must be ready before the host can start
- correct answers award 100 base points plus a speed bonus up to 50
- matches currently keep room state in server memory, so a server restart clears active rooms
- reconnect persistence and cloud accounts are not yet implemented

## Suggested next steps for v4

- cloud database for match history and accounts
- reconnect/resume tokens
- private/public room browsing
- friend invites and tournaments
- image-based and ECG-based questions
- anti-cheat telemetry and moderation controls
