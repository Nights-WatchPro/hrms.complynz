import test from "node:test";
import assert from "node:assert/strict";
import { celebrationMD, daysUntil, birthdayReason, celebratableOn } from "./celebrations";
import { upcomingEvents } from "./misc";

test("celebrations: actual birthday wins over the documents", () => {
  assert.equal(celebrationMD("1995-03-10", null), "03-10");
  assert.equal(celebrationMD("1995-03-10", "1995-12-28"), "12-28");
  assert.equal(celebrationMD(null, null), null);
});

test("celebrations: days until, across the year end and 29 Feb", () => {
  assert.equal(daysUntil("2026-12-15", "12-15"), 0);
  assert.equal(daysUntil("2026-12-15", "12-28"), 13);
  assert.equal(daysUntil("2026-12-15", "01-05"), 21);
  assert.equal(daysUntil("2027-02-20", "02-29"), 8); // marked on 28 Feb in a non-leap year
  assert.equal(daysUntil("2028-02-20", "02-29"), 9);
});

test("upcoming: late-December birthdays come before January ones, all of them, for 45 days", () => {
  const p = (id: string, dob: string, actualBirthday?: string) => ({ id, name: id, dob, actualBirthday, joiningDate: "2026-06-01", birthdayOptIn: true });
  const ev = upcomingEvents("2026-12-15", [p("jan2", "1990-01-02"), p("jan5", "1991-01-05"), p("jan9", "1992-01-09"), p("akshat", "1994-12-28"), p("feb20", "1990-02-20"), p("real", "1990-06-01", "1990-12-20")]);
  assert.deepEqual(ev.map((e) => e.id), ["real", "akshat", "jan2", "jan5", "jan9"]);
  assert.deepEqual(ev.map((e) => e.inDays), [5, 13, 18, 21, 25]);
  assert.equal(ev[1].date, "12-28");
});

test("birthday check: says why a birthday is hidden", () => {
  const t = "2026-12-15";
  assert.equal(birthdayReason(t, { dob: "1994-12-28", status: "active", consent: "granted" }).reason, "shown");
  assert.equal(birthdayReason(t, { dob: "1994-12-28", status: "active", consent: "not_set" }).reason, "not_opted_in");
  assert.equal(birthdayReason(t, { dob: "1994-12-28", status: "active", consent: "withdrawn" }).reason, "opted_out");
  assert.equal(birthdayReason(t, { dob: null, status: "active", consent: "granted" }).reason, "no_date");
  assert.equal(birthdayReason(t, { dob: "1994-06-28", status: "active", consent: "granted" }).reason, "later");
  assert.equal(birthdayReason(t, { dob: "1994-06-28", actualBirthday: "1994-12-20", status: "notice", consent: "granted" }).reason, "shown");
});

test("celebrations: open 45 days ahead and the day after", () => {
  assert.equal(celebratableOn("2026-12-15", "12-28"), "2026-12-28");
  assert.equal(celebratableOn("2026-12-15", "01-20"), "2027-01-20");
  assert.equal(celebratableOn("2026-12-15", "12-14"), "2026-12-14");
  assert.equal(celebratableOn("2026-12-15", "12-13"), null);
  assert.equal(celebratableOn("2026-12-15", "03-01"), null);
});
