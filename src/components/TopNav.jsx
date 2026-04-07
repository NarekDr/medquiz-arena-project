export function TopNav({ currentView, onChangeView }) {
  const items = ['Arena', 'Practice', 'Question Bank', 'History', 'About'];

  return (
    <nav className="top-nav">
      <div>
        <div className="eyebrow">Multiplayer medical quiz platform</div>
        <h1 className="hero-title">MedQuiz Arena v3</h1>
        <p className="hero-copy">
          Real-time competitive rooms, host controls, speed-based scoring, live leaderboards, plus solo practice, bookmarks, retry-incorrect rounds, question-bank search, and persistent local study history.
        </p>
      </div>
      <div className="tab-list" role="tablist" aria-label="App sections">
        {items.map((item) => {
          const active = currentView === item;
          return (
            <button
              key={item}
              type="button"
              className={`tab-button ${active ? 'tab-button-active' : ''}`}
              onClick={() => onChangeView(item)}
              aria-pressed={active}
            >
              {item}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
