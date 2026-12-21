// src/components/leads/LeadsBoard.jsx
// Kanban view: one column per status. Drag a card to another column to
// change its status (every move is logged on the lead).

import { useState } from "react";
import { LEAD_STATUSES } from "../../content/leadsConfig";
import { followUpState, formatRand } from "../../utils/leads";
import { Assignee, ContactActions, FollowUpBadge, PriorityBadge, ProjectChips, TypeBadge } from "./LeadsShared";

function LeadsBoard({ leads, visibleStatuses, directory, onOpen, onStatusChange, onEmail, onContact }) {
  const [dragId, setDragId] = useState(null);
  const [overCol, setOverCol] = useState(null);

  const columns = LEAD_STATUSES.filter((s) => visibleStatuses.length === 0 || visibleStatuses.includes(s.id));

  function handleDrop(e, statusId) {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || dragId;
    const lead = leads.find((l) => l.id === id);
    setOverCol(null);
    setDragId(null);
    if (lead && lead.status !== statusId) onStatusChange(lead, statusId);
  }

  return (
    <div className="leads-board">
      {columns.map((s) => {
        const items = leads.filter((l) => l.status === s.id);
        const total = items.reduce((sum, l) => sum + (Number(l.value) || 0), 0);
        let colCls = "leads-col status-" + s.id;
        if (overCol === s.id) colCls += " drag-over";

        return (
          <div
            key={s.id}
            className={colCls}
            style={{ "--c": s.color }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (overCol !== s.id) setOverCol(s.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(null);
            }}
            onDrop={(e) => handleDrop(e, s.id)}
          >
            <div className="leads-col-head">
              <span className="leads-dot" />
              <span className="leads-col-title">{s.label}</span>
              <span className="leads-group-count">{items.length}</span>
            </div>
            {total > 0 && <div className="leads-col-total">{formatRand(total)}</div>}

            <div className="leads-col-body">
              {items.length === 0 && <div className="leads-col-empty">Drop leads here</div>}
              {items.map((lead) => {
                let cardCls = "leads-card";
                if (dragId === lead.id) cardCls += " dragging";
                if (followUpState(lead) === "overdue") cardCls += " is-overdue";
                return (
                  <div
                    key={lead.id}
                    className={cardCls}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", lead.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragId(lead.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverCol(null);
                    }}
                    onClick={() => onOpen(lead.id)}
                  >
                    <div className="leads-card-top">
                      <span className="leads-name">{lead.name}</span>
                      <PriorityBadge priority={lead.priority} />
                    </div>
                    <div className="leads-sub">
                      <TypeBadge type={lead.type} />
                      <span className="leads-sub-loc">{lead.location}</span>
                    </div>
                    <ProjectChips projects={lead.projects} />
                    <div className="leads-card-foot">
                      <Assignee email={lead.assignedTo} directory={directory} />
                      <span className="leads-card-value">{formatRand(lead.value)}</span>
                    </div>
                    <div className="leads-card-foot">
                      <FollowUpBadge lead={lead} />
                      <ContactActions
                        lead={lead}
                        onEmail={() => onEmail(lead)}
                        onContact={(ch, num) => onContact(lead, ch, num)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default LeadsBoard;
