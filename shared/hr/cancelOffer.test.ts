import test from "node:test";
import assert from "node:assert/strict";
import { canCancelOffer, liveOffers } from "./letters";
import { emailTemplateDef, fillEmail } from "./emailTemplates";

const offer = (status: string, type = "offer_full") => ({ type, status });

test("an offer can be cancelled at every stage until the candidate joins", () => {
  for (const s of ["draft", "pending_approval", "approved", "issued", "accepted"]) assert.equal(canCancelOffer("accepted", [offer(s)]), true, s);
  assert.equal(canCancelOffer("offered", [offer("issued", "internship_offer")]), true);
  assert.equal(canCancelOffer("joined", [offer("accepted")]), false);
});
test("nothing to cancel without a standing offer", () => {
  assert.equal(canCancelOffer("new", []), false);
  assert.equal(canCancelOffer("cancelled", [offer("void"), offer("void", "offer_short")]), false);
  assert.equal(canCancelOffer("new", [offer("issued", "appointment")]), false);
  assert.equal(liveOffers([offer("void"), offer("accepted", "offer_short")]).length, 1);
});
test("the revocation email names the candidate and has no link", () => {
  const t = emailTemplateDef("offer_revoked")!;
  const text = fillEmail(t.body, { name: "Asha" });
  assert.match(text, /^Hello Asha,/);
  assert.doesNotMatch(text, /\{\{|https?:/);
});
