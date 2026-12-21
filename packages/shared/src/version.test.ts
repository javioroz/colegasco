import assert from "node:assert/strict";
import { test } from "node:test";
import { APP_VERSION } from "./version.js";

test("la versión tiene formato AA.MM.NN (mes 01-12, consecutivo 01-99)", () => {
  assert.match(APP_VERSION, /^\d{2}\.(0[1-9]|1[0-2])\.(0[1-9]|[1-9]\d)$/);
});
