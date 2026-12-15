import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { ErrorNote } from "../lib/ui";
import { Story, Modal, celebrate, confetti } from "../lib/gz";
import "./birthdays.css";

/**
 * Birthdays on Home: a flashing banner on the day, every birthday in the next 45 days (soonest first),
 * "Party?" asks, closed-group surprise plans, and a one-time ask to show your own birthday.
 */
export type BdayEv = { id: string; name: string; kind: string; date: string; inDays: number; years?: number; photoFileId?: string | null };
type Asks = Record<string, { count: number; mine: boolean; names: string[] }>;
type Guest = { id: string; name: string; photoFileId: string | null; rsvp: string };
type Plan = {
  id: string; title: string; whenText: string; place: string | null; note: string | null; surprise: boolean; iPlanned: boolean; myRsvp: string;
  honoree: { id: string; name: string; photoFileId: string | null; birthday: string }; planner: { id: string; name: string }; guests: Guest[];
};
type Dir = { id: string; fullName: string; department: string | null; status?: string };

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dLabel = (md: string) => `${Number(md.slice(3, 5))} ${MON[Number(md.slice(0, 2)) - 1]}`;
const first = (n: string) => n.split(" ")[0];
const when = (n: number) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`);
const names = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, 2).join(", ")} and ${xs.length - 2} more`);

function usePartyAsks(ids: string[]) {
  return useQuery({ queryKey: ["party-asks", ids.join(",")], enabled: ids.length > 0, queryFn: () => api<Asks>(`/celebrations/party-asks?ids=${ids.join(",")}`) });
}
function usePartyAsk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { honoreeId: string; ask: boolean; name: string }) => api("/celebrations/party-asks", { body: { honoreeId: v.honoreeId, ask: v.ask } }),
    onSuccess: (_r, v) => { qc.invalidateQueries({ queryKey: ["party-asks"] }); if (v.ask) celebrate(`Party request sent to ${first(v.name)}`, "They'll see you're up for it", true); },
  });
}

/** The person's own birthday banner, with who is asking for a party. */
function MyDay({ ev, asks, onPlan }: { ev: BdayEv; asks?: Asks[string]; onPlan: () => void }) {
  return (
    <section className="bday-blast" aria-label="Your birthday">
      <span className="bday-spark" aria-hidden="true" />
      <Story name={ev.name} fileId={ev.photoFileId} size={84} />
      <div style={{ flex: "1 1 260px", minWidth: 0, position: "relative" }}>
        <span className="bday-tag">It's your day</span>
        <h2 className="bday-h">Happy birthday, {first(ev.name)}! 🎂</h2>
        <p className="bday-sub">{asks?.count ? `${names(asks.names)} ${asks.count === 1 ? "is" : "are"} asking for a party 👀` : "The team can see it's your birthday today. Have the best one."}</p>
      </div>
      <div className="bday-actions"><button className="gz-btn white" onClick={onPlan}>Plan my party 🎉</button><Link className="gz-btn ghost" href="/kudos">See my wishes</Link></div>
    </section>
  );
}

/** A colleague's birthday today: flashing, with wishes, a party ask and a surprise plan. */
function TheirDay({ ev, asks, onPlan }: { ev: BdayEv; asks?: Asks[string]; onPlan: () => void }) {
  const ask = usePartyAsk();
  return (
    <section className="bday-blast" aria-label={`${ev.name}'s birthday`}>
      <span className="bday-spark" aria-hidden="true" />
      <Story name={ev.name} fileId={ev.photoFileId} size={84} />
      <div style={{ flex: "1 1 260px", minWidth: 0, position: "relative" }}>
        <span className="bday-tag"><span className="gz-live" /> Birthday today</span>
        <h2 className="bday-h">It's {first(ev.name)}'s birthday! 🎂</h2>
        <p className="bday-sub">{asks?.count ? `${asks.count} ${asks.count === 1 ? "person is" : "people are"} asking for a party 🎉` : "Be the first to wish them."}</p>
        <ErrorNote error={ask.error} />
      </div>
      <div className="bday-actions">
        <Link className="gz-btn white" href={`/kudos?to=${ev.id}&value=Wishes`}>Send wishes</Link>
        <button className={"gz-btn ghost" + (asks?.mine ? " on" : "")} aria-pressed={!!asks?.mine} disabled={ask.isPending} onClick={() => ask.mutate({ honoreeId: ev.id, ask: !asks?.mine, name: ev.name })}>
          {asks?.mine ? "Party asked ✓" : "Party? 🥳"}</button>
        <button className="gz-btn ghost" onClick={onPlan}>Plan a surprise 🤫</button>
      </div>
    </section>
  );
}

