// src/finance/pages/Assets.jsx
// Asset register: company hardware, who has it, what it cost, and its warranty.

import { useState } from "react";
import { Plus, Pencil, ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { saveAsset, dateToInput } from "../services/financeDb";
import { warrantyState } from "../services/financeCalc";
import { Card, Empty, Modal, Field, Money, Pill } from "../components/ui";
import { day, ASSET_TYPES } from "../components/format";
import { useAction } from "../components/useAction";
import { toDate } from "../../utils/dates";

const typeLabel = (t) => ASSET_TYPES.find((x) => x[0] === t)?.[1] || t;

function Assets() {
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="planning" tab="assets" title="Assets & Warranties" actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add asset</button>}>
      <AssetsBody onEdit={setEditing} />
      {editing && <AssetForm asset={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

function WarrantyPill({ asset }) {
  const w = warrantyState(asset);
  if (w.level === "none") return <span className="fin-text-dim">No warranty logged</span>;
  if (w.level === "expired") return <Pill tone="bad"><ShieldX size={11} /> Expired {day(w.end)}</Pill>;
  if (w.level === "soon") return <Pill tone="warn"><ShieldAlert size={11} /> {w.days} days left</Pill>;
  return <Pill tone="ok"><ShieldCheck size={11} /> Until {day(w.end)}</Pill>;
}

function AssetsBody({ onEdit }) {
  const { data } = useFinance();
  const [filter, setFilter] = useState({ q: "", status: "active", holder: "" });
  const list = data.assets
    .filter((a) => !filter.status || a.status === filter.status)
    .filter((a) => !filter.holder || a.holderEmail === filter.holder)
    .filter((a) => !filter.q || `${a.name} ${a.model} ${a.serial} ${a.supplier}`.toLowerCase().includes(filter.q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const active = data.assets.filter((a) => a.status === "active");
  const value = active.reduce((s, a) => s + (Number(a.price) || 0), 0);
  const soon = active.filter((a) => warrantyState(a).level === "soon").length;
  const holders = [...new Map(data.assets.filter((a) => a.holderEmail).map((a) => [a.holderEmail, a.holderName])).entries()];

  return (
    <>
      <div className="fin-summary-line">{active.length} active assets · bought for <Money value={value} /> · {soon} {soon === 1 ? "warranty" : "warranties"} ending within 60 days</div>
      <div className="fin-filters">
        <input className="fin-input" placeholder="Search name, model, serial…" value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} />
        <select className="fin-input" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))}>
          <option value="active">Active</option><option value="retired">Retired / sold</option><option value="lost">Lost / stolen</option><option value="">All</option>
        </select>
        <select className="fin-input" value={filter.holder} onChange={(e) => setFilter((f) => ({ ...f, holder: e.target.value }))}>
          <option value="">Anyone</option>{holders.map(([e, n]) => <option key={e} value={e}>{n}</option>)}
        </select>
      </div>
      <Card>
        {list.length === 0 ? <Empty>No assets here. Add laptops, PCs and other hardware — or tick “Add to the asset register” when logging an expense.</Empty> : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>Asset</th><th>Type</th><th>Who has it</th><th>Bought</th><th>Warranty</th><th className="num">Price</th><th /></tr></thead>
              <tbody>
                {list.map((a) => (
                  <tr key={a.id}>
                    <td><div className="fin-cell-main">{a.name}</div><div className="fin-cell-sub">{[a.model, a.serial && `S/N ${a.serial}`].filter(Boolean).join(" · ")}</div></td>
                    <td>{typeLabel(a.type)}</td>
                    <td>{a.holderName || a.location || "Office"}</td>
                    <td className="nowrap">{day(a.purchaseDate)}{a.supplier && <div className="fin-cell-sub">{a.supplier}</div>}</td>
                    <td><WarrantyPill asset={a} />{a.warrantyProvider && <div className="fin-cell-sub">{a.warrantyProvider}{a.warrantyRef ? ` · ${a.warrantyRef}` : ""}</div>}</td>
                    <td className="num"><Money value={a.price} /></td>
                    <td className="actions"><button className="fin-icon-btn" title="Edit" onClick={() => onEdit(a)}><Pencil size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function AssetForm({ asset, onClose }) {
  const { actor, people } = useFinance();
  const [f, setF] = useState({
    name: "", type: "laptop", model: "", serial: "", supplier: "", price: "", holderEmail: "", holderName: "", location: "", condition: "good", status: "active",
    warrantyProvider: "", warrantyRef: "", warrantyNotes: "", documentUrl: "", notes: "",
    ...asset,
    purchaseDay: dateToInput(toDate(asset.purchaseDate)), warrantyEndDay: dateToInput(toDate(asset.warrantyEnd)),
  });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Modal title={asset.id ? `Edit ${asset.name}` : "Add asset"} onClose={onClose} wide>
      <div className="fin-form">
        <div className="fin-form-section">Item</div>
        <Field label="Name" half><input className="fin-input" value={f.name} onChange={set("name")} placeholder="e.g. Dell Latitude 5440" /></Field>
        <Field label="Type" half><select className="fin-input" value={f.type} onChange={set("type")}>{ASSET_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Model" half><input className="fin-input" value={f.model} onChange={set("model")} /></Field>
        <Field label="Serial number" half><input className="fin-input" value={f.serial} onChange={set("serial")} /></Field>
        <Field label="Who has it" half>
          <select className="fin-input" value={f.holderEmail} onChange={(e) => setF((x) => ({ ...x, holderEmail: e.target.value, holderName: people.find((p) => p.email === e.target.value)?.name || "" }))}>
            <option value="">Office / unassigned</option>{people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Location" half><input className="fin-input" value={f.location} onChange={set("location")} placeholder="Optional" /></Field>
        <Field label="Condition" half>
          <select className="fin-input" value={f.condition} onChange={set("condition")}><option value="new">New</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option><option value="broken">Broken</option></select>
        </Field>
        <Field label="Status" half>
          <select className="fin-input" value={f.status} onChange={set("status")}><option value="active">Active</option><option value="retired">Retired / sold</option><option value="lost">Lost / stolen</option></select>
        </Field>

        <div className="fin-form-section">Purchase</div>
        <Field label="Bought on" half><input type="date" className="fin-input" value={f.purchaseDay} onChange={set("purchaseDay")} /></Field>
        <Field label="Price (R)" half><input type="number" step="0.01" className="fin-input" value={f.price} onChange={set("price")} /></Field>
        <Field label="Supplier"><input className="fin-input" value={f.supplier} onChange={set("supplier")} /></Field>

        <div className="fin-form-section">Warranty</div>
        <Field label="Warranty ends" half><input type="date" className="fin-input" value={f.warrantyEndDay} onChange={set("warrantyEndDay")} /></Field>
        <Field label="Provider" half><input className="fin-input" value={f.warrantyProvider} onChange={set("warrantyProvider")} placeholder="e.g. Dell ProSupport" /></Field>
        <Field label="Warranty / claim reference" half><input className="fin-input" value={f.warrantyRef} onChange={set("warrantyRef")} placeholder="e.g. service tag" /></Field>
        <Field label="Document link" half hint="Link to the invoice or warranty PDF (Drive, OneDrive…)"><input className="fin-input" value={f.documentUrl} onChange={set("documentUrl")} placeholder="https://" /></Field>
        <Field label="Warranty notes"><input className="fin-input" value={f.warrantyNotes} onChange={set("warrantyNotes")} placeholder="What's covered, how to claim…" /></Field>
        <Field label="Other notes"><input className="fin-input" value={f.notes} onChange={set("notes")} /></Field>
      </div>
      {asset.documentUrl && /^https?:\/\//.test(asset.documentUrl) && <a className="fin-link" href={asset.documentUrl} target="_blank" rel="noreferrer">Open document ↗</a>}
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy} onClick={() => run(() => saveAsset(actor, f), onClose)}>{busy ? "Saving…" : "Save asset"}</button>
      </div>
    </Modal>
  );
}

export default Assets;
