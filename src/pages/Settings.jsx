// src/pages/Settings.jsx
// Appearance (theme) and Display & accessibility (display size, text size) are
// personal and open to everyone: they apply instantly and are remembered on this
// device. Company, Application, Notifications and
// Dashboard Density are company-wide and admins only ("Save Settings").

import { useState, useEffect } from "react";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import {
  loadSettings,
  saveSettings,
  DEFAULT_SETTINGS,
} from "../services/settingsService";
import { auditLog } from "../services/auditService";
import { CURRENCY_OPTIONS } from "../utils/money";
import { THEMES, getSavedTheme, saveTheme } from "../theme";
import {
  DISPLAY_SIZES,
  TEXT_SIZES,
  useDisplayPrefs,
  saveDisplayPrefs,
  resetDisplayPrefs,
  isDesktopApp,
} from "../display";
import { roleOf, canEditCompanySettings } from "../permissions";
import "./Settings.css";

function Settings() {
  const { user, profile } = useAuth();
  const isAdmin = canEditCompanySettings(roleOf(profile));

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(isAdmin);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [theme, setTheme] = useState(getSavedTheme);
  const display = useDisplayPrefs();
  const inDesktopApp = isDesktopApp();

  const actor = profile?.displayName || user?.email || "unknown";

  useEffect(() => {
    // Only admins see or change company settings, so only they load them.
    if (!isAdmin) return;
    async function load() {
      setLoading(true);
      setError("");
      try {
        setSettings(await loadSettings());
      } catch (err) {
        console.error(err);
        setError("Could not load settings.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isAdmin]);

  function field(f, v) {
    setSettings((prev) => ({ ...prev, [f]: v }));
    setSavedMsg("");
  }

  function chooseTheme(id) {
    setTheme(saveTheme(id));
  }

  async function handleSave() {
    if (!isAdmin) return;
    setSaving(true);
    setError("");
    setSavedMsg("");
    try {
      await saveSettings(settings);
      await auditLog({
        action: "Update settings",
        module: "Settings",
        user: actor,
        details: "Application settings updated",
      });
      setSavedMsg("Settings saved.");
    } catch (err) {
      console.error(err);
      setError("Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="page-title">Settings</div>
        <div className="set-status">Loading settings…</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="set-head">
        <div className="page-title">Settings</div>
        {isAdmin && (
          <div className="set-head-actions">
            {savedMsg && <span className="set-saved">{savedMsg}</span>}
            <button className="set-save-btn" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save Settings"}
            </button>
          </div>
        )}
      </div>

      {error && <div className="set-status set-error">{error}</div>}

      <div className="set-grid">
        {/* Appearance — everyone */}
        <div className="set-panel set-panel-wide">
          <div className="set-panel-title">Appearance</div>
          <div className="set-field">
            <label className="set-label">Command Center Theme</label>
            <div className="set-themes" role="radiogroup" aria-label="Command center theme">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={theme === t.id}
                  className={"set-theme" + (theme === t.id ? " is-active" : "")}
                  onClick={() => chooseTheme(t.id)}
                >
                  <span className="set-theme-preview" style={{ background: t.swatches[0] }}>
                    <span className="set-theme-panel" style={{ background: t.swatches[1] }}>
                      <span className="set-theme-bar" style={{ background: t.swatches[2] }} />
                      <span className="set-theme-bar is-short" style={{ background: t.swatches[3] }} />
                    </span>
                  </span>
                  <span className="set-theme-name">
                    {t.name}
                    {t.light && <span className="set-theme-tag">Light</span>}
                  </span>
                  <span className="set-theme-tagline">{t.tagline}</span>
                </button>
              ))}
            </div>
            <div className="set-hint">Applies instantly and is remembered on this device. Each team member picks their own.</div>
          </div>
        </div>

        {/* Display & accessibility — everyone */}
        <div className="set-panel set-panel-wide">
          <div className="set-panel-title">Display &amp; Accessibility</div>

          <div className="set-field">
            <label className="set-label" id="set-display-size">Display size</label>
            <div className="set-sub">Makes everything bigger: text, buttons, icons and spacing.</div>
            <div className="set-seg" role="radiogroup" aria-labelledby="set-display-size">
              {DISPLAY_SIZES.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={Math.abs(display.zoom - o.value) < 0.001}
                  className={"set-seg-btn" + (Math.abs(display.zoom - o.value) < 0.001 ? " is-active" : "")}
                  onClick={() => saveDisplayPrefs({ zoom: o.value })}
                >
                  <span className="set-seg-value">{o.label}</span>
                  {o.note && <span className="set-seg-note">{o.note}</span>}
                </button>
              ))}
            </div>
            {!DISPLAY_SIZES.some((o) => Math.abs(display.zoom - o.value) < 0.001) && (
              <div className="set-hint">Current: {Math.round(display.zoom * 100)}% (set with the keyboard)</div>
            )}
          </div>

          <div className="set-field">
            <label className="set-label" id="set-text-size">Text size</label>
            <div className="set-sub">Makes only the text bigger. Everything else stays the same size.</div>
            <div className="set-seg" role="radiogroup" aria-labelledby="set-text-size">
              {TEXT_SIZES.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={Math.abs(display.text - o.value) < 0.001}
                  className={"set-seg-btn" + (Math.abs(display.text - o.value) < 0.001 ? " is-active" : "")}
                  onClick={() => saveDisplayPrefs({ text: o.value })}
                >
                  <span className="set-seg-value">{o.label}</span>
                  {o.note && <span className="set-seg-note">{o.note}</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="set-preview" aria-hidden="true">
            <div className="set-preview-title">Preview</div>
            <div className="set-preview-text">This is how text looks across CoreForge with your settings.</div>
          </div>

          <div className="set-display-foot">
            <button
              type="button"
              className="set-reset-btn"
              onClick={resetDisplayPrefs}
              disabled={display.zoom === 1 && display.text === 1}
            >
              Reset to default
            </button>
            <div className="set-hint">
              {inDesktopApp
                ? "Shortcut: Ctrl + and Ctrl − (or Ctrl + mouse wheel) change the display size. Ctrl 0 resets it."
                : "Applies instantly and is remembered on this device. Each team member picks their own."}
            </div>
          </div>
        </div>

        {isAdmin && (
          <>
            {/* Company — admins */}
            <div className="set-panel">
              <div className="set-panel-title">Company</div>
              <div className="set-field">
                <label className="set-label">Company Name</label>
                <input className="set-input" value={settings.companyName} onChange={(e) => field("companyName", e.target.value)} />
              </div>
              <div className="set-field">
                <label className="set-label">Contact Email</label>
                <input className="set-input" type="email" value={settings.contactEmail} onChange={(e) => field("contactEmail", e.target.value)} />
              </div>
              <div className="set-field">
                <label className="set-label">Phone Number</label>
                <input className="set-input" value={settings.phone} onChange={(e) => field("phone", e.target.value)} />
              </div>
              <div className="set-field">
                <label className="set-label">Address</label>
                <input className="set-input" value={settings.address} onChange={(e) => field("address", e.target.value)} />
              </div>
            </div>

            {/* Application — admins */}
            <div className="set-panel">
              <div className="set-panel-title">Application</div>
              <div className="set-field">
                <label className="set-label">Default Currency</label>
                <select className="set-input" value={settings.defaultCurrency} onChange={(e) => field("defaultCurrency", e.target.value)}>
                  {CURRENCY_OPTIONS.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
                </select>
              </div>
              <div className="set-field">
                <label className="set-label">Date Format</label>
                <select className="set-input" value={settings.dateFormat} onChange={(e) => field("dateFormat", e.target.value)}>
                  <option value="DD MMM YYYY">DD MMM YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                </select>
              </div>
              <div className="set-field">
                <label className="set-label">Time Format</label>
                <select className="set-input" value={settings.timeFormat} onChange={(e) => field("timeFormat", e.target.value)}>
                  <option value="24h">24-hour</option>
                  <option value="12h">12-hour</option>
                </select>
              </div>
              <div className="set-field">
                <label className="set-label">Dashboard Density</label>
                <select className="set-input" value={settings.dashboardDensity} onChange={(e) => field("dashboardDensity", e.target.value)}>
                  <option value="comfortable">Comfortable</option>
                  <option value="compact">Compact</option>
                </select>
              </div>
            </div>

            {/* Notifications — admins */}
            <div className="set-panel">
              <div className="set-panel-title">Notifications</div>
              <label className="set-check">
                <input type="checkbox" checked={settings.notifyOverdueInvoices} onChange={(e) => field("notifyOverdueInvoices", e.target.checked)} />
                <span>Overdue invoice alerts</span>
              </label>
              <label className="set-check">
                <input type="checkbox" checked={settings.notifyUpcomingMeetings} onChange={(e) => field("notifyUpcomingMeetings", e.target.checked)} />
                <span>Upcoming meeting alerts</span>
              </label>
              <label className="set-check">
                <input type="checkbox" checked={settings.notifyTaskDue} onChange={(e) => field("notifyTaskDue", e.target.checked)} />
                <span>Task due alerts</span>
              </label>
              <label className="set-check">
                <input type="checkbox" checked={settings.notifyDeployments} onChange={(e) => field("notifyDeployments", e.target.checked)} />
                <span>Deployment alerts</span>
              </label>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}

export default Settings;
