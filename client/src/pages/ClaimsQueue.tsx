import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Avatar } from "../lib/Avatar";
import { Card, Chip, ErrorNote, Field, inr } from "../lib/ui";
import { FlagList, monthLabel, openBill, titleCase, tone, type Claim } from "./Reimbursements";
import "./claimsQueue.css";

type Tier = "finance" | "manager" | "ceo";
type QueueClaim = Claim & {
  employeeId: string; hasBill: boolean; isOwn: boolean; approverTier: Tier | null;
  employee: { code: string; name: string; department: string | null; photoFileId: string | null; hasManager: boolean };
  /** What the signed-in person can do with this claim now, worked out by the server. */
  actions: { verify: boolean; approve: boolean; reject: boolean; noteRequired: string | null };
};
type Action = "verify" | "approve" | "reject";
type Group = { id: string; employee: QueueClaim["employee"]; open: QueueClaim[]; decided: QueueClaim[]; forYou: number };

const isOpen = (c: QueueClaim) => ["submitted", "verified", "manager_approved"].includes(c.status);
const needsYou = (c: QueueClaim) => c.actions.verify || c.actions.approve;
const sum = (cs: QueueClaim[]) => cs.reduce((s, c) => s + c.amountPaise, 0);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** One group per employee: people with something for you first, then people with open claims, then by name. */
function groupByEmployee(claims: QueueClaim[]): Group[] {
  const m = new Map<string, Group>();
  for (const c of claims) {
    const g = m.get(c.employeeId) ?? { id: c.employeeId, employee: c.employee, open: [], decided: [], forYou: 0 };
    (isOpen(c) ? g.open : g.decided).push(c);
    if (needsYou(c)) g.forYou++;
    m.set(c.employeeId, g);
  }
  for (const g of m.values()) g.open.sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  const rank = (g: Group) => (g.forYou ? 0 : g.open.length ? 1 : 2);
  return [...m.values()].sort((a, b) => rank(a) - rank(b) || a.employee.name.localeCompare(b.employee.name));
}

/** The approval path for this claim's amount, with the step it is waiting on. */
function Steps({ c }: { c: QueueClaim }) {
  if (!c.approverTier || !isOpen(c)) return null;
  const mgr = c.employee.hasManager ? "Manager approves" : "HR approves (no manager on record)";
  const steps = ["Finance verifies", ...(c.approverTier === "finance" ? ["Finance approves"] : c.approverTier === "manager" ? [mgr] : [mgr, "CEO sign-off, recorded by HR"])];
  const at = c.status === "submitted" ? 0 : c.status === "verified" ? 1 : 2;
  return <ol className="cq-steps" aria-label="Approval steps">{steps.map((s, i) => <li key={s} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>{s}</li>)}</ol>;
}

