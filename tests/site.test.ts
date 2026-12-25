import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "../src/lib/safe-next.ts";
import { draftMessage, mergeMessage } from "../src/lib/store/merge-message.ts";

test("?next= stays inside the site", () => {
  assert.equal(safeNext("/checkout?step=2", "/"), "/checkout?step=2");
  for (const next of [
    null, "", "checkout", "https://evil.test", "//evil.test", "/\\evil.test",
    "/\t/evil.test", "javascript:alert(1)", ".evil.test", "@evil.test",
  ]) {
    assert.equal(safeNext(next, "/atlas"), "/atlas", String(next));
  }
});

test("a saved message replaces its draft, and repeated text is kept", () => {
  const draft = draftMessage("c1", "u1", "ok");
  const saved = { ...draft, id: "m1" };
  const one = mergeMessage([draft], saved);
  assert.deepEqual(one.map((m) => m.id), ["m1"]);
  assert.deepEqual(mergeMessage(one, saved), one);
  assert.deepEqual(mergeMessage(one, { ...saved, id: "m2" }).map((m) => m.id), ["m1", "m2"]);
});