function PlanModal({ ev, myId, onClose }: { ev: BdayEv; myId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const self = ev.id === myId;
  const dir = useQuery({ queryKey: ["employees"], queryFn: () => api<{ employees: Dir[] }>("/employees") });
  const [f, setF] = useState({ title: self ? "My birthday treat" : `${first(ev.name)}'s birthday surprise`, whenText: "", place: "", note: "" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const people = (dir.data?.employees ?? []).filter((p) => p.id !== myId && (self || p.id !== ev.id) && p.status !== "exited" && p.fullName.toLowerCase().includes(q.trim().toLowerCase()));
  const save = useMutation({
    mutationFn: () => api("/celebrations", { body: { honoreeId: ev.id, ...f, place: f.place || null, note: f.note || null, inviteeIds: [...picked] } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["celebrations"] }); onClose(); celebrate(self ? "Party's on!" : "Surprise planned 🤫", `${picked.size} invited. Only they can see it${self ? "" : `, not ${first(ev.name)}`}.`, true); },
  });
  const flip = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  return (
    <Modal title={self ? "Plan my party" : `Plan a surprise for ${first(ev.name)}`} onClose={onClose}>
      <form className="bday-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="k" style={{ margin: 0 }}>{self ? "A closed group: only the people you pick see it." : `A closed group: only you and the people you pick see it. ${first(ev.name)} won't be told or invited.`} Birthday: {dLabel(ev.date)}.</p>
        <label className="fld"><span>What</span><input required minLength={2} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <div className="bday-row">
          <label className="fld"><span>When</span><input required minLength={2} maxLength={120} placeholder="Fri 5 pm, after stand-up" value={f.whenText} onChange={(e) => setF({ ...f, whenText: e.target.value })} /></label>
          <label className="fld"><span>Where</span><input maxLength={160} placeholder="Pantry, cafe, video call" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
        </div>
        <label className="fld"><span>Note for the group</span><textarea rows={2} maxLength={600} placeholder="Cake, card, who brings what" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <div className="fld"><span>Invite ({picked.size})</span>
          <input type="search" placeholder="Search colleagues" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search colleagues" />
          <div className="bday-pick">
            {people.map((p) => <label key={p.id} className={"bday-chip" + (picked.has(p.id) ? " on" : "")}><input type="checkbox" checked={picked.has(p.id)} onChange={() => flip(p.id)} />{p.fullName}</label>)}
            {dir.data && !people.length && <span className="k">No one matches.</span>}
          </div>
        </div>
        <ErrorNote error={save.error ?? dir.error} />
        <div style={{ display: "flex", gap: 8 }}><button className="gz-btn primary" disabled={save.isPending || !picked.size}>{save.isPending ? "Saving…" : "Create the group"}</button><button type="button" className="gz-btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

const RSVP_LABEL: Record<string, string> = { going: "Going", maybe: "Maybe", no: "Can't make it" };
/** Celebrations I plan or am invited to. Only the group sees these. */
function MyPlans() {
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ["celebrations"], queryFn: () => api<Plan[]>("/celebrations") });
  const rsvp = useMutation({ mutationFn: (v: { id: string; rsvp: string }) => api(`/celebrations/${v.id}/rsvp`, { method: "PUT", body: { rsvp: v.rsvp } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["celebrations"] }) });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/celebrations/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["celebrations"] }) });
  if (!plans.data?.length) return null;
  return (
    <section className="gz-card gz-pop bday-plans">
      <b style={{ fontSize: 16 }}>Celebrations you're in on 🤫</b>
      {plans.data.map((p) => {
        const going = p.guests.filter((g) => g.rsvp === "going");
        return (
          <div key={p.id} className="bday-plan">
            <Story name={p.honoree.name} fileId={p.honoree.photoFileId} size={44} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: "block" }}>{p.title}</b>
              <span className="k">{p.whenText}{p.place ? ` · ${p.place}` : ""} · {first(p.honoree.name)}'s birthday {dLabel(p.honoree.birthday.slice(5))}{p.surprise ? " · surprise" : ""}</span>
              {p.note && <div style={{ fontSize: 13, marginTop: 4, whiteSpace: "pre-wrap" }}>{p.note}</div>}
              <div className="k" style={{ marginTop: 4 }}>Planned by {p.iPlanned ? "you" : first(p.planner.name)} · {going.length} going of {p.guests.length}: {p.guests.map((g) => first(g.name)).join(", ")}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                {Object.entries(RSVP_LABEL).map(([k, l]) => <button key={k} className={"bday-chip" + (p.myRsvp === k ? " on" : "")} aria-pressed={p.myRsvp === k} disabled={rsvp.isPending} onClick={() => rsvp.mutate({ id: p.id, rsvp: k })}>{l}</button>)}
                {p.iPlanned && <button className="bday-chip" disabled={cancel.isPending} onClick={() => cancel.mutate(p.id)}>Call it off</button>}
              </div>
            </div>
          </div>);
      })}
      <ErrorNote error={plans.error ?? rsvp.error ?? cancel.error} />
    </section>
  );
}

