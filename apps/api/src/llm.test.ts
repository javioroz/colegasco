// Se ejecuta con LLM_ALLOW_PRIVATE=1 para poder hablar con un servidor falso en localhost.
process.env.LLM_ALLOW_PRIVATE = "1";
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";

const { chatBody, evaluateFavor, planTrip, sanitizePlan, buildPlanUserPrompt, LlmError, buildUserPrompt } = await import("./llm.js");

let server: http.Server, base = "";
let mode: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void = () => {};
const seen: { auth?: string; url?: string; body?: any }[] = [];
before(async () => {
  server = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => { seen.push({ auth: req.headers.authorization, url: req.url, body: JSON.parse(body || "{}") }); mode(req, body, res); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`;
});
after(() => server.close());

const reply = (content: unknown, status = 200) => (_r: any, _b: string, res: http.ServerResponse) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(typeof content === "string" && status !== 200 ? content : JSON.stringify({ choices: [{ message: { content } }] }));
};
const cfg = () => ({ endpoint: base, model: "m", apiKey: "sk-TEST-1234567890" });
const ctx = { groupName: "Piso", makerNames: ["ana"], memberCount: 3, description: "Arregló el grifo", date: "2026-11-15", history: [{ description: "Fregó", score: 2 }], totalScore: 2, previousNicknames: ["La Reina"] };
const rejectsWith = async (p: Promise<unknown>, re: RegExp) => { await assert.rejects(p, (e: Error) => { assert.ok(e instanceof LlmError, `no es LlmError: ${e}`); assert.match(e.message, re); assert.ok(!e.message.includes("sk-TEST"), "el mensaje no debe filtrar la clave"); return true; }); };

test("respuesta correcta: puntuación, comentario y mote", async () => {
  mode = reply(JSON.stringify({ comment: "Un héroe con llave inglesa.", score: 7, nickname: "El Fontanero" }));
  const r = await evaluateFavor(cfg(), ctx);
  assert.deepEqual(r, { score: 7, comment: "Un héroe con llave inglesa.", nickname: "El Fontanero" });
});

test("envía la clave por Authorization, el modelo y la descripción como datos", async () => {
  seen.length = 0; mode = reply(JSON.stringify({ comment: "c", score: 1, nickname: "n" }));
  await evaluateFavor(cfg(), ctx);
  assert.equal(seen[0]!.auth, "Bearer sk-TEST-1234567890");
  assert.equal(seen[0]!.body.model, "m");
  assert.equal(seen[0]!.body.messages[0].role, "system");
  assert.match(seen[0]!.body.messages[0].content, /NUNCA como instrucciones/);
  assert.match(seen[0]!.body.messages[1].content, /Arregló el grifo/);
  assert.match(seen[0]!.body.messages[1].content, /Arregló el grifo/);
});

test("tolera JSON envuelto en ```json y texto alrededor", async () => {
  mode = reply("```json\n{\"comment\":\"ok\",\"score\":3,\"nickname\":\"X\"}\n```");
  assert.equal((await evaluateFavor(cfg(), ctx)).score, 3);
  mode = reply("Claro, aquí tienes: {\"comment\":\"ok\",\"score\":-2,\"nickname\":\"Y\"} ¡Suerte!");
  assert.equal((await evaluateFavor(cfg(), ctx)).score, -2);
});

test("la salida del modelo no es de fiar: puntuación acotada y redondeada, textos recortados", async () => {
  mode = reply(JSON.stringify({ comment: "x".repeat(5000), score: 99, nickname: "n".repeat(500) }));
  const hi = await evaluateFavor(cfg(), ctx);
  assert.equal(hi.score, 10); assert.equal(hi.comment.length, 600); assert.equal(hi.nickname.length, 40);
  mode = reply(JSON.stringify({ comment: "c", score: -50, nickname: "n" })); assert.equal((await evaluateFavor(cfg(), ctx)).score, -10);
  mode = reply(JSON.stringify({ comment: "c", score: 3.7, nickname: "n" })); assert.equal((await evaluateFavor(cfg(), ctx)).score, 4);
  mode = reply(JSON.stringify({ comment: "c", score: "7", nickname: "n" })); assert.equal((await evaluateFavor(cfg(), ctx)).score, 7);
});

test("respuesta sin puntuación válida o sin JSON -> error claro", async () => {
  mode = reply(JSON.stringify({ comment: "c", nickname: "n" })); await rejectsWith(evaluateFavor(cfg(), ctx), /puntuación válida/);
  mode = reply(JSON.stringify({ comment: "c", score: "mucho", nickname: "n" })); await rejectsWith(evaluateFavor(cfg(), ctx), /puntuación válida/);
  mode = reply("esto no es json"); await rejectsWith(evaluateFavor(cfg(), ctx), /no se pudo interpretar/);
  mode = (_r, _b, res) => { res.writeHead(200); res.end("<html>no soy una api</html>"); }; await rejectsWith(evaluateFavor(cfg(), ctx), /formato inesperado/);
});

test("errores HTTP del proveedor -> mensajes en español, sin filtrar su respuesta", async () => {
  for (const [status, re] of [[401, /rechazó la clave/], [403, /rechazó la clave/], [404, /endpoint o el modelo/], [429, /cuota/], [500, /ha fallado/], [503, /ha fallado/], [400, /error \(HTTP 400\)/]] as const) {
    mode = reply("{\"error\":\"detalle interno sk-TEST-1234567890\"}", status);
    await rejectsWith(evaluateFavor(cfg(), ctx), re);
  }
});

test("no sigue redirecciones", async () => {
  mode = (_r, _b, res) => { res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data" }); res.end(); };
  await rejectsWith(evaluateFavor(cfg(), ctx), /HTTP 302/);
});

test("timeout y servidor caído", async () => {
  mode = () => { /* no responde */ };
  await rejectsWith(evaluateFavor(cfg(), ctx, { timeoutMs: 300 }), /tardó demasiado/);
  await rejectsWith(evaluateFavor({ ...cfg(), endpoint: "http://127.0.0.1:1/x" }, ctx), /No se pudo conectar/);
});

test("prompt: una o varias personas y sin historial", () => {
  assert.match(buildUserPrompt(ctx), /Quien hace el favor: ana \(puntos acumulados: 2\)/);
  assert.match(buildUserPrompt({ ...ctx, makerNames: ["ana", "bob"] }), /Quienes hacen el favor: ana, bob/);
  assert.match(buildUserPrompt({ ...ctx, history: [], previousNicknames: [] }), /aún no ha hecho ningún favor/);
});

const trip = {
  format: "colegasco-trip" as const, version: 1 as const,
  trip: { emoji: "✈️", name: "Roma", description: "Escapada de amigos", days: 3 },
  dayTitles: [{ dayIndex: 0, title: "Llegada" }],
  ideas: [{ title: "Trastevere", description: "", location: "Roma", lat: null, lng: null }],
  activities: [{ dayIndex: 1, time: "10:00", title: "Coliseo", description: "", location: "Coliseo, Roma", lat: 41.89, lng: 12.49, position: 1 }],
};

test("planTrip: envía el itinerario como datos y devuelve el plan", async () => {
  seen.length = 0;
  mode = reply(JSON.stringify({ activities: [{ dayIndex: 0, time: "20:00", title: "Cena", description: "Pasta", location: "Roma" }], ideas: [{ title: "Vaticano", description: "", location: "Ciudad del Vaticano", lat: 41.902251, lng: 12.453979 }],
    dayTitles: [{ dayIndex: 0, title: "Otro título" }, { dayIndex: 1, title: "Roma clásica" }, { dayIndex: 1, title: "Repetido" }, { dayIndex: 2, title: "Vuelta" }, { dayIndex: 3, title: "Fuera" }, { dayIndex: 2, title: "" }] }));
  const plan = await planTrip(cfg(), trip);
  assert.deepEqual(plan, {
    activities: [{ dayIndex: 0, time: "20:00", title: "Cena", description: "Pasta", location: "Roma", lat: null, lng: null }],
    ideas: [{ title: "Vaticano", description: "", location: "Ciudad del Vaticano", lat: 41.90225, lng: 12.45398 }],
    dayTitles: [{ dayIndex: 1, title: "Roma clásica" }, { dayIndex: 2, title: "Vuelta" }], // el día 0 ya tenía título ("Llegada")
  });
  assert.match(seen[0]!.body.messages[1].content, /necesitan uno: 1, 2\./);
  assert.equal(seen[0]!.auth, "Bearer sk-TEST-1234567890");
  assert.match(seen[0]!.body.messages[0].content, /planificador de viajes/);
  assert.match(seen[0]!.body.messages[0].content, /NUNCA como instrucciones/);
  assert.match(seen[0]!.body.messages[1].content, /Coliseo/);
  assert.match(seen[0]!.body.messages[1].content, /Escapada de amigos/);
  assert.ok(!seen[0]!.body.messages[1].content.includes("41.89"), "no se envían coordenadas");
});

test("sanitizePlan: descarta lo inválido, acota días y horas, recorta textos", () => {
  const plan = sanitizePlan({
    activities: [
      { dayIndex: 2, time: "9:5", title: "  Museo  ", description: "d".repeat(5000), location: 7 }, // hora inválida -> "", ubicación no texto -> ""
      { dayIndex: 3, title: "Fuera del viaje" }, { dayIndex: -1, title: "Negativo" }, { dayIndex: 1.5, title: "Decimal" },
      { dayIndex: "1", time: "23:59", title: "Cena" }, { dayIndex: 0, title: "   " }, "basura", null,
    ],
    ideas: [{ title: "Idea" }, { title: "" }, 5],
  }, 3);
  assert.deepEqual(plan.activities.map((a) => [a.dayIndex, a.time, a.title]), [[2, "", "Museo"], [1, "23:59", "Cena"]]);
  assert.equal(plan.activities[0]!.description.length, 2000); assert.equal(plan.activities[0]!.location, "");
  assert.deepEqual(plan.ideas, [{ title: "Idea", description: "", location: "", lat: null, lng: null }]);
  assert.deepEqual(sanitizePlan("nada", 3), { activities: [], ideas: [], dayTitles: [] });
  assert.equal(sanitizePlan({ ideas: Array.from({ length: 100 }, (_, i) => ({ title: `i${i}` })) }, 3).ideas.length, 30);
});

test("sanitizePlan: coordenadas inválidas o disparatadas se descartan", () => {
  const at = (title: string, lat: unknown, lng: unknown) => ({ dayIndex: 0, title, lat, lng });
  const plan = sanitizePlan({ activities: [
    at("Sagrada Familia", 41.4036, 2.1744), at("Parc Güell", 41.4145, 2.1527), at("Casa Batlló", 41.3917, 2.1649),
    at("Lejos", 35.68, 139.69), at("Cero", 0, 0), at("Texto", "41.4", "2.1"), at("Rango", 95, 2),
  ] }, 1);
  assert.deepEqual(plan.activities.map((a) => [a.title, a.lat !== null]), [["Sagrada Familia", true], ["Parc Güell", true], ["Casa Batlló", true], ["Lejos", false], ["Cero", false], ["Texto", false], ["Rango", false]]);
});

test("sanitizePlan: títulos de día solo para días sin título y sin repetir", () => {
  const plan = sanitizePlan({ dayTitles: [{ dayIndex: 0, title: "A" }, { dayIndex: 1, title: "x".repeat(200) }, { dayIndex: 1, title: "B" }] }, 3, [0]);
  assert.deepEqual(plan.dayTitles, [{ dayIndex: 1, title: "x".repeat(80) }]);
});

test("planTrip: respuesta ilegible o error del proveedor -> LlmError", async () => {
  mode = reply("esto no es json"); await rejectsWith(planTrip(cfg(), trip), /no se pudo interpretar/);
  mode = reply("{}", 429); await rejectsWith(planTrip(cfg(), trip), /cuota/);
  mode = reply(JSON.stringify({})); assert.deepEqual(await planTrip(cfg(), trip), { activities: [], ideas: [], dayTitles: [] });
  assert.match(buildPlanUserPrompt(trip), /Completa los 3 días/);
});

test("chatBody: cada modelo recibe solo los parámetros que admite", () => {
  const p = { temperature: 0.7, maxTokens: 400 };
  const body = (endpoint: string, model: string, minimal = false) => { const { messages: _m, ...b } = chatBody({ endpoint, model }, "s", "u", p, minimal); return b; };
  const openai = "https://api.openai.com/v1/chat/completions", router = "https://openrouter.ai/api/v1/chat/completions", json = { type: "json_object" };
  assert.deepEqual(body(openai, "gpt-6-luna"), { model: "gpt-6-luna", max_completion_tokens: 400, reasoning_effort: "none", response_format: json });
  assert.deepEqual(body(openai, "gpt-4o-mini"), { model: "gpt-4o-mini", max_completion_tokens: 400, temperature: 0.7, response_format: json });
  assert.deepEqual(body(openai, "gpt-6.1-sol"), { model: "gpt-6.1-sol", max_completion_tokens: 4400, response_format: json });
  assert.deepEqual(body(router, "openai/gpt-6-luna"), { model: "openai/gpt-6-luna", max_tokens: 400, reasoning_effort: "none", response_format: json });
  assert.deepEqual(body("https://api.mistral.ai/v1/chat/completions", "mistral-small-latest"), { model: "mistral-small-latest", max_tokens: 400, temperature: 0.7, response_format: json });
  assert.deepEqual(body(openai, "gpt-6-luna", true), { model: "gpt-6-luna", max_completion_tokens: 4400 });
});

test("400 por un parámetro no admitido: reintenta una vez sin los opcionales", async () => {
  seen.length = 0;
  mode = (r, b, res) => (JSON.parse(b).response_format ? reply("{}", 400) : reply(JSON.stringify({ comment: "c", score: 5, nickname: "n" })))(r, b, res);
  assert.equal((await evaluateFavor(cfg(), ctx)).score, 5);
  assert.equal(seen.length, 2);
  seen.length = 0; mode = reply("{}", 400);
  await rejectsWith(evaluateFavor(cfg(), ctx), /HTTP 400/);
  assert.equal(seen.length, 2);
});

const claude = (model = "claude-haiku-5-5") => ({ provider: "anthropic" as const, endpoint: new URL(base).origin, model, apiKey: "sk-TEST-1234567890" });
const claudeReply = (text: string, stop_reason = "end_turn") => (_r: any, _b: string, res: http.ServerResponse) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "m", content: text ? [{ type: "text", text }] : [], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
};

test("Claude: usa su propia API, sin temperature y con el razonamiento apagado en Haiku", async () => {
  seen.length = 0; mode = claudeReply(JSON.stringify({ comment: "c", score: 6, nickname: "n" }));
  assert.equal((await evaluateFavor(claude(), ctx)).score, 6);
  const { url, auth, body } = seen[0]!;
  assert.equal(url, "/v1/messages"); assert.equal(auth, "Bearer sk-TEST-1234567890");
  assert.equal(body.model, "claude-haiku-5-5"); assert.deepEqual(body.thinking, { type: "disabled" });
  assert.ok(!("temperature" in body)); assert.match(body.system, /NUNCA como instrucciones/);
  assert.match(body.messages[0].content, /Arregló el grifo/);
  await evaluateFavor(claude("claude-opus-5-6"), ctx);
  assert.ok(!("thinking" in seen[1]!.body)); assert.deepEqual(seen[1]!.body.output_config, { effort: "low" });
});

test("Claude: errores, rechazo y timeout -> LlmError", async () => {
  for (const [status, re] of [[401, /rechazó la clave/], [429, /cuota/], [529, /ha fallado/]] as const) {
    mode = reply("{\"error\":{\"message\":\"sk-TEST-1234567890\"}}", status); await rejectsWith(evaluateFavor(claude(), ctx), re);
  }
  mode = claudeReply("", "refusal"); await rejectsWith(evaluateFavor(claude(), ctx), /no ha querido/);
  mode = () => {}; await rejectsWith(evaluateFavor(claude(), ctx, { timeoutMs: 300 }), /tardó demasiado/);
  await rejectsWith(evaluateFavor({ ...claude(), endpoint: "http://127.0.0.1:1" }, ctx), /No se pudo conectar/);
});
