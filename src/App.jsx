import { useEffect, useMemo, useRef, useState } from 'react';
import { AboutPanel } from './components/AboutPanel';
import { ArenaPanel } from './components/ArenaPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { LiveDashboard } from './components/LiveDashboard';
import { QuestionBankManager } from './components/QuestionBankManager';
import { QuizPlayer } from './components/QuizPlayer';
import { QuizSetup } from './components/QuizSetup';
import { SummaryView } from './components/SummaryView';
import { TopNav } from './components/TopNav';
import { DEFAULT_QUESTIONS } from './data/defaultQuestions';
import { buildQuizRound, filterQuestions, normalizeQuestion } from './lib/quiz';
import {
  getAppPreferences,
  getBookmarkedQuestionIds,
  getCustomQuestions,
  getQuizHistory,
  getQuizStats,
  saveAppPreferences,
  saveBookmarkedQuestionIds,
  saveCustomQuestions,
  saveQuizHistory,
  saveQuizStats,
} from './lib/storage';

function makeHistoryEntry({ results, score, filters, roundConfig }) {
  const correctCount = results.filter((item) => item.isCorrect).length;
  const timedOutCount = results.filter((item) => item.timedOut).length;
  const date = new Date();
  return {
    id: `history-${date.getTime()}`,
    createdAt: date.toISOString(),
    dateLabel: date.toLocaleString(),
    score,
    correctCount,
    timedOutCount,
    accuracy: results.length ? Math.round((correctCount / results.length) * 100) : 0,
    filters,
    roundConfig,
    results,
  };
}

function computeWeakTopic(history) {
  const totals = new Map();
  history.forEach((entry) => {
    entry.results.forEach((result) => {
      const current = totals.get(result.topic) || { correct: 0, total: 0 };
      current.total += 1;
      if (result.isCorrect) current.correct += 1;
      totals.set(result.topic, current);
    });
  });

  let weakest = null;
  totals.forEach((value, topic) => {
    if (value.total < 3) return;
    const accuracy = Math.round((value.correct / value.total) * 100);
    if (!weakest || accuracy < weakest.accuracy) {
      weakest = { topic, accuracy, total: value.total };
    }
  });

  return weakest;
}

function computeCurrentStreak(results) {
  let streak = 0;
  for (let index = results.length - 1; index >= 0; index -= 1) {
    if (!results[index].isCorrect) break;
    streak += 1;
  }
  return streak;
}

