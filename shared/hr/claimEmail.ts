import { formatINR } from "./money";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const words = (s: string) => s.replace(/_/g, " ");

/** Send-time values for the claim_approved and claim_rejected email templates. */
export function claimEmailVars(c: { category: string; mode: string | null; description: string | null; expenseDate: string; amountPaise: number }, name: string, note: string | undefined, link: string) {
  const [y, m, d] = c.expenseDate.split("-").map(Number);
  const category = words(c.category);
  return {
    name, link, amount: formatINR(c.amountPaise), description: c.description ?? "", note: note || "None",
    claim: category.charAt(0).toUpperCase() + category.slice(1) + (c.mode ? `, ${words(c.mode)}` : ""),
    expense_date: `${d} ${MONTHS[m - 1]} ${y}`,
  };
}
