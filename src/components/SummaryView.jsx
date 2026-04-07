function getTopicBreakdown(results) {
  const grouped = new Map();
  results.forEach((item) => {
    const entry = grouped.get(item.topic) || { topic: item.topic, correct: 0, total: 0 };
    entry.total += 1;
    if (item.isCorrect) entry.correct += 1;
    grouped.set(item.topic, entry);
  });
  return [...grouped.values()].map((item) => ({
    ...item,
    accuracy: item.total ? Math.round((item.correct / item.total) * 100) : 0,
  }));
}

export function SummaryView({ results, score, activeRoundConfig, bookmarkedCount, onNewRound, onRetryIncorrect, onPracticeBookmarked }) {
  const correctCount = results.filter((item) => item.isCorrect).length;
  const timedOutCount = results.filter((item) => item.timedOut).length;
  const incorrectCount = results.length - correctCount;
  const accuracy = results.length ? Math.round((correctCount / results.length) * 100) : 0;
  const incorrectExists = results.some((item) => !item.isCorrect);
  const topicBreakdown = getTopicBreakdown(results);

  return (
    <section className="stack-lg">
      <section className="panel">
        <div className="panel-header-row">
          <div>
            <div className="section-kicker">{activeRoundConfig.label}</div>
            <h2 className="section-title">Results summary</h2>
          </div>
          <div className="action-row action-row-start action-tight">
            <button type="button" className="primary-button" onClick={onNewRound}>
              New round
            </button>
            <button type="button" className="secondary-button" onClick={onRetryIncorrect} disabled={!incorrectExists}>
              Retry incorrect
            </button>
            <button type="button" className="secondary-button" onClick={onPracticeBookmarked} disabled={bookmarkedCount === 0}>
              Practice bookmarked
            </button>
          </div>
        </div>

        <div className="stats-grid stats-grid-4">
          <div className="stat-card">
            <span className="stat-label">Score</span>
            <strong className="stat-value">{score}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Correct</span>
            <strong className="stat-value">{correctCount}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Incorrect</span>
            <strong className="stat-value">{incorrectCount}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Accuracy</span>
            <strong className="stat-value">{accuracy}%</strong>
          </div>
        </div>

        <div className="summary-substats">
          <span className="badge">Mode: {activeRoundConfig.mode}</span>
          <span className="badge">Source: {activeRoundConfig.source}</span>
          <span className="badge">Timed out: {timedOutCount}</span>
        </div>
      </section>

      <section className="panel stack-md">
        <div>
          <div className="section-kicker">Performance by topic</div>
          <h2 className="section-title">Spot your weak areas faster</h2>
        </div>
        <div className="topic-grid">
          {topicBreakdown.map((item) => (
            <article key={item.topic} className="topic-card">
              <h3>{item.topic}</h3>
              <p>{item.correct} / {item.total} correct</p>
              <strong>{item.accuracy}%</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="panel stack-md">
        <div>
          <div className="section-kicker">Detailed review</div>
          <h2 className="section-title">Every question from this round</h2>
        </div>
        {results.map((item, index) => (
          <article key={`${item.questionId}-${index}`} className="review-card">
            <div className="badge-row">
              <span className="badge">#{index + 1}</span>
              <span className="badge">{item.topic}</span>
              <span className="badge">{item.difficulty}</span>
              <span className={`badge ${item.isCorrect ? 'badge-success' : 'badge-danger'}`}>
                {item.isCorrect ? 'Correct' : item.timedOut ? 'Timed out' : 'Incorrect'}
              </span>
            </div>
            <h3 className="review-question">{item.questionText}</h3>
            <p>
              <strong>Your answer:</strong> {item.chosenAnswer || 'No answer submitted'}
            </p>
            <p>
              <strong>Correct answer:</strong> {item.correctAnswer}
            </p>
            <p>
              <strong>Explanation:</strong> {item.explanation}
            </p>
          </article>
        ))}
      </section>
    </section>
  );
}
