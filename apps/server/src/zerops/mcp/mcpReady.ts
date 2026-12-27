/**
 * A Mate's MCP proposal card, finished: the conversation whose `zerops_propose_mcp` call made the
 * proposal hears which of the Mate's agents have the server, so its Mate carries on without the
 * person writing. The engine owns the note (`mcp-ready`, keyed by the proposal): a message already
 * on its way carries it, else it wakes the conversation once at rest, never one archived or a
 * crewmate's.
 *
 * The card's Add names its proposal (`McpServerAddInput.proposal`), and `mcpAdds` keeps that it
 * waits, over restarts too. From then until the note is armed, each change that may finish the card
 * for that conversation's agent (the add, a sign-in taken, a reconnect, a changed key) reads the
 * server list for the conversation, and the note is armed once the card is finished for that agent
 * (`mcpServerFinished`, the card's own verdict). The Mate's start reads each waiting card too, but
 * a server merely `configured` proves nothing then: its agent may have failed on it before. A
 * server its session is still starting is waited for within the agent's own bound where the agent
 * says when it is up (Codex); past it the note says it is connecting. A proposal is armed once,
 * ever; a removed server forgets the cards waiting on it.
 *
 * An agent that hears no change in a running session (the ACP agents: `spi/mcpLive.ts` lists them
 * `configured`) has that conversation's session's tools replaced first, so the turn the note starts
 * opens a session that reads the server.
 *
 * @module mcpReady
 */
