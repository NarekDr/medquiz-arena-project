import cors from 'cors';
import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { DEFAULT_QUESTIONS, DIFFICULTIES, TOPICS } from '../src/data/defaultQuestions.js';
import { buildQuizRound, filterQuestions } from '../src/lib/quiz.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const NODE_ENV = process.env.NODE_ENV || 'development';
const MATCH_MIN_PLAYERS = 2;
const PRE_GAME_SEQUENCE = ['3', '2', '1', 'GO'];
const QUESTION_REVEAL_MS = 6500;
const TIMER_TICK_MS = 250;
const rooms = new Map();

const app = express();
app.use(express.json());

if (NODE_ENV !== 'production') {
  app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
}

app.get('/api/health', (_request, response) => {
  response.json({
    ok: true,
    roomCount: rooms.size,
    questionCount: DEFAULT_QUESTIONS.length,
  });
});

app.get('/api/meta', (_request, response) => {
  response.json({
    topics: TOPICS,
    difficulties: DIFFICULTIES,
    questionCount: DEFAULT_QUESTIONS.length,
  });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: NODE_ENV === 'production' ? true : CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const makeCandidate = (length = 6) => Array.from({ length }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');

  for (let attempts = 0; attempts < 5000; attempts += 1) {
    const candidate = makeCandidate();
    if (!rooms.has(candidate)) return candidate;
  }

  for (let attempts = 0; attempts < 5000; attempts += 1) {
    const candidate = makeCandidate(7);
    if (!rooms.has(candidate)) return candidate;
  }

  throw new Error('Unable to allocate a unique room code.');
}

function cleanName(value) {
  const trimmed = String(value || '').trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, 24) || 'Med Challenger';
}

function defaultRoomSettings() {
  return {
    topic: 'All Topics',
    difficulty: 'All Difficulties',
    questionCount: 10,
    questionTime: 25,
  };
}

function makePlayer(socketId, name, isHost = false) {
  return {
    id: socketId,
    socketId,
    name: cleanName(name),
    isHost,
    isReady: isHost,
    connected: true,
    score: 0,
    correctCount: 0,
    submittedCount: 0,
    questionCount: 0,
    totalResponseMs: 0,
    bestResponseMs: null,
    answerLog: [],
  };
}

function makeRoom(code, host) {
  return {
    code,
    hostId: host.id,
    players: new Map([[host.id, host]]),
    settings: defaultRoomSettings(),
    status: 'lobby',
    questions: [],
    currentQuestionIndex: -1,
    questionStartedAt: null,
    questionDeadline: null,
    timerRemainingMs: 0,
    timerTotalMs: 0,
    countdownLabel: null,
    submissions: {},
    revealScheduled: false,
    lastReveal: null,
    finalSummary: null,
    previousRankMap: new Map(),
    questionTimer: null,
    revealTimer: null,
    timerInterval: null,
    countdownTimeout: null,
  };
}

function getRoomPlayers(room) {
  return Array.from(room.players.values());
}

function getConnectedPlayers(room) {
  return getRoomPlayers(room).filter((player) => player.connected);
}

function makeRankMap(leaderboard) {
  return new Map(leaderboard.map((entry) => [entry.id, entry.rank]));
}

function getLeaderboard(room, previousRankMap = room.previousRankMap) {
  const players = getRoomPlayers(room)
    .map((player) => ({
      id: player.id,
      name: player.name,
      isHost: player.isHost,
      isReady: player.isReady,
      connected: player.connected,
      score: player.score,
      correctCount: player.correctCount,
      submittedCount: player.submittedCount,
      questionCount: player.questionCount,
      accuracy: player.questionCount ? Math.round((player.correctCount / player.questionCount) * 100) : 0,
      averageResponseMs: player.submittedCount ? Math.round(player.totalResponseMs / player.submittedCount) : null,
      bestResponseMs: player.bestResponseMs,
    }))
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      if (right.accuracy !== left.accuracy) return right.accuracy - left.accuracy;
      if ((left.averageResponseMs ?? Number.MAX_SAFE_INTEGER) !== (right.averageResponseMs ?? Number.MAX_SAFE_INTEGER)) {
        return (left.averageResponseMs ?? Number.MAX_SAFE_INTEGER) - (right.averageResponseMs ?? Number.MAX_SAFE_INTEGER);
      }
      return left.name.localeCompare(right.name);
    });

  return players.map((player, index) => {
    const rank = index + 1;
    const previousRank = previousRankMap?.get(player.id) ?? rank;
    return {
      ...player,
      rank,
      previousRank,
      rankDelta: previousRank - rank,
    };
  });
}