/** One-time nudge to show your own birthday. Saying no is recorded and never asked again here. */
type Consent = { key: string; status: string };
function ShowMyBirthdayAsk() {
  const qc = useQueryClient();
  const c = useQuery({ queryKey: ["my-consents"], queryFn: () => api<Consent[]>("/me/consents") });
  const set = useMutation({
    mutationFn: (granted: boolean) => api("/me/consents/show_birthday", { method: "PUT", body: { granted, noticeVersion: "birthday-v1" } }),
    onSuccess: (_r, granted) => { for (const k of ["my-consents", "consents", "home"]) qc.invalidateQueries({ queryKey: [k] }); if (granted) celebrate("You're on the birthday list 🎂", "Only the day and month show, never the year", true); },
  });
  if (c.data?.find((x) => x.key === "show_birthday")?.status !== "not_set") return null;
  return (
    <section className="gz-card bday-ask">
      <b style={{ fontSize: 16 }}>Want the team to celebrate you? 🎂</b>
      <span style={{ fontSize: 14 }}>Show the day and month of your birthday (never the year) on Home, so colleagues can wish you and plan something. If your real birthday differs from your documents, add it under Edit profile. You can change this any time in My privacy.</span>
      <ErrorNote error={set.error} />
      <div style={{ display: "flex", gap: 8 }}><button className="gz-btn primary" disabled={set.isPending} onClick={() => set.mutate(true)}>Yes, show it</button><button className="gz-btn" disabled={set.isPending} onClick={() => set.mutate(false)}>No thanks</button></div>
    </section>
  );
}

/** Flashing banners for today's birthdays. Confetti once a day. */
export function BirthdayBanners({ today, birthdays, myId }: { today: string; birthdays: BdayEv[]; myId: string | null }) {
  const todays = birthdays.filter((b) => b.inDays === 0);
  const asks = usePartyAsks(todays.map((b) => b.id));
  const [plan, setPlan] = useState<BdayEv | null>(null);
  useEffect(() => {
    if (!todays.length) return;
    const k = `bday-confetti:${today}`;
    if (localStorage.getItem(k)) return;
    localStorage.setItem(k, "1"); confetti();
  }, [today, todays.length]);
  if (!todays.length) return null;
  return <>
    {todays.map((b) => b.id === myId ? <MyDay key={b.id} ev={b} asks={asks.data?.[b.id]} onPlan={() => setPlan(b)} /> : <TheirDay key={b.id} ev={b} asks={asks.data?.[b.id]} onPlan={() => setPlan(b)} />)}
    {plan && myId && <PlanModal ev={plan} myId={myId} onClose={() => setPlan(null)} />}
  </>;
}

/** Every birthday and work anniversary in the next 45 days, soonest first. One compact row each; the first 5, then "Show all". */
export function ComingUp({ events, myId }: { events: BdayEv[]; myId: string | null }) {
  const soon = events.filter((e) => e.inDays > 0);
  const bdayIds = soon.filter((e) => e.kind === "birthday" && e.id !== myId).map((e) => e.id);
  const asks = usePartyAsks(bdayIds);
  const ask = usePartyAsk();
  const [plan, setPlan] = useState<BdayEv | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? soon : soon.slice(0, 5);
  return (
    <section className="gz-card gz-pop bday-soon">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}><b style={{ fontSize: 16 }}>Coming up</b><span className="k">Next 45 days</span></div>
      {!soon.length && <span className="k">No birthdays or work anniversaries in the next 45 days.</span>}
      {shown.map((e) => {
        const bday = e.kind === "birthday", a = asks.data?.[e.id], mine = e.id === myId;
        return (
          <div key={e.kind + e.id} className={"bday-item" + (bday && e.inDays <= 7 ? " near" : "")}>
            <Story name={e.name} fileId={e.photoFileId} size={36} />
            <span className="bday-who">
              <b>{mine ? "You" : e.name} {bday ? "🎂" : "🎉"}</b>
              <span className="k"><span className={"bday-when" + (e.inDays <= 7 ? " hot" : "")}>{when(e.inDays)}</span> {dLabel(e.date)}{bday ? "" : ` · ${e.years} yr${e.years === 1 ? "" : "s"} here`}{a?.count ? ` · ${a.count} 🥳` : ""}</span>
            </span>
            {bday && !mine && <>
              <button className={"bday-ico" + (a?.mine ? " on" : "")} aria-pressed={!!a?.mine} title={a?.mine ? "You asked for a party (tap to undo)" : "Ask for a party"} aria-label={`Ask ${first(e.name)} for a party`} disabled={ask.isPending} onClick={() => ask.mutate({ honoreeId: e.id, ask: !a?.mine, name: e.name })}>🥳</button>
              <button className="bday-ico" title="Plan a surprise" aria-label={`Plan a surprise for ${first(e.name)}`} onClick={() => setPlan(e)}>🤫</button>
            </>}
            {!bday && <Link className="bday-ico" title="Say congrats" aria-label={`Say congrats to ${first(e.name)}`} href={`/kudos?to=${e.id}&value=Wishes`}>👏</Link>}
          </div>);
      })}
      {bdayIds.length > 0 && <span className="k" style={{ fontSize: 12 }}>🥳 ask for a party · 🤫 plan a surprise (only invitees see it)</span>}
      {soon.length > 5 && <button className="bday-chip" style={{ alignSelf: "flex-start" }} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${soon.length}`}</button>}
      <ErrorNote error={ask.error} />
      {plan && myId && <PlanModal ev={plan} myId={myId} onClose={() => setPlan(null)} />}
    </section>
  );
}

export { MyPlans, ShowMyBirthdayAsk };
