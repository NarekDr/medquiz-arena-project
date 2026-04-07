export function AboutPanel() {
  return (
    <section className="stack-lg">
      <section className="panel stack-md">
        <div>
          <div className="section-kicker">About this build</div>
          <h2 className="section-title">What you can deploy right now</h2>
        </div>
        <p>
          This project is a static React application built with Vite. It does not require a backend to run, so it can be deployed to Vercel, Netlify, GitHub Pages, Cloudflare Pages, or a simple Nginx container.
        </p>
        <p>
          The app now includes timed quiz mode, untimed study mode, bookmarks, retry-incorrect rounds, a searchable question bank, JSON import/export, and persistent browser-based history.
        </p>
      </section>

      <section className="panel stack-md">
        <div>
          <div className="section-kicker">Good next upgrades</div>
          <h2 className="section-title">If you want a larger product later</h2>
        </div>
        <ul className="feature-list">
          <li>Add a real backend and database for user accounts and synced progress</li>
          <li>Add image-based questions and multi-select question types</li>
          <li>Add spaced repetition, tags, and adaptive difficulty logic</li>
          <li>Add admin moderation for AI-assisted question generation</li>
          <li>Add analytics dashboards for topic-level weak areas over time</li>
        </ul>
      </section>
    </section>
  );
}
