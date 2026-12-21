// src/pages/Chat.jsx
// Chat (Dec 2026 redesign) — Teams-style messaging inside CoreForge.
//
//   • Direct messages: anyone starts a 1-to-1 chat with any active team member.
//     Private to the two people (admins can't read them — Firestore rules).
//   • Group chats: admins create them, pick the members, rename and archive.
//     Only members read the messages.
//   • Unread badges, pop-up toasts, a chime and desktop notifications come from
//     the NotificationContext hub, which also provides the chat list.
//
// The old team channels are no longer shown; their messages stay in Firestore.

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MessageSquarePlus, Users, UserPlus, Search, Send, Trash2, Settings2, Bell, X, ArrowLeft, Lock } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { useActor } from "../hooks/useActor";
import { useEscape } from "../hooks/useEscape";
import { roleOf, isAdminRole } from "../permissions";
import { listUsers } from "../services/userService";
import {
  MAX_MESSAGE_LENGTH,
  archiveGroup,
  createGroup,
  deleteMessage,
  getOrCreateDirectChat,
  lastReadMillis,
  markChatRead,
  sendMessage,
  subscribeAllGroups,
  subscribeMessages,
  updateGroup,
} from "../services/chatService";
import { emailKey, initials, nameForEmail, teamDirectory } from "../utils/people";
import "../components/Modal.css";
import "./Chat.css";

// ---------------- helpers ----------------

function chatTitle(chat, me, directory) {
  if (!chat) return "";
  if (chat.type === "group") return chat.name || "Group";
  const other = (chat.members || []).find((e) => e !== me) || me;
  return nameForEmail(directory, other);
}

