// src/components/leads/LeadsList.jsx
// List view: rows tinted by status colour, optional group headers.

import { LEAD_STATUSES, STATUS_MAP } from "../../content/leadsConfig";
import { followUpState, formatRand } from "../../utils/leads";
import { Assignee, ContactActions, FollowUpBadge, PriorityBadge, ProjectChips, TypeBadge } from "./LeadsShared";

function LeadRow({ lead, directory, onOpen, onStatusChange, onEmail, onContact }) {
  const s = STATUS_MAP[lead.status] || STATUS_MAP.new;
  const follow = followUpState(lead);
  let cls = "leads-row status-" + s.id;
  if (follow === "overdue") cls += " is-overdue";

  return (
    <div
      className={cls}
      style={{ "--c": s.color }}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(lead.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen(lead.id);
      }}
    >
      <div className="leads-cell leads-cell-name">
        <div className="leads-name-line">
          <span className="leads-name">{lead.name}</span>
          <TypeBadge type={lead.type} />
        </div>
        <div className="leads-sub">
          {lead.contactPerson && <span>{lead.contactPerson}</span>}
          <span className="leads-sub-loc">{lead.location}</span>
        </div>
      </div>

      <div className="leads-cell leads-cell-projects">
        <ProjectChips projects={lead.projects} />
      </div>

      <div className="leads-cell leads-cell-priority">
        <PriorityBadge priority={lead.priority} />
      </div>

      <div className="leads-cell leads-cell-assigned">
        <Assignee email={lead.assignedTo} directory={directory} />
      </div>

      <div className="leads-cell leads-cell-value">{formatRand(lead.value)}</div>

      <div className="leads-cell leads-cell-follow">
        <FollowUpBadge lead={lead} />
      </div>

      <div className="leads-cell leads-cell-status" onClick={(e) => e.stopPropagation()}>
        <select
          className="leads-status-select"
          value={lead.status}
          onChange={(e) => onStatusChange(lead, e.target.value)}
          aria-label={"Status of " + lead.name}
        >
          {LEAD_STATUSES.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      <div className="leads-cell leads-cell-actions">
        <ContactActions lead={lead} onEmail={() => onEmail(lead)} onContact={(ch, num) => onContact(lead, ch, num)} />
      </div>
    </div>
  );
}

function LeadsList({ groups, directory, onOpen, onStatusChange, onEmail, onContact }) {
  return (
    <div className="leads-list">
      <div className="leads-row leads-row-header">
        <div className="leads-cell leads-cell-name">Lead</div>
        <div className="leads-cell leads-cell-projects">Projects</div>
        <div className="leads-cell leads-cell-priority">Priority</div>
        <div className="leads-cell leads-cell-assigned">Assigned</div>
        <div className="leads-cell leads-cell-value">Value</div>
        <div className="leads-cell leads-cell-follow">Follow-up</div>
        <div className="leads-cell leads-cell-status">Status</div>
        <div className="leads-cell leads-cell-actions">Contact</div>
      </div>

      {groups.map((g) => (
        <section key={g.key} className="leads-group">
          {g.label && (
            <div className="leads-group-head" style={{ "--c": g.color || "var(--cf-text-dim)" }}>
              <span className="leads-dot" />
              <span className="leads-group-label">{g.label}</span>
              <span className="leads-group-count">{g.items.length}</span>
            </div>
          )}
          {g.items.map((lead) => (
            <LeadRow
              key={g.key + "-" + lead.id}
              lead={lead}
              directory={directory}
              onOpen={onOpen}
              onStatusChange={onStatusChange}
              onEmail={onEmail}
              onContact={onContact}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

export default LeadsList;
