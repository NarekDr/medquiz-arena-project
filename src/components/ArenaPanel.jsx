import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { DIFFICULTIES, TOPICS } from '../data/defaultQuestions';
import {
  getArenaMatchHistory,
  getArenaProfile,
  getArenaRecentRooms,
  getArenaServerUrl,
  saveArenaMatchHistory,
  saveArenaProfile,
  saveArenaRecentRooms,
  saveArenaServerUrl,
} from '../lib/storage';

const DEFAULT_SETTINGS = {
  topic: 'All Topics',
  difficulty: 'All Difficulties',
  questionCount: 10,
  questionTime: 25,
};

const ALL_TIME_LEADERBOARD_KEY = 'medquiz_arena_all_time_leaderboard_v1';

function getDefaultServerUrl() {
  if (typeof window === 'undefined') return 'http://localhost:3001';
  if (window.location.port === '5173') return 'http://localhost:3001';
  return window.location.origin;
}

function formatMs(value) {
  if (!Number.isFinite(value)) return '—';
  return `${(value / 1000).toFixed(2)}s`;
}

function getAllTimeLeaderboard() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ALL_TIME_LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAllTimeLeaderboard(entries) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ALL_TIME_LEADERBOARD_KEY, JSON.stringify(entries));
}

function mergeIntoAllTimeLeaderboard(summary) {
  const current = getAllTimeLeaderboard();
  const map = new Map(current.map((entry) => [entry.key, entry]));

  for (const player of summary?.leaderboard || []) {
    const key = player.name.trim().toLowerCase();
    const existing = map.get(key) || {
      key,
      name: player.name,
      matches: 0,
      wins: 0,
      totalScore: 0,
      bestScore: 0,
      totalCorrect: 0,
      totalQuestions: 0,
      bestAccuracy: 0,
      averageAccuracy: 0,
      lastPlayedAt: null,
    };

    const next = {
      ...existing,
      name: player.name,
      matches: existing.matches + 1,
      wins: existing.wins + (player.isWinner ? 1 : 0),
      totalScore: existing.totalScore + player.score,
      bestScore: Math.max(existing.bestScore, player.score),
      totalCorrect: existing.totalCorrect + player.correctCount,
      totalQuestions: existing.totalQuestions + player.questionCount,
      bestAccuracy: Math.max(existing.bestAccuracy, player.accuracy),
      lastPlayedAt: summary.completedAt,
    };

    next.averageAccuracy = next.totalQuestions ? Math.round((next.totalCorrect / next.totalQuestions) * 100) : 0;
    map.set(key, next);
  }

  const merged = Array.from(map.values()).sort((left, right) => {
    if (right.wins !== left.wins) return right.wins - left.wins;
    if (right.totalScore !== left.totalScore) return right.totalScore - left.totalScore;
    if (right.bestScore !== left.bestScore) return right.bestScore - left.bestScore;
    return left.name.localeCompare(right.name);
  });

  saveAllTimeLeaderboard(merged);
  return merged;
}

function getRankChangeLabel(value) {
  if (!value) return '—';
  if (value > 0) return `↑ ${value}`;
  if (value < 0) return `↓ ${Math.abs(value)}`;
  return '→ 0';
}

function ConfettiOverlay({ visible }) {
  const pieces = useMemo(
    () => Array.from({ length: 26 }, (_, index) => ({
      id: index,
      left: `${(index * 97) % 100}%`,
      delay: `${(index % 6) * 0.12}s`,
      duration: `${3 + (index % 5) * 0.4}s`,
      rotate: `${(index % 2 === 0 ? 1 : -1) * (20 + index * 7)}deg`,
      symbol: ['🎉', '✨', '🏆', '🩺'][index % 4],
    })),
    [],
  );

  if (!visible) return null;

  return (
    <div style={{ pointerEvents: 'none', position: 'fixed', inset: 0, overflow: 'hidden', zIndex: 60 }}>
      <style>{`
        @keyframes arenaConfettiDrop {
          0% { transform: translate3d(0, -16vh, 0) rotate(0deg); opacity: 0; }
          10% { opacity: 1; }
          100% { transform: translate3d(0, 115vh, 0) rotate(540deg); opacity: 0; }
        }
        @keyframes arenaPulseWinner {
          0% { transform: scale(0.96); opacity: 0; }
          20% { transform: scale(1); opacity: 1; }
          100% { transform: scale(1.04); opacity: 0; }
        }
      `}</style>
      {pieces.map((piece) => (
        <span
          key={piece.id}
          style={{
            position: 'absolute',
            left: piece.left,
            top: '-10vh',
            fontSize: piece.id % 3 === 0 ? '1.7rem' : '1.2rem',
            animationName: 'arenaConfettiDrop',
            animationTimingFunction: 'linear',
            animationIterationCount: 1,
            animationDelay: piece.delay,
            animationDuration: piece.duration,
            transform: `rotate(${piece.rotate})`,
          }}
        >
          {piece.symbol}
        </span>
      ))}
      <div
        style={{
          position: 'absolute',
          inset: '20% 10% auto 10%',
          textAlign: 'center',
          fontSize: '2.4rem',
          fontWeight: 800,
          color: 'var(--text-primary, #ffffff)',
          textShadow: '0 10px 30px rgba(0,0,0,0.35)',
          animation: 'arenaPulseWinner 2.2s ease-out 1',
        }}
      >
        Winner crowned
      </div>
    </div>
  );
}

