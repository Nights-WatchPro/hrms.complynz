import type { Paise } from "./money";
export interface ReimbPolicy {
  ratePerKmPaise: Record<string, number>; // e.g. self_car:1000, two_wheeler:500 (paise per km)
  billRequiredAbovePaise: Paise; managerApprovalAbovePaise: Paise; ceoApprovalAbovePaise: Paise;
  submitWithinDays: number;
  cityCaps?: Record<string, Paise>; // admin-supplied; empty until confirmed
  /** Food (daily allowance) cap per calendar day while travelling for work, e.g. 50000 for ₹500. Unset means no cap. */
  foodPerDayPaise?: Paise;
  /** Company-booked hotels are on a CP plan (room with breakfast), so breakfast is not claimable separately. */
  hotelBreakfastIncluded?: boolean;
}
export type ClaimCategory = "travel" | "food" | "expense" | "technology";
export interface ClaimInput {
  category: ClaimCategory; mode?: string; distanceKm?: number; amountPaise: Paise; hasBill: boolean; expenseDate: string; submittedOn: string; month: string;
  /** Food already claimed (not rejected) by this employee for the same expense date. */
  foodClaimedSameDayPaise?: Paise;
  /** Travel while staying at one's own arrangement (family, friends) instead of the company hotel. */
  ownStay?: boolean;
}
export interface PolicyFlag { code: string; message: string; blocking: boolean }

/** Food is its own category, or the "food" mode the published policy tells people to use. */
export const isFoodClaim = (c: { category: string; mode?: string | null }) => c.category === "food" || c.mode?.trim().toLowerCase() === "food";
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const modeName = (mode: string) => mode.replace(/_/g, " ");
function monthEnd(month: string): string { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
function addDays(d: string, n: number): string { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

export function checkClaim(c: ClaimInput, p: ReimbPolicy): { flags: PolicyFlag[]; expectedAmountPaise: Paise | null; approver: "finance" | "manager" | "ceo" } {
  const flags: PolicyFlag[] = [];
  let expected: Paise | null = null;
  if (c.category === "travel" && c.mode && p.ratePerKmPaise[c.mode] !== undefined) {
    if (!c.distanceKm || c.distanceKm <= 0) flags.push({ code: "distance_required", message: `Enter the distance in km: ${modeName(c.mode)} travel is paid at ${rupees(p.ratePerKmPaise[c.mode])} per km`, blocking: true });
    else {
      expected = c.distanceKm * p.ratePerKmPaise[c.mode];
      if (c.amountPaise !== expected) flags.push({ code: "rate_mismatch", message: `Amount must be ${rupees(expected)} (${c.distanceKm} km at ${rupees(p.ratePerKmPaise[c.mode])} per km for ${modeName(c.mode)}), but ${rupees(c.amountPaise)} was entered`, blocking: true });
    }
  }
  if (isFoodClaim(c) && p.foodPerDayPaise !== undefined) {
    const already = c.foodClaimedSameDayPaise ?? 0;
    const left = Math.max(0, p.foodPerDayPaise - already);
    if (c.amountPaise > left) flags.push({ code: "food_cap", message: `Food is capped at ${rupees(p.foodPerDayPaise)} a day; ${rupees(left)} is left for ${c.expenseDate}`, blocking: true });
  }
  if (c.category === "travel" && c.ownStay) flags.push({ code: "own_stay", message: "Own stay: local travel is reimbursed as from the company hotel", blocking: false });
  if (c.amountPaise > p.billRequiredAbovePaise && !c.hasBill) flags.push({ code: "bill_required", message: `Attach a bill: it is required for claims above ${rupees(p.billRequiredAbovePaise)}`, blocking: true });
  if (c.submittedOn > addDays(monthEnd(c.month), p.submitWithinDays)) flags.push({ code: "late", message: "Submitted after the allowed window", blocking: false });
  if (c.expenseDate.slice(0, 7) !== c.month) flags.push({ code: "month_mismatch", message: "Expense date is outside the claim month", blocking: false });
  const approver = c.amountPaise > p.ceoApprovalAbovePaise ? "ceo" : c.amountPaise > p.managerApprovalAbovePaise ? "manager" : "finance";
  return { flags, expectedAmountPaise: expected, approver };
}

/** Error text for a refused claim, naming every rule that blocked it (warnings are left out). Null when nothing blocks. */
export function policyError(flags: PolicyFlag[]): string | null {
  const reasons = flags.filter((f) => f.blocking).map((f) => f.message);
  return reasons.length ? `Claim does not meet policy. ${reasons.join(". ")}.` : null;
}
