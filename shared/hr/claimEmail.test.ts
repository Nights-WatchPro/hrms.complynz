import { test } from "node:test";
import assert from "node:assert/strict";
import { claimEmailVars } from "./claimEmail";
import { emailTemplateDef, fillEmail } from "./emailTemplates";

const claim = { category: "travel", mode: "two_wheeler", description: "Client visit", expenseDate: "2026-12-10", amountPaise: 125000 };
test("claim decision emails: every placeholder is filled, with and without a note", () => {
  for (const key of ["claim_approved", "claim_rejected"]) {
    const def = emailTemplateDef(key)!;
    const vars = { ...claimEmailVars(claim, "Asha", "Bill does not match", "https://x/reimbursements"), "company.brand_name": "Acme" };
    const body = fillEmail(def.body, vars);
    assert.match(fillEmail(def.subject, vars), /₹1,250\.00/);
    for (const s of ["Asha", "Travel, two wheeler", "Client visit", "10 Dec 2026", "Bill does not match", "https://x/reimbursements"]) assert.ok(body.includes(s), `${key}: ${s}`);
    assert.deepEqual(def.vars.map((v) => v.key).filter((k) => !(k in vars)), []);
  }
  assert.equal(claimEmailVars({ ...claim, mode: null, description: null }, "Asha", undefined, "x").note, "None");
  assert.equal(claimEmailVars({ ...claim, mode: null }, "Asha", undefined, "x").claim, "Travel");
});