function currentQuestionPayload(room) {
  const question = room.questions[room.currentQuestionIndex];
  if (!question) return null;
  return {
    id: question.id,
    topic: question.topic,
    difficulty: question.difficulty,
    questionText: question.questionText,
    choices: question.shuffledChoices,
    index: room.currentQuestionIndex + 1,
    total: room.questions.length,
    timeLimit: room.settings.questionTime,
  };
}

function canStartRoom(room) {
  const connectedPlayers = getConnectedPlayers(room);
  if (connectedPlayers.length < MATCH_MIN_PLAYERS) return false;
  return connectedPlayers.every((player) => player.isHost || player.isReady);
}

function serializeRoom(room, socketId) {
  const connectedPlayers = getConnectedPlayers(room);
  const leaderboard = getLeaderboard(room);
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    selfPlayerId: socketId,
    settings: room.settings,
    connectedCount: connectedPlayers.length,
    readyCount: connectedPlayers.filter((player) => player.isHost || player.isReady).length,
    answeredCount: Object.keys(room.submissions).length,
    answerTargetCount: connectedPlayers.length,
    canStart: canStartRoom(room),
    currentQuestionIndex: room.currentQuestionIndex,
    questionDeadline: room.questionDeadline,
    timerRemainingMs: room.timerRemainingMs,
    timerTotalMs: room.timerTotalMs,
    countdownLabel: room.countdownLabel,
    players: leaderboard,
    currentQuestion: room.status === 'question' ? currentQuestionPayload(room) : null,
    lastReveal: room.lastReveal,
    finalSummary: room.finalSummary,
  };
}

function emitRoomState(room) {
  for (const player of getConnectedPlayers(room)) {
    io.to(player.socketId).emit('room_state', {
      selfPlayerId: player.id,
      room: serializeRoom(room, player.id),
    });
  }
}

function broadcastTimer(room, phase = room.status) {
  io.to(room.code).emit('timer_tick', {
    phase,
    remainingMs: room.timerRemainingMs,
    totalMs: room.timerTotalMs,
    deadline: room.questionDeadline,
    answeredCount: Object.keys(room.submissions).length,
    totalPlayers: getConnectedPlayers(room).length,
    countdownLabel: room.countdownLabel,
  });
}

function clearRoomTimers(room) {
  if (room.questionTimer) clearTimeout(room.questionTimer);
  if (room.revealTimer) clearTimeout(room.revealTimer);
  if (room.timerInterval) clearInterval(room.timerInterval);
  if (room.countdownTimeout) clearTimeout(room.countdownTimeout);
  room.questionTimer = null;
  room.revealTimer = null;
  room.timerInterval = null;
  room.countdownTimeout = null;
}

function pickQuestionPool(settings) {
  const filtered = filterQuestions(DEFAULT_QUESTIONS, settings.topic, settings.difficulty);
  if (filtered.length >= settings.questionCount) return filtered;
  if (filtered.length > 0) return filtered;
  return DEFAULT_QUESTIONS;
}

function resetPlayerScores(room) {
  for (const player of getRoomPlayers(room)) {
    player.score = 0;
    player.correctCount = 0;
    player.submittedCount = 0;
    player.questionCount = 0;
    player.totalResponseMs = 0;
    player.bestResponseMs = null;
    player.answerLog = [];
  }
}

