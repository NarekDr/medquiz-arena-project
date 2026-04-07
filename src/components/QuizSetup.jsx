import { DIFFICULTIES, QUIZ_LENGTHS, QUIZ_MODES, QUIZ_SOURCES, TOPICS } from '../data/defaultQuestions';

export function QuizSetup({
  selectedTopic,
  selectedDifficulty,
  selectedMode,
  selectedSource,
  questionCount,
  availableCount,
  bookmarkedCount,
  stats,
  onTopicChange,
  onDifficultyChange,
  onModeChange,
  onSourceChange,
  onQuestionCountChange,
  onStart,
}) {
  return (
    <section className="panel">
      <div className="panel-header-row">
        <div>
          <div className="section-kicker">Quiz setup</div>
          <h2 className="section-title">Build a round</h2>
        </div>
        <div className="badge-row">
          <span className="badge">{availableCount} available</span>
          <span className="badge">Bookmarks {bookmarkedCount}</span>
          <span className="badge">Best score {stats.bestScore}</span>
          <span className="badge">Best accuracy {stats.bestAccuracy}%</span>
        </div>
      </div>

      <div className="form-grid form-grid-2">
        <label className="field">
          <span>Topic</span>
          <select value={selectedTopic} onChange={(event) => onTopicChange(event.target.value)}>
            {TOPICS.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Difficulty</span>
          <select value={selectedDifficulty} onChange={(event) => onDifficultyChange(event.target.value)}>
            {DIFFICULTIES.map((difficulty) => (
              <option key={difficulty} value={difficulty}>
                {difficulty}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Mode</span>
          <select value={selectedMode} onChange={(event) => onModeChange(event.target.value)}>
            {QUIZ_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Question source</span>
          <select value={selectedSource} onChange={(event) => onSourceChange(event.target.value)}>
            {QUIZ_SOURCES.map((source) => (
              <option key={source} value={source} disabled={source === 'Bookmarked Only' && bookmarkedCount === 0}>
                {source}
              </option>
            ))}
          </select>
        </label>

        <label className="field field-full">
          <span>Questions</span>
          <select value={questionCount} onChange={(event) => onQuestionCountChange(Number(event.target.value))}>
            {QUIZ_LENGTHS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="tip-box">
        <strong>Helpful shortcuts:</strong> press 1-4 to choose an answer, Enter to submit or continue, and F to bookmark the current question.
      </div>

      <div className="action-row">
        <p className="muted-copy">
          Timed Quiz uses the countdown per question. Study Mode removes the timer and is better for slower deliberate review.
        </p>
        <button type="button" className="primary-button" onClick={onStart} disabled={availableCount === 0}>
          Start quiz
        </button>
      </div>
    </section>
  );
}
