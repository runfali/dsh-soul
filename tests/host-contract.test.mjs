/**
 * Contract tests against the REAL host packages (`@deepseek-ai/cordis`,
 * `dsh-system-prompt`, `dsh-tools`) at the versions this repo pins as dev
 * dependencies.
 *
 * Why this file exists: every other host test drives a stand-in. A stand-in
 * cannot tell you that the section descriptor is accepted, that the tool schema
 * passes the host's own validator, that a duplicate name resolves to the latest
 * registration in 0.3.0 (it used to throw), or that a disposal really
 * unregisters. Those are the ways this plugin can silently die on a host upgrade.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { Context } from "@deepseek-ai/cordis";
import SystemPrompt, { renderPrompt } from "@deepseek-ai/dsh-system-prompt";
import Tools from "@deepseek-ai/dsh-tools";
import SessionProjection from "@deepseek-ai/dsh-session-projection";
import { SessionDataService } from "@deepseek-ai/dsh-session-data";
import * as soul from "../index.js";

const CARDS = { 大肥鱼: "你是一条大肥鱼。", 严肃: "你很严肃。" };

/** Give every cordis fiber a turn to start. */
function settle(ms = 120) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Minimal in-memory root registry (0.3.0: `tools.getAll` goes through the
 * scope's selected root; preset compositions mount a native/PTC root, this
 * fixture mounts the smallest faithful one). `include` receives the tools
 * service's registrations view — own tools win over included ones.
 */
function makeRootRegistry() {
  const own = new Map();
  let source = null;
  return {
    register(tool) {
      own.set(tool.name, tool);
      return () => own.delete(tool.name);
    },
    include(registry) {
      source = registry;
      return () => { if (source === registry) source = null; };
    },
    get(name, scope) {
      return own.get(name) ?? source?.get(name, scope);
    },
    getAll(scope) {
      const all = new Map();
      if (source) for (const tool of source.getAll(scope)) all.set(tool.name, tool);
      for (const [name, tool] of own) all.set(name, tool);
      return [...all.values()];
    },
  };
}

/** Mount a root registry on an app whose tools fiber has started. */
async function installRoot(app) {
  await settle();
  app.get("tools").setRoot(makeRootRegistry());
  await settle();
}

/** A real Cordis app with the real prompt + tool services and a stubbed settings service. */
async function boot({ cards = CARDS, active = "大肥鱼", registry = null } = {}) {
  const app = new Context();
  // Presence only: nothing in this plugin reads another namespace. `inject`
  // lists `settings`, and without the service the fiber never starts.
  app.provide("settings", {});
  if (registry) app.provide("workspaceRegistry", registry);
  // 0.3.0: `systemPrompt` hard-injects `sessionProjections`, which in turn
  // hard-injects `sessionData` (no further deps). Without the chain the
  // fibers never start and `ctx.get("systemPrompt")` is undefined.
  app.plugin(SessionDataService);
  app.plugin(SessionProjection);
  app.plugin(SystemPrompt);
  app.plugin(Tools);
  await installRoot(app);
  app.plugin(soul, { cards, active, sessions: {}, workspaces: {}, showPersonaSwitcher: true, skipSubagents: true });
  await settle();
  return app;
}

function agent({ sessionId = "s1", cwd = "D:\\DSH", origin } = {}) {
  return { session: { id: sessionId, header: { cwd, origin } } };
}

test("the real host accepts the section descriptor and assembles the persona", async (t) => {
  const app = await boot();
  t.after(() => {});
  const assembly = await app.get("systemPrompt").assemble({ agent: agent() });
  const names = assembly.sections.map((section) => section.name);
  assert.ok(names.includes("dsh-soul:persona"), `assembled sections: ${names.join(", ")}`);
  assert.match(renderPrompt(assembly), /你是一条大肥鱼。/);
});

test("a session-level choice changes the assembled persona", async () => {
  const app = await boot({ active: "大肥鱼" });
  const assembly = await app.get("systemPrompt").assemble({ agent: agent({ sessionId: "s2" }) });
  // No session entry for s2 → the default card.
  assert.match(renderPrompt(assembly), /你是一条大肥鱼。/);
  const other = await boot({ active: "严肃" });
  assert.match(renderPrompt(await other.get("systemPrompt").assemble({ agent: agent({ sessionId: "s2" }) })), /你很严肃。/);
});

test("the real host resolves a duplicate section name to the latest registration (0.3.0)", async () => {
  const app = await boot();
  // 0.3.0: a same-scope duplicate no longer throws — the latest registration
  // wins, and disposing it reveals the earlier one. The plugin still registers
  // exactly once; this pins the host semantics that make a double-register
  // visible-but-harmless rather than a load failure.
  const systemPrompt = app.get("systemPrompt");
  const disposeOverride = systemPrompt.section({ name: "dsh-soul:persona", order: 0, text: "OVERRIDE" });
  const overridden = await systemPrompt.assemble({ agent: agent() });
  assert.match(renderPrompt(overridden), /^OVERRIDE/m);
  disposeOverride();
  const restored = await systemPrompt.assemble({ agent: agent() });
  assert.match(renderPrompt(restored), /你是一条大肥鱼。/);
  // …and the old plugin's name is still free, so both can be installed.
  const dispose = systemPrompt.section({ name: "soul:persona", order: 0, text: "old" });
  assert.equal(typeof dispose, "function");
  dispose();
});

test("the real host accepts the tool definition and runs it", async () => {
  const app = await boot();
  // 0.3.0: `tools.get` resolves through the scope's selected root registry
  // (preset-owned); without one it throws TOOL_REGISTRY_UNAVAILABLE. The
  // registration face is `registered(name, scope)` — no root needed.
  const tool = app.get("tools").registered("persona_read");
  assert.ok(tool, "persona_read was not registered with the real tool service");
  const value = await tool.execute({}, { agent: agent() });
  assert.deepEqual(value, { exists: true, persona: "大肥鱼", content: "你是一条大肥鱼。", source: "default" });
});

test("the real tool service validates the output schema this plugin declares", async () => {
  // `tools.registered` returns the definition only after the host's own schema
  // validation ran; a schema the host rejects would have thrown at register().
  const app = await boot({ cards: {}, active: "" });
  const tool = app.get("tools").registered("persona_read");
  assert.equal(tool.output.schema.additionalProperties, false);
  const value = await tool.execute({}, { agent: agent() });
  assert.equal(value.exists, false);
  assert.equal(value.persona, "none");
});

test("the real host keeps the section and the tool off a host that lacks settings", async () => {
  // Without `settings` the plugin must not apply at all: `inject` lists it, so
  // cordis holds the fiber. Proves the declaration is load-bearing rather than
  // decorative.
  const app = new Context();
  app.plugin(SessionDataService);
  app.plugin(SessionProjection);
  app.plugin(SystemPrompt);
  app.plugin(Tools);
  await installRoot(app);
  app.plugin(soul, { cards: CARDS, active: "大肥鱼" });
  await settle();
  assert.equal(app.get("tools").registered("persona_read"), undefined);
  const assembly = await app.get("systemPrompt").assemble({ agent: agent() });
  assert.equal(assembly.sections.some((section) => section.name === "dsh-soul:persona"), false);
});
