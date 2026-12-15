import { Router } from "express";
import { z } from "zod";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db, schema as S } from "../db";
import { wrap, parse, HttpError } from "./util";
import { selfId, requireHr, istDate, idParam } from "../lib/routeHelpers";
import { subjectOf } from "../lib/vibe";
import { birthdayReason, celebrationMD, celebratableOn, BIRTHDAY_REASON_TEXT, MAX_INVITEES, RSVPS } from "../../shared/hr/celebrations";

/**
 * Birthday celebrations.
 * - Anyone can ask a colleague "party?" for a birthday that is on the Home page. The birthday person sees who asked.
 * - Anyone can plan a closed-group celebration and invite chosen colleagues. Only the planner and the invitees see it;
 *   when someone else plans it, the birthday person is never invited or told (a surprise). HR and dashboards never see it.
 * - Everything here needs the birthday person to have chosen to show their birthday (show_birthday consent).
 * - HR gets a birthday check that says why a birthday is or is not on the Home page.
 */
const r = Router();
const uuid = z.string().uuid();

async function birthdayConsent(employeeIds: string[]) {
  if (!employeeIds.length) return new Map<string, "granted" | "withdrawn">();
  const rows = await db.select({ subjectId: S.consentEvents.subjectId, status: S.consentEvents.status }).from(S.consentEvents)
    .where(and(eq(S.consentEvents.purposeKey, "show_birthday"), inArray(S.consentEvents.subjectId, employeeIds.map(subjectOf)))).orderBy(desc(S.consentEvents.at));
  const m = new Map<string, "granted" | "withdrawn">();
  for (const x of rows) { const id = x.subjectId.slice(4); if (!m.has(id)) m.set(id, x.status as "granted" | "withdrawn"); }
  return m;
}

/** The birthday a colleague can celebrate now, or a 400 that says why not. */
async function celebratable(honoreeId: string) {
  const [e] = await db.select({ id: S.employees.id, fullName: S.employees.fullName, dob: S.employees.dob, actualBirthday: S.employees.actualBirthday, status: S.employees.status })
    .from(S.employees).where(eq(S.employees.id, honoreeId)).limit(1);
  if (!e || e.status === "exited") throw new HttpError(404, "Not found");
  const md = celebrationMD(e.dob, e.actualBirthday);
  if (!md || (await birthdayConsent([e.id])).get(e.id) !== "granted") throw new HttpError(400, "This birthday is not shared");
  const on = celebratableOn(istDate(), md);
  if (!on) throw new HttpError(400, "This birthday is not coming up yet");
  return { ...e, on, year: Number(on.slice(0, 4)) };
}

// ---------- party asks ----------
r.get("/celebrations/party-asks", wrap(async (req, res) => {
  const me = selfId(req);
  const ids = String(req.query.ids ?? "").split(",").filter((x) => uuid.safeParse(x).success).slice(0, 100);
  if (!ids.length) return res.json({});
  const today = istDate(), y = Number(today.slice(0, 4));
  const rows = await db.select({ honoreeId: S.partyAsks.honoreeId, year: S.partyAsks.year, fromId: S.partyAsks.fromEmployeeId, name: S.employees.fullName })
    .from(S.partyAsks).innerJoin(S.employees, eq(S.employees.id, S.partyAsks.fromEmployeeId))
    .where(and(inArray(S.partyAsks.honoreeId, ids), inArray(S.partyAsks.year, [y, y + 1, y - 1]))).orderBy(S.partyAsks.createdAt);
  const emps = await db.select({ id: S.employees.id, dob: S.employees.dob, actualBirthday: S.employees.actualBirthday }).from(S.employees).where(inArray(S.employees.id, ids));
  const shared = await birthdayConsent(emps.map((e) => e.id));
  const out: Record<string, { count: number; mine: boolean; names: string[] }> = {};
  for (const e of emps) {
    if (shared.get(e.id) !== "granted") continue; // withdrawn: nothing about their birthday is shown any more
    const md = celebrationMD(e.dob, e.actualBirthday); const on = md && celebratableOn(today, md);
    if (!on) continue;
    const mine = rows.filter((x) => x.honoreeId === e.id && x.year === Number(on.slice(0, 4)));
    // Names of who asked: shown to the birthday person; everyone else sees first names too, as on the kudos wall.
    out[e.id] = { count: mine.length, mine: mine.some((x) => x.fromId === me), names: mine.map((x) => x.name.split(" ")[0]) };
  }
  res.json(out);
}));

