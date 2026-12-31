/**
 * gatedMcpServer — another program's MCP server, each call of it judged by a thread's gate.
 *
 * Codex asks nobody about a call of an MCP server in words the gate could answer: its approval
 * carries a decision only, neither why nor the call in another form. So a gated thread starts the
 * server through a pipe of ours. The pipe judges nothing: every line the agent writes goes to the
 * gate over a loopback port (`loopbackLines`), which says whether it goes on to the server, as it
 * is or as the gate rewrote it, or is answered with the refusal. With the gate gone the pipe ends,
 * and the server with it, so no call ever runs unjudged.
 *
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing from `provider/**`.
 *
 * @module gatedMcpServer
 */
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

import { serveLoopbackLines } from "./loopbackLines.ts";
import type { ToolDecision } from "./threadToolPolicy.ts";

const PORT_VARIABLE = "MATE_GATED_SERVER_PORT";
const TOKEN_VARIABLE = "MATE_GATED_SERVER_TOKEN";

/**
 * The pipe's process, its arguments the server's command. Plain CommonJS for `-e`. The server gets
 * the pipe's environment without what is the pipe's own.
 */
const PIPE_SOURCE = [
  `const {${PORT_VARIABLE}:port,${TOKEN_VARIABLE}:token,ELECTRON_RUN_AS_NODE:_,...env}=process.env;`,
  `const [command,...args]=process.argv.slice(1);`,
  `const server=require("node:child_process").spawn(command,args,{env,stdio:["pipe","pipe","inherit"]});`,
  `const gate=require("node:net").connect(Number(port),"127.0.0.1");`,
  `const end=(code)=>{server.kill();process.exit(code);};`,
  `const lines=(stream,each)=>{let held="";stream.setEncoding("utf8");stream.on("data",(chunk)=>{const all=(held+chunk).split("\\n");held=all.pop();all.forEach(each);});};`,
  `gate.on("connect",()=>{gate.write(token+"\\n");lines(process.stdin,(line)=>gate.write(line+"\\n"));});`,
  `lines(gate,(said)=>{const {to,line}=JSON.parse(said);(to==="server"?server.stdin:process.stdout).write(line+"\\n");});`,
  `lines(server.stdout,(line)=>process.stdout.write(line+"\\n"));`,
  `gate.on("error",()=>end(1));gate.on("close",()=>end(1));`,
  `server.on("error",()=>end(1));server.on("close",(code)=>end(code??1));server.stdin.on("error",()=>end(1));`,
  `process.stdin.on("end",()=>server.stdin.end());`,
].join("");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toServer = (line: string) => JSON.stringify({ to: "server", line });
const toAgent = (message: unknown) =>
  JSON.stringify({ to: "agent", line: JSON.stringify(message) });

/** What becomes of one line the agent wrote: a tool call is judged, all else goes on as it is. */
export const judgeLine =
  (
    decide: (call: {
      readonly name: string;
      readonly input: Record<string, unknown>;
      readonly id: string;
    }) => Effect.Effect<ToolDecision>,
  ) =>
  (line: string): Effect.Effect<string> => {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      message = undefined;
    }
    // Anything but one message (a batch among them) could hold a call the gate never read.
    if (!isRecord(message)) {
      return Effect.succeed(
        toAgent({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }),
      );
    }
    if (message.method !== "tools/call") return Effect.succeed(toServer(line));
    const { id = null } = message;
    const params = isRecord(message.params) ? message.params : {};
    const input = isRecord(params.arguments) ? params.arguments : {};
    return Effect.map(decide({ name: String(params.name), input, id: String(id) }), (decision) => {
      if (decision.kind === "deny") {
        const content = [{ type: "text", text: decision.reason }];
        return toAgent({ jsonrpc: "2.0", id, result: { content, isError: true } });
      }
      return decision.updatedInput === undefined
        ? toServer(line)
        : toServer(
            JSON.stringify({
              ...message,
              params: { ...params, arguments: decision.updatedInput },
            }),
          );
    });
  };

/** How an agent starts `command` behind the gate `decide`, which answers until the scope closes. */
export const serveGatedMcp = (
  command: ReadonlyArray<string>,
  decide: Parameters<typeof judgeLine>[0],
): Effect.Effect<
  {
    readonly command: string;
    readonly args: ReadonlyArray<string>;
    readonly env: Readonly<Record<string, string>>;
  },
  never,
  Scope.Scope
> =>
  Effect.map(serveLoopbackLines(judgeLine(decide)), ({ port, token }) => ({
    command: process.execPath,
    args: ["-e", PIPE_SOURCE, ...command],
    env: {
      [PORT_VARIABLE]: String(port),
      [TOKEN_VARIABLE]: token,
      // The server may run inside Electron, whose binary is node only so.
      ELECTRON_RUN_AS_NODE: "1",
    },
  }));
