/**
 * dsh-web-search-toggle — DSH host plugin
 *
 * Two jobs:
 *  1. Expose a client↔host RPC channel so the browser Web Search button can
 *     set/read a per-session "force search" flag.
 *  2. Register a system-prompt section whose text is evaluated on EVERY prompt
 *     assembly. When the current session's flag is ON, the section injects a
 *     mandatory "you MUST search the web first" directive; otherwise it renders
 *     empty (and empty sections disappear from the assembly).
 *
 * The per-session flag is keyed by sessionId, which equals the running agent's
 * id at assembly time (ctx.agents is keyed by sessionId; assembleContextFor
 * sets scope = agent, and agent.id === sessionId). So the section's text()
 * reads `context.agent?.id` / `context.scope?.id` and looks up the flag for
 * that exact session — no leakage between conversations.
 *
 * State is persisted to a small JSON map so the toggle survives a page reload
 * and a host restart (sessions are resumable).
 *
 * We do NOT register web_search itself: dsh-tool-web already registers it (via
 * the auto-selected deepseek provider seam). This plugin only forces its use.
 *
 * Failures are logged and swallowed — the plugin never breaks the harness.
 */
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

export const name = "dsh-web-search-toggle";
export const inject = ["connection", "systemPrompt"];

const DEFAULTS = {
  stateFile: "~/.dsh/dsh-web-search-toggle.json",
  channel: "/dsh-web-search",
  order: 100,
  instruction: [
    "## Mandatory Web Search",
    "Web search mode is currently ON for this conversation.",
    "- Before answering any question that concerns current events, facts, numbers, prices, people, products, references, or anything else outside this conversation's own context, you MUST call the `web_search` tool first and base your answer on what it returns.",
    "- When in doubt about whether a question needs outside information, err on the side of searching.",
    "- Cite the sources returned by `web_search` in your answer (name them as sources).",
    "- Do not answer from your own training knowledge alone when the question is searchable; search must come first.",
  ].join("\n"),
};

const ENDPOINTS = Object.freeze({
  getState: "websearch.get-state",
  setState: "websearch.set-state",
});

function expandHome(p) {
  if (p === "~") return homedir();
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return p;
}

async function loadState(file) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    return { file, sessions: parsed?.sessions ?? {} };
  } catch {
    return { file, sessions: {} };
  }
}

export async function saveState(file, sessions) {
  try {
    await mkdir(dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    await writeFile(tmp, JSON.stringify({ sessions }, null, 2), "utf8");
    await rename(tmp, file);
  } catch {
    // best-effort persistence; never throw into the RPC path
  }
}

export function apply(ctx, config = {}) {
  const cfg = { ...DEFAULTS, ...(config ?? {}) };
  const stateFile = expandHome(cfg.stateFile);

  const state = { sessions: {} };
  loadState(stateFile).then((s) => { state.sessions = s.sessions; }).catch(() => {});

  const isForced = (sessionId) => state.sessions[String(sessionId)] === true;

  const adoptForced = (sessionId, enabled) => {
    const id = String(sessionId);
    const next = enabled === true;
    const prev = state.sessions[id] === true;
    if (prev === next) return next;
    if (next) state.sessions[id] = true;
    else delete state.sessions[id];
    void saveState(stateFile, state.sessions);
    ctx.logger?.info?.("[dsh-web-search-toggle] session " + id + " -> " + (next ? "ON" : "OFF"));
    return next;
  };

  // 1) System-prompt section: evaluated at every assembly, per session.
  ctx.systemPrompt.section({
    name: "dsh-web-search:force",
    order: cfg.order,
    text: (assembleCtx) => {
      const sessionId = assembleCtx?.agent?.id ?? assembleCtx?.scope?.id;
      if (!sessionId) return "";
      return isForced(sessionId) ? cfg.instruction : "";
    },
  });

  // 2) Client↔host RPC channel for the button.
  const handler = async (endpoint, payload) => {
    if (endpoint === ENDPOINTS.getState) {
      const sessionId = payload?.sessionId;
      if (!sessionId) return { ok: false, error: { code: "bad-request", message: "sessionId is required" } };
      return { ok: true, value: { enabled: isForced(sessionId) } };
    }
    if (endpoint === ENDPOINTS.setState) {
      const { sessionId, enabled } = payload ?? {};
      if (!sessionId) return { ok: false, error: { code: "bad-request", message: "sessionId is required" } };
      return { ok: true, value: { enabled: adoptForced(sessionId, enabled) } };
    }
    return { ok: false, error: { code: "bad-request", message: "Unknown endpoint: " + endpoint } };
  };

  ctx.connection.rpc.handle(cfg.channel, handler, { authority: "loopback" });

  ctx.logger?.info?.("[dsh-web-search-toggle] active (channel " + cfg.channel + ")");
}