function setQuestionClock(room) {
  if (room.timerInterval) clearInterval(room.timerInterval);
  room.timerInterval = setInterval(() => {
    room.timerRemainingMs = Math.max(0, room.questionDeadline - Date.now());
    broadcastTimer(room, 'question');
    if (room.timerRemainingMs <= 0 && room.timerInterval) {
      clearInterval(room.timerInterval);
      room.timerInterval = null;
    }
  }, TIMER_TICK_MS);
}

function setCountdownClock(room, countdownEndsAt) {
  if (room.timerInterval) clearInterval(room.timerInterval);
  room.timerInterval = setInterval(() => {
    room.timerRemainingMs = Math.max(0, countdownEndsAt - Date.now());
    broadcastTimer(room, 'countdown');
    if (room.timerRemainingMs <= 0 && room.timerInterval) {
      clearInterval(room.timerInterval);
      room.timerInterval = null;
    }
  }, TIMER_TICK_MS);
}

function buildPlayerAnswersForReveal(room, question) {
  const activePlayers = getConnectedPlayers(room);
  return activePlayers.map((player) => {
    const submission = room.submissions[player.id];

    player.questionCount += 1;

    if (submission) {
      player.score += submission.points;
      player.submittedCount += 1;
      player.totalResponseMs += submission.timeMs;
      if (submission.isCorrect) player.correctCount += 1;
      if (player.bestResponseMs === null || submission.timeMs < player.bestResponseMs) {
        player.bestResponseMs = submission.timeMs;
      }

      player.answerLog.push({
        questionId: question.id,
        choice: submission.choice,
        isCorrect: submission.isCorrect,
        points: submission.points,
        timeMs: submission.timeMs,
        timedOut: false,
      });
      return submission;
    }

    const timeoutEntry = {
      playerId: player.id,
      playerName: player.name,
      choice: null,
      isCorrect: false,
      timeMs: null,
      points: 0,
      timedOut: true,
    };

    player.answerLog.push({
      questionId: question.id,
      choice: null,
      isCorrect: false,
      points: 0,
      timeMs: null,
      timedOut: true,
    });

    return timeoutEntry;
  });
}

function revealQuestion(room, reason = 'timeout') {
  if (room.status !== 'question') return;
  clearRoomTimers(room);

  const question = room.questions[room.currentQuestionIndex];
  if (!question) return;

  const playerAnswers = buildPlayerAnswersForReveal(room, question);
  const distribution = question.shuffledChoices.map((choice) => ({
    choice,
    count: playerAnswers.filter((answer) => answer.choice === choice).length,
  }));

  const fastestCorrect = playerAnswers
    .filter((answer) => answer.isCorrect && Number.isFinite(answer.timeMs))
    .sort((left, right) => left.timeMs - right.timeMs)[0] || null;

  const leaderboard = getLeaderboard(room, room.previousRankMap);

  room.lastReveal = {
    reason,
    questionId: question.id,
    questionText: question.questionText,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    distribution,
    correctCount: playerAnswers.filter((answer) => answer.isCorrect).length,
    submittedCount: playerAnswers.filter((answer) => !answer.timedOut).length,
    totalPlayers: playerAnswers.length,
    playerAnswers,
    fastestCorrect: fastestCorrect
      ? {
          playerId: fastestCorrect.playerId,
          playerName: fastestCorrect.playerName,
          timeMs: fastestCorrect.timeMs,
          points: fastestCorrect.points,
        }
      : null,
    leaderboardChanges: leaderboard.map((entry) => ({
      id: entry.id,
      name: entry.name,
      rank: entry.rank,
      previousRank: entry.previousRank,
      rankDelta: entry.rankDelta,
      score: entry.score,
      accuracy: entry.accuracy,
      averageResponseMs: entry.averageResponseMs,
    })),
  };

  room.status = 'reveal';
  room.questionDeadline = null;
  room.timerRemainingMs = 0;
  room.timerTotalMs = 0;

  emitRoomState(room);
  io.to(room.code).emit('question_reveal', room.lastReveal);

  room.previousRankMap = makeRankMap(leaderboard);
  room.revealTimer = setTimeout(() => {
    advanceQuestion(room);
  }, QUESTION_REVEAL_MS);
}

