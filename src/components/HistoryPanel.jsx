import { useMemo, useState } from 'react';

export function HistoryPanel({ history, stats, onClearHistory }) {
  const [query, setQuery] = useState('');

  const filteredHistory = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return history;
    return history.filter((entry) => {
      return (
        entry.dateLabel.toLowerCase().includes(normalizedQuery) ||
        entry.filters.topic.toLowerCase().includes(normalizedQuery) ||
        entry.filters.difficulty.toLowerCase().includes(normalizedQuery) ||
        entry.roundConfig?.label?.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [history, query]);

  return (
    <section className="stack-lg">
      <section className="panel">
        <div className="panel-header-row">
          <div>
            <div className="section-kicker">Saved history</div>
            <h2 className="section-title">Previous quiz rounds</h2>
          </div>
          <button type="button" className="danger-button" onClick={onClearHistory} disabled={history.length === 0}>
            Clear history
          </button>
        </div>

        <div className="stats-grid stats-grid-4 compact-top-gap">
          <div className="stat-card">
            <span className="stat-label">Games played</span>
            <strong className="stat-value">{stats.gamesPlayed}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Best score</span>
            <strong className="stat-value">{stats.bestScore}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Best accuracy</span>
            <strong className="stat-value">{stats.bestAccuracy}%</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">Timed out</span>
            <strong className="stat-value">{stats.totalTimedOut || 0}</strong>
          </div>
        </div>

        <label className="field compact-top-gap">
          <span>Search saved rounds</span>
          <input
            type="text"
            placeholder="Search by date, topic, difficulty, or label"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {filteredHistory.length === 0 ? (
          <p className="muted-copy">No completed rounds match the current search.</p>
        ) : (
          <div className="stack-md compact-top-gap">
            {filteredHistory.map((entry) => (
              <article key={entry.id} className="review-card">
                <div className="badge-row">
                  <span className="badge">{entry.dateLabel}</span>
                  <span className="badge">{entry.filters.topic}</span>
                  <span className="badge">{entry.filters.difficulty}</span>
                  <span className="badge">{entry.filters.questionCount} questions</span>
                  {entry.roundConfig?.label ? <span className="badge">{entry.roundConfig.label}</span> : null}
                </div>
                <h3 className="review-question">Score {entry.score}</h3>
                <p>
                  <strong>Accuracy:</strong> {entry.accuracy}%
                </p>
                <p>
                  <strong>Correct answers:</strong> {entry.correctCount} / {entry.results.length}
                </p>
                <p>
                  <strong>Timed out:</strong> {entry.timedOutCount || 0}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
