export function QuizPlayer({
  question,
  currentIndex,
  totalQuestions,
  selectedAnswer,
  timeLeft,
  showFeedback,
  latestResult,
  mode,
  roundLabel,
  isBookmarked,
  onToggleBookmark,
  onSelectAnswer,
  onSubmitAnswer,
  onNext,
  onEndRound,
}) {
  const progress = question ? ((currentIndex + 1) / totalQuestions) * 100 : 0;
  const timerProgress = question ? Math.max((timeLeft / question.timeLimit) * 100, 0) : 0;

  return (
    <section className="panel stack-lg">
      <div className="panel-header-row">
        <div>
          <div className="section-kicker">{roundLabel}</div>
          <h2 className="section-title">
            Question {currentIndex + 1} of {totalQuestions}
          </h2>
        </div>
        <div className="badge-row">
          <span className="badge">{question.topic}</span>
          <span className="badge">{question.difficulty}</span>
          <span className="badge">{mode}</span>
          {mode === 'Timed Quiz' ? <span className="badge badge-highlight">{timeLeft}s left</span> : <span className="badge">Untimed</span>}
        </div>
      </div>

      <div className="progress-shell" aria-hidden="true">
        <div className="progress-bar" style={{ width: `${progress}%` }} />
      </div>
      {mode === 'Timed Quiz' ? (
        <div className="progress-shell timer-shell" aria-hidden="true">
          <div className="timer-bar" style={{ width: `${timerProgress}%` }} />
        </div>
      ) : null}

      <div className="helper-row">
        <span className="helper-copy">Use keys 1-4 to answer, Enter to continue.</span>
        <button type="button" className={`secondary-button compact-button ${isBookmarked ? 'bookmark-active' : ''}`} onClick={onToggleBookmark}>
          {isBookmarked ? '★ Bookmarked' : '☆ Bookmark'}
        </button>
      </div>

      <article className="question-block">
        <h3 className="question-title">{question.questionText}</h3>
        <div className="choice-list">
          {question.shuffledChoices.map((choice, index) => {
            const isSelected = selectedAnswer === choice;
            const isCorrect = showFeedback && choice === question.correctAnswer;
            const isWrongSelected = showFeedback && isSelected && choice !== question.correctAnswer;
            return (
              <button
                key={choice}
                type="button"
                className={`choice-button ${isSelected ? 'choice-selected' : ''} ${
                  isCorrect ? 'choice-correct' : ''
                } ${isWrongSelected ? 'choice-wrong' : ''}`}
                onClick={() => onSelectAnswer(choice)}
                disabled={showFeedback}
              >
                <span className="choice-index">{index + 1}</span>
                <span className="choice-copy">{choice}</span>
                {isCorrect ? <strong>Correct</strong> : null}
                {isWrongSelected ? <strong>Chosen</strong> : null}
              </button>
            );
          })}
        </div>
      </article>

      {!showFeedback ? (
        <div className="action-row action-row-start">
          <button type="button" className="primary-button" onClick={() => onSubmitAnswer(false)} disabled={!selectedAnswer}>
            Check answer
          </button>
          <button type="button" className="secondary-button" onClick={onEndRound}>
            End round
          </button>
        </div>
      ) : (
        <div className="stack-md">
          <div className={`feedback-card ${latestResult?.isCorrect ? 'feedback-correct' : 'feedback-wrong'}`}>
            <h4>{latestResult?.isCorrect ? 'Correct. +10 points' : latestResult?.timedOut ? 'Time expired.' : 'Incorrect.'}</h4>
            <p>
              <strong>Correct answer:</strong> {question.correctAnswer}
            </p>
          </div>
          <div className="explanation-card">
            <div className="section-kicker">Explanation</div>
            <p>{question.explanation}</p>
          </div>
          <button type="button" className="primary-button" onClick={onNext}>
            {currentIndex === totalQuestions - 1 ? 'View results' : 'Next question'}
          </button>
        </div>
      )}
    </section>
  );
}
