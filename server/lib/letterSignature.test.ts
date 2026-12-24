import { test } from "node:test";
import assert from "node:assert/strict";
import { canonical, signLetter, signatureValid } from "./letterSignature";
import { renderLetter } from "./letterHtml";
import { COMPANY_DEFAULTS } from "../../shared/hr/letters";

const letter = { type: "offer_short", refNo: "CMPZ/HR/2026/0012", payload: { position: "Analyst", monthlyGrossPaise: 5000000 } };
const sig = signLetter(letter, { role: "hr_head", name: "Asha <Verma>", email: "asha@complynz.com", at: "2026-12-24T06:30:05.000Z", snapshot: { recipientName: "Ravi", company: COMPANY_DEFAULTS, components: null } });
const html = (type: string, digital: Parameters<typeof renderLetter>[0]["digital"]) => renderLetter({ type, refNo: letter.refNo, name: "Ravi", issuedAt: null, status: "approved", payload: letter.payload, digital });

test("the hash does not depend on key order, as Postgres reorders jsonb keys", () => {
  assert.equal(canonical({ b: 1, a: { d: [1, null], c: "x" } }), canonical({ a: { c: "x", d: [1, null] }, b: 1 }));
  assert.match(sig.hash, /^[0-9a-f]{64}$/);
  assert.ok(signatureValid({ ...letter, payload: { monthlyGrossPaise: 5000000, position: "Analyst" } }, JSON.parse(JSON.stringify(sig))));
});

test("changing the terms, reference, signer, time or frozen company details breaks the signature", () => {
  assert.equal(signatureValid({ ...letter, payload: { ...letter.payload, monthlyGrossPaise: 6000000 } }, sig), false);
  assert.equal(signatureValid({ ...letter, refNo: "CMPZ/HR/2026/0013" }, sig), false);
  assert.equal(signatureValid(letter, { ...sig, name: "Someone else" }), false);
  assert.equal(signatureValid(letter, { ...sig, at: "2026-12-25T06:30:05.000Z" }), false);
  assert.equal(signatureValid(letter, { ...sig, snapshot: { ...sig.snapshot, company: { ...COMPANY_DEFAULTS, legalName: "Other" } } }), false);
});

test("signed offers and asset agreements print the tick, signer, user, IST time and hash", () => {
  const signed = { email: sig.email, at: new Date(sig.at), hash: sig.hash, valid: true };
  for (const type of ["offer_short", "offer_full", "asset_contract", "internship_offer"]) {
    const h = html(type, { label: "HR Head", name: sig.name, signed });
    assert.match(h, /Digitally signed<\/b><br>Asha &lt;Verma&gt;, HR Head<br>User: asha@complynz\.com<br>Signed on: 24 Dec 2026, 12:00:05/i, type);
    assert.ok(h.includes(`SHA-256: ${sig.hash}`) && h.includes("#1f9d61"), type);
  }
  const bad = html("offer_short", { label: "HR Head", name: sig.name, signed: { ...signed, valid: false } });
  assert.match(bad, /Signature not valid/);
  assert.doesNotMatch(bad, /<b>Digitally signed/);
});

test("an unsigned letter says whose signature is awaited; without a signatory nothing changes", () => {
  const h = html("asset_contract", { label: "Finance Head", name: null, signed: null });
  assert.match(h, /Awaiting digital signature of the Finance Head/);
  assert.doesNotMatch(h, /SHA-256/);
  assert.doesNotMatch(html("asset_contract", null), /class="dsig/);
});