function finishMatch(room) {
  clearRoomTimers(room);
  room.status = 'finished';
  room.questionDeadline = null;
  room.timerRemainingMs = 0;
  room.timerTotalMs = 0;
  room.countdownLabel = null;

  const leaderboard = getLeaderboard(room, room.previousRankMap);
  const winner = leaderboard[0] || null;

  room.finalSummary = {
    id: `match-${room.code}-${Date.now()}`,
    roomCode: room.code,
    completedAt: new Date().toISOString(),
    playerCount: leaderboard.length,
    settings: room.settings,
    winner,
    podium: leaderboard.slice(0, 3),
    leaderboard: leaderboard.map((entry) => ({
      rank: entry.rank,
      id: entry.id,
      name: entry.name,
      score: entry.score,
      accuracy: entry.accuracy,
      averageResponseMs: entry.averageResponseMs,
      correctCount: entry.correctCount,
      questionCount: entry.questionCount,
      submittedCount: entry.submittedCount,
      isWinner: winner ? winner.id === entry.id : false,
    })),
  };

  emitRoomState(room);
  io.to(room.code).emit('match_finished', { summary: room.finalSummary });
}

function advanceQuestion(room) {
  clearRoomTimers(room);

  if (room.currentQuestionIndex + 1 >= room.questions.length) {
    finishMatch(room);
    return;
  }

  room.currentQuestionIndex += 1;
  room.status = 'question';
  room.submissions = {};
  room.revealScheduled = false;
  room.lastReveal = null;
  room.countdownLabel = null;
  room.questionStartedAt = Date.now();
  room.timerTotalMs = room.settings.questionTime * 1000;
  room.timerRemainingMs = room.timerTotalMs;
  room.questionDeadline = room.questionStartedAt + room.timerTotalMs;
  room.previousRankMap = makeRankMap(getLeaderboard(room));

  emitRoomState(room);
  io.to(room.code).emit('question_started', {
    question: currentQuestionPayload(room),
    questionDeadline: room.questionDeadline,
    totalMs: room.timerTotalMs,
  });
  broadcastTimer(room, 'question');
  setQuestionClock(room);

  room.questionTimer = setTimeout(() => {
    revealQuestion(room, 'timeout');
  }, room.timerTotalMs + 10);
}

function beginCountdown(room) {
  clearRoomTimers(room);
  room.status = 'countdown';
  room.currentQuestionIndex = -1;
  room.submissions = {};
  room.revealScheduled = false;
  room.lastReveal = null;
  room.finalSummary = null;

  const sequenceLength = PRE_GAME_SEQUENCE.length;
  const countdownEndsAt = Date.now() + sequenceLength * 1000;
  room.questionDeadline = countdownEndsAt;
  room.timerTotalMs = sequenceLength * 1000;
  room.timerRemainingMs = room.timerTotalMs;

  function runStep(index) {
    if (room.status !== 'countdown') return;
    room.countdownLabel = PRE_GAME_SEQUENCE[index];
    emitRoomState(room);
    io.to(room.code).emit('countdown_tick', {
      label: room.countdownLabel,
      step: index,
      totalSteps: sequenceLength,
    });

    if (index === 0) {
      broadcastTimer(room, 'countdown');
      setCountdownClock(room, countdownEndsAt);
    }

    if (index >= sequenceLength - 1) {
      room.countdownTimeout = setTimeout(() => {
        advanceQuestion(room);
      }, 900);
      return;
    }

    room.countdownTimeout = setTimeout(() => {
      runStep(index + 1);
    }, 1000);
  }

  runStep(0);
}

