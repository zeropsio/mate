/**
 * codexGateHook — a gated Codex thread's refusals, told to its model.
 *
 * Codex's answer to an approval request carries a decision only. Its
 * `PermissionRequest` hook runs before that request and carries words: a
 * denial's message is what the model reads as the call's result. So the hook
 * asks the gate over a loopback port and answers with the gate's refusal. A
 * call the gate allows gets no answer here, and neither does one the hook
 * could not ask about: Codex then sends its approval request, where the gate
 * decides. The hook therefore only refuses, and never lets a call through.
 *
 * Codex runs a hook only when its config names the hook's hash as trusted.
 * This names the hash of this one command, so no hook of the project's or the
 * person's becomes trusted with it.
 *
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing from
 * `provider/**`.
 *
 * @module codexGateHook
 */
import { sha256 } from "@noble/hashes/sha2";
import { utf8ToBytes } from "@noble/hashes/utils";

import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";

/** What a `PermissionRequest` hook reads of a call: the fields the gate needs. */
export interface CodexPermissionAsk {
  /** `Bash` or `apply_patch`; anything else is a tool the gate does not judge here. */
  readonly tool: string;
  /** The model's command, or the patch's text. */
  readonly command: string;
  readonly cwd: string;
}

/** Codex's config for one trusted hook, laid into a thread's `config`. */
export type CodexHookConfig = Pick<ReturnType<typeof codexPermissionHook>, "hooks">;

/** Codex's own default, stated since the trusted hash covers it. */
const HOOK_TIMEOUT_SECONDS = 600;

/**
 * The hook's process: the ask from stdin to the port, its answer to stdout.
 * Plain CommonJS for `-e`, with no single quote, as the command quotes it so.
 */
const HOOK_SOURCE = [
  `const [port,token]=process.argv.slice(1);let ask="";`,
  `const s=require("node:net").connect(Number(port),"127.0.0.1");`,
  `s.on("error",()=>process.exit(0));s.on("close",()=>process.exit(0));`,
  `process.stdin.on("data",(d)=>{ask+=d;});`,
  `process.stdin.on("end",()=>s.write(token+"\\n"+JSON.stringify(JSON.parse(ask))+"\\n"));`,
  `let said="";s.on("data",(d)=>{said+=d;if(said.endsWith("\\n"))process.stdout.write(said,()=>process.exit(0));});`,
].join("");

/** The config that runs `command` at every permission request, trusted by its hash. */
export const codexPermissionHook = (command: string) => {
  const handler = { async: false, command, timeout: HOOK_TIMEOUT_SECONDS, type: "command" };
  const group = { hooks: [handler], matcher: "*" };
  // Codex hashes the hook as compact JSON with its keys sorted, which these literals are.
  const identity = JSON.stringify({ event_name: "permission_request", ...group });
  const hash = Hex.encode(sha256(utf8ToBytes(identity)));
  return {
    hooks: {
      PermissionRequest: [group],
      state: {
        "/<session-flags>/config.toml:permission_request:0:0": { trusted_hash: `sha256:${hash}` },
      },
    },
  };
};

const askOf = (line: string): CodexPermissionAsk | undefined => {
  try {
    const asked = JSON.parse(line) as {
      readonly tool_name?: unknown;
      readonly tool_input?: { readonly command?: unknown };
      readonly cwd?: unknown;
    };
    const command = asked.tool_input?.command;
    return typeof asked.tool_name === "string" &&
      typeof command === "string" &&
      typeof asked.cwd === "string"
      ? { tool: asked.tool_name, command, cwd: asked.cwd }
      : undefined;
  } catch {
    return undefined;
  }
};

/** The hook's answer: a denial in `refusal`'s words, or an empty line for no answer. */
export const codexHookAnswer = (
  line: string,
  refusal: (ask: CodexPermissionAsk) => Effect.Effect<string | undefined>,
): Effect.Effect<string> => {
  const ask = askOf(line);
  if (ask === undefined) return Effect.succeed("");
  return Effect.map(refusal(ask), (message) =>
    message === undefined
      ? ""
      : JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PermissionRequest",
            decision: { behavior: "deny", message },
          },
        }),
  );
};

/** The hook's command, asking at the port `serveLoopbackLines` answers. */
export const codexGateHookCommand = (served: {
  readonly port: number;
  readonly token: string;
}): string =>
  // The server may run inside Electron, whose binary is node only so.
  `ELECTRON_RUN_AS_NODE=1 '${process.execPath}' -e '${HOOK_SOURCE}' ${served.port} ${served.token}`;
