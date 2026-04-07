export function LiveDashboard({
  stats,
  roundResults,
  score,
  combinedQuestionCount,
  customQuestionCount,
  bookmarkedCount,
  currentStreak,
  weakTopic,
  activeRoundConfig,
  lifetimeAccuracy,
}) {
  const currentAccuracy = roundResults.length
    ? Math.round((roundResults.filter((item) => item.isCorrect).length / roundResults.length) * 100)
    : 0;

  return (
    <aside className="stack-lg">
      <section className="panel">
        <div className="section-kicker">Session dashboard</div>
        <h2 className="section-title">Current performance</h2>
        <div className="stats-grid stats-grid-2x3">
          <div className="stat-card">
            <span className="stat-label">Score</span>
            <strong className="stat-value">{score}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Round accuracy</span>
            <strong className="stat-value">{currentAccuracy}%</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Current streak</span>
            <strong className="stat-value">{currentStreak}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Lifetime accuracy</span>
            <strong className="stat-value">{lifetimeAccuracy}%</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Question bank</span>
            <strong className="stat-value">{combinedQuestionCount}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Bookmarked</span>
            <strong className="stat-value">{bookmarkedCount}</strong>
          </div>
        </div>
      </section>

      <section className="panel stack-md">
        <div className="section-kicker">Round profile</div>
        <h2 className="section-title">What you are practicing now</h2>
        <div className="badge-row">
          <span className="badge">{activeRoundConfig.label}</span>
          <span className="badge">{activeRoundConfig.mode}</span>
          <span className="badge">{activeRoundConfig.source}</span>
        </div>
        <div className="mini-insight-grid">
          <div className="mini-insight-card">
            <span className="stat-label">Games played</span>
            <strong>{stats.gamesPlayed}</strong>
          </div>
          <div className="mini-insight-card">
            <span className="stat-label">Best score</span>
            <strong>{stats.bestScore}</strong>
          </div>
          <div className="mini-insight-card">
            <span className="stat-label">Custom questions</span>
            <strong>{customQuestionCount}</strong>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="section-kicker">Coaching insight</div>
        <h2 className="section-title">What needs attention</h2>
        {weakTopic ? (
          <p className="muted-copy">
            Your weakest tracked topic is <strong>{weakTopic.topic}</strong> at <strong>{weakTopic.accuracy}%</strong> across {weakTopic.total} answered questions.
          </p>
        ) : (
          <p className="muted-copy">Complete a few rounds across different topics and the app will start identifying weak areas.</p>
        )}
        <ul className="feature-list compact-top-gap">
          <li>Bookmark high-yield questions for focused review</li>
          <li>Use Study Mode when you want slower deliberate practice</li>
          <li>Retry incorrect questions after each round</li>
          <li>Use the question bank search to curate harder sets</li>
        </ul>
      </section>
    </aside>
  );
}
