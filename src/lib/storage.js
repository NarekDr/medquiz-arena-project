const CUSTOM_QUESTIONS_KEY = 'medquiz_custom_questions_v1';
const QUIZ_HISTORY_KEY = 'medquiz_history_v1';
const QUIZ_STATS_KEY = 'medquiz_stats_v1';
const BOOKMARKED_QUESTIONS_KEY = 'medquiz_bookmarked_questions_v1';
const APP_PREFERENCES_KEY = 'medquiz_preferences_v1';
const ARENA_PROFILE_KEY = 'medquiz_arena_profile_v1';
const ARENA_RECENT_ROOMS_KEY = 'medquiz_arena_recent_rooms_v1';
const ARENA_MATCH_HISTORY_KEY = 'medquiz_arena_history_v1';
const ARENA_SERVER_URL_KEY = 'medquiz_arena_server_url_v1';

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function getCustomQuestions() {
  return readJson(CUSTOM_QUESTIONS_KEY, []);
}

export function saveCustomQuestions(questions) {
  writeJson(CUSTOM_QUESTIONS_KEY, questions);
}

export function getQuizHistory() {
  return readJson(QUIZ_HISTORY_KEY, []);
}

export function saveQuizHistory(history) {
  writeJson(QUIZ_HISTORY_KEY, history);
}

export function getQuizStats() {
  return readJson(QUIZ_STATS_KEY, {
    gamesPlayed: 0,
    bestScore: 0,
    bestAccuracy: 0,
    totalCorrect: 0,
    totalQuestionsAnswered: 0,
    totalTimedOut: 0,
    lastPlayedAt: null,
  });
}

export function saveQuizStats(stats) {
  writeJson(QUIZ_STATS_KEY, stats);
}

export function getBookmarkedQuestionIds() {
  return readJson(BOOKMARKED_QUESTIONS_KEY, []);
}

export function saveBookmarkedQuestionIds(ids) {
  writeJson(BOOKMARKED_QUESTIONS_KEY, ids);
}

export function getAppPreferences() {
  return readJson(APP_PREFERENCES_KEY, {
    selectedTopic: 'Clinical Medicine',
    selectedDifficulty: 'All Difficulties',
    selectedMode: 'Timed Quiz',
    selectedSource: 'All Questions',
    questionCount: 10,
  });
}

export function saveAppPreferences(preferences) {
  writeJson(APP_PREFERENCES_KEY, preferences);
}

export function exportQuestionsAsJson(questions) {
  const blob = new Blob([JSON.stringify(questions, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'medquiz-question-bank.json';
  anchor.click();
  URL.revokeObjectURL(url);
}

export function importQuestionsFromText(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new Error('Imported JSON must be an array of questions.');
  }
  return parsed;
}

export function getArenaProfile() {
  return readJson(ARENA_PROFILE_KEY, {
    displayName: 'Med Challenger',
  });
}

export function saveArenaProfile(profile) {
  writeJson(ARENA_PROFILE_KEY, profile);
}

export function getArenaRecentRooms() {
  return readJson(ARENA_RECENT_ROOMS_KEY, []);
}

export function saveArenaRecentRooms(rooms) {
  writeJson(ARENA_RECENT_ROOMS_KEY, rooms);
}

export function getArenaMatchHistory() {
  return readJson(ARENA_MATCH_HISTORY_KEY, []);
}

export function saveArenaMatchHistory(history) {
  writeJson(ARENA_MATCH_HISTORY_KEY, history);
}

export function getArenaServerUrl() {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(ARENA_SERVER_URL_KEY) || '';
}

export function saveArenaServerUrl(url) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ARENA_SERVER_URL_KEY, url);
}