function startGame(room, socket) {
  const player = room.players.get(socket.id);
  if (!player?.isHost) {
    socket.emit('server_error', { message: 'Only the host can start the match.' });
    return;
  }
  if (!canStartRoom(room)) {
    socket.emit('server_error', { message: 'Need at least 2 connected players and everyone ready.' });
    return;
  }

  resetPlayerScores(room);
  room.questions = buildQuizRound(pickQuestionPool(room.settings), room.settings.questionCount);
  room.currentQuestionIndex = -1;
  room.finalSummary = null;
  room.lastReveal = null;
  room.previousRankMap = new Map();
  beginCountdown(room);
}

function sendLobbyFallback(room, message) {
  clearRoomTimers(room);
  room.status = 'lobby';
  room.questionDeadline = null;
  room.timerRemainingMs = 0;
  room.timerTotalMs = 0;
  room.countdownLabel = null;
  room.submissions = {};
  room.revealScheduled = false;
  emitRoomState(room);
  io.to(room.code).emit('server_error', { message });
}

function removePlayerFromRoom(room, socketId) {
  const player = room.players.get(socketId);
  if (!player) return;

  const hadSubmitted = Boolean(room.submissions[socketId]);

  room.players.delete(socketId);
  delete room.submissions[socketId];

  if (room.players.size === 0) {
    clearRoomTimers(room);
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === socketId) {
    const nextHost = getConnectedPlayers(room)[0] || getRoomPlayers(room)[0] || null;
    if (nextHost) {
      nextHost.isHost = true;
      nextHost.isReady = true;
      room.hostId = nextHost.id;
    }
  }

  if (room.status === 'countdown' && !canStartRoom(room)) {
    sendLobbyFallback(room, 'Countdown cancelled because a player left before the match started.');
    return;
  }

  if (room.status === 'question') {
    const totalPlayers = getConnectedPlayers(room).length;
    const answeredCount = Object.keys(room.submissions).length;
    if (totalPlayers === 0) {
      clearRoomTimers(room);
      rooms.delete(room.code);
      return;
    }
    if (!hadSubmitted && answeredCount >= totalPlayers) {
      revealQuestion(room, 'all_answered_after_disconnect');
      return;
    }
  }

  emitRoomState(room);
}

function findRoomBySocketId(socketId) {
  for (const room of rooms.values()) {
    if (room.players.has(socketId)) return room;
  }
  return null;
}

function detachSocketFromCurrentRoom(socket) {
  const existingRoom = findRoomBySocketId(socket.id);
  if (!existingRoom) return;
  socket.leave(existingRoom.code);
  removePlayerFromRoom(existingRoom, socket.id);
}

