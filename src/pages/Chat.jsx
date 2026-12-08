// src/pages/Chat.jsx
// In-house team chat: channels only (no personal chats), live updates,
// @mentions with autocomplete. Mentions raise a notification + email;
// @everyone raises an in-app notification for the whole team.

import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Hash, Plus, Archive, Send } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { useNotifications } from "../context/NotificationContext";
import { listUsers } from "../services/userService";
import { notify } from "../services/activityService";
import {
  subscribeChannels,
  subscribeMessages,
  createChannel,
  seedDefaultChannels,
  archiveChannel,
  sendMessage,
  deleteMessage,
  parseMentions,
  splitMentions,
  slugChannel,
  loadSeen,
  markSeen,
} from "../services/chatService";
import { teamDirectory, initials } from "../utils/people";
import "../components/Modal.css";
import "./Chat.css";

const GROUP_WINDOW_MS = 5 * 60 * 1000;

function dayLabel(d) {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function timeLabel(d) {
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function Chat() {
  const actor = useActor();
  const hub = useNotifications();
  const isAdmin = actor.role === "admin";
  const [searchParams, setSearchParams] = useSearchParams();

  const [channels, setChannels] = useState([]);
  const [channelsLoaded, setChannelsLoaded] = useState(false);
  const [feed, setFeed] = useState({ channelId: null, list: [] });
  const [directory, setDirectory] = useState([]);
  const [error, setError] = useState("");
  const [seen, setSeen] = useState(() => loadSeen(actor.email));

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [suggest, setSuggest] = useState({ open: false, query: "", index: 0 });

  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({ name: "", description: "" });
  const [newError, setNewError] = useState("");
  const [creating, setCreating] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const inputRef = useRef(null);
  const endRef = useRef(null);

  // ---- data ----
  useEffect(() => {
    listUsers()
      .then((u) => setDirectory(teamDirectory(u)))
      .catch((err) => console.error(err));
  }, []);

  useEffect(() => {
    const unsub = subscribeChannels(
      (list) => {
        setChannels(list);
        setChannelsLoaded(true);
      },
      () => setError("Could not load channels. Check the Firestore rules for chatChannels.")
    );
    return unsub;
  }, []);

  const paramId = searchParams.get("c");
  const activeId = useMemo(() => {
    if (paramId && channels.some((c) => c.id === paramId)) return paramId;
    const general = channels.find((c) => c.name === "general");
    return general ? general.id : channels[0]?.id || null;
  }, [paramId, channels]);
  const active = channels.find((c) => c.id === activeId) || null;

  useEffect(() => {
    if (!activeId) return undefined;
    const unsub = subscribeMessages(
      activeId,
      (list) => setFeed({ channelId: activeId, list }),
      () => setError("Could not load messages.")
    );
    return unsub;
  }, [activeId]);
  const messages = feed.channelId === activeId ? feed.list : [];

  // Keep the open channel marked as seen (browser storage) as messages arrive.
  const activeLast = active?.lastMillis || 0;
  useEffect(() => {
    if (activeId && activeLast) markSeen(actor.email, activeId, activeLast);
  }, [activeId, activeLast, actor.email]);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ block: "end" });
  }, [messages.length, activeId]);

  function openChannel(id) {
    if (activeId) markSeen(actor.email, activeId, activeLast);
    setSeen(markSeen(actor.email, id, channels.find((c) => c.id === id)?.lastMillis || 0));
    setSearchParams({ c: id }, { replace: true });
    setText("");
    setSuggest({ open: false, query: "", index: 0 });
    setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
  }

  function unreadCount(c) {
    if (c.id === activeId) return 0;
    return hub?.chatUnreadByChannel?.[c.id] || 0;
  }

  function isUnread(c) {
    if (c.id === activeId) return false;
    if (unreadCount(c) > 0) return true;
    if (!c.lastMillis) return false;
    if (c.lastMessageAuthorEmail === actor.email) return false;
    return c.lastMillis > (seen[c.id] || 0);
  }

  // ---- mentions autocomplete ----
  const suggestions = useMemo(() => {
    if (!suggest.open) return [];
    const q = suggest.query.toLowerCase();
    const people = directory
      .filter((p) => p.email !== actor.email)
      .filter((p) => p.name.toLowerCase().startsWith(q) || p.name.toLowerCase().split(" ").some((w) => w.startsWith(q)))
      .slice(0, 6)
      .map((p) => ({ key: p.email, name: p.name, hint: p.email }));
    const everyone = "everyone".startsWith(q) ? [{ key: "everyone", name: "everyone", hint: "Notify the whole team" }] : [];
    return [...everyone, ...people];
  }, [suggest, directory, actor.email]);

  function detectMention(value, caret) {
    const before = value.slice(0, caret);
    const m = before.match(/(?:^|\s)@([^@\n]{0,30})$/);
    if (m && !/\s{2}/.test(m[1]) && m[1].split(" ").length <= 3) {
      setSuggest({ open: true, query: m[1], index: 0 });
    } else if (suggest.open) {
      setSuggest({ open: false, query: "", index: 0 });
    }
  }

  function onChangeText(e) {
    setText(e.target.value);
    detectMention(e.target.value, e.target.selectionStart);
  }

  function pickSuggestion(item) {
    const el = inputRef.current;
    const caret = el ? el.selectionStart : text.length;
    const start = caret - suggest.query.length - 1;
    const next = text.slice(0, start) + "@" + item.name + " " + text.slice(caret);
    setText(next);
    setSuggest({ open: false, query: "", index: 0 });
    setTimeout(() => {
      if (!el) return;
      const pos = start + item.name.length + 2;
      el.focus();
      el.setSelectionRange(pos, pos);
    }, 0);
  }

  function onKeyDown(e) {
    if (suggest.open && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSuggest((s) => ({ ...s, index: (s.index + 1) % suggestions.length }));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSuggest((s) => ({ ...s, index: (s.index - 1 + suggestions.length) % suggestions.length }));
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickSuggestion(suggestions[suggest.index] || suggestions[0]);
        return;
      }
      if (e.key === "Escape") {
        setSuggest({ open: false, query: "", index: 0 });
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  // ---- actions ----
  async function handleSend() {
    const body = text.trim();
    if (!body || !active || sending) return;
    setSending(true);
    setError("");
    const { mentions, mentionsAll } = parseMentions(body, directory);
    try {
      await sendMessage(active.id, { text: body, mentions, mentionsAll }, actor);
      setText("");
      const link = "/chat?c=" + active.id;
      if (mentionsAll) {
        notify({ type: "chat", title: "@everyone in #" + active.name, description: body, link, actor });
      }
      const direct = mentions.filter((m) => m !== actor.email);
      if (direct.length > 0) {
        notify({
          type: "chat",
          title: "You were mentioned in #" + active.name,
          description: body,
          link,
          actor,
          recipients: direct,
          email: true,
          mail: {
            label: "Mention",
            headline: "You were mentioned in #" + active.name,
            intro: body,
            rows: [["Channel", "#" + active.name]],
            button: "Reply in chat",
          },
        });
      }
    } catch (err) {
      console.error(err);
      setError("Message not sent. Try again.");
    } finally {
      setSending(false);
      if (inputRef.current) inputRef.current.focus();
    }
  }

  async function handleDelete(m) {
    try {
      await deleteMessage(active.id, m.id);
    } catch (err) {
      console.error(err);
      setError("Could not delete message.");
    }
  }

  async function handleCreate() {
    setNewError("");
    const slug = slugChannel(newForm.name);
    if (!slug) return setNewError("Channel name is required.");
    if (channels.some((c) => c.name === slug)) return setNewError("#" + slug + " already exists.");
    setCreating(true);
    try {
      const id = await createChannel(newForm, actor);
      notify({ type: "chat", title: "New channel #" + slug, description: newForm.description || "Channel created", link: "/chat?c=" + id, actor });
      setShowNew(false);
      setNewForm({ name: "", description: "" });
      openChannel(id);
    } catch (err) {
      console.error(err);
      setNewError("Could not create channel.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      await seedDefaultChannels(actor, channels.map((c) => c.name));
    } catch (err) {
      console.error(err);
      setError("Could not create default channels.");
    } finally {
      setSeeding(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget) return;
    try {
      await archiveChannel(archiveTarget.id);
      setArchiveTarget(null);
      setSearchParams({}, { replace: true });
    } catch (err) {
      console.error(err);
      setError("Could not archive channel.");
    }
  }

  // ---- render helpers ----
  function renderText(body) {
    return splitMentions(body, directory).map((part, i) => {
      if (!part.mention) return <span key={i}>{part.text}</span>;
      const mine = part.mention === "everyone" || part.mention === actor.email;
      return (
        <span key={i} className={"chat-mention" + (mine ? " is-me" : "")}>{part.text}</span>
      );
    });
  }

  const rows = [];
  let lastDay = "";
  let prev = null;
  messages.forEach((m) => {
    const day = m.date.toDateString();
    if (day !== lastDay) {
      rows.push({ kind: "day", key: "d-" + day, label: dayLabel(m.date) });
      lastDay = day;
      prev = null;
    }
    const grouped = prev && prev.authorEmail === m.authorEmail && m.date - prev.date < GROUP_WINDOW_MS;
    rows.push({ kind: "msg", key: m.id, m, grouped });
    prev = m;
  });

  const mentionsMe = (m) => m.mentionsAll || (m.mentions || []).includes(actor.email);

  return (
    <AppLayout>
      <div className="page-title">Chat</div>

      <div className="chat">
        <aside className="chat-side">
          <div className="chat-side-head">
            <span>Channels</span>
            {isAdmin && (
              <button className="chat-icon-btn" title="New channel" onClick={() => { setShowNew(true); setNewError(""); }}>
                <Plus size={14} strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="chat-channel-list">
            {channels.map((c) => (
              <button
                key={c.id}
                className={"chat-channel" + (c.id === activeId ? " is-active" : "") + (isUnread(c) ? " is-unread" : "")}
                onClick={() => openChannel(c.id)}
                title={c.description || c.name}
              >
                <Hash size={14} strokeWidth={1.75} />
                <span className="chat-channel-name">{c.name}</span>
                {unreadCount(c) > 0 ? (
                  <span className="chat-unread-count">{unreadCount(c) > 99 ? "99+" : unreadCount(c)}</span>
                ) : (
                  isUnread(c) && <span className="chat-unread-dot" />
                )}
              </button>
            ))}

            {channelsLoaded && channels.length === 0 && (
              <div className="chat-side-empty">
                No channels yet.
                {isAdmin && (
                  <button className="chat-seed-btn" onClick={handleSeed} disabled={seeding}>
                    {seeding ? "Creating…" : "Create default channels"}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>

        <section className="chat-main">
          {active ? (
            <>
              <div className="chat-main-head">
                <div>
                  <div className="chat-main-title"><Hash size={16} strokeWidth={2} />{active.name}</div>
                  {active.description && <div className="chat-main-desc">{active.description}</div>}
                </div>
                {isAdmin && (
                  <button className="chat-icon-btn" title="Archive channel" onClick={() => setArchiveTarget(active)}>
                    <Archive size={14} strokeWidth={1.75} />
                  </button>
                )}
              </div>

              <div className="chat-messages">
                {messages.length === 0 && (
                  <div className="chat-empty">This is the start of #{active.name}. Say hello.</div>
                )}
                {rows.map((r) => {
                  if (r.kind === "day") {
                    return <div className="chat-day" key={r.key}><span>{r.label}</span></div>;
                  }
                  const m = r.m;
                  const canDelete = m.authorEmail === actor.email || isAdmin;
                  return (
                    <div className={"chat-msg" + (r.grouped ? " is-grouped" : "") + (mentionsMe(m) ? " is-mention" : "")} key={r.key}>
                      <div className="chat-msg-gutter">
                        {r.grouped ? <span className="chat-msg-hover-time">{timeLabel(m.date)}</span> : <span className="chat-avatar">{initials(m.authorName)}</span>}
                      </div>
                      <div className="chat-msg-body">
                        {!r.grouped && (
                          <div className="chat-msg-top">
                            <span className="chat-author">{m.authorName}</span>
                            <span className="chat-time">{timeLabel(m.date)}</span>
                          </div>
                        )}
                        <div className={"chat-text" + (m.pending ? " is-pending" : "")}>{renderText(m.text)}</div>
                      </div>
                      {canDelete && (
                        <button className="chat-del" title="Delete message" onClick={() => handleDelete(m)}>×</button>
                      )}
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {error && <div className="chat-error">{error}</div>}

              <div className="chat-composer">
                {suggest.open && suggestions.length > 0 && (
                  <div className="chat-suggest">
                    {suggestions.map((s, i) => (
                      <button
                        key={s.key}
                        className={"chat-suggest-item" + (i === suggest.index ? " is-active" : "")}
                        onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s); }}
                      >
                        <span className="chat-suggest-name">@{s.name}</span>
                        <span className="chat-suggest-hint">{s.hint}</span>
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  className="chat-input"
                  rows={1}
                  value={text}
                  placeholder={"Message #" + active.name + "  —  @ to mention, Shift+Enter for a new line"}
                  onChange={onChangeText}
                  onKeyDown={onKeyDown}
                  onClick={(e) => detectMention(text, e.target.selectionStart)}
                  disabled={sending}
                />
                <button className="chat-send" onClick={handleSend} disabled={sending || !text.trim()} title="Send">
                  <Send size={15} strokeWidth={2} />
                </button>
              </div>
            </>
          ) : (
            <div className="chat-empty chat-empty-main">
              {error || (channelsLoaded ? "No channel selected." : "Loading chat…")}
            </div>
          )}
        </section>
      </div>

      {showNew && (
        <div className="modal-overlay" onClick={() => !creating && setShowNew(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">New Channel</div>
            {newError && <div className="form-error">{newError}</div>}
            <div className="form-field">
              <label className="form-label">Name</label>
              <input className="form-input" value={newForm.name} onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))} disabled={creating} autoFocus placeholder="e.g. client-athena" />
              {newForm.name && <div className="chat-slug">#{slugChannel(newForm.name)}</div>}
            </div>
            <div className="form-field">
              <label className="form-label">Description</label>
              <input className="form-input" value={newForm.description} onChange={(e) => setNewForm((f) => ({ ...f, description: e.target.value }))} disabled={creating} />
            </div>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setShowNew(false)} disabled={creating}>Cancel</button>
              <button className="modal-btn-primary" onClick={handleCreate} disabled={creating}>{creating ? "Creating…" : "Create Channel"}</button>
            </div>
          </div>
        </div>
      )}

      {archiveTarget && (
        <div className="modal-overlay" onClick={() => setArchiveTarget(null)}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Archive Channel</div>
            <p className="modal-text">
              Archive <span className="modal-emphasis">#{archiveTarget.name}</span>? It disappears from the list. Its messages are kept in Firestore.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setArchiveTarget(null)}>Cancel</button>
              <button className="modal-btn-danger" onClick={confirmArchive}>Archive</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Chat;
