window.__ModuleLoader__.load({
  id: "dsh-web-search-toggle",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect } = React;

    const NAME = "dsh-web-search-toggle";
    const channel = "/dsh-web-search";
    const ENDPOINTS = { getState: "websearch.get-state", setState: "websearch.set-state" };
    const STORAGE_KEY = "dsh-web-search-toggle:";

    // ---- persistence helpers (localStorage is a fast paint; host is the truth) ----
    function loadLocal(sessionId) {
      try { return localStorage.getItem(STORAGE_KEY + sessionId) === "1"; } catch { return false; }
    }
    function storeLocal(sessionId, enabled) {
      try {
        if (enabled) localStorage.setItem(STORAGE_KEY + sessionId, "1");
        else localStorage.removeItem(STORAGE_KEY + sessionId);
      } catch { /* ignore */ }
    }

    // `connection.rpc.call` resolves the host envelope `{ ok, value, error }`,
    // like dsh-im's unwrapRpcResult. Return the unwrapped value (or null on error).
    function unwrapRpc(res) {
      if (res && res.ok === false) return null;
      if (res && res.ok === true) return res.value;
      return res;
    }

    const styles = [
      ".dsws-control{display:inline-flex;align-items:center}",
      ".dsws-toggle{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:transparent;color:var(--dsw-alias-label-secondary,#5c5c5c);cursor:pointer;font-size:12.5px;font-weight:500;line-height:1;font-family:inherit;transition:background .15s ease,color .15s ease,border-color .15s ease}",
      ".dsws-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#222)}",
      ".dsws-toggle:disabled{opacity:.55;cursor:default}",
      ".dsws-toggle.is-on{border-color:var(--dsw-alias-brand-primary,#4176e6);background:rgba(65,118,230,.1);color:var(--dsw-alias-brand-primary,#4176e6)}",
      ".dsws-icon{display:inline-flex;width:14px;height:14px;flex:none}",
      ".dsws-icon svg{width:100%;height:100%}",
      ".dsws-label{white-space:nowrap}",
      ".dsws-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#22c55e);box-shadow:0 0 0 2px rgba(34,197,94,.25)}",
    ].join("");

    function globeSvg() {
      return h("svg",
        {
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "2",
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
        },
        h("circle", { cx: "12", cy: "12", r: "10" }),
        h("line", { x1: "2", y1: "12", x2: "22", y2: "12" }),
        h("path", { d: "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" })
      );
    }

    /**
     * The composer tool-row toggle. Props come from the framework session kit
     * (sessionId, useSession, inputActions) plus the plugin's injected face
     * (rpcCall) and the locale seat (t).
     */
    function WebSearchButton({ sessionId, rpcCall, t }) {
      const [enabled, setEnabled] = useState(() => loadLocal(sessionId));
      const [busy, setBusy] = useState(false);
      const [ready, setReady] = useState(false);

      // Hydrate from the host so the persisted per-session flag is authoritative.
      useEffect(() => {
        let alive = true;
        if (rpcCall && sessionId) {
          rpcCall(ENDPOINTS.getState, { sessionId })
            .then((res) => {
              if (!alive) return;
              const value = unwrapRpc(res);
              if (!value) return;
              const v = value.enabled === true;
              setEnabled(v);
              storeLocal(sessionId, v);
            })
            .catch(() => {})
            .then(() => { if (alive) setReady(true); });
        } else {
          setReady(true);
        }
        return () => { alive = false; };
      }, [sessionId]);

      const onToggle = () => {
        if (busy) return;
        const next = !enabled;
        setEnabled(next);
        storeLocal(sessionId, next);
        if (rpcCall && sessionId) {
          setBusy(true);
          rpcCall(ENDPOINTS.setState, { sessionId, enabled: next })
            .then((res) => {
              const value = unwrapRpc(res);
              if (!value) return;
              const v = value.enabled === true;
              setEnabled(v);
              storeLocal(sessionId, v);
            })
            .catch(() => {})
            .then(() => setBusy(false));
        }
      };

      const title = enabled
        ? (t?.("toggle.on") ?? "Web Search is ON — the agent will search before answering")
        : (t?.("toggle.off") ?? "Web Search is OFF — click to force a search before answering");

      return h("span", { className: "dsws-control" },
        h("style", { dangerouslySetInnerHTML: { __html: styles } }),
        h("button", {
          type: "button",
          role: "switch",
          "aria-checked": enabled ? "true" : "false",
          className: "dsws-toggle" + (enabled ? " is-on" : ""),
          "aria-label": t?.("toggle.label") ?? "Web Search",
          title,
          onClick: onToggle,
          disabled: busy || !ready,
        },
          h("span", { className: "dsws-icon", "aria-hidden": "true" }, globeSvg()),
          h("span", { className: "dsws-label" }, "Web Search"),
          enabled ? h("span", { className: "dsws-dot", "aria-hidden": "true" }) : null
        )
      );
    }

    const locales = {
      en: {
        "toggle.label": "Web Search",
        "toggle.on": "Web Search is ON — the agent must search the web before answering",
        "toggle.off": "Web Search is OFF — click to force a web search before answering",
      },
      zh: {
        "toggle.label": "联网搜索",
        "toggle.on": "联网搜索已开启 — 回答前必须先搜索",
        "toggle.off": "联网搜索已关闭 — 点击开启后回答前会先搜索",
      },
    };

    const inject = ["slots", "locale", "connection"];

    function apply(ctx, config = {}) {
      const rpcCall = (endpoint, payload, signal) =>
        ctx.connection.rpc.call(config.channel ?? channel, endpoint, payload, signal);

      ctx.effect(() => ctx.locale.register(NAME, locales), "dsh-web-search-toggle: dictionaries");

      ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
        name: "conversation.input.left",
        id: NAME,
        order: 90,
        locale: NAME,
        inject: () => ({ rpcCall }),
      }, WebSearchButton));
    }

    exports.name = NAME;
    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  }
});
