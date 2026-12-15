import test from "node:test";
import assert from "node:assert/strict";
import { scopeFor } from "./access";
import { letterDownloadable, letterFileName } from "./letters";

test("letters.read: HR and finance see every letter, staff only their own", () => {
  assert.equal(scopeFor(["hr_admin"], "letters.read"), "all");
  assert.equal(scopeFor(["finance_signatory"], "letters.read"), "all");
  assert.equal(scopeFor(["team_member"], "letters.read"), "own");
  assert.equal(scopeFor(["team_member", "manager"], "letters.read"), "own");
  // Finance reads letters but still cannot write them.
  assert.equal(scopeFor(["finance_signatory"], "letters.generate"), "none");
});
test("only approved letters can be downloaded; staff only once issued", () => {
  for (const s of ["draft", "pending_approval", "void"]) { assert.equal(letterDownloadable(s, true), false); assert.equal(letterDownloadable(s, false), false); }
  assert.equal(letterDownloadable("approved", true), true);
  assert.equal(letterDownloadable("approved", false), false);
  for (const s of ["issued", "accepted"]) { assert.equal(letterDownloadable(s, true), true); assert.equal(letterDownloadable(s, false), true); }
});
test("download file name is safe and readable", () => {
  assert.equal(letterFileName("Offer, full", "Prudhvi  Raj Natta", "CMPZ-HR-2026-0012"), "Offer, full - Prudhvi Raj Natta - CMPZ-HR-2026-0012");
  assert.equal(letterFileName("A/B", "x:y", ""), "A-B - x-y");
  assert.equal(letterFileName("", "", ""), "letter");
});