function otherMember(chat, me) {
  return (chat?.members || []).find((e) => e !== me) || "";
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function listTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  if (sameDay(d, now)) return d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
  const diff = (now - d) / 86400000;
  if (diff < 6) return d.toLocaleDateString("en-ZA", { weekday: "short" });
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

function dayLabel(d) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function timeOf(d) {
  return d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
}

// Turn bare https:// links into clickable links.
function Linkified({ text }) {
  const parts = String(text || "").split(/(https?:\/\/[^\s]+)/g);
  return parts.map((p, i) => {
    if (/^https?:\/\//.test(p)) {
      return (
        <a key={i} href={p} target="_blank" rel="noopener noreferrer">
          {p}
        </a>
      );
    }
    return <span key={i}>{p}</span>;
  });
}

function Avatar({ chat, me, directory }) {
  if (chat?.type === "group") {
    return (
      <span className="ch-avatar ch-avatar-group">
        <Users size={15} />
      </span>
    );
  }
  return <span className="ch-avatar">{initials(chatTitle(chat, me, directory))}</span>;
}

// ---------------- New direct chat ----------------

function NewChatModal({ directory, me, onPick, onClose }) {
  useEscape(onClose);
  const [q, setQ] = useState("");
  const people = directory.filter((p) => p.email !== me && p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">New chat</div>
        <input className="form-input" placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <div className="ch-people">
          {people.length === 0 && <div className="ch-dim">No one found.</div>}
          {people.map((p) => (
            <button key={p.email} type="button" className="ch-person" onClick={() => onPick(p.email)}>
              <span className="ch-avatar">{initials(p.name)}</span>
              <span className="ch-person-text">
                <span className="ch-person-name">{p.name}</span>
                <span className="ch-dim">{p.role || "team member"}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="modal-btn-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Group create / manage (admins) ----------------

function GroupModal({ group, directory, me, onSaved, onArchived, onClose }) {
  const isEdit = Boolean(group.id);
  const [name, setName] = useState(group.name || "");
  const [description, setDescription] = useState(group.description || "");
  const [members, setMembers] = useState(() => new Set(group.members || [me]));
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState("");

  useEscape(() => {
    if (!busy) onClose();
  });

  // Keep departed members visible so they can be removed.
  const people = useMemo(() => {
    const list = [...directory];
    (group.members || []).forEach((e) => {
      if (!list.some((p) => p.email === e)) list.push({ email: e, name: nameForEmail(directory, e) + " (left)", role: "" });
    });
    return list;
  }, [directory, group.members]);

  function toggle(email) {
    setMembers((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  async function save() {
    setError("");
    setBusy(true);
    try {
      const data = { name, description, members: [...members] };
      if (isEdit) {
        await updateGroup(group.id, data);
        onSaved(group.id);
      } else {
        const id = await createGroup(data, { email: me });
        onSaved(id);
      }
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not save the group.");
      setBusy(false);
    }
  }

  async function archive() {
    setBusy(true);
    try {
      await archiveGroup(group.id);
      onArchived();
    } catch (err) {
      console.error(err);
      setError("Could not archive the group.");
      setBusy(false);
    }
  }

  let saveLabel = isEdit ? "Save Changes" : "Create Group";
  if (busy) saveLabel = "Saving…";

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{isEdit ? "Manage group" : "New group chat"}</div>
        {error && <div className="form-error">{error}</div>}

        <div className="form-field">
          <label className="form-label">Group name</label>
          <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Directors, MediComfort project" disabled={busy} autoFocus />
        </div>
        <div className="form-field">
          <label className="form-label">Description (optional)</label>
          <input className="form-input" value={description} onChange={(e) => setDescription(e.target.value)} disabled={busy} />
        </div>

        <div className="form-field">
          <label className="form-label">Members ({members.size})</label>
          <div className="ch-member-list">
            {people.map((p) => (
              <label key={p.email} className="ch-member">
                <input type="checkbox" checked={members.has(p.email)} onChange={() => toggle(p.email)} disabled={busy} />
                <span className="ch-avatar ch-avatar-sm">{initials(p.name)}</span>
                <span className="ch-person-name">{p.name}</span>
                {p.email === me && <span className="ch-dim">(you)</span>}
              </label>
            ))}
          </div>
          <div className="ch-hint">Only members can read this group. Leave yourself out and you can still manage it, but not read the messages.</div>
        </div>

        {confirmArchive && (
          <div className="ch-confirm">
            Archive <b>{group.name}</b>? It disappears for everyone. Messages are kept in the database.
            <div className="ch-confirm-actions">
              <button className="modal-btn-secondary" onClick={() => setConfirmArchive(false)} disabled={busy}>
                Keep
              </button>
              <button className="modal-btn-danger" onClick={archive} disabled={busy}>
                Archive group
              </button>
            </div>
          </div>
        )}

        <div className="modal-actions">
          {isEdit && !confirmArchive && (
            <button className="modal-btn-danger ch-left" onClick={() => setConfirmArchive(true)} disabled={busy}>
              Archive
            </button>
          )}
          <button className="modal-btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="modal-btn-primary" onClick={save} disabled={busy}>
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Conversation ----------------

function Thread({ chat, me, actor, directory, isAdmin, onManage, onBack }) {
  const isMember = (chat.members || []).includes(me);
  const isGroup = chat.type === "group";
  const other = otherMember(chat, me);
  const otherActive = isGroup || directory.some((p) => p.email === other);

  const [messages, setMessages] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(""); // can't read the messages
  const [error, setError] = useState(""); // send / delete problems
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  // Live messages for the open chat.
  useEffect(() => {
    if (!isMember) return undefined;
    return subscribeMessages(
      chat.id,
      (list) => {
        setMessages(list);
        setLoaded(true);
        setLoadError("");
      },
      (err) => {
        setLoaded(true);
        setLoadError("Could not load messages. " + (err && err.message ? err.message : ""));
      }
    );
  }, [chat.id, isMember]);

  // Scroll to the newest message.
  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ block: "end" });
  }, [messages.length, chat.id]);

  // Mark as read while it's on screen.
  const lastOther = [...messages].reverse().find((m) => m.authorEmail !== me && !m.pending);
  const lastOtherMs = lastOther ? lastOther.date.getTime() : 0;
  const readMs = lastReadMillis(chat, me);
  useEffect(() => {
    if (!isMember || !lastOtherMs || lastOtherMs <= readMs) return undefined;
    const mark = () => {
      if (!document.hidden) markChatRead(chat.id, me).catch((err) => console.error(err));
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [chat.id, me, isMember, lastOtherMs, readMs]);

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, [chat.id]);

  async function send() {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setError("");
    try {
      await sendMessage(chat.id, t, actor);
      setText("");
    } catch (err) {
      console.error(err);
      setError("Message not sent. " + (err.message || ""));
    } finally {
      setSending(false);
      if (inputRef.current) inputRef.current.focus();
    }
  }

  async function confirmDelete() {
    const m = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteMessage(chat.id, m.id);
    } catch (err) {
      console.error(err);
      setError("Could not delete the message.");
    }
  }

  const title = chatTitle(chat, me, directory);
  let subtitle = "Direct message";
  if (isGroup) subtitle = (chat.members || []).length + " members · " + (chat.members || []).map((e) => nameForEmail(directory, e).split(" ")[0]).join(", ");
  if (!isGroup && !otherActive) subtitle = "No longer on the team";

  return (
    <section className="ch-thread">
      <header className="ch-thread-head">
        <button type="button" className="ch-icon-btn ch-back" onClick={onBack} aria-label="Back to chats">
          <ArrowLeft size={16} />
        </button>
        <Avatar chat={chat} me={me} directory={directory} />
        <div className="ch-thread-titles">
          <div className="ch-thread-title">{title}</div>
          <div className="ch-thread-sub">{subtitle}</div>
        </div>
        {!isGroup && (
          <span className="ch-private" title="Only the two of you can read this chat">
            <Lock size={12} /> Private
          </span>
        )}
        {isGroup && isAdmin && (
          <button type="button" className="ch-head-btn" onClick={onManage}>
            <Settings2 size={14} /> Manage
          </button>
        )}
      </header>

      {!isMember && (
        <div className="ch-empty">
          <Lock size={22} />
          <div>You're not a member of this group, so you can't read its messages.</div>
          <div className="ch-dim">Add yourself under Manage if you need to.</div>
        </div>
      )}

      {isMember && (
        <div className="ch-messages">
          {!loaded && <div className="ch-dim ch-center">Loading…</div>}
          {loadError && <div className="form-error ch-error">{loadError}</div>}
          {loaded && !loadError && messages.length === 0 && (
            <div className="ch-empty">
              <MessageSquarePlus size={22} />
              <div>{isGroup ? "No messages yet. Say hello to the group." : "This is the start of your conversation with " + title + "."}</div>
            </div>
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const mine = m.authorEmail === me;
            const newDay = !prev || !sameDay(prev.date, m.date);
            const grouped = prev && !newDay && prev.authorEmail === m.authorEmail && m.date - prev.date < 5 * 60000;
            let rowCls = mine ? "ch-msg mine" : "ch-msg";
            if (grouped) rowCls += " grouped";
            if (m.pending) rowCls += " pending";
            return (
              <div key={m.id}>
                {newDay && <div className="ch-day">{dayLabel(m.date)}</div>}
                <div className={rowCls}>
                  {!mine && !grouped && isGroup && <span className="ch-avatar ch-avatar-sm">{initials(m.authorName)}</span>}
                  {!mine && grouped && isGroup && <span className="ch-avatar-spacer" />}
                  <div className="ch-bubble-wrap">
                    {!mine && !grouped && isGroup && <div className="ch-author">{m.authorName}</div>}
                    <div className="ch-bubble">
                      <Linkified text={m.text} />
                    </div>
                    {!grouped && <div className="ch-time">{timeOf(m.date)}</div>}
                  </div>
                  {mine && !m.pending && (
                    <button type="button" className="ch-del" onClick={() => setDeleteTarget(m)} title="Delete message" aria-label="Delete message">
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      )}

      {error && <div className="form-error ch-error">{error}</div>}

      {isMember && otherActive && (
        <div className="ch-composer">
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            maxLength={MAX_MESSAGE_LENGTH}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={"Message " + title + "…  (Enter to send, Shift+Enter for a new line)"}
          />
          <button type="button" className="ch-send" onClick={send} disabled={!text.trim() || sending} aria-label="Send">
            <Send size={16} />
          </button>
        </div>
      )}
      {isMember && !otherActive && <div className="ch-closed">{title} is no longer on the team. This chat is read-only.</div>}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Delete message</div>
            <p className="modal-text">Delete this message for everyone? This cannot be undone.</p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button className="modal-btn-danger" onClick={confirmDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------- Page ----------------

function Chat() {
  const { profile } = useAuth();
  const actor = useActor();
  const me = emailKey(actor.email);
  const isAdmin = isAdminRole(roleOf(profile));
  const hub = useNotifications();
  const myChats = useMemo(() => hub?.chats || [], [hub?.chats]);
  const unread = hub?.chatUnreadByChannel || {};

  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = searchParams.get("c");

  const [directory, setDirectory] = useState([]);
  const [allGroups, setAllGroups] = useState([]);
  const [filter, setFilter] = useState("");
  const [picking, setPicking] = useState(false);
  const [groupForm, setGroupForm] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listUsers()
      .then((users) => {
        if (!cancelled) setDirectory(teamDirectory(users));
      })
      .catch((err) => console.error("Team directory failed:", err));
    return () => {
      cancelled = true;
    };
  }, []);

  // Admins also see groups they're not in, so they can manage them.
  useEffect(() => {
    if (!isAdmin) return undefined;
    return subscribeAllGroups(setAllGroups, () => setAllGroups([]));
  }, [isAdmin]);

  const chats = useMemo(() => {
    const list = [...myChats];
    allGroups.forEach((g) => {
      if (!g.archived && !list.some((c) => c.id === g.id)) list.push({ ...g, notMember: true });
    });
    return list.sort((a, b) => (b.lastMillis || 0) - (a.lastMillis || 0));
  }, [myChats, allGroups]);

  const shown = chats.filter((c) => chatTitle(c, me, directory).toLowerCase().includes(filter.trim().toLowerCase()));
  const active = chats.find((c) => c.id === activeId) || null;

  function open(id) {
    setSearchParams(id ? { c: id } : {});
  }

  async function startDirect(email) {
    setPicking(false);
    setError("");
    try {
      const id = await getOrCreateDirectChat(me, email);
      open(id);
    } catch (err) {
      console.error(err);
      setError("Could not open the chat. " + (err.message || ""));
    }
  }

  const desktopPerm = hub?.desktopPerm;
  let pageCls = "ch-page";
  if (active) pageCls += " has-active";

  return (
    <AppLayout>
      <div className={pageCls}>
        {/* ---- Chat list ---- */}
        <aside className="ch-list">
          <div className="ch-list-head">
            <div className="page-title">Chat</div>
            <div className="ch-list-actions">
              <button type="button" className="ch-head-btn" onClick={() => setPicking(true)} title="New direct chat">
                <UserPlus size={14} /> New chat
              </button>
              {isAdmin && (
                <button type="button" className="ch-head-btn" onClick={() => setGroupForm({ members: [me] })} title="New group chat">
                  <Users size={14} /> New group
                </button>
              )}
            </div>
          </div>

          <div className="ch-search">
            <Search size={14} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search chats…" />
            {filter && (
              <button type="button" className="ch-icon-btn" onClick={() => setFilter("")} aria-label="Clear search">
                <X size={12} />
              </button>
            )}
          </div>

          {desktopPerm === "default" && (
            <button type="button" className="ch-desktop" onClick={hub.enableDesktop}>
              <Bell size={14} /> Turn on desktop notifications
            </button>
          )}
          {desktopPerm === "denied" && (
            <div className="ch-desktop off">
              <Bell size={14} /> Desktop notifications are blocked. Allow them for this site in your browser settings.
            </div>
          )}

          {error && <div className="form-error ch-error">{error}</div>}

          <div className="ch-items">
            {chats.length === 0 && (
              <div className="ch-list-empty">
                No chats yet. Click <b>New chat</b> to message someone.
              </div>
            )}
            {shown.map((c) => {
              const count = unread[c.id] || 0;
              const fromMe = c.lastMessageAuthorEmail === me;
              let preview = c.lastMessageText || "";
              if (preview && fromMe) preview = "You: " + preview;
              if (preview && !fromMe && c.type === "group" && c.lastMessageAuthorName) preview = c.lastMessageAuthorName.split(" ")[0] + ": " + preview;
              if (!preview) preview = c.type === "group" ? (c.members || []).length + " members" : "No messages yet";
              if (c.notMember) preview = "You're not a member";
              let cls = "ch-item";
              if (c.id === activeId) cls += " active";
              if (count > 0) cls += " unread";
              return (
                <button key={c.id} type="button" className={cls} onClick={() => open(c.id)}>
                  <Avatar chat={c} me={me} directory={directory} />
                  <span className="ch-item-text">
                    <span className="ch-item-top">
                      <span className="ch-item-name">{chatTitle(c, me, directory)}</span>
                      <span className="ch-item-time">{listTime(c.lastMillis)}</span>
                    </span>
                    <span className="ch-item-bottom">
                      <span className="ch-item-preview">{preview}</span>
                      {count > 0 && <span className="ch-badge">{count > 99 ? "99+" : count}</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* ---- Conversation ---- */}
        {active && (
          <Thread
            key={active.id}
            chat={active}
            me={me}
            actor={actor}
            directory={directory}
            isAdmin={isAdmin}
            onManage={() => setGroupForm(active)}
            onBack={() => open(null)}
          />
        )}
        {!active && (
          <section className="ch-thread ch-thread-empty">
            <div className="ch-empty">
              <MessageSquarePlus size={28} />
              <div>Select a chat, or start a new one.</div>
              <div className="ch-dim">Direct messages are private to the two of you.</div>
            </div>
          </section>
        )}
      </div>

      {picking && <NewChatModal directory={directory} me={me} onPick={startDirect} onClose={() => setPicking(false)} />}

      {groupForm && (
        <GroupModal
          group={groupForm}
          directory={directory}
          me={me}
          onSaved={(id) => {
            setGroupForm(null);
            open(id);
          }}
          onArchived={() => {
            setGroupForm(null);
            open(null);
          }}
          onClose={() => setGroupForm(null)}
        />
      )}
    </AppLayout>
  );
}

export default Chat;
