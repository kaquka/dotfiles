/**
 * Deja en ~/.pi/agent/herdr-sessions/<pid>.json la sesión de este pi y si está trabajando,
 * como hace Claude con ~/.claude/sessions/<pid>.json. El mod agent-sleep de herdr lo lee
 * para dormir un pi inactivo (/quit) y despertarlo con `pi --session <id>`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const DIR = path.join(os.homedir(), ".pi", "agent", "herdr-sessions");

export default function (pi: ExtensionAPI) {
  const file = path.join(DIR, `${process.pid}.json`);
  const startedAt = Date.now();
  let sessionId: string | undefined;
  let cwd = process.cwd();
  let status = "idle";

  const read = (ctx: unknown) => {
    const c = ctx as { cwd?: string; sessionManager?: { getSessionId?: () => unknown } } | undefined;
    const id = c?.sessionManager?.getSessionId?.();
    if (typeof id === "string" && id) sessionId = id;
    if (typeof c?.cwd === "string" && c.cwd) cwd = c.cwd;
  };
  const write = () => {
    if (!sessionId) return;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ pid: process.pid, sessionId, cwd, status, startedAt }));
    } catch {
      // sin archivo, agent-sleep simplemente no lo duerme
    }
  };
  const remove = () => {
    try {
      fs.unlinkSync(file);
    } catch {
      // ya no estaba
    }
  };

  pi.on("session_start", (_event, ctx) => { read(ctx); status = "idle"; write(); });
  pi.on("agent_start", (_event, ctx) => { read(ctx); status = "busy"; write(); });
  pi.on("agent_end", (_event, ctx) => { read(ctx); status = "idle"; write(); });
  pi.on("session_shutdown", remove);
  process.on("exit", remove);
}