export function ArenaPanel() {
  const socketRef = useRef(null);
  const confettiTimeoutRef = useRef(null);
  const previousRoomStatusRef = useRef('disconnected');

  const [connectionState, setConnectionState] = useState('connecting');
  const [profileName, setProfileName] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [serverUrl, setServerUrl] = useState(getDefaultServerUrl());
  const [statusMessage, setStatusMessage] = useState('Connecting to arena server...');
  const [room, setRoom] = useState(null);
  const [selfPlayerId, setSelfPlayerId] = useState('');
  const [selectedChoice, setSelectedChoice] = useState('');
  const [answerLocked, setAnswerLocked] = useState(false);
  const [recentRooms, setRecentRooms] = useState([]);
  const [arenaHistory, setArenaHistory] = useState([]);
  const [allTimeLeaderboard, setAllTimeLeaderboard] = useState([]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [phaseTimer, setPhaseTimer] = useState({ phase: 'idle', remainingMs: 0, totalMs: 0, answeredCount: 0, totalPlayers: 0, countdownLabel: '' });
  const [countdownLabel, setCountdownLabel] = useState('');
  const [acknowledgedAnswer, setAcknowledgedAnswer] = useState(null);
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    const profile = getArenaProfile();
    const storedUrl = getArenaServerUrl();
    setProfileName(profile.displayName || 'Med Challenger');
    setRecentRooms(getArenaRecentRooms());
    setArenaHistory(getArenaMatchHistory());
    setAllTimeLeaderboard(getAllTimeLeaderboard());
    if (storedUrl) {
      setServerUrl(storedUrl);
    }
  }, []);

  useEffect(() => {
    if (!profileName.trim()) return;
    saveArenaProfile({ displayName: profileName.trim() });
  }, [profileName]);

  useEffect(() => {
    const normalizedUrl = serverUrl.trim();
    if (!normalizedUrl) return;
    saveArenaServerUrl(normalizedUrl);
  }, [serverUrl]);

  useEffect(() => {
    const targetUrl = serverUrl.trim() || getDefaultServerUrl();
    const socket = io(targetUrl, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionState('connected');
      setStatusMessage('Arena server connected.');
    });

    socket.on('disconnect', () => {
      setConnectionState('disconnected');
      setStatusMessage('Disconnected from arena server.');
      setRoom(null);
      setSelfPlayerId('');
      setSelectedChoice('');
      setAnswerLocked(false);
      setAcknowledgedAnswer(null);
      setCountdownLabel('');
      setPhaseTimer({ phase: 'idle', remainingMs: 0, totalMs: 0, answeredCount: 0, totalPlayers: 0, countdownLabel: '' });
      previousRoomStatusRef.current = 'disconnected';
      if (confettiTimeoutRef.current) {
        window.clearTimeout(confettiTimeoutRef.current);
        confettiTimeoutRef.current = null;
      }
      setShowConfetti(false);
    });

    socket.on('room_state', (payload) => {
      setRoom(payload.room);
      if (payload.selfPlayerId) setSelfPlayerId(payload.selfPlayerId);
      if (payload.room?.code) {
        setRoomCodeInput(payload.room.code);
        setRecentRooms((previous) => {
          const nextRooms = [payload.room.code, ...previous.filter((item) => item !== payload.room.code)].slice(0, 5);
          saveArenaRecentRooms(nextRooms);
          return nextRooms;
        });
      }
      if (payload.room?.timerRemainingMs != null || payload.room?.timerTotalMs != null) {
        setPhaseTimer((previous) => ({
          ...previous,
          phase: payload.room?.status || previous.phase,
          remainingMs: payload.room?.timerRemainingMs || 0,
          totalMs: payload.room?.timerTotalMs || 0,
          answeredCount: payload.room?.answeredCount || 0,
          totalPlayers: payload.room?.answerTargetCount || payload.room?.connectedCount || 0,
          countdownLabel: payload.room?.countdownLabel || '',
        }));
      }
    });

    socket.on('countdown_tick', (payload) => {
      setCountdownLabel(payload.label || '');
      setPhaseTimer((previous) => ({
        ...previous,
        phase: 'countdown',
        countdownLabel: payload.label || '',
      }));
      setStatusMessage(`Match starts in ${payload.label}.`);
    });

    socket.on('timer_tick', (payload) => {
      setPhaseTimer({
        phase: payload.phase || 'idle',
        remainingMs: payload.remainingMs || 0,
        totalMs: payload.totalMs || 0,
        answeredCount: payload.answeredCount || 0,
        totalPlayers: payload.totalPlayers || 0,
        countdownLabel: payload.countdownLabel || '',
      });
    });

    socket.on('question_started', () => {
      setSelectedChoice('');
      setAnswerLocked(false);
      setAcknowledgedAnswer(null);
      setCountdownLabel('');
      setStatusMessage('Question live. 100 base points plus up to 50 speed bonus.');
    });

    socket.on('answer_ack', (payload) => {
      if (payload.locked) {
        setAnswerLocked(true);
        setAcknowledgedAnswer(payload);
        const answerProgress = payload.totalPlayers ? ` ${payload.answeredCount}/${payload.totalPlayers} answered.` : '';
        setStatusMessage(`Answer locked.${answerProgress}`);
      }
    });

    socket.on('question_reveal', (payload) => {
      const fastest = payload.fastestCorrect?.playerName
        ? ` Fastest correct: ${payload.fastestCorrect.playerName} (${formatMs(payload.fastestCorrect.timeMs)}).`
        : '';
      setStatusMessage(`Correct answer revealed.${fastest}`);
    });

    socket.on('match_finished', (payload) => {
      const nextHistory = [payload.summary, ...getArenaMatchHistory()].slice(0, 20);
      saveArenaMatchHistory(nextHistory);
      setArenaHistory(nextHistory);
      setAllTimeLeaderboard(mergeIntoAllTimeLeaderboard(payload.summary));

      const didWin = payload.summary?.winner?.id && payload.summary.winner.id === socket.id;
      if (confettiTimeoutRef.current) {
        window.clearTimeout(confettiTimeoutRef.current);
      }
      setShowConfetti(Boolean(didWin));
      setStatusMessage(
        didWin
          ? 'Match finished. You won the arena.'
          : `Match finished. Winner: ${payload.summary?.winner?.name || 'Unknown player'}.`,
      );
      confettiTimeoutRef.current = window.setTimeout(() => {
        setShowConfetti(false);
        confettiTimeoutRef.current = null;
      }, 4200);
    });

    socket.on('server_error', (payload) => {
      setStatusMessage(payload.message || 'Something went wrong on the server.');
    });

    return () => {
      if (confettiTimeoutRef.current) {
        window.clearTimeout(confettiTimeoutRef.current);
        confettiTimeoutRef.current = null;
      }
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [serverUrl]);

  const selfPlayer = useMemo(
    () => room?.players?.find((player) => player.id === selfPlayerId) || null,
    [room, selfPlayerId],
  );

  const isHost = Boolean(selfPlayer?.isHost);
  const canStart = Boolean(room?.canStart);
  const currentQuestion = room?.currentQuestion || null;
  const leaderboard = room?.players || [];
  const latestReveal = room?.lastReveal || null;
  const finalSummary = room?.finalSummary || null;
  const winner = finalSummary?.winner || finalSummary?.leaderboard?.[0] || null;
  const timerSeconds = Math.ceil(Math.max(0, phaseTimer.remainingMs || 0) / 1000);
  const timerProgress = phaseTimer.totalMs ? Math.max(0, Math.min(100, (phaseTimer.remainingMs / phaseTimer.totalMs) * 100)) : 0;

  useEffect(() => {
    const previousStatus = previousRoomStatusRef.current;
    const nextStatus = room?.status || 'disconnected';

    if (nextStatus !== previousStatus && nextStatus === 'lobby') {
      setSelectedChoice('');
      setAnswerLocked(false);
      setAcknowledgedAnswer(null);
      setCountdownLabel('');
      setPhaseTimer({ phase: 'idle', remainingMs: 0, totalMs: 0, answeredCount: 0, totalPlayers: 0, countdownLabel: '' });
    }

    previousRoomStatusRef.current = nextStatus;
  }, [room?.status]);

  useEffect(() => {
    if (!room || room.status !== 'question' || !currentQuestion || answerLocked) return undefined;

    function handleKeyDown(event) {
      const tagName = document.activeElement?.tagName;
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return;

      if (['1', '2', '3', '4'].includes(event.key)) {
        const choice = currentQuestion.choices[Number(event.key) - 1];
        if (choice) {
          event.preventDefault();
          setSelectedChoice(choice);
        }
      }

      if (event.key === 'Enter' && selectedChoice) {
        event.preventDefault();
        submitAnswer();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [room, currentQuestion, answerLocked, selectedChoice]);

  function emit(event, payload = {}) {
    socketRef.current?.emit(event, payload);
  }

  function createRoom() {
    const safeName = profileName.trim() || 'Med Challenger';
    emit('create_room', { playerName: safeName });
    setStatusMessage('Creating room...');
  }

  function joinRoom(codeOverride) {
    const safeName = profileName.trim() || 'Med Challenger';
    const code = (codeOverride || roomCodeInput).trim().toUpperCase();
    if (!code) {
      setStatusMessage('Enter a room code first.');
      return;
    }
    emit('join_room', { roomCode: code, playerName: safeName });
    setStatusMessage(`Joining room ${code}...`);
  }

  function leaveRoom() {
    emit('leave_room');
    setRoom(null);
    setSelectedChoice('');
    setAnswerLocked(false);
    setAcknowledgedAnswer(null);
    setCountdownLabel('');
    setPhaseTimer({ phase: 'idle', remainingMs: 0, totalMs: 0, answeredCount: 0, totalPlayers: 0, countdownLabel: '' });
    previousRoomStatusRef.current = 'disconnected';
    setShowConfetti(false);
    setStatusMessage('You left the room.');
  }

  function toggleReady() {
    emit('toggle_ready');
  }

  function updateSetting(key, value) {
    emit('update_settings', {
      settings: {
        [key]: value,
      },
    });
  }

  function startGame() {
    emit('start_game');
  }

  function submitAnswer() {
    if (!selectedChoice || answerLocked) return;
    emit('submit_answer', { choice: selectedChoice });
  }

  function restartLobby() {
    emit('return_to_lobby');
    setSelectedChoice('');
    setAnswerLocked(false);
    setAcknowledgedAnswer(null);
    setCountdownLabel('');
    setShowConfetti(false);
  }

  async function copyCode() {
    if (!room?.code) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setStatusMessage(`Room code ${room.code} copied.`);
    } catch {
      setStatusMessage(`Room code: ${room.code}`);
    }
  }

  function renderRankDelta(value) {
    const label = getRankChangeLabel(value);
    const style = value > 0 ? 'badge-success' : value < 0 ? 'badge-danger' : '';
    return <span className={`badge ${style}`}>{label}</span>;
  }

  return (
    <div className="stack-lg" style={{ position: 'relative' }}>
      <ConfettiOverlay visible={showConfetti} />

      <section className="panel arena-hero-panel">
        <div className="panel-header-row">
          <div>
            <div className="section-kicker">Competitive multiplayer</div>
            <h2 className="section-title">Live medical quiz arena</h2>
          </div>
          <div className="badge-row">
            <span className={`badge ${connectionState === 'connected' ? 'badge-success' : 'badge-danger'}`}>
              {connectionState === 'connected' ? 'Server connected' : 'Server offline'}
            </span>
            <span className="badge">3-2-1-GO countdown</span>
            <span className="badge">Server timer</span>
            <span className="badge">Speed scoring</span>
          </div>
        </div>

        <p className="muted-copy">
          Host a room, invite other players with a short code, ready up, and compete in synchronized rounds with server-authoritative timing, answer locking, live rank shifts, and a proper final podium.
        </p>

        <div className="tip-box">{statusMessage}</div>
      </section>

      {!room ? (
        <section className="panel">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Enter the arena</div>
              <h2 className="section-title">Create or join a room</h2>
            </div>
          </div>

          <div className="form-grid form-grid-2">
            <label className="field">
              <span>Display name</span>
              <input
                value={profileName}
                onChange={(event) => setProfileName(event.target.value)}
                placeholder="Your nickname"
                maxLength={24}
              />
            </label>

            <label className="field">
              <span>Room code</span>
              <input
                value={roomCodeInput}
                onChange={(event) => setRoomCodeInput(event.target.value.toUpperCase())}
                placeholder="ABCD12"
                maxLength={7}
              />
            </label>
          </div>

          <div className="action-row">
            <button type="button" className="primary-button" onClick={createRoom} disabled={connectionState !== 'connected'}>
              Host competitive room
            </button>
            <button type="button" className="secondary-button" onClick={() => joinRoom()} disabled={connectionState !== 'connected'}>
              Join room
            </button>
            <button type="button" className="ghost-button" onClick={() => setAdvancedOpen((value) => !value)}>
              {advancedOpen ? 'Hide server settings' : 'Show server settings'}
            </button>
          </div>

          {advancedOpen && (
            <div className="form-grid" style={{ marginTop: '18px' }}>
              <label className="field field-full">
                <span>Server URL</span>
                <input value={serverUrl} onChange={(event) => setServerUrl(event.target.value.trimStart())} placeholder="http://localhost:3001" />
              </label>
            </div>
          )}

          <div className="two-column-grid" style={{ marginTop: '22px' }}>
            <div className="panel-subtle">
              <div className="section-kicker">Scoring</div>
              <h3 className="mini-title">How matches are scored</h3>
              <ul className="plain-list">
                <li>Correct answer: 100 base points</li>
                <li>Speed bonus: up to 50 extra points from remaining timer percentage</li>
                <li>Wrong or missing answer: 0 points</li>
                <li>Leaderboards update after every reveal</li>
              </ul>
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">Quick join</div>
              <h3 className="mini-title">Recent room codes</h3>
              {recentRooms.length ? (
                <div className="badge-row">
                  {recentRooms.map((code) => (
                    <button key={code} type="button" className="secondary-chip" onClick={() => joinRoom(code)}>
                      {code}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted-copy">Rooms you recently joined or hosted will appear here.</p>
              )}
            </div>
          </div>

          <div className="two-column-grid" style={{ marginTop: '22px' }}>
            <div className="panel-subtle">
              <div className="section-kicker">Recent matches</div>
              <h3 className="mini-title">Saved on this browser</h3>
              <div className="stack-md">
                {arenaHistory.length ? (
                  arenaHistory.slice(0, 5).map((entry) => (
                    <div key={entry.id} className="leader-row">
                      <div>
                        <strong>{entry.roomCode}</strong>
                        <div className="muted-copy-small">{new Date(entry.completedAt).toLocaleString()}</div>
                      </div>
                      <span className="badge">{entry.playerCount} players</span>
                    </div>
                  ))
                ) : (
                  <p className="muted-copy">Finished multiplayer matches will appear here.</p>
                )}
              </div>
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">All-time local leaderboard</div>
              <h3 className="mini-title">Across all finished arena matches</h3>
              <div className="stack-md">
                {allTimeLeaderboard.length ? (
                  allTimeLeaderboard.slice(0, 8).map((entry, index) => (
                    <div key={entry.key} className="leader-row">
                      <div>
                        <strong>#{index + 1} {entry.name}</strong>
                        <div className="muted-copy-small">
                          Wins {entry.wins} • Matches {entry.matches} • Avg accuracy {entry.averageAccuracy}%
                        </div>
                      </div>
                      <span className="badge badge-highlight">{entry.totalScore} pts</span>
                    </div>
                  ))
                ) : (
                  <p className="muted-copy">The global browser leaderboard builds itself after completed matches.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : room.status === 'lobby' ? (
        <section className="panel stack-lg">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Room lobby</div>
              <h2 className="section-title">Room {room.code}</h2>
            </div>
            <div className="badge-row">
              <button type="button" className="secondary-chip" onClick={copyCode}>
                Copy code
              </button>
              <button type="button" className="ghost-button" onClick={leaveRoom}>
                Leave room
              </button>
            </div>
          </div>

          <div className="two-column-grid">
            <div className="panel-subtle stack-lg">
              <div>
                <div className="section-kicker">Lobby controls</div>
                <h3 className="mini-title">Host setup</h3>
              </div>

              <div className="form-grid form-grid-2">
                <label className="field">
                  <span>Topic</span>
                  <select value={room.settings?.topic || DEFAULT_SETTINGS.topic} onChange={(event) => updateSetting('topic', event.target.value)} disabled={!isHost}>
                    {TOPICS.map((topic) => (
                      <option key={topic} value={topic}>{topic}</option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Difficulty</span>
                  <select value={room.settings?.difficulty || DEFAULT_SETTINGS.difficulty} onChange={(event) => updateSetting('difficulty', event.target.value)} disabled={!isHost}>
                    {DIFFICULTIES.map((difficulty) => (
                      <option key={difficulty} value={difficulty}>{difficulty}</option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Questions</span>
                  <input
                    type="number"
                    min="5"
                    max="20"
                    value={room.settings?.questionCount || DEFAULT_SETTINGS.questionCount}
                    onChange={(event) => updateSetting('questionCount', Number(event.target.value))}
                    disabled={!isHost}
                  />
                </label>

                <label className="field">
                  <span>Time per question (sec)</span>
                  <input
                    type="number"
                    min="10"
                    max="90"
                    value={room.settings?.questionTime || DEFAULT_SETTINGS.questionTime}
                    onChange={(event) => updateSetting('questionTime', Number(event.target.value))}
                    disabled={!isHost}
                  />
                </label>
              </div>

              <div className="action-row">
                {isHost ? (
                  <button type="button" className="primary-button" onClick={startGame} disabled={!canStart}>
                    Start match
                  </button>
                ) : (
                  <button
                    type="button"
                    className={selfPlayer?.isReady ? 'secondary-button' : 'primary-button'}
                    onClick={toggleReady}
                  >
                    {selfPlayer?.isReady ? 'Ready ✓' : 'Set ready'}
                  </button>
                )}
                <p className="muted-copy">
                  {room.connectedCount} connected • {room.readyCount} ready • minimum 2 players
                </p>
              </div>
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">Joined players</div>
              <h3 className="mini-title">Roster and ready status</h3>
              <div className="stack-md">
                {leaderboard.map((player) => (
                  <div key={player.id} className="leader-row">
                    <div>
                      <strong>{player.name}</strong>
                      <div className="muted-copy-small">
                        {player.isHost ? 'Host' : 'Player'} {player.id === selfPlayerId ? '• You' : ''}
                      </div>
                    </div>
                    <div className="badge-row">
                      {player.isReady ? <span className="badge badge-success">Ready</span> : <span className="badge">Not ready</span>}
                      <span className="badge">#{player.rank}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : room.status === 'countdown' ? (
        <section className="panel stack-lg">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Pre-match countdown</div>
              <h2 className="section-title">Get ready</h2>
            </div>
            <div className="badge-row">
              <span className="badge badge-highlight">{countdownLabel || room.countdownLabel || phaseTimer.countdownLabel || '...'}</span>
              <span className="badge">{room.connectedCount} players</span>
            </div>
          </div>

          <div className="panel-subtle" style={{ textAlign: 'center', padding: '48px 24px' }}>
            <div className="section-kicker">Starting in</div>
            <div style={{ fontSize: '4rem', fontWeight: 800, lineHeight: 1, marginTop: '12px' }}>
              {countdownLabel || room.countdownLabel || phaseTimer.countdownLabel || '3'}
            </div>
            <p className="muted-copy" style={{ marginTop: '18px' }}>
              Server-authoritative countdown is live. Everyone sees the same start signal.
            </p>
          </div>
        </section>
      ) : room.status === 'question' ? (
        <section className="panel stack-lg">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Question {currentQuestion?.index} of {currentQuestion?.total}</div>
              <h2 className="section-title">{currentQuestion?.questionText}</h2>
            </div>
            <div className="badge-row">
              <span className={`badge ${timerSeconds <= 5 ? 'badge-danger' : timerSeconds <= 10 ? 'badge-highlight' : 'badge-success'}`}>
                {timerSeconds}s left
              </span>
              <span className="badge">Answered {phaseTimer.answeredCount || room.answeredCount}/{phaseTimer.totalPlayers || room.answerTargetCount || room.connectedCount}</span>
              <span className="badge">{currentQuestion?.topic}</span>
              <span className="badge">{currentQuestion?.difficulty}</span>
            </div>
          </div>

          <div className="panel-subtle">
            <div style={{ height: '10px', background: 'rgba(255,255,255,0.06)', borderRadius: '999px', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${timerProgress}%`,
                  height: '100%',
                  borderRadius: '999px',
                  transition: 'width 180ms linear',
                  background: timerSeconds <= 5 ? '#ef4444' : timerSeconds <= 10 ? '#f59e0b' : '#22c55e',
                }}
              />
            </div>
          </div>

          <div className="two-column-grid">
            <div>
              <div className="choice-grid">
                {currentQuestion?.choices?.map((choice, index) => (
                  <button
                    key={choice}
                    type="button"
                    className={`choice-card ${selectedChoice === choice ? 'choice-card-selected' : ''} ${answerLocked ? 'choice-card-locked' : ''}`}
                    disabled={answerLocked}
                    onClick={() => setSelectedChoice(choice)}
                  >
                    <span className="choice-index">{index + 1}</span>
                    <span>{choice}</span>
                  </button>
                ))}
              </div>

              <div className="action-row" style={{ marginTop: '18px' }}>
                <button type="button" className="primary-button" onClick={submitAnswer} disabled={!selectedChoice || answerLocked}>
                  {answerLocked ? 'Answer locked' : 'Submit answer'}
                </button>
                <p className="muted-copy">Press 1-4 to choose and Enter to submit.</p>
              </div>

              {acknowledgedAnswer ? <div className="tip-box" style={{ marginTop: '16px' }}>Locked in. Waiting for reveal.</div> : null}
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">Live leaderboard</div>
              <h3 className="mini-title">Scores before reveal</h3>
              <div className="stack-md">
                {leaderboard.map((player) => (
                  <div key={player.id} className="leader-row">
                    <div>
                      <strong>#{player.rank} {player.name}</strong>
                      <div className="muted-copy-small">
                        Accuracy {player.accuracy}% • Correct {player.correctCount}/{player.questionCount}
                      </div>
                    </div>
                    <span className="badge badge-highlight">{player.score} pts</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : room.status === 'reveal' ? (
        <section className="panel stack-lg">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Answer reveal</div>
              <h2 className="section-title">{latestReveal?.questionText || 'Results'}</h2>
            </div>
            <div className="badge-row">
              <span className="badge badge-success">Correct {latestReveal?.correctCount || 0}</span>
              <span className="badge">Submitted {latestReveal?.submittedCount || 0}/{latestReveal?.totalPlayers || 0}</span>
            </div>
          </div>

          <div className="two-column-grid">
            <div className="panel-subtle">
              <div className="section-kicker">Correct answer</div>
              <h3 className="mini-title">{latestReveal?.correctAnswer}</h3>
              <p className="muted-copy" style={{ marginTop: '10px' }}>{latestReveal?.explanation}</p>
              {latestReveal?.fastestCorrect ? (
                <div className="tip-box" style={{ marginTop: '16px' }}>
                  Fastest correct: <strong>{latestReveal.fastestCorrect.playerName}</strong> in {formatMs(latestReveal.fastestCorrect.timeMs)} for {latestReveal.fastestCorrect.points} points.
                </div>
              ) : (
                <div className="tip-box" style={{ marginTop: '16px' }}>No correct answers on this question.</div>
              )}

              <div style={{ marginTop: '18px' }}>
                <div className="section-kicker">Everyone's answers</div>
                <div className="stack-md" style={{ marginTop: '10px' }}>
                  {latestReveal?.playerAnswers?.map((answer) => (
                    <div key={answer.playerId} className="leader-row">
                      <div>
                        <strong>{answer.playerName}</strong>
                        <div className="muted-copy-small">
                          {answer.choice || 'No answer'} {answer.timeMs != null ? `• ${formatMs(answer.timeMs)}` : ''}
                        </div>
                      </div>
                      <div className="badge-row">
                        {answer.isCorrect ? <span className="badge badge-success">Correct</span> : <span className="badge">Miss</span>}
                        <span className="badge badge-highlight">{answer.points} pts</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">Between-question leaderboard</div>
              <h3 className="mini-title">Rank changes</h3>
              <div className="stack-md">
                {latestReveal?.leaderboardChanges?.map((player) => (
                  <div key={player.id} className="leader-row">
                    <div>
                      <strong>#{player.rank} {player.name}</strong>
                      <div className="muted-copy-small">
                        Accuracy {player.accuracy}% • Avg response {formatMs(player.averageResponseMs)}
                      </div>
                    </div>
                    <div className="badge-row">
                      {renderRankDelta(player.rankDelta)}
                      <span className="badge badge-highlight">{player.score} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="panel stack-lg">
          <div className="panel-header-row">
            <div>
              <div className="section-kicker">Match finished</div>
              <h2 className="section-title">Final leaderboard</h2>
            </div>
            <div className="badge-row">
              <button type="button" className="secondary-chip" onClick={copyCode}>
                Copy room code
              </button>
              <button type="button" className="ghost-button" onClick={leaveRoom}>
                Leave room
              </button>
            </div>
          </div>

          {winner ? (
            <div className="tip-box" style={{ fontSize: '1rem' }}>
              🏆 Winner: <strong>{winner.name}</strong> with {winner.score} points and {winner.accuracy}% accuracy.
            </div>
          ) : null}

          <div className="three-column-grid">
            {finalSummary?.podium?.length ? (
              finalSummary.podium.map((player, index) => (
                <div key={player.id} className="podium-card" style={player.isWinner || index === 0 ? { outline: '2px solid rgba(250, 204, 21, 0.5)' } : undefined}>
                  <div className="section-kicker">#{player.rank || index + 1}</div>
                  <h3 className="mini-title">{player.name}</h3>
                  <p className="score-large">{player.score}</p>
                  <p className="muted-copy-small">Accuracy {player.accuracy}% • Avg {formatMs(player.averageResponseMs)}</p>
                </div>
              ))
            ) : (
              <div className="panel-subtle">No summary available.</div>
            )}
          </div>

          <div className="panel-subtle">
            <div className="section-kicker">Final leaderboard</div>
            <h3 className="mini-title">Rank, score, accuracy, response speed</h3>
            <div className="stack-md" style={{ marginTop: '14px' }}>
              {finalSummary?.leaderboard?.map((player) => (
                <div
                  key={player.id}
                  className="leader-row"
                  style={player.isWinner ? { background: 'rgba(250, 204, 21, 0.08)', borderRadius: '14px', padding: '12px 14px' } : undefined}
                >
                  <div>
                    <strong>#{player.rank} {player.name}{player.isWinner ? ' • Winner' : ''}</strong>
                    <div className="muted-copy-small">
                      Score {player.score} • Accuracy {player.accuracy}% • Avg response {formatMs(player.averageResponseMs)}
                    </div>
                  </div>
                  <div className="badge-row">
                    <span className="badge">Correct {player.correctCount}/{player.questionCount}</span>
                    <span className="badge badge-highlight">{player.score} pts</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="two-column-grid">
            <div className="panel-subtle">
              <div className="section-kicker">Recent arena matches</div>
              <div className="stack-md">
                {arenaHistory.length ? (
                  arenaHistory.slice(0, 5).map((entry) => (
                    <div key={entry.id} className="leader-row">
                      <div>
                        <strong>{entry.roomCode}</strong>
                        <div className="muted-copy-small">{new Date(entry.completedAt).toLocaleString()}</div>
                      </div>
                      <span className="badge">{entry.playerCount} players</span>
                    </div>
                  ))
                ) : (
                  <p className="muted-copy">Your finished multiplayer matches will appear here on this browser.</p>
                )}
              </div>
            </div>

            <div className="panel-subtle">
              <div className="section-kicker">All-time local leaderboard</div>
              <div className="stack-md">
                {allTimeLeaderboard.length ? (
                  allTimeLeaderboard.slice(0, 8).map((entry, index) => (
                    <div key={entry.key} className="leader-row">
                      <div>
                        <strong>#{index + 1} {entry.name}</strong>
                        <div className="muted-copy-small">
                          Wins {entry.wins} • Matches {entry.matches} • Avg accuracy {entry.averageAccuracy}%
                        </div>
                      </div>
                      <span className="badge badge-highlight">{entry.totalScore} pts</span>
                    </div>
                  ))
                ) : (
                  <p className="muted-copy">Complete matches to populate the all-time leaderboard on this device.</p>
                )}
              </div>

              <div className="action-row" style={{ marginTop: '18px' }}>
                {isHost ? (
                  <button type="button" className="primary-button" onClick={restartLobby}>
                    Return room to lobby
                  </button>
                ) : (
                  <p className="muted-copy">Waiting for the host to reopen the lobby.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
