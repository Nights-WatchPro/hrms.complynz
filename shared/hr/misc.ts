import { celebrationMD, daysUntil, nextOn, BIRTHDAY_WINDOW_DAYS } from "./celebrations";
/**
 * Next employee code after the highest one in use. Codes in `reserved` (printed on another candidate's live offer)
 * are skipped, so two open offers never carry the same code. Removing a candidate drops their reservation,
 * which frees that code for the next offer.
 */
export function nextEmployeeCode(existing: string[], reserved: string[] = []): string {
  const num = (c: string) => Number(/^CMPZ(\d+)$/.exec(c.trim().toUpperCase())?.[1] ?? NaN);
  const max = existing.map(num).filter((n) => Number.isFinite(n)).reduce((a, b) => Math.max(a, b), 0);
  const taken = new Set(reserved.map(num).filter((n) => Number.isFinite(n)));
  let n = max + 1;
  while (taken.has(n)) n++;
  return "CMPZ" + String(n).padStart(3, "0");
}
/**
 * Smallest positive sequence number not in `used`. Letter references take the lowest free number of the year,
 * so a number freed by removing a candidate (or discarding a draft) is given out again before new ones.
 */
export function lowestFreeSeq(used: number[]): number {
  const set = new Set(used.filter((n) => Number.isInteger(n) && n > 0));
  let n = 1;
  while (set.has(n)) n++;
  return n;
}
/** Letter reference CMPZ/HR/<year>/<seq> */
export function letterRef(year: number, seq: number): string { return `CMPZ/HR/${year}/${String(seq).padStart(4, "0")}`; }

/** Optional purposes asked at offer acceptance and in My privacy. `detail` and `retention` are printed in the full offer letter (Part B). */
export const CONSENT_PURPOSES = [
  { key: "bgv_sharing", label: "Share my details with background-verification partners", required: false, title: "Third-Party KYC / Background Verification Sharing",
    detail: "sharing your identity, address, education and employment-history documents with Company-appointed third-party KYC/background-verification agencies, solely for authentication of the information provided by you.", retention: "Engagement period + 7 years" },
  { key: "non_essential_comms", label: "Receive non-essential communication", required: false, title: "Non-Essential Communication",
    detail: "use of your personal mobile number, personal email ID and/or WhatsApp for non-essential Company communication, such as engagement/culture updates, events, newsletters and post-exit alumni communication (statutory and payroll communication is covered under Part A above and is not affected by your choice here).", retention: "Engagement period + 2 years post-exit, or until withdrawn" },
  { key: "media_marketing", label: "Use my photo, voice or video in marketing", required: false, title: "Photograph, Voice & Video for External/Marketing Use",
    detail: "use of your photograph, voice or video recording on the Company’s public website, social media handles, marketing collateral, case studies or press releases.", retention: "Until withdrawn, or engagement + 3 years, whichever is earlier" },
  { key: "biometric", label: "Use biometric data such as fingerprint for attendance or access", required: false, title: "Biometric Data for Access & Attendance",
    detail: "collection and processing of fingerprint/facial-recognition data solely for office access control and attendance tracking, where such systems are deployed at your work location.", retention: "Duration of deployment of the system at your work location, not exceeding the engagement period" },
  { key: "intra_group_sharing", label: "Share my details with group companies", required: false, title: "Intra-Group Sharing for Benefits & Mobility",
    detail: "sharing your contact and employment details with the Company’s Affiliates/group entities for internal mobility, group-wide benefits or referral opportunities.", retention: "Engagement period + 1 year, or until withdrawn" },
  { key: "show_birthday", label: "Show my birthday (day and month) to colleagues", required: false, title: "Birthday on the Home Page",
    detail: "showing the day and month of your birthday (never the year) to colleagues on the HR app home page.", retention: "Until withdrawn, or the end of engagement" },
  { key: "login_activity", label: "Record the days I sign in (date only, no times or devices), for company-wide usage counts", required: false, title: "Sign-in Days for Usage Counts",
    detail: "recording the dates on which you sign in to the HR app (no times, devices or locations), used only for company-wide counts of how many people use it, never reported by name.", retention: "Rolling 13 months, deleted at once if withdrawn" },
] as const;

/** Reason categories for a resignation. Only counts by category are ever shown on dashboards. */
export const RESIGNATION_REASONS = [
  { key: "better_role", label: "Better role or pay elsewhere" },
  { key: "higher_studies", label: "Higher studies" },
  { key: "relocation", label: "Relocation" },
  { key: "personal", label: "Personal or family" },
  { key: "health", label: "Health" },
  { key: "work_culture", label: "Work, manager or culture" },
  { key: "career_change", label: "Career change" },
  { key: "other", label: "Other" },
] as const;
export type ConsentPurposeKey = (typeof CONSENT_PURPOSES)[number]["key"];

/**
 * Show people with a birthday/anniversary in the next N days (0 = today, default 45). Birthdays only for those who opted in, on their
 * actual birthday when they gave one. Sorted by how soon they come round, so December's list does not end up after January's.
 */
export function upcomingEvents(today: string, people: { id: string; name: string; dob?: string | null; actualBirthday?: string | null; joiningDate: string; birthdayOptIn: boolean }[], days = BIRTHDAY_WINDOW_DAYS) {
  const out: { id: string; name: string; kind: "birthday" | "anniversary"; date: string; inDays: number; years?: number }[] = [];
  for (const p of people) {
    const md = celebrationMD(p.dob, p.actualBirthday);
    if (md && p.birthdayOptIn) { const n = daysUntil(today, md); if (n <= days) out.push({ id: p.id, name: p.name, kind: "birthday", date: nextOn(today, md).slice(5), inDays: n }); }
    const jmd = p.joiningDate.slice(5), n = daysUntil(today, jmd), years = Number(nextOn(today, jmd).slice(0, 4)) - Number(p.joiningDate.slice(0, 4));
    if (years >= 1 && n <= days) out.push({ id: p.id, name: p.name, kind: "anniversary", date: nextOn(today, jmd).slice(5), inDays: n, years });
  }
  return out.sort((x, y) => x.inDays - y.inDays || x.name.localeCompare(y.name));
}

/** Anonymous survey results are shown only with enough responses. */
export const MIN_ANONYMOUS_RESPONSES = 5;
export function shouldShowResults(responseCount: number): boolean { return responseCount >= MIN_ANONYMOUS_RESPONSES; }
