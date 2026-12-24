import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { claimEmailVars } from "../../shared/hr/claimEmail";
import { emailTemplateDef, fillEmail } from "../../shared/hr/emailTemplates";
import { emailConfigured, sendEmail } from "./email";
import { textPlaceholderValues } from "./policyValues";

/**
 * Tells the employee their claim was approved or rejected. Runs after the decision is saved and never throws, so a mail
 * problem cannot undo or delay a decision. Not sent from a local preview (dev sign-in).
 */
export async function emailClaimDecision(claim: typeof schema.reimbClaims.$inferSelect, decision: "approved" | "rejected", note?: string): Promise<void> {
  if (!emailConfigured() || env.AUTH_MODE === "dev") return;
  try {
    const def = emailTemplateDef(`claim_${decision}`)!;
    const [[emp], [tpl], base] = await Promise.all([
      db.select({ name: schema.employees.fullName, email: schema.employees.workEmail }).from(schema.employees).where(eq(schema.employees.id, claim.employeeId)).limit(1),
      db.select().from(schema.emailTemplates).where(eq(schema.emailTemplates.key, def.key)).limit(1),
      textPlaceholderValues(),
    ]);
    if (!emp) return;
    const vars = { ...base, ...claimEmailVars(claim, emp.name, note, `${env.HR_APP_URL.replace(/\/$/, "")}/reimbursements`) };
    await sendEmail({ to: emp.email, subject: fillEmail(tpl?.subject ?? def.subject, vars), text: fillEmail(tpl?.body ?? def.body, vars) });
  } catch (e) {
    console.error(`claim ${decision} email NOT sent: ${(e as Error)?.name ?? "error"}`);
  }
}
