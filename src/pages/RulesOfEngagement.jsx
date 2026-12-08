// src/pages/RulesOfEngagement.jsx
// Static code-of-conduct page. Content lives in src/content/rulesOfEngagement.js.

import AppLayout from "../components/AppLayout";
import { RULES_OF_ENGAGEMENT as R } from "../content/rulesOfEngagement";
import logo from "../assets/coreforge-logo.webp";
import "./RulesOfEngagement.css";

function pad(n) {
  return String(n).padStart(2, "0");
}

function RulesOfEngagement() {
  return (
    <AppLayout>
      <div className="page-title">Rules &amp; Engagement</div>

      <article className="roe">
        {R.pending && (
          <div className="roe-pending">Draft — this revision is not final yet.</div>
        )}

        <header className="roe-header">
          <img className="roe-logo" src={logo} alt="Core Forge — We build. You grow." />
          <h1 className="roe-title">{R.title}</h1>
          {R.subtitle && <p className="roe-subtitle">{R.subtitle}</p>}
          {(R.version || R.effectiveDate || R.approvedBy) && (
            <div className="roe-meta">
              {R.version && <span>Version {R.version}</span>}
              {R.effectiveDate && <span>Effective {R.effectiveDate}</span>}
              {R.approvedBy && <span>Approved by {R.approvedBy}</span>}
            </div>
          )}
        </header>

        {R.intro && <p className="roe-intro">{R.intro}</p>}

        <div className="roe-cards">
          {R.sections.map((sec, i) => (
            <section className="roe-card" key={i}>
              <h2 className="roe-card-heading">
                <span className="roe-num">{pad(i + 1)}.</span> {sec.heading}
              </h2>
              {sec.intro && <p className="roe-text">{sec.intro}</p>}
              {sec.points && sec.points.length > 0 && (
                <ul className="roe-points">
                  {sec.points.map((pt, j) => (
                    <li key={j}>{pt}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {R.guidingPrinciple && (
          <aside className="roe-principle">
            <div className="roe-principle-label">Guiding principle</div>
            <p>{R.guidingPrinciple}</p>
          </aside>
        )}

        {R.tagline && <footer className="roe-tagline">{R.tagline}</footer>}
      </article>
    </AppLayout>
  );
}

export default RulesOfEngagement;
