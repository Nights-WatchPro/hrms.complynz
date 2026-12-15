/**
 * Birthday celebrations: which day to celebrate, when it next falls, and why a birthday is or is not on the Home page.
 * Pure functions, shared by the server and tests.
 */

/** The month and day to celebrate (MM-DD): the actual birthday when the person gave one, else the date of birth on their documents. */
export function celebrationMD(dob?: string | null, actualBirthday?: string | null): string | null {
  const src = actualBirthday || dob;
  if (!src || !/^\d{4}-\d{2}-\d{2}$/.test(src)) return null;
  return src.slice(5);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The calendar date (YYYY-MM-DD) a MM-DD falls on in a year. 29 Feb is marked on 28 Feb in other years. */
export function onYear(md: string, year: number): string {
  return `${year}-${md === "02-29" && !isLeap(year) ? "02-28" : md}`;
}

/** Whole days from `today` to the next time `md` comes round (0 = today). */
export function daysUntil(today: string, md: string): number {
  const y = Number(today.slice(0, 4));
  let d = onYear(md, y);
  if (d < today) d = onYear(md, y + 1);
  return Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
}

/** The date of the next (or today's) occurrence of `md`. */
export function nextOn(today: string, md: string): string {
  const y = Number(today.slice(0, 4));
  const d = onYear(md, y);
  return d < today ? onYear(md, y + 1) : d;
}

/** How far ahead birthdays and work anniversaries show on the Home page. */
export const BIRTHDAY_WINDOW_DAYS = 45;

export type BirthdayReason = "shown" | "no_date" | "not_opted_in" | "opted_out" | "exited" | "later";
export const BIRTHDAY_REASON_TEXT: Record<BirthdayReason, string> = {
  shown: "On the Home page",
  no_date: "No date of birth on record",
  not_opted_in: "Has not chosen to show their birthday yet",
  opted_out: "Chose not to show their birthday",
  exited: "Has left",
  later: `More than ${BIRTHDAY_WINDOW_DAYS} days away`,
};

/** Why a person's birthday is, or is not, shown to colleagues today. */
export function birthdayReason(today: string, p: { dob?: string | null; actualBirthday?: string | null; status: string; consent: "granted" | "withdrawn" | "not_set" }): { reason: BirthdayReason; md: string | null; inDays: number | null } {
  const md = celebrationMD(p.dob, p.actualBirthday);
  const inDays = md ? daysUntil(today, md) : null;
  const reason: BirthdayReason = p.status === "exited" ? "exited" : !md ? "no_date" : p.consent === "withdrawn" ? "opted_out" : p.consent !== "granted" ? "not_opted_in"
    : inDays! > BIRTHDAY_WINDOW_DAYS ? "later" : "shown";
  return { reason, md, inDays };
}

/**
 * The birthday a party ask or celebration plan belongs to: the next one when it is at most 45 days away, or yesterday's
 * (so the day after still counts). Null when neither, which closes asks and new plans.
 */
export function celebratableOn(today: string, md: string): string | null {
  if (daysUntil(today, md) <= BIRTHDAY_WINDOW_DAYS) return nextOn(today, md);
  const yesterday = new Date(Date.parse(today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  return nextOn(yesterday, md) === yesterday ? yesterday : null;
}

export type Rsvp = "invited" | "going" | "maybe" | "no";
export const RSVPS: Rsvp[] = ["going", "maybe", "no"];
export const MAX_INVITEES = 40;