r.post("/celebrations/party-asks", wrap(async (req, res) => {
  const me = selfId(req);
  const b = parse(z.object({ honoreeId: uuid, ask: z.boolean() }).strict(), req.body);
  if (b.honoreeId === me) throw new HttpError(400, "You can't ask yourself for a party");
  const h = await celebratable(b.honoreeId);
  if (b.ask) await db.insert(S.partyAsks).values({ honoreeId: h.id, year: h.year, fromEmployeeId: me }).onConflictDoNothing();
  else await db.delete(S.partyAsks).where(and(eq(S.partyAsks.honoreeId, h.id), eq(S.partyAsks.year, h.year), eq(S.partyAsks.fromEmployeeId, me)));
  res.json({ ok: true });
}));

// ---------- closed-group celebrations ----------
const planInput = z.object({
  honoreeId: uuid, title: z.string().trim().min(2).max(120), whenText: z.string().trim().min(2).max(120),
  place: z.string().trim().max(160).optional().nullable(), note: z.string().trim().max(600).optional().nullable(),
  inviteeIds: z.array(uuid).max(MAX_INVITEES),
}).strict();

r.post("/celebrations", wrap(async (req, res) => {
  const me = selfId(req);
  const b = parse(planInput, req.body);
  const h = await celebratable(b.honoreeId);
  const selfPlan = h.id === me;
  // A surprise stays a surprise: the birthday person cannot be invited to a plan someone else made.
  const invitees = [...new Set(b.inviteeIds)].filter((x) => x !== me && (selfPlan || x !== h.id));
  if (invitees.length) {
    const ok = await db.select({ id: S.employees.id }).from(S.employees).where(and(inArray(S.employees.id, invitees), ne(S.employees.status, "exited")));
    if (ok.length !== invitees.length) throw new HttpError(400, "Someone you invited is not an active colleague");
  }
  const row = await db.transaction(async (tx) => {
    const [c] = await tx.insert(S.celebrations).values({ honoreeId: h.id, year: h.year, plannerId: me, title: b.title, whenText: b.whenText, place: b.place || null, note: b.note || null }).returning();
    await tx.insert(S.celebrationInvites).values([{ celebrationId: c.id, employeeId: me, rsvp: "going" }, ...invitees.map((employeeId) => ({ celebrationId: c.id, employeeId }))]);
    return c;
  });
  res.status(201).json({ id: row.id });
}));

