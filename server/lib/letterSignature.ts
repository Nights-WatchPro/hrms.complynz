import { createHash } from "node:crypto";
import type { CompanyProfile, SignatoryRole } from "../../shared/hr/letters";
import type { ComponentDef } from "../../shared/hr/payroll";

/**
 * Digital signature on a letter: who signed, when, and a SHA-256 fingerprint of what they signed.
 * Everything a signature depends on is frozen with it (recipient name, company details, salary structure), so later
 * changes in Configuration do not alter a signed letter. The fingerprint is recomputed each time the letter is opened;
 * if the letter no longer matches, the page says so instead of showing the green tick.
 * Not covered, because they are recorded after signing: issue date, the candidate's acceptance and consent choices,
 * and the candidate's own details in the NDA.
 */
export type SignedSnapshot = { recipientName: string; company: CompanyProfile; components: ComponentDef[] | null };
export type LetterSignature = { role: SignatoryRole; name: string; email: string; at: string; hash: string; snapshot: SignedSnapshot };
type Signed = Omit<LetterSignature, "hash">;
type LetterPart = { type: string; refNo: string; payload: unknown };

/** JSON with object keys sorted at every level, so the same content always gives the same text (Postgres jsonb reorders keys). */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x === undefined ? null : x)).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}
export function signatureHash(l: LetterPart, s: Signed): string {
  return createHash("sha256").update(canonical({ v: 1, type: l.type, refNo: l.refNo, payload: l.payload ?? {},
    signer: { role: s.role, name: s.name, email: s.email, at: s.at }, snapshot: s.snapshot })).digest("hex");
}
export function signLetter(l: LetterPart, s: Signed): LetterSignature { return { ...s, hash: signatureHash(l, s) }; }
export function signatureValid(l: LetterPart, s: LetterSignature): boolean { return signatureHash(l, s) === s.hash; }