import { fitContextLine } from "@t3tools/client-runtime/data/agentContext";
import { mcpServerFinished } from "@t3tools/client-runtime/zerops/mcpFinished";
import { readZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import {
  CommandId,
  PROVIDER_DISPLAY_NAMES,
  ThreadId,
  type ConversationId,
  type McpServerAgent,
  type McpServerEntry,
  type McpServersError,
  type McpServersList,
  type Principal,
  type ProviderDriverKind,
} from "@t3tools/contracts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";

import type { McpAdds } from "./mcpAdds.ts";

const KIND = "mcp-ready" as const;

/** An engine refusal or store failure, as its tagged error names it. */
interface EngineFailure {
  readonly _tag: string;
}

/**
 * The engine as a finished card's note reaches it (`MateEngine`'s `wake`, `wakeHeld`,
 * `finishedCalls`, `conversation`, `deliver`), handed over by the wiring
 * (`engineSessionDirectory.ts`).
 */
export interface McpReadyEngine {
  readonly wake: (request: {
    readonly conversationId: ConversationId;
    readonly kind: typeof KIND;
    readonly key: string;
    readonly principal: Principal;
    readonly text: string;
    readonly dueAt: number;
  }) => Effect.Effect<unknown, EngineFailure>;
  readonly wakeHeld: (kind: typeof KIND, key: string) => Effect.Effect<boolean, EngineFailure>;
  readonly finishedCalls: (naming: string) => Effect.Effect<
    ReadonlyArray<{
      readonly conversationId: ConversationId;
      readonly principal: Principal | null;
      readonly toolName: string;
      readonly resultText: string;
    }>,
    EngineFailure
  >;
  readonly conversation: (id: ConversationId) => Effect.Effect<
    | {
        readonly archived: boolean;
        readonly agent: {
          readonly driver: string;
          readonly instanceId: string;
          readonly profile: { readonly kind: string };
        } | null;
      }
    | undefined,
    EngineFailure
  >;
  readonly deliver: (
    conversationId: ConversationId,
    command: { readonly _tag: "ReplaceTools" },
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<unknown, EngineFailure>;
}

const agentName = (driver: ProviderDriverKind): string => PROVIDER_DISPLAY_NAMES[driver] ?? driver;

const NOTE_PHRASE: Record<McpServerAgent["state"], (who: string) => string> = {
  connected: (who) => `connected for ${who}`,
  connecting: (who) => `connecting for ${who}`,
  "needs-auth": (who) => `added for ${who}, waiting for the person to sign in`,
  failed: (who) => `failed for ${who}`,
  disabled: (who) => `turned off for ${who}`,
  configured: (who) => `added for ${who}`,
};

/**
 * What the agent hears: which of the Mate's agents have the server and how each stands, failures
 * in their own words, fitted to the bound a message's context line takes.
 */
function mcpReadyNote(entry: McpServerEntry, title: string): string {
  const groups: Array<{
    key: string;
    state: McpServerAgent["state"];
    error: string;
    who: string[];
  }> = [];
  for (const each of entry.agents) {
    const error = each.state === "failed" ? each.error?.trim() || "it didn't start" : "";
    const key = `${each.state}|${error}`;
    const group = groups.find((found) => found.key === key);
    if (group) group.who.push(agentName(each.driver));
    else groups.push({ key, state: each.state, error, who: [agentName(each.driver)] });
  }
  const connected = entry.agents.find((each) => each.state === "connected");
  const tools =
    connected === undefined
      ? 0
      : (connected.tools?.length ??
        Math.max(0, ...entry.agents.map((each) => each.tools?.length ?? 0)));
  const toolsWords = tools > 0 ? `, ${String(tools)} ${oneOrMany(tools, "tool", "tools")}` : "";
  const phrases = groups.map(
    (group) =>
      NOTE_PHRASE[group.state](listWords(group.who)) +
      (group.error === "" ? "" : `: ${group.error}`),
  );
  return fitContextLine(
    phrases.length === 1
      ? `${title} is ${phrases[0]} (MCP server \`${entry.name}\`${toolsWords}).`
      : `${title} (MCP server \`${entry.name}\`${toolsWords}): ${phrases.join("; ")}.`,
  );
}

export interface McpReadyOptions {
  readonly engine: McpReadyEngine;
  /** Which cards still wait, and what ends a wait (`makeMcpAdds`). */
  readonly adds: Pick<McpAdds, "waiting" | "heard">;
  /** The Mate's servers, with the live state of this conversation's running agent. */
  readonly list: (threadId: ThreadId) => Effect.Effect<McpServersList, McpServersError>;
  /** Answers once the conversation's running session has the server up, where its agent says. */
  readonly started: (threadId: ThreadId, name: string) => Effect.Effect<void>;
}

interface McpReady {
  /** Card `proposal` was added: its conversation hears once it can use the server. */
  readonly added: (proposal: string) => Effect.Effect<void>;
  /** Server `name` may have become usable (a sign-in, a reconnect, a changed key). */
  readonly changed: (name: string) => Effect.Effect<void>;
  /** The Mate started: every card still waiting is read once. */
  readonly resumed: Effect.Effect<void>;
}

export const makeMcpReady = (options: McpReadyOptions) =>
  Effect.gen(function* () {
    const { adds, engine } = options;
    // One at a time: a proposal is armed once, never by two reads side by side.
    const one = yield* Semaphore.make(1);

    const check = (id: string, resumed = false) =>
      Effect.gen(function* () {
        if (!adds.waiting().includes(id)) return;
        const done = adds.heard(id);
        if (yield* engine.wakeHeld(KIND, id)) return yield* done;
        const call = (yield* engine.finishedCalls(id)).flatMap((found) => {
          const proposal = readZeropsProposal(found.toolName, found.resultText);
          return proposal?.kind === "mcp.add" && proposal.id === id ? [{ ...found, proposal }] : [];
        })[0];
        // Proposed outside a run's record, or for no one a run can be for: nobody to tell.
        if (call === undefined || call.principal === null || call.principal.kind === "engine") {
          return yield* done;
        }
        const conversation = yield* engine.conversation(call.conversationId);
        // A crewmate's chat is its crew's to carry on: it is told nothing.
        if (
          conversation === undefined ||
          conversation.archived ||
          conversation.agent?.profile.kind === "crewmate"
        ) {
          return yield* done;
        }
        const agent = conversation.agent;
        if (agent === null) return;
        const { name, title, auth } = call.proposal.params.server;
        const thread = ThreadId.make(call.conversationId);
        const ownOf = (entry: McpServerEntry | undefined) =>
          entry?.agents.find((each) => each.driver === agent.driver);
        const entryOf = (list: McpServersList) =>
          list.servers.find((server) => server.name === name);
        let entry = entryOf(yield* options.list(thread));
        const own = ownOf(entry);
        const signIn = own?.signIns?.find((login) => login.instanceId === agent.instanceId)?.signIn;
        const finished = mcpServerFinished({
          auth: auth.kind,
          state: own?.state,
          signIn,
          reportsState: own?.reportsState,
        });
        if (entry === undefined || own === undefined || !finished) return;
        const unheard =
          own.state === "configured" && own.reportsState !== false && signIn !== "signed-in";
        if (resumed && unheard) return;
        if (own.state === "connecting") {
          yield* options.started(thread, name);
          entry = entryOf(yield* options.list(thread)) ?? entry;
          // Removed while its session was starting it.
          if (!adds.waiting(name).includes(id)) return;
        }
        // A session that cannot hear of the server is replaced at rest, before the note's turn.
        if (ownOf(entry)?.state === "configured") {
          yield* engine.deliver(
            call.conversationId,
            { _tag: "ReplaceTools" },
            CommandId.make(`mcp-ready-tools:${id}`),
            { kind: "engine" },
          );
        }
        yield* engine.wake({
          conversationId: call.conversationId,
          kind: KIND,
          key: id,
          principal: call.principal,
          text: mcpReadyNote(entry, title),
          dueAt: yield* Clock.currentTimeMillis,
        });
        yield* done;
      }).pipe(
        one.withPermits(1),
        Effect.catchCause((cause) =>
          Effect.logWarning("A finished MCP card's note could not be armed.", cause),
        ),
      );

    return {
      added: (proposal) => check(proposal),
      changed: (name) =>
        Effect.suspend(() =>
          Effect.forEach(adds.waiting(name), (id) => check(id), { discard: true }),
        ),
      resumed: Effect.suspend(() =>
        Effect.forEach(adds.waiting(), (id) => check(id, true), { discard: true }),
      ),
    } satisfies McpReady;
  });