function ClaimCard({ c, onActed }: { c: QueueClaim; onActed: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const act = useMutation({
    mutationFn: (action: Action) => api(`/reimbursement/claims/${c.id}/${action}`, { body: note.trim() ? { note: note.trim() } : {} }),
    onSuccess: () => { setNote(""); onActed(); return qc.invalidateQueries({ queryKey: ["reimb-queue"] }); },
  });
  const { verify, approve, reject, noteRequired } = c.actions;
  return (
    <article className="cq-card" aria-label={`${titleCase(c.category)} claim, ${inr(c.amountPaise)}`}>
      <div className="cq-top"><span className="cq-amt">{inr(c.amountPaise)}</span><Chip tone={tone(c.status)}>{titleCase(c.status)}</Chip></div>
      <div>
        <div className="k">{titleCase(c.category)}{c.mode ? ` · ${titleCase(c.mode)}` : ""}{c.distanceKm ? ` · ${c.distanceKm} km` : ""}</div>
        <div className="cq-desc">{c.description}</div>
        <div className="k">{c.expenseDate} · {monthLabel(c.month)}</div>
        <FlagList flags={c.policyFlags} />
        {c.decisionNote && <div className="k" style={{ marginTop: 4 }}>Note: {c.decisionNote}</div>}
      </div>
      {c.hasBill ? <div><button className="btn sm" onClick={() => openBill(c.id)}>View bill</button></div> : <div className="k">No bill attached</div>}
      <Steps c={c} />
      {(verify || approve || reject) && (
        <div className="cq-foot">
          <Field label={noteRequired ? "Note (required to approve or reject)" : "Note (required to reject)"}><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
          {noteRequired && <div className="k" style={{ marginTop: 4 }}>{noteRequired}.</div>}
          <div className="form-actions">
            {verify && <button className="btn p" disabled={act.isPending} onClick={() => act.mutate("verify")}>Verify</button>}
            {approve && <button className="btn p" disabled={act.isPending || (!!noteRequired && !note.trim())} onClick={() => act.mutate("approve")}>Approve</button>}
            {reject && <button className="btn" disabled={act.isPending || note.trim().length < 3} title="Enter a note of at least 3 characters to reject" onClick={() => act.mutate("reject")}>Reject</button>}
          </div>
        </div>
      )}
      {isOpen(c) && c.isOwn && <div className="k cq-foot">This is your own claim, so someone else has to act on it.</div>}
      <ErrorNote error={act.error} />
    </article>
  );
}

function EmployeePanel({ g, expanded, onToggle, onActed }: { g: Group; expanded: boolean; onToggle: () => void; onActed: () => void }) {
  const [showDecided, setShowDecided] = useState(false);
  const decidedVisible = showDecided || !g.open.length;
  const approved = g.decided.filter((c) => c.status !== "rejected");
  return (
    <section className="cq-emp">
      <button className="cq-head" aria-expanded={expanded} aria-controls={`cq-${g.id}`} onClick={onToggle}>
        <Avatar name={g.employee.name} fileId={g.employee.photoFileId} />
        <span className="cq-who"><b>{g.employee.name}</b><span className="k">{g.employee.code}{g.employee.department ? ` · ${g.employee.department}` : ""}</span></span>
        <span className="cq-sum">
          {g.forYou > 0 && <Chip tone="warn">{g.forYou} for you to act on</Chip>}
          {g.open.length > 0 && <span className="cq-num"><b>{inr(sum(g.open))}</b><span className="k">{plural(g.open.length, "open claim")}</span></span>}
          {approved.length > 0 && <span className="cq-num"><b>{inr(sum(approved))}</b><span className="k">{approved.length} approved or paid</span></span>}
          <i className="cq-caret" aria-hidden="true">▾</i>
        </span>
      </button>
      {expanded && (
        <div className="cq-body" id={`cq-${g.id}`}>
          <div className="cq-cards">{[...g.open, ...(decidedVisible ? g.decided : [])].map((c) => <ClaimCard key={c.id} c={c} onActed={onActed} />)}</div>
          {g.open.length > 0 && g.decided.length > 0 && <button className="btn sm cq-more" onClick={() => setShowDecided(!showDecided)}>{showDecided ? "Hide" : "Show"} {plural(g.decided.length, "decided claim")}</button>}
        </div>
      )}
    </section>
  );
}

export default function ClaimsQueue() {
  const [status, setStatus] = useState("");
  // Panels the person has opened or closed; the rest are open when they hold something for that person to act on.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const list = useQuery({ queryKey: ["reimb-queue", status], queryFn: () => api<QueueClaim[]>(`/reimbursement/claims${status ? `?status=${status}` : ""}`) });
  const setOpen = (id: string, open: boolean) => setToggled((t) => ({ ...t, [id]: open }));
  const groups = groupByEmployee(list.data ?? []);
  return (
    <Card className="cq">
      <div className="pagehead"><h2 style={{ margin: 0 }}>Claims queue</h2>
        <div style={{ minWidth: 200 }}><Field label="Status"><select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>{["submitted", "verified", "manager_approved", "approved", "rejected", "paid"].map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</select></Field></div></div>
      <p className="k">Claims are grouped by employee. Each card shows who approves that amount and which step it is on. You see buttons only for the steps you can take, and never on your own claim.</p>
      <ErrorNote error={list.error} />
      {list.isLoading ? <p>Loading…</p> : !groups.length ? !list.error && <p className="k">Nothing here.</p> : groups.map((g) => {
        const expanded = toggled[g.id] ?? g.forYou > 0;
        return <EmployeePanel key={g.id} g={g} expanded={expanded} onToggle={() => setOpen(g.id, !expanded)} onActed={() => setOpen(g.id, true)} />;
      })}
    </Card>
  );
}