export default function App() {
  const [currentView, setCurrentView] = useState('Arena');
  const [screen, setScreen] = useState('setup');
  const [selectedTopic, setSelectedTopic] = useState('Clinical Medicine');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All Difficulties');
  const [selectedMode, setSelectedMode] = useState('Timed Quiz');
  const [selectedSource, setSelectedSource] = useState('All Questions');
  const [questionCount, setQuestionCount] = useState(10);
  const [customQuestions, setCustomQuestions] = useState([]);
  const [history, setHistory] = useState([]);
  const [bookmarkedQuestionIds, setBookmarkedQuestionIds] = useState([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [stats, setStats] = useState({
    gamesPlayed: 0,
    bestScore: 0,
    bestAccuracy: 0,
    totalCorrect: 0,
    totalQuestionsAnswered: 0,
    totalTimedOut: 0,
    lastPlayedAt: null,
  });

  const [quizQuestions, setQuizQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [roundResults, setRoundResults] = useState([]);
  const [activeRoundConfig, setActiveRoundConfig] = useState({
    mode: 'Timed Quiz',
    source: 'All Questions',
    label: 'Standard Round',
  });
  const timerRef = useRef(null);
  const scoreRef = useRef(0);
  const roundResultsRef = useRef([]);

  useEffect(() => {
    const preferences = getAppPreferences();
    setSelectedTopic(preferences.selectedTopic || 'Clinical Medicine');
    setSelectedDifficulty(preferences.selectedDifficulty || 'All Difficulties');
    setSelectedMode(preferences.selectedMode || 'Timed Quiz');
    setSelectedSource(preferences.selectedSource || 'All Questions');
    setQuestionCount(Number(preferences.questionCount || 10));
    setCustomQuestions(getCustomQuestions().map((item) => normalizeQuestion(item)));
    setHistory(getQuizHistory());
    setBookmarkedQuestionIds(getBookmarkedQuestionIds());
    setStats(getQuizStats());
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    saveAppPreferences({
      selectedTopic,
      selectedDifficulty,
      selectedMode,
      selectedSource,
      questionCount,
    });
  }, [isHydrated, selectedTopic, selectedDifficulty, selectedMode, selectedSource, questionCount]);

  const bookmarkedSet = useMemo(() => new Set(bookmarkedQuestionIds), [bookmarkedQuestionIds]);

  const combinedQuestions = useMemo(
    () => [...DEFAULT_QUESTIONS, ...customQuestions.map((item) => normalizeQuestion(item))],
    [customQuestions],
  );

  const sourceQuestions = useMemo(() => {
    if (selectedSource === 'Bookmarked Only') {
      return combinedQuestions.filter((question) => bookmarkedSet.has(question.id));
    }
    return combinedQuestions;
  }, [combinedQuestions, selectedSource, bookmarkedSet]);

  const filteredQuestions = useMemo(
    () => filterQuestions(sourceQuestions, selectedTopic, selectedDifficulty),
    [sourceQuestions, selectedTopic, selectedDifficulty],
  );

  const currentQuestion = quizQuestions[currentIndex] || null;
  const latestResult = roundResults[roundResults.length - 1] || null;
  const currentStreak = computeCurrentStreak(roundResults);
  const lifetimeAccuracy = stats.totalQuestionsAnswered
    ? Math.round((stats.totalCorrect / stats.totalQuestionsAnswered) * 100)
    : 0;
  const weakTopic = computeWeakTopic(history);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    roundResultsRef.current = roundResults;
  }, [roundResults]);

  useEffect(() => {
    if (!currentQuestion || screen !== 'playing' || showFeedback || activeRoundConfig.mode !== 'Timed Quiz') {
      return undefined;
    }

    setTimeLeft(currentQuestion.timeLimit);
    timerRef.current = window.setInterval(() => {
      setTimeLeft((previous) => {
        if (previous <= 1) {
          window.clearInterval(timerRef.current);
          submitAnswer(true);
          return 0;
        }
        return previous - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
    };
  }, [currentQuestion, screen, showFeedback, activeRoundConfig.mode]);

  useEffect(() => {
    if (screen !== 'playing' || !currentQuestion) return undefined;

    function handleKeyDown(event) {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if (!showFeedback && ['1', '2', '3', '4'].includes(event.key)) {
        const choice = currentQuestion.shuffledChoices[Number(event.key) - 1];
        if (choice) {
          event.preventDefault();
          setSelectedAnswer(choice);
        }
      }

      if (!showFeedback && event.key === 'Enter' && selectedAnswer) {
        event.preventDefault();
        submitAnswer(false);
      }

      if (showFeedback && event.key === 'Enter') {
        event.preventDefault();
        goToNextQuestion();
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        toggleBookmark(currentQuestion.id);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, currentQuestion, showFeedback, selectedAnswer, bookmarkedQuestionIds, roundResults, currentIndex, score]);

  function clearTimer() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function persistCustomQuestions(nextQuestions) {
    setCustomQuestions(nextQuestions);
    saveCustomQuestions(nextQuestions);
  }

  function persistBookmarks(nextIds) {
    setBookmarkedQuestionIds(nextIds);
    saveBookmarkedQuestionIds(nextIds);
  }

  function toggleBookmark(questionId) {
    const nextIds = bookmarkedSet.has(questionId)
      ? bookmarkedQuestionIds.filter((id) => id !== questionId)
      : [...bookmarkedQuestionIds, questionId];
    persistBookmarks(nextIds);
  }

  function resetRoundState() {
    clearTimer();
    setQuizQuestions([]);
    setCurrentIndex(0);
    setSelectedAnswer('');
    setShowFeedback(false);
    setScore(0);
    scoreRef.current = 0;
    setTimeLeft(0);
    setRoundResults([]);
    roundResultsRef.current = [];
  }

  function startRoundFromPool(questionPool, options = {}) {
    if (!questionPool.length) return;
    resetRoundState();
    const nextCount = Math.min(options.count || questionCount, questionPool.length);
    setQuizQuestions(buildQuizRound(questionPool, nextCount));
    setActiveRoundConfig({
      mode: options.mode || selectedMode,
      source: options.source || selectedSource,
      label: options.label || 'Standard Round',
    });
    setScreen('playing');
    setCurrentView('Practice');
  }

  function startQuiz() {
    startRoundFromPool(filteredQuestions, {
      count: questionCount,
      mode: selectedMode,
      source: selectedSource,
      label: selectedSource === 'Bookmarked Only' ? 'Bookmarked Round' : 'Standard Round',
    });
  }

  function submitAnswer(timedOut = false) {
    if (!currentQuestion || showFeedback) return;

    clearTimer();
    const chosenAnswer = timedOut ? '' : selectedAnswer;
    const isCorrect = chosenAnswer === currentQuestion.correctAnswer;
    const pointsEarned = isCorrect ? 10 : 0;

    if (isCorrect) {
      setScore((previous) => {
        const nextScore = previous + 10;
        scoreRef.current = nextScore;
        return nextScore;
      });
    }

    setRoundResults((previous) => {
      const nextResults = [
        ...previous,
        {
          questionId: currentQuestion.id,
          questionText: currentQuestion.questionText,
          chosenAnswer,
          correctAnswer: currentQuestion.correctAnswer,
          explanation: currentQuestion.explanation,
          topic: currentQuestion.topic,
          difficulty: currentQuestion.difficulty,
          timedOut,
          isCorrect,
          pointsEarned,
        },
      ];
      roundResultsRef.current = nextResults;
      return nextResults;
    });

    setShowFeedback(true);
  }

  function completeQuiz(finalResults, finalScore) {
    const entry = makeHistoryEntry({
      results: finalResults,
      score: finalScore,
      filters: {
        topic: selectedTopic,
        difficulty: selectedDifficulty,
        questionCount: quizQuestions.length,
      },
      roundConfig: activeRoundConfig,
    });

    const nextHistory = [entry, ...history].slice(0, 100);
    const totalCorrect = stats.totalCorrect + entry.correctCount;
    const totalQuestionsAnswered = stats.totalQuestionsAnswered + entry.results.length;
    const nextStats = {
      gamesPlayed: stats.gamesPlayed + 1,
      bestScore: Math.max(stats.bestScore, entry.score),
      bestAccuracy: Math.max(stats.bestAccuracy, entry.accuracy),
      totalCorrect,
      totalQuestionsAnswered,
      totalTimedOut: stats.totalTimedOut + entry.timedOutCount,
      lastPlayedAt: entry.createdAt,
    };

    setHistory(nextHistory);
    setStats(nextStats);
    saveQuizHistory(nextHistory);
    saveQuizStats(nextStats);
    setScreen('summary');
  }

  function goToNextQuestion() {
    const isLastQuestion = currentIndex === quizQuestions.length - 1;
    if (isLastQuestion) {
      completeQuiz(roundResultsRef.current, scoreRef.current);
      return;
    }
    setCurrentIndex((previous) => previous + 1);
    setSelectedAnswer('');
    setShowFeedback(false);
  }

  useEffect(() => () => clearTimer(), []);

  function handleNewRound() {
    clearTimer();
    setScreen('setup');
    setSelectedAnswer('');
    setShowFeedback(false);
    setQuizQuestions([]);
    setCurrentIndex(0);
    setTimeLeft(0);
    setScore(0);
    scoreRef.current = 0;
    setRoundResults([]);
    roundResultsRef.current = [];
    setCurrentView('Practice');
  }

  function handleEndRound() {
    handleNewRound();
  }

  function handleRetryIncorrect() {
    const incorrectIds = [...new Set(roundResults.filter((item) => !item.isCorrect).map((item) => item.questionId))];
    const retryPool = combinedQuestions.filter((question) => incorrectIds.includes(question.id));
    startRoundFromPool(retryPool, {
      count: retryPool.length,
      mode: selectedMode,
      source: 'All Questions',
      label: 'Retry Incorrect',
    });
  }

  function handlePracticeBookmarked() {
    const pool = filterQuestions(
      combinedQuestions.filter((question) => bookmarkedSet.has(question.id)),
      selectedTopic,
      selectedDifficulty,
    );
    startRoundFromPool(pool, {
      count: Math.min(questionCount, pool.length),
      mode: selectedMode,
      source: 'Bookmarked Only',
      label: 'Bookmarked Practice',
    });
  }

  function clearHistory() {
    setHistory([]);
    saveQuizHistory([]);
  }

  const mainQuizPanel =
    screen === 'setup' ? (
      <QuizSetup
        selectedTopic={selectedTopic}
        selectedDifficulty={selectedDifficulty}
        selectedMode={selectedMode}
        selectedSource={selectedSource}
        questionCount={questionCount}
        availableCount={filteredQuestions.length}
        bookmarkedCount={bookmarkedQuestionIds.length}
        stats={stats}
        onTopicChange={setSelectedTopic}
        onDifficultyChange={setSelectedDifficulty}
        onModeChange={setSelectedMode}
        onSourceChange={setSelectedSource}
        onQuestionCountChange={setQuestionCount}
        onStart={startQuiz}
      />
    ) : screen === 'playing' && currentQuestion ? (
      <QuizPlayer
        question={currentQuestion}
        currentIndex={currentIndex}
        totalQuestions={quizQuestions.length}
        selectedAnswer={selectedAnswer}
        timeLeft={timeLeft}
        showFeedback={showFeedback}
        latestResult={latestResult}
        mode={activeRoundConfig.mode}
        roundLabel={activeRoundConfig.label}
        isBookmarked={bookmarkedSet.has(currentQuestion.id)}
        onToggleBookmark={() => toggleBookmark(currentQuestion.id)}
        onSelectAnswer={setSelectedAnswer}
        onSubmitAnswer={submitAnswer}
        onNext={goToNextQuestion}
        onEndRound={handleEndRound}
      />
    ) : (
      <SummaryView
        results={roundResults}
        score={score}
        activeRoundConfig={activeRoundConfig}
        bookmarkedCount={bookmarkedQuestionIds.length}
        onNewRound={handleNewRound}
        onRetryIncorrect={handleRetryIncorrect}
        onPracticeBookmarked={handlePracticeBookmarked}
      />
    );

  return (
    <div className="app-shell">
      <TopNav currentView={currentView} onChangeView={setCurrentView} />

      <main className={`content-grid ${currentView === 'Arena' ? 'content-grid-arena' : ''}`}>
        <section className="main-column">
          {currentView === 'Arena' && <ArenaPanel />}
          {currentView === 'Practice' && mainQuizPanel}
          {currentView === 'Question Bank' && (
            <QuestionBankManager
              defaultQuestions={DEFAULT_QUESTIONS}
              customQuestions={customQuestions}
              bookmarkedQuestionIds={bookmarkedQuestionIds}
              onToggleBookmark={toggleBookmark}
              onSaveCustomQuestions={persistCustomQuestions}
            />
          )}
          {currentView === 'History' && <HistoryPanel history={history} stats={stats} onClearHistory={clearHistory} />}
          {currentView === 'About' && <AboutPanel />}
        </section>

        {currentView === 'Arena' ? (
          <aside className="stack-lg">
            <section className="panel">
              <div className="section-kicker">Arena mode</div>
              <h2 className="section-title">Live multiplayer focus</h2>
              <p className="muted-copy">Create a room, invite other players with a short code, ready up in the lobby, launch a synchronized 3-2-1-GO countdown, and run competitive medical quiz rounds with server-authoritative timers and score calculation.</p>
              <div className="stack-md" style={{ marginTop: '20px' }}>
                <span className="badge">Real-time rooms</span>
                <span className="badge">Ready lobby</span>
                <span className="badge">X/Y answered tracking</span>
                <span className="badge">Rank change reveals</span>
              </div>
            </section>

            <section className="panel">
              <div className="section-kicker">Multiplayer features</div>
              <h2 className="section-title">Competitive flow</h2>
              <p className="muted-copy">During each reveal you can see everyone’s submitted answers, the fastest correct responder, and how the leaderboard moved. Finished matches also populate a local all-time leaderboard on this browser.</p>
              <div className="stack-md" style={{ marginTop: '18px' }}>
                <span className="badge">100 + speed bonus</span>
                <span className="badge">Other answers shown</span>
                <span className="badge">Final podium</span>
                <span className="badge">Local all-time leaderboard</span>
              </div>
            </section>

            <section className="panel">
              <div className="section-kicker">Practice bank</div>
              <h2 className="section-title">{combinedQuestions.length} questions ready</h2>
              <p className="muted-copy">The multiplayer server uses the bundled medical question bank. You can still switch to Practice for solo rounds, bookmarks, retry-incorrect sessions, and private study history.</p>
              <div className="stack-md" style={{ marginTop: '18px' }}>
                <span className="badge">Custom questions {customQuestions.length}</span>
                <span className="badge">Bookmarks {bookmarkedQuestionIds.length}</span>
                <span className="badge">Solo best {stats.bestScore}</span>
              </div>
            </section>
          </aside>
        ) : (
          <LiveDashboard
            stats={stats}
            roundResults={roundResults}
            score={score}
            combinedQuestionCount={combinedQuestions.length}
            customQuestionCount={customQuestions.length}
            bookmarkedCount={bookmarkedQuestionIds.length}
            currentStreak={currentStreak}
            weakTopic={weakTopic}
            activeRoundConfig={activeRoundConfig}
            lifetimeAccuracy={lifetimeAccuracy}
          />
        )}
      </main>
    </div>
  );
}
