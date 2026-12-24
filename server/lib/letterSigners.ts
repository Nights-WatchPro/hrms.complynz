import { inArray } from "drizzle-orm";
import { db, schema } from "../db";
import { SIGNATORY_ROLES, type SignatoryRole } from "../../shared/hr/letters";

export type Person = { email: string; name: string };
export type Seat = { role: SignatoryRole; label: string; holder: Person | null; options: Person[] };

/**
 * Who can sign letters as HR Head, Finance Head and CEO. The CEO (super admin) names one person for each. That person
 * must still hold the matching access role, so removing the role or exiting the employee also ends their signing.
 * Until a CEO signatory is named, a sole super admin is the CEO.
 */
export async function letterSeats(): Promise<Seat[]> {
  const [set, roles] = await Promise.all([db.select().from(schema.letterSigners), db.select().from(schema.userRoles)]);
  const emails = [...new Set(roles.map((r) => r.email.toLowerCase()))];
  const [emps, sigs] = emails.length ? await Promise.all([
    db.select({ email: schema.employees.workEmail, name: schema.employees.fullName, status: schema.employees.status }).from(schema.employees).where(inArray(schema.employees.workEmail, emails)),
    db.select({ email: schema.signatories.email, name: schema.signatories.displayName }).from(schema.signatories).where(inArray(schema.signatories.email, emails)),
  ]) : [[], []];
  return SIGNATORY_ROLES.map(({ key, label, access }) => {
    const options = [...new Set(roles.filter((r) => r.role === access || r.role === "super_admin").map((r) => r.email.toLowerCase()))]
      .filter((e) => emps.find((x) => x.email === e)?.status !== "exited")
      .map((e) => ({ email: e, name: emps.find((x) => x.email === e)?.name ?? sigs.find((x) => x.email === e)?.name ?? e }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const row = set.find((x) => x.role === key);
    const holder = row ? options.find((o) => o.email === row.email) ?? null : key === "ceo" && options.length === 1 ? options[0] : null;
    return { role: key, label, holder, options };
  });
}
