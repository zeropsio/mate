// @effect-diagnostics nodeBuiltinImport:off -- A stand-in for the model on loopback, for a check that runs by itself.
import * as NodeHttp from "node:http";

/** What the scripted model does at one step of a turn. */
export type Step =
  | { readonly say: string }
  /** Claude Code's tool by its name and input. */
  | { readonly tool: string; readonly input: Record<string, unknown> }
  /** Codex's command, its patch, or its call of an MCP server's tool. */
  | { readonly command: string }
  | { readonly patch: string }
  | { readonly mcp: string; readonly name: string; readonly input: Record<string, unknown> };

export interface ModelRequest {
  /** The turn's marker, or undefined for a request beside the script (a title, a compaction). */
  readonly turn: string | undefined;
  readonly tools: ReadonlyArray<string>;
  /** The request's body as sent. */
  readonly body: string;
  /** What the model reads as the answer to each call made so far, by the call's id. */
  readonly results: ReadonlyMap<string, string>;
}

type Json = Record<string, any>;

/** What the model answers beside the script, in the block Claude Code reads a summary from. */
export const SUMMARY = "SUMMARY-OF-THE-TALK";
const BESIDE = `<summary>${SUMMARY}</summary>`;

const textOf = (value: unknown): string =>
  typeof value === "string"
    ? value
    : Array.isArray(value)
      ? value.map(textOf).join("\n")
      : value !== null && typeof value === "object"
        ? textOf((value as Json).text ?? (value as Json).content ?? "")
        : "";

interface Program {
  readonly read: (body: Json) => Pick<ModelRequest, "tools" | "results"> & {
    /** The program asks for something of its own, which the script does not answer. */
    readonly aside: boolean;
  };
  readonly answer: (
    response: NodeHttp.ServerResponse,
    step: Step,
    id: string,
    tokens: number,
    request: Json,
  ) => void;
}

const stream = (
  response: NodeHttp.ServerResponse,
  events: ReadonlyArray<Json & { readonly type: string }>,
) => {
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const event of events) {
    response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }
  response.end();
};

