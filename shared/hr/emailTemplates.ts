/**
 * Email templates HR can edit in Admin configuration. Each template may use its own send-time values
 * (such as {{name}} and {{link}}) plus any key from the fixed policy placeholder list (such as {{company.legal_name}}).
 * Anything else is flagged as unknown and blocks saving.
 */
import { PLACEHOLDERS, placeholdersIn } from "./placeholders";

export type EmailVar = { key: string; label: string; example: string };
export type EmailTemplateDef = { key: string; label: string; when: string; vars: EmailVar[]; subject: string; body: string };

const COMMON: EmailVar[] = [
  { key: "name", label: "Recipient's name", example: "Asha" },
  { key: "link", label: "Secure link", example: "https://hrms.example.com/…" },
  { key: "expiry", label: "Link expiry date", example: "2026-12-06" },
];
const CLAIM: EmailVar[] = [
  { key: "name", label: "Employee's name", example: "Asha" },
  { key: "amount", label: "Claim amount", example: "₹1,250.00" },
  { key: "claim", label: "Claim category and mode", example: "Travel, cab" },
  { key: "description", label: "Claim description", example: "Client visit, return trip" },
  { key: "expense_date", label: "Expense date", example: "10 Dec 2026" },
  { key: "note", label: "Note from the approver", example: "Please attach the bill" },
  { key: "link", label: "Link to Reimbursements", example: "https://hrms.example.com/reimbursements" },
];
const CLAIM_DETAILS = "Claim: {{claim}}\nDescription: {{description}}\nExpense date: {{expense_date}}\nAmount: {{amount}}";
export const EMAIL_TEMPLATES: EmailTemplateDef[] = [
  { key: "offer_link", label: "Offer letter link", when: "Sent when HR shares an issued offer letter for acceptance", vars: COMMON,
    subject: "Your offer from Complynz",
    body: "Hello {{name}},\n\nYour offer documents from Complynz are ready. Please open the secure link below, verify with a one-time code sent to this email address, and review and accept.\n\n{{link}}\n\nThis link expires on {{expiry}}. If you did not expect this email, you can ignore it.\n\nComplynz HR" },
  { key: "offer_revoked", label: "Offer cancelled", when: "Sent when HR cancels an offer and chooses to email the candidate", vars: COMMON.filter((v) => v.key === "name"),
    subject: "Your offer from Complynz has been withdrawn",
    body: "Hello {{name}},\n\nWe are sorry to let you know that, due to a change in our plans, Complynz has withdrawn the offer made to you. Any offer or onboarding links we sent you no longer work, and you do not need to do anything.\n\nThank you for the time you gave us. If you have any questions, please contact Complynz HR.\n\nComplynz HR" },
  { key: "onboarding_link", label: "Onboarding link", when: "Sent when HR creates an onboarding link for a new joiner", vars: COMMON,
    subject: "Complete your joining details at Complynz",
    body: "Hello {{name}},\n\nPlease complete your joining details using the secure link below. You will verify with a one-time code sent to this email address.\n\n{{link}}\n\nThis link expires on {{expiry}}.\n\nComplynz HR" },
  { key: "policy_reminder", label: "Policy acknowledgement reminder", when: "Sent when HR reminds people to acknowledge a published policy", vars: [
    { key: "name", label: "Recipient's name", example: "Asha" }, { key: "policy", label: "Policy title", example: "Leave Policy" }, { key: "link", label: "Link to the policy", example: "https://hrms.example.com/policies/leave" }],
    subject: "Please acknowledge: {{policy}}",
    body: "Hello {{name}},\n\nPlease read and acknowledge the {{policy}} in the HRMS:\n\n{{link}}\n\nThank you,\n{{company.brand_name}} HR" },
  { key: "claim_approved", label: "Reimbursement approved", when: "Sent to the employee when their claim gets its final approval", vars: CLAIM,
    subject: "Your {{amount}} claim is approved",
    body: `Hello {{name}},\n\nYour reimbursement claim has been approved.\n\n${CLAIM_DETAILS}\nNote: {{note}}\n\nSee your claims: {{link}}\n\n{{company.brand_name}} HR` },
  { key: "claim_rejected", label: "Reimbursement rejected", when: "Sent to the employee when their claim is rejected", vars: CLAIM,
    subject: "Your {{amount}} claim was not approved",
    body: `Hello {{name}},\n\nYour reimbursement claim was not approved.\n\n${CLAIM_DETAILS}\nReason: {{note}}\n\nSee your claims: {{link}}\n\n{{company.brand_name}} HR` },
];
export const emailTemplateDef = (key: string) => EMAIL_TEMPLATES.find((t) => t.key === key);

/** Unknown placeholders in a subject and body for this template (send-time values and fixed placeholders are allowed). */
export function unknownEmailPlaceholders(def: EmailTemplateDef, subject: string, body: string): string[] {
  const allowed = new Set([...def.vars.map((v) => v.key), ...PLACEHOLDERS.filter((p) => p.kind === "text").map((p) => p.key)]);
  return [...new Set([...placeholdersIn(subject), ...placeholdersIn(body)])].filter((k) => !allowed.has(k));
}

/** Fills a plain-text email: send-time values first, then fixed placeholders; anything missing is left blank. */
export function fillEmail(text: string, vars: Record<string, string | null | undefined>): string {
  return text.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (_m, k: string) => vars[k] ?? "");
}
