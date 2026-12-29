import assert from "node:assert/strict";
import { test } from "node:test";
import { includedAi, includedAiWarning } from "./ai.js";

test("sin clave no hay IA incluida", () => {
  assert.equal(includedAi({}), null);
  assert.equal(includedAi({ AI_PROVIDER: "openai", AI_API_KEY: "  " }), null);
  assert.equal(includedAiWarning({}), null);
});

test("OpenAI por defecto, con variables vacías como las que pasa docker compose", () => {
  const ai = includedAi({ AI_API_KEY: "k", AI_PROVIDER: "", AI_MODEL: "", AI_MONTHLY_FAVORS: "", AI_MONTHLY_PLANS: "" })!;
  assert.equal(ai.provider, "OpenAI"); assert.equal(ai.cfg.model, "gpt-6-luna");
  assert.deepEqual(ai.limits, { favor: 200, plan: 20 });
});

test("Claude, modelo y topes personalizados", () => {
  const ai = includedAi({ AI_API_KEY: "k", AI_PROVIDER: "Anthropic", AI_MONTHLY_FAVORS: "0", AI_MONTHLY_PLANS: "5" })!;
  assert.equal(ai.cfg.provider, "anthropic"); assert.equal(ai.cfg.model, "claude-haiku-5-5");
  assert.deepEqual(ai.limits, { favor: 0, plan: 5 });
  assert.equal(includedAi({ AI_API_KEY: "k", AI_MODEL: "otro" })!.cfg.model, "otro");
});

test("proveedor desconocido: desactivada y con aviso que no filtra la clave", () => {
  const env = { AI_API_KEY: "sk-secreta", AI_PROVIDER: "gemini" };
  assert.equal(includedAi(env), null);
  assert.match(includedAiWarning(env)!, /gemini/); assert.ok(!includedAiWarning(env)!.includes("sk-secreta"));
});