/** Celebrations I plan or am invited to (not cancelled, birthday not long past). */
r.get("/celebrations", wrap(async (req, res) => {
  const me = selfId(req);
  const mine = await db.select({ celebrationId: S.celebrationInvites.celebrationId }).from(S.celebrationInvites).where(eq(S.celebrationInvites.employeeId, me));
  if (!mine.length) return res.json([]);
  const y = Number(istDate().slice(0, 4));
  const cs = await db.select().from(S.celebrations).where(and(inArray(S.celebrations.id, mine.map((m) => m.celebrationId)), isNull(S.celebrations.cancelledAt), inArray(S.celebrations.year, [y - 1, y, y + 1])))
    .orderBy(desc(S.celebrations.createdAt));
  if (!cs.length) return res.json([]);
  const invites = await db.select({ celebrationId: S.celebrationInvites.celebrationId, employeeId: S.celebrationInvites.employeeId, rsvp: S.celebrationInvites.rsvp, name: S.employees.fullName, photoFileId: S.employees.photoFileId })
    .from(S.celebrationInvites).innerJoin(S.employees, eq(S.employees.id, S.celebrationInvites.employeeId)).where(inArray(S.celebrationInvites.celebrationId, cs.map((c) => c.id)));
  const people = await db.select({ id: S.employees.id, fullName: S.employees.fullName, photoFileId: S.employees.photoFileId, dob: S.employees.dob, actualBirthday: S.employees.actualBirthday })
    .from(S.employees).where(inArray(S.employees.id, [...new Set(cs.flatMap((c) => [c.honoreeId, c.plannerId]))]));
  const P = new Map(people.map((p) => [p.id, p]));
  const today = istDate();
  res.json(cs.map((c) => {
    const h = P.get(c.honoreeId); const md = h ? celebrationMD(h.dob, h.actualBirthday) : null;
    const on = md ? celebratableOn(today, md) : null;
    return {
      id: c.id, title: c.title, whenText: c.whenText, place: c.place, note: c.note, createdAt: c.createdAt,
      honoree: { id: c.honoreeId, name: h?.fullName ?? "", photoFileId: h?.photoFileId ?? null, birthday: on }, planner: { id: c.plannerId, name: P.get(c.plannerId)?.fullName ?? "" },
      surprise: c.honoreeId !== c.plannerId, iPlanned: c.plannerId === me, myRsvp: invites.find((i) => i.celebrationId === c.id && i.employeeId === me)?.rsvp ?? "invited",
      guests: invites.filter((i) => i.celebrationId === c.id).map((i) => ({ id: i.employeeId, name: i.name, photoFileId: i.photoFileId, rsvp: i.rsvp })),
    };
  }).filter((c) => c.honoree.birthday));
}));

r.put("/celebrations/:id/rsvp", wrap(async (req, res) => {
  const me = selfId(req);
  const b = parse(z.object({ rsvp: z.enum(RSVPS as [string, ...string[]]) }).strict(), req.body);
  const done = await db.update(S.celebrationInvites).set({ rsvp: b.rsvp }).where(and(eq(S.celebrationInvites.celebrationId, idParam(req)), eq(S.celebrationInvites.employeeId, me))).returning({ id: S.celebrationInvites.id });
  if (!done.length) throw new HttpError(404, "Not found");
  res.json({ ok: true });
}));

/** The planner can call it off. */
r.delete("/celebrations/:id", wrap(async (req, res) => {
  const me = selfId(req);
  const done = await db.update(S.celebrations).set({ cancelledAt: new Date() }).where(and(eq(S.celebrations.id, idParam(req)), eq(S.celebrations.plannerId, me), isNull(S.celebrations.cancelledAt))).returning({ id: S.celebrations.id });
  if (!done.length) throw new HttpError(404, "Not found");
  res.json({ ok: true });
}));

// ---------- HR: why is a birthday not showing? ----------
r.get("/celebrations/birthday-check", wrap(async (req, res) => {
  requireHr(req);
  const emps = await db.select({ id: S.employees.id, fullName: S.employees.fullName, code: S.employees.code, dob: S.employees.dob, actualBirthday: S.employees.actualBirthday, status: S.employees.status })
    .from(S.employees).where(ne(S.employees.status, "exited"));
  const consent = await birthdayConsent(emps.map((e) => e.id));
  const today = istDate();
  res.json(emps.map((e) => {
    const r0 = birthdayReason(today, { ...e, consent: consent.get(e.id) ?? "not_set" });
    // Day and month only: the year of birth is not needed to explain this.
    return { id: e.id, name: e.fullName, code: e.code, day: r0.md, usesActual: !!e.actualBirthday, inDays: r0.inDays, reason: r0.reason, text: BIRTHDAY_REASON_TEXT[r0.reason] };
  }).sort((a, b) => (a.inDays ?? 999) - (b.inDays ?? 999) || a.name.localeCompare(b.name)));
}));

export default r;