io.on('connection', (socket) => {
  socket.on('create_room', ({ playerName }) => {
    try {
      detachSocketFromCurrentRoom(socket);
      const code = makeRoomCode();
      const host = makePlayer(socket.id, playerName, true);
      const room = makeRoom(code, host);
      rooms.set(code, room);
      socket.join(code);
      emitRoomState(room);
    } catch (_error) {
      socket.emit('server_error', { message: 'Could not create a unique room code. Please try again.' });
    }
  });

  socket.on('join_room', ({ roomCode, playerName }) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      socket.emit('server_error', { message: 'Room not found.' });
      return;
    }
    if (room.status !== 'lobby') {
      socket.emit('server_error', { message: 'This room is already in a live match. Please wait for the lobby to reopen.' });
      return;
    }

    detachSocketFromCurrentRoom(socket);
    const player = makePlayer(socket.id, playerName, false);
    room.players.set(player.id, player);
    socket.join(code);
    emitRoomState(room);
  });

  socket.on('toggle_ready', () => {
    const room = findRoomBySocketId(socket.id);
    if (!room || room.status !== 'lobby') return;
    const player = room.players.get(socket.id);
    if (!player || player.isHost) return;
    player.isReady = !player.isReady;
    emitRoomState(room);
  });

  socket.on('update_settings', ({ settings }) => {
    const room = findRoomBySocketId(socket.id);
    if (!room || room.status !== 'lobby') return;
    const player = room.players.get(socket.id);
    if (!player?.isHost) return;

    room.settings = {
      ...room.settings,
      ...(settings || {}),
    };

    room.settings.questionCount = Math.min(Math.max(Number(room.settings.questionCount || 10), 5), 20);
    room.settings.questionTime = Math.min(Math.max(Number(room.settings.questionTime || 25), 10), 90);
    if (!TOPICS.includes(room.settings.topic)) room.settings.topic = 'All Topics';
    if (!DIFFICULTIES.includes(room.settings.difficulty)) room.settings.difficulty = 'All Difficulties';

    emitRoomState(room);
  });

  socket.on('start_game', () => {
    const room = findRoomBySocketId(socket.id);
    if (!room) return;
    startGame(room, socket);
  });

  socket.on('submit_answer', ({ choice }) => {
    const room = findRoomBySocketId(socket.id);
    if (!room || room.status !== 'question') return;
    const player = room.players.get(socket.id);
    const question = room.questions[room.currentQuestionIndex];
    if (!player || !question) return;
    if (room.revealScheduled || room.submissions[socket.id]) {
      socket.emit('answer_ack', { locked: true, duplicate: true });
      return;
    }

    const normalizedChoice = typeof choice === 'string' ? choice.trim() : '';
    if (!question.shuffledChoices.includes(normalizedChoice)) {
      socket.emit('server_error', { message: 'Invalid answer choice.' });
      return;
    }

    const now = Date.now();
    const elapsedMs = Math.max(0, now - room.questionStartedAt);
    const remainingMs = Math.max(0, room.questionDeadline - now);
    const isCorrect = normalizedChoice === question.correctAnswer;
    const speedBonus = Math.round((remainingMs / room.timerTotalMs) * 50);
    const points = isCorrect ? 100 + speedBonus : 0;

    room.submissions[socket.id] = {
      playerId: player.id,
      playerName: player.name,
      choice: normalizedChoice,
      isCorrect,
      timeMs: elapsedMs,
      points,
      timedOut: false,
    };

    socket.emit('answer_ack', {
      locked: true,
      answeredCount: Object.keys(room.submissions).length,
      totalPlayers: getConnectedPlayers(room).length,
    });

    emitRoomState(room);
    broadcastTimer(room, 'question');

    if (!room.revealScheduled && Object.keys(room.submissions).length >= getConnectedPlayers(room).length) {
      room.revealScheduled = true;
      room.revealTimer = setTimeout(() => {
        revealQuestion(room, 'all_answered');
      }, 200);
    }
  });

  socket.on('return_to_lobby', () => {
    const room = findRoomBySocketId(socket.id);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player?.isHost) return;

    clearRoomTimers(room);
    room.status = 'lobby';
    room.questions = [];
    room.currentQuestionIndex = -1;
    room.questionDeadline = null;
    room.questionStartedAt = null;
    room.timerRemainingMs = 0;
    room.timerTotalMs = 0;
    room.countdownLabel = null;
    room.submissions = {};
    room.revealScheduled = false;
    room.lastReveal = null;
    room.finalSummary = null;
    room.previousRankMap = new Map();
    for (const roomPlayer of getRoomPlayers(room)) {
      roomPlayer.isReady = roomPlayer.isHost;
    }
    emitRoomState(room);
  });

  socket.on('leave_room', () => {
    const room = findRoomBySocketId(socket.id);
    if (!room) return;
    socket.leave(room.code);
    removePlayerFromRoom(room, socket.id);
  });

  socket.on('disconnect', () => {
    const room = findRoomBySocketId(socket.id);
    if (!room) return;
    socket.leave(room.code);
    removePlayerFromRoom(room, socket.id);
  });
});

const distPath = path.resolve(__dirname, '../dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*path}', (_request, response) => {
    response.sendFile(path.join(distPath, 'index.html'));
  });
}

httpServer.listen(PORT, () => {
  console.log(`MedQuiz Arena server listening on port ${PORT}`);
});
