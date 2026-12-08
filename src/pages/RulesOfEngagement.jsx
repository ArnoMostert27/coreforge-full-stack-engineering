// src/pages/RulesOfEngagement.jsx
// Static code-of-conduct page. Content lives in src/content/rulesOfEngagement.js.

import AppLayout from "../components/AppLayout";
import { RULES_OF_ENGAGEMENT as R } from "../content/rulesOfEngagement";
import "./RulesOfEngagement.css";

function RulesOfEngagement() {
  return (
    <AppLayout>
      <div className="page-title">Rules of Engagement</div>

      <article className="roe">
        {R.pending && (
          <div className="roe-pending">
            Draft — awaiting the official Rules of Engagement document.
          </div>
        )}

        <header className="roe-header">
          <h1 className="roe-title">{R.title}</h1>
          {R.subtitle && <p className="roe-subtitle">{R.subtitle}</p>}
          <div className="roe-meta">
            {R.version && <span>Version {R.version}</span>}
            {R.effectiveDate && <span>Effective {R.effectiveDate}</span>}
            {R.approvedBy && <span>Approved by {R.approvedBy}</span>}
          </div>
        </header>

        {R.intro && <p className="roe-intro">{R.intro}</p>}

        {R.sections.length > 1 && (
          <nav className="roe-toc">
            <div className="roe-toc-label">Contents</div>
            <ol>
              {R.sections.map((sec, i) => (
                <li key={i}>
                  <a href={"#roe-" + i}>{sec.heading}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        {R.sections.map((sec, i) => (
          <section className="roe-section" id={"roe-" + i} key={i}>
            <h2 className="roe-heading">{sec.heading}</h2>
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

        {R.acknowledgement && (
          <footer className="roe-ack">{R.acknowledgement}</footer>
        )}
      </article>
    </AppLayout>
  );
}

export default RulesOfEngagement;
