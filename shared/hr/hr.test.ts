import test from "node:test";
import assert from "node:assert/strict";
import { isWorkingDay, leaveDaysX2, entitlementX2, paidDaysX2, type CalendarSettings } from "./leave";
import { checkClaim, policyError, type ReimbPolicy } from "./reimbursement";
import { buildAdvice, toCsv } from "./bankAdvice";
import { nextEmployeeCode, letterRef, lowestFreeSeq, upcomingEvents, shouldShowResults } from "./misc";

const cal: CalendarSettings = { weeklyOff: [0], saturdays: { mode: "alternate", offWeeks: [2, 4] }, workStart: "10:00", workEnd: "18:30" };

test("calendar: Sunday off, alternate Saturdays, holidays", () => {
  assert.equal(isWorkingDay("2026-11-15", cal, []), false); // Sunday
  assert.equal(isWorkingDay("2026-11-07", cal, []), true); // 1st Saturday working
  assert.equal(isWorkingDay("2026-11-14", cal, []), false); // 2nd Saturday off
  assert.equal(isWorkingDay("2026-11-12", cal, [{ date: "2026-11-12" }]), false);
  assert.equal(isWorkingDay("2026-11-12", cal, [{ date: "2026-11-12", optional: true }]), true);
});
test("leave days skip weekends and holidays; half day counts 1", () => {
  assert.equal(leaveDaysX2("2026-11-09", "2026-11-13", false, cal, []), 10);
  assert.equal(leaveDaysX2("2026-11-09", "2026-11-15", false, cal, [{ date: "2026-11-11" }]), 8);
  assert.equal(leaveDaysX2("2026-11-09", "2026-11-09", true, cal, []), 1);
  assert.throws(() => leaveDaysX2("2026-11-09", "2026-11-10", true, cal, []));
});
test("entitlement prorates by joining month for monthly accrual", () => {
  const t = { annualQuotaHalfDays: 24, carryForwardHalfDays: 0, accrual: "monthly" as const };
  assert.equal(entitlementX2(t, "2026-06-30", "2020-01-01"), 12);
  assert.equal(entitlementX2(t, "2026-06-30", "2026-04-10"), 6);
  assert.equal(paidDaysX2(30, 4), 56);
});
const pol: ReimbPolicy = { ratePerKmPaise: { self_car: 1000, two_wheeler: 500 }, billRequiredAbovePaise: 50000, managerApprovalAbovePaise: 500000, ceoApprovalAbovePaise: 1000000, submitWithinDays: 7 };
test("reimbursement: a refused claim says which rule failed", () => {
  const policy = { ...pol, ratePerKmPaise: { car: 1000 }, foodPerDayPaise: 50000 };
  const base = { category: "travel" as const, mode: "car", amountPaise: 121700, hasBill: true, expenseDate: "2026-11-06", submittedOn: "2026-12-24", month: "2026-12" };
  const why = (over: object) => policyError(checkClaim({ ...base, ...over }, policy).flags);
  // The month mismatch on this claim is only a warning, so it is not given as a reason.
  assert.equal(why({}), "Claim does not meet policy. Enter the distance in km: car travel is paid at ₹10 per km.");
  assert.equal(why({ distanceKm: 100 }), "Claim does not meet policy. Amount must be ₹1,000 (100 km at ₹10 per km for car), but ₹1,217 was entered.");
  assert.equal(why({ mode: "taxi", hasBill: false }), "Claim does not meet policy. Attach a bill: it is required for claims above ₹500.");
  assert.match(why({ hasBill: false })!, /Enter the distance.*Attach a bill/);
  assert.match(why({ category: "food", mode: undefined })!, /Food is capped at ₹500 a day/);
  assert.equal(why({ mode: "taxi" }), null);
});
test("reimbursement: rate check, bill rule, approver tier, lateness", () => {
  const base = { category: "travel" as const, mode: "self_car", distanceKm: 20, amountPaise: 20000, hasBill: false, expenseDate: "2026-10-05", submittedOn: "2026-11-03", month: "2026-10" };
  assert.equal(checkClaim(base, pol).flags.length, 0);
  assert.equal(checkClaim({ ...base, amountPaise: 25000 }, pol).flags[0].code, "rate_mismatch");
  assert.ok(checkClaim({ category: "expense", amountPaise: 60000, hasBill: false, expenseDate: "2026-10-05", submittedOn: "2026-10-06", month: "2026-10" }, pol).flags.some((f) => f.code === "bill_required"));
  assert.equal(checkClaim({ category: "expense", amountPaise: 600000, hasBill: true, expenseDate: "2026-10-05", submittedOn: "2026-10-06", month: "2026-10" }, pol).approver, "manager");
  assert.equal(checkClaim({ category: "expense", amountPaise: 1100000, hasBill: true, expenseDate: "2026-10-05", submittedOn: "2026-10-06", month: "2026-10" }, pol).approver, "ceo");
  assert.ok(checkClaim({ ...base, submittedOn: "2026-11-20" }, pol).flags.some((f) => f.code === "late"));
});
test("reimbursement: food is capped per day, own stay is flagged for finance", () => {
  const p = { ...pol, foodPerDayPaise: 50000, hotelBreakfastIncluded: true };
  const food = { category: "food" as const, amountPaise: 40000, hasBill: false, expenseDate: "2026-10-05", submittedOn: "2026-10-06", month: "2026-10" };
  assert.equal(checkClaim(food, p).flags.length, 0);
  assert.equal(checkClaim({ ...food, amountPaise: 50000 }, p).flags.length, 0);
  assert.equal(checkClaim({ ...food, amountPaise: 50100 }, p).flags[0].code, "food_cap");
  // A second food claim the same day only gets what is left of the day's allowance.
  assert.equal(checkClaim({ ...food, amountPaise: 15000, foodClaimedSameDayPaise: 40000 }, p).flags[0].code, "food_cap");
  assert.equal(checkClaim({ ...food, amountPaise: 10000, foodClaimedSameDayPaise: 40000 }, p).flags.length, 0);
  // The "food" mode used by the published policy counts as food too.
  assert.equal(checkClaim({ ...food, category: "travel", mode: "food", amountPaise: 60000, hasBill: true }, p).flags[0].code, "food_cap");
  // No cap configured: nothing to check.
  assert.equal(checkClaim({ ...food, amountPaise: 90000, hasBill: true }, pol).flags.length, 0);
  const cab = { category: "travel" as const, mode: "taxi", amountPaise: 30000, hasBill: false, expenseDate: "2026-10-05", submittedOn: "2026-10-06", month: "2026-10", ownStay: true };
  const f = checkClaim(cab, p).flags;
  assert.equal(f.length, 1); assert.equal(f[0].code, "own_stay"); assert.equal(f[0].blocking, false);
});
test("bank advice validates, totals, neutralises csv formulas", () => {
  const bad = buildAdvice({ month: "2026-10", refNo: "R1", rows: [{ name: "A", bankName: "B", accountNo: "123", ifsc: "X", amountPaise: 1 }] });
  assert.equal(bad.ok, false);
  const ok = buildAdvice({ month: "2026-10", refNo: "R1", rows: [
    { name: "Zed", bankName: "HDFC", accountNo: "123456789012", ifsc: "HDFC0001234", amountPaise: 100000 },
    { name: "=cmd", bankName: "HDFC", accountNo: "123456789013", ifsc: "HDFC0001234", amountPaise: 50000 }] });
  assert.ok(ok.ok); if (ok.ok) { assert.equal(ok.totalPaise, 150000); assert.equal(ok.rows[0].srNo, 1); assert.ok(toCsv(ok.rows).includes("\"'=cmd\"")); }
});
test("codes, refs, events, anonymity threshold", () => {
  assert.equal(nextEmployeeCode(["CMPZ001", "CMPZ009"]), "CMPZ010");
  // Codes on other candidates' open offers are skipped; once released, the lowest one is free again.
  assert.equal(nextEmployeeCode(["CMPZ009"], ["CMPZ010", "cmpz011", "CMPZ005"]), "CMPZ012");
  assert.equal(nextEmployeeCode(["CMPZ009"], ["CMPZ011"]), "CMPZ010");
  assert.equal(lowestFreeSeq([]), 1);
  assert.equal(lowestFreeSeq([1, 2, 3]), 4);
  assert.equal(lowestFreeSeq([1, 2, 4, 5]), 3);
  assert.equal(lowestFreeSeq([2, 3]), 1);
  assert.equal(letterRef(2026, 7), "CMPZ/HR/2026/0007");
  const ev = upcomingEvents("2026-11-13", [
    { id: "1", name: "A", dob: "1990-11-20", joiningDate: "2022-11-18", birthdayOptIn: true },
    { id: "2", name: "B", dob: "1990-11-21", joiningDate: "2026-11-01", birthdayOptIn: false }]);
  assert.deepEqual(ev.map((e) => e.kind + e.id), ["anniversary1", "birthday1"]);
  assert.equal(shouldShowResults(4), false); assert.equal(shouldShowResults(5), true);
});