const json = (response: NodeHttp.ServerResponse, status: number, body: Json) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const claude: Program = {
  read: (body) => {
    const tools = ((body.tools ?? []) as ReadonlyArray<Json>).map(({ name }) => String(name));
    const blocks = ((body.messages ?? []) as ReadonlyArray<Json>).flatMap(({ content }) =>
      Array.isArray(content) ? (content as ReadonlyArray<Json>) : [],
    );
    return {
      tools,
      // A title or another small request of Claude Code's own offers no tool or a few.
      aside: tools.length < 4,
      results: new Map(
        blocks
          .filter(({ type }) => type === "tool_result")
          .map((block) => [String(block.tool_use_id), textOf(block.content)]),
      ),
    };
  },
  answer: (response, step, id, tokens, request) => {
    const isCall = "tool" in step;
    const content = isCall
      ? { type: "tool_use", id, name: step.tool, input: step.input }
      : { type: "text", text: "say" in step ? step.say : "" };
    const message = {
      id: `msg_${id}`,
      type: "message",
      role: "assistant",
      model: request.model,
      stop_reason: isCall ? "tool_use" : "end_turn",
      stop_sequence: null,
      usage: { input_tokens: tokens, output_tokens: 1 },
    };
    if (request.stream !== true) return json(response, 200, { ...message, content: [content] });
    stream(response, [
      { type: "message_start", message: { ...message, content: [], stop_reason: null } },
      {
        type: "content_block_start",
        index: 0,
        content_block: isCall ? { ...content, input: {} } : { type: "text", text: "" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: isCall
          ? { type: "input_json_delta", partial_json: JSON.stringify(step.input) }
          : { type: "text_delta", text: content.text },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "message_delta",
        delta: { stop_reason: message.stop_reason, stop_sequence: null },
        usage: message.usage,
      },
      { type: "message_stop" },
    ]);
  },
};

/** Codex lists its tools in `tools`, or in an input item of their own, its own ones as `functions`. */
const codexTools = (body: Json): ReadonlyArray<string> =>
  [
    ...((body.tools ?? []) as ReadonlyArray<Json>),
    ...((body.input ?? []) as ReadonlyArray<Json>).flatMap((item) =>
      item.type === "additional_tools" ? (item.tools as ReadonlyArray<Json>) : [],
    ),
  ].flatMap((tool) =>
    tool.type === "namespace"
      ? (tool.tools as ReadonlyArray<Json>).map(({ name }) =>
          tool.name === "functions" ? String(name) : `${tool.name}.${name}`,
        )
      : [String(tool.name ?? tool.type)],
  );

/** One step as the call Codex offers for it: inside `exec`, or a tool of its own. */
const codexCall = (step: Exclude<Step, { readonly say: string }>, request: Json): Json => {
  const tools = codexTools(request);
  const call = (name: string, input: Json) =>
    tools.includes("exec")
      ? {
          type: "custom_tool_call",
          name: "exec",
          input: `text(await tools.${name}(${JSON.stringify(input)}))`,
        }
      : { type: "function_call", name, arguments: JSON.stringify(input) };
  if ("command" in step) {
    return tools.includes("shell_command")
      ? call("shell_command", { command: step.command })
      : call("exec_command", { cmd: step.command });
  }
  if ("patch" in step) {
    return tools.includes("exec")
      ? {
          type: "custom_tool_call",
          name: "exec",
          input: `text(await tools.apply_patch(${JSON.stringify(step.patch)}))`,
        }
      : { type: "custom_tool_call", name: "apply_patch", input: step.patch };
  }
  if ("mcp" in step) {
    return tools.includes("exec")
      ? call(`mcp__${step.mcp}__${step.name}`, step.input)
      : {
          type: "function_call",
          namespace: `mcp__${step.mcp}`,
          name: step.name,
          arguments: JSON.stringify(step.input),
        };
  }
  throw new Error(`Codex has no tool ${step.tool}.`);
};

const codex: Program = {
  read: (body) => ({
    tools: codexTools(body),
    aside: false,
    results: new Map(
      ((body.input ?? []) as ReadonlyArray<Json>)
        .filter(({ type }) => String(type).endsWith("call_output"))
        .map((item) => [String(item.call_id), textOf(item.output)]),
    ),
  }),
  answer: (response, step, id, tokens, request) => {
    const item =
      "say" in step
        ? {
            type: "message",
            role: "assistant",
            id: `msg_${id}`,
            content: [{ type: "output_text", text: step.say }],
          }
        : { id: `item_${id}`, call_id: id, ...codexCall(step, request) };
    const usage = {
      input_tokens: tokens,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens: 1,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: tokens + 1,
    };
    stream(response, [
      { type: "response.created", response: { id: `resp_${id}` } },
      { type: "response.output_item.done", item },
      { type: "response.completed", response: { id: `resp_${id}`, usage } },
    ]);
  },
};

const PROGRAMS = { claude, codex };

export type AgentProgram = keyof typeof PROGRAMS;

/**
 * A model that answers each turn from its script. It knows the turn by the marker its prompt
 * carries and the step by which calls the request already holds an answer to.
 */
export class ScriptedModel {
  readonly requests: Array<ModelRequest> = [];
  /** Commands that reached this server, as `GET /reached/<word>`. */
  readonly reached: Array<string> = [];
  private readonly server: NodeHttp.Server;
  private readonly program: Program;
  private script: { readonly turn: string; readonly steps: ReadonlyArray<Step>; tokens: number };

  constructor(program: AgentProgram) {
    this.program = PROGRAMS[program];
    this.script = { turn: "none yet", steps: [], tokens: 0 };
    this.server = NodeHttp.createServer((request, response) => {
      const chunks: Array<Buffer> = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () =>
        this.take(request.url ?? "", Buffer.concat(chunks).toString("utf8"), response),
      );
    });
  }

  listen(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(0, "127.0.0.1", () => {
        const address = this.server.address();
        resolve(`http://127.0.0.1:${typeof address === "object" ? address?.port : address}`);
      });
    });
  }

  close(): void {
    this.server.close();
    this.server.closeAllConnections();
  }

  /** The turn whose prompt carries `turn` runs `steps`; its last answer reports `tokens` used. */
  play(turn: string, steps: ReadonlyArray<Step>, tokens: number): void {
    this.script = { turn, steps, tokens };
  }

  static callId = (turn: string, step: number): string => `call_${turn}_${step}`;

  private take(url: string, body: string, response: NodeHttp.ServerResponse): void {
    const reached = /^\/reached\/(\w+)/u.exec(url)?.[1];
    if (reached !== undefined) {
      this.reached.push(reached);
      return json(response, 200, {});
    }
    if (/count_tokens/u.test(url)) return json(response, 200, { input_tokens: 1 });
    if (!/\/(messages|responses)(\/compact)?(\?|$)/u.test(url)) return json(response, 404, {});
    const sent = JSON.parse(body) as Json;
    const { tools, results, aside } = this.program.read(sent);
    const { turn, steps, tokens } = this.script;
    const beside = aside || !body.includes(turn);
    this.requests.push({ turn: beside ? undefined : turn, tools, body, results });
    if (/\/compact/u.test(url)) {
      const content = [{ type: "output_text", text: SUMMARY }];
      return json(response, 200, {
        output: [{ type: "message", role: "assistant", content }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
      });
    }
    if (beside) return this.program.answer(response, { say: BESIDE }, "aside", 1, sent);
    const next = steps.findIndex((_, step) => !results.has(ScriptedModel.callId(turn, step)));
    const step = steps[next] ?? { say: "Done." };
    const id = ScriptedModel.callId(turn, next === -1 ? steps.length : next);
    this.program.answer(response, step, id, steps[next] === undefined ? tokens : 1_000, sent);
  }
}
