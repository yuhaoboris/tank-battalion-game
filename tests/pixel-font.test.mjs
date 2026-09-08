import test from "node:test";
import assert from "node:assert/strict";

import { measurePixelText } from "../js/pixel-font.js";

test("pixel text measurement stays on the integer pixel grid", () => {
  assert.equal(measurePixelText("A"), 5);
  assert.equal(measurePixelText("AB"), 11);
  assert.equal(measurePixelText("BATTLE", 3), 105);
});
