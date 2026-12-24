import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { Card, ErrorNote, Field } from "./ui";
import { digitallySignable, signatoryLabel, SIGNATORY_ROLES, type SignatoryRole } from "../../../shared/hr/letters";

type Person = { email: string; name: string };
type Seat = { role: SignatoryRole; label: string; holder: Person | null; mine: boolean; options: Person[] };
export type SignInfo = { signatoryRole?: SignatoryRole | null; signature?: { role: SignatoryRole; name: string; email: string; at: string; hash: string } | null };
type SignableLetter = SignInfo & { id: string; type: string; refNo: string; status: string };

export const useSeats = () => useQuery({ queryKey: ["letter-signatories"], queryFn: () => api<Seat[]>("/letters/signatories"), staleTime: 60_000 });
const when = (s: string) => new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

/** Dropdown: no digital signature, HR Head, Finance Head or CEO. Roles with nobody named cannot be picked. */
export function SignatorySelect({ value, onChange, disabled, ariaLabel }: { value: SignatoryRole | null; onChange: (r: SignatoryRole | null) => void; disabled?: boolean; ariaLabel?: string }) {
  const seats = useSeats();
  return <select aria-label={ariaLabel} value={value ?? ""} disabled={disabled} onChange={(e) => onChange((e.target.value || null) as SignatoryRole | null)}>
    <option value="">No digital signature</option>
    {SIGNATORY_ROLES.map((s) => { const h = seats.data?.find((x) => x.role === s.key)?.holder; return <option key={s.key} value={s.key} disabled={!h && value !== s.key}>{s.label}{h ? `: ${h.name}` : seats.data ? " (not set)" : ""}</option>; })}
  </select>;
}

/** Under the status chip: who signed, or who still has to. */
export function SignStatus({ l }: { l: SignableLetter }) {
  if (l.signature) return <div className="k" title={`SHA-256: ${l.signature.hash}`}><span aria-hidden="true" style={{ color: "#1f9d61", fontWeight: 700 }}>✓</span> Signed by {l.signature.name}, {signatoryLabel(l.signature.role)}<br />{when(l.signature.at)}</div>;
  return l.signatoryRole && l.status !== "void" ? <div className="k">To be signed by {signatoryLabel(l.signatoryRole)}</div> : null;
}

/** True when the letter is approved and this user is the one who has to sign it. */
export const mySignature = (l: SignableLetter, seats: Seat[] | undefined) => l.status === "approved" && !l.signature && !!l.signatoryRole && !!seats?.find((s) => s.role === l.signatoryRole)?.mine;

/** Signatory picker (HR, before signing) and the Sign button for the person named. */
export function SignControls({ l, canChoose, onDone }: { l: SignableLetter; canChoose: boolean; onDone: () => void }) {
  const seats = useSeats();
  const choose = useMutation({ mutationFn: (role: SignatoryRole | null) => api(`/letters/${l.id}/signatory`, { method: "PUT", body: { role } }), onSuccess: onDone });
  const sign = useMutation({ mutationFn: () => api(`/letters/${l.id}/sign`, { method: "POST", body: {} }), onSuccess: onDone });
  if (!digitallySignable(l.type) || l.signature || !["draft", "pending_approval", "approved"].includes(l.status)) return null;
  return <>
    {canChoose && <span style={{ minWidth: 190 }}><SignatorySelect ariaLabel={`Digital signature on ${l.refNo}`} value={l.signatoryRole ?? null} disabled={choose.isPending} onChange={(r) => choose.mutate(r)} /></span>}
    {mySignature(l, seats.data) && <button className="btn p" disabled={sign.isPending} onClick={() => { if (window.confirm(`Sign ${l.refNo} digitally as ${signatoryLabel(l.signatoryRole!)}? Your name, login and the date and time are printed on the letter. This cannot be undone.`)) sign.mutate(); }}>Sign digitally</button>}
    <ErrorNote error={choose.error ?? sign.error} />
  </>;
}
/** An approved letter with a signatory can be issued only once it is signed. */
export const waitsForSignature = (l: SignInfo) => !!l.signatoryRole && !l.signature;

/** The CEO names one person for each signatory role. */
export function SignatorySeats({ ceo }: { ceo: boolean }) {
  const qc = useQueryClient();
  const seats = useSeats();
  const save = useMutation({ mutationFn: (b: { role: SignatoryRole; email: string | null }) => api("/letters/signatories", { method: "PUT", body: b }), onSuccess: () => qc.invalidateQueries({ queryKey: ["letter-signatories"] }) });
  return <Card><h2>Digital signatories</h2>
    <p className="k">{ceo ? "Choose who signs offer letters and asset agreements. Each person signs from their own login. The lists show people who hold the matching role in Roles and access." : "Only the CEO can change who signs."}</p>
    <ErrorNote error={seats.error} />
    <div className="grid">{(seats.data ?? []).map((s) => <Field key={s.role} label={s.label}>{ceo
      ? <select value={s.holder?.email ?? ""} disabled={save.isPending} onChange={(e) => save.mutate({ role: s.role, email: e.target.value || null })}><option value="">Not set</option>{s.options.map((o) => <option key={o.email} value={o.email}>{o.name === o.email ? o.email : `${o.name} (${o.email})`}</option>)}</select>
      : <input disabled value={s.holder?.name ?? "Not set"} />}</Field>)}</div>
    <ErrorNote error={save.error} /></Card>;
}
