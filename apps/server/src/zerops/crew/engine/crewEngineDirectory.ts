// @effect-diagnostics nodeBuiltinImport:off - the gate resolves a tool's path by its real path, synchronously.
/**
 * The seam's two sides on the engine (`crewSeams.ts`): who a provider thread is
 * (`CrewThreadDirectory`) and what a crew tool does (`CrewToolHost`), answered from the crew
 * owner's state.
 *
 * - **A thread** is the engine's `<conversation>/s/<n>`: the crewmate whose one conversation it is,
 *   live while `n` is the session generation its conversation runs on now and the crewmate is
 *   still on the crew; an older generation gets the deny-all profile.
 * - **A tool** is a command to the crew owner under the crewmate's running run, its reply the
 *   model's answer; a refusal is an `isError` answer in the crew's words. Memory runs on the
 *   crewmate's records, written one change at a time through the owner.
 *
 * @module crew/engine/crewEngineDirectory
 */
import { projectDesignsIn } from "@t3tools/shared/design/format";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import {
  crewIdOfOwner,
  type ChatAttachment,
  type ConversationId,
  type CrewCommandError,
  type Principal,
  type ThreadId,
} from "@t3tools/contracts";

import { conversationOfThread, providerThreadOf } from "../../../engine/pump/TurnPump.ts";
import type { ProviderInstanceAgent } from "../../../spi/providerInstances.ts";
import type { ThreadSessionStart } from "../../../spi/threadToolPolicy.ts";
import type { ZeropsRepository } from "../../ZeropsRepositorySource.ts";
import { crewLane } from "../CrewDefinition.ts";
import type { CrewMemoryService, CrewMemoryTask } from "../CrewMemory.ts";
import type { CrewPictureFile, CrewPictureUnread, OwnPictures } from "../crewPictures.ts";
import {
  CREW_PAYLOAD_TIMEOUT_SECONDS,
  crewmateShows,
  type GateContext,
  type GateTurn,
} from "../CrewPolicy.ts";
import type { CrewPromptMember } from "../crewPrompt.ts";
import type { CrewReadsService } from "../CrewReads.ts";
import type { CrewRunAsked, CrewThreadMember, CrewToolHost, CrewToolText } from "../crewSeams.ts";
import type { CrewInput, CrewToolCall } from "./command.ts";
import type { CrewAccepted } from "./CrewOwner.ts";
import { crewPieceText, crewPlanText } from "./crewPlanText.ts";
import {
  appAddressOf,
  appsToLookAt,
  appToOpen,
  diffSourceOf,
  judgedBefore,
  isOpenTask,
  membersInOrder,
  openTaskOf,
  opensApp,
  reviewedWorkOf,
  seatOf,
  type CrewState,
  type MemberRecord,
} from "./state.ts";

/**
 * The canonical path of an absolute path; a path that does not exist yet (a
 * file about to be written) resolves through its nearest existing ancestor.
 */
const realpathOrNearest = (path: string): string => {
  try {
    return NodeFS.realpathSync(path);
  } catch {
    const parent = NodePath.dirname(path);
    return parent === path
      ? path
      : NodePath.join(realpathOrNearest(parent), NodePath.basename(path));
  }
};

const entriesOrNone = (folder: string): ReadonlyArray<string> => {
  try {
    return NodeFS.readdirSync(folder);
  } catch {
    return [];
  }
};

export interface EngineCrewDirectoryInputs {
  readonly state: Effect.Effect<CrewState>;
  /** The session generation a conversation runs on now. */
  readonly generation: (conversationId: ConversationId) => Effect.Effect<number | undefined>;
  /** A host's verified repository; none until the crew verified it. */
  readonly repositoryOf: (host: string) => Effect.Effect<Option.Option<ZeropsRepository>>;
  readonly agentOf: (login: string) => Effect.Effect<ProviderInstanceAgent | undefined>;
  /** The Mate's own copies of a branch, by alias (`CrewDeliveryContext.mateCopies`). */
  readonly mateCopies: (branch: string) => Effect.Effect<ReadonlyArray<string>>;
  /** The Mate's own public origin (`ZeropsEnvironment`); none outside a Zerops container. */
  readonly mateOrigin: string | undefined;
  /** The Mate's tree: where readers and the lead work, and relative paths resolve. */
  readonly workspaceRoot: string;
  /** Tells the crew owner one input as `principal`. */
  readonly ask: (
    input: CrewInput,
    principal: Principal,
  ) => Effect.Effect<CrewAccepted, CrewCommandError>;
  readonly memory: CrewMemoryService;
  readonly reads: Pick<CrewReadsService, "diff" | "openApp">;
  /** The conversation's own pictures, by its record: the shots of these it took, and all it was given. */
  readonly ownPictures: (
    conversationId: ConversationId,
    named: ReadonlyArray<string>,
  ) => Effect.Effect<OwnPictures, CrewPictureUnread>;
  /** The pictures a crewmate names, read and kept for its conversation. */
  readonly keepPictures: (
    conversationId: ConversationId,
    named: ReadonlyArray<string>,
    fileOf: (name: string) => CrewPictureFile,
  ) => Effect.Effect<ReadonlyArray<ChatAttachment>, CrewPictureUnread>;
}

/** A path on an app: from its root, one line, no spaces. */
const APP_PATH = /^\/[^\s]*$/u;

const THREAD_GENERATION = /\/s\/(\d+)$/u;

const generationOfThread = (thread: string): number | undefined => {
  const match = THREAD_GENERATION.exec(thread);
  return match === null ? undefined : Number(match[1]);
};

/** The private hostname of a pool copy's container, by its alias `<pool>-<n>`. */
const containerOfCopy = (alias: string): ReadonlyArray<string> => {
  const match = /^([a-z0-9]+)-(\d+)$/u.exec(alias);
  return match === null ? [] : [`node-id-${match[2]}.runtime.${match[1]}.zerops`];
};

/** The shaped turn a crewmate's running run is: a claim's start or release, else its work. */
const turnOf = (member: MemberRecord): GateTurn =>
  member.active?.purpose === "claim-start" || member.active?.purpose === "claim-release"
    ? member.active.purpose
    : "work";

const text = (value: string): CrewToolText => ({ text: value, isError: false });
const error = (value: string): CrewToolText => ({ text: value, isError: true });

export const makeEngineCrewDirectory = (inputs: EngineCrewDirectoryInputs) => {
  const memberOfConversation = (state: CrewState, conversationId: string) =>
    membersInOrder(state).find((member) => member.conversationId === conversationId);

  const gateFor = (
    state: CrewState,
    member: MemberRecord,
  ): Effect.Effect<{ readonly gate: GateContext; readonly prompt: CrewPromptMember } | undefined> =>
    Effect.gen(function* () {
      const definition = state.applied?.definition;
      const spec = definition?.members.find((entry) => entry.handle === member.handle);
      if (definition === undefined || spec === undefined) return undefined;
      const claim = member.host === null ? undefined : state.claims[member.host];
      const turn = turnOf(member);
      const base = {
        foreignMigrations: definition.members
          .filter(
            (other) =>
              other.handle !== member.handle &&
              other.kind === "writer" &&
              other.host === member.host,
          )
          .flatMap((other) => other.migrations),
        codeRoot: inputs.workspaceRoot,
        home: NodeOS.homedir(),
        realpath: realpathOrNearest,
        entriesOf: entriesOrNone,
        workspaceRoot: inputs.workspaceRoot,
        turn,
        holdsClaim:
          claim !== undefined &&
          claim.handle === member.handle &&
          (claim.state === "starting" || claim.state === "held" || claim.state === "releasing"),
        ...(turn !== "work" && claim?.devServer != null ? { devServer: claim.devServer } : {}),
        payloadTimeoutSeconds: CREW_PAYLOAD_TIMEOUT_SECONDS,
      } as const;
      if (member.kind !== "writer") {
        const branch = state.run?.draft?.branch;
        const copies = branch === undefined ? [] : yield* inputs.mateCopies(branch);
        const own = openTaskOf(state, member.handle);
        const reviewed = own === undefined ? undefined : reviewedWorkOf(state, own);
        const reviewedHost = reviewed?.owner.host ?? null;
        const reviewedRepository =
          reviewedHost === null ? Option.none() : yield* inputs.repositoryOf(reviewedHost);
        return {
          gate: {
            kind: "live",
            member: {
              crew: crewIdOfOwner(state.ownerId),
              handle: member.handle,
              kind: member.kind,
              looksAt: appsToLookAt(state, member),
              landedOn: membersInOrder(state).flatMap((other) =>
                other.kind === "writer" && other.pool !== null && other.container
                  ? [{ container: other.container, crewPort: other.crewPort }]
                  : [],
              ),
              draftOn: copies.flatMap(containerOfCopy),
              ...(inputs.mateOrigin === undefined ? {} : { mateOrigin: inputs.mateOrigin }),
              crewPorts: membersInOrder(state).flatMap((other) => other.crewPort ?? []),
              ...(reviewed === undefined || Option.isNone(reviewedRepository)
                ? {}
                : {
                    reviewsCopy: crewLane(
                      reviewedRepository.value,
                      seatOf(state, reviewed.owner.handle),
                    ).mountDir,
                  }),
              env: spec.env,
            },
            ...base,
          },
          prompt: { handle: member.handle, kind: member.kind },
        };
      }
      const repository =
        member.host === null ? Option.none() : yield* inputs.repositoryOf(member.host);
      if (Option.isNone(repository)) return undefined;
      const lane = crewLane(repository.value, seatOf(state, member.handle));
      return {
        gate: {
          kind: "live",
          member: {
            crew: crewIdOfOwner(state.ownerId),
            handle: member.handle,
            kind: "writer",
            lane,
            conversation: member.conversationId,
            ...(member.crewPort === null ? {} : { crewPort: member.crewPort }),
            ...(member.pool === null ? {} : { container: member.container || null }),
            env: spec.env,
          },
          ...base,
          workspaceRoot: lane.mountDir,
        },
        prompt: {
          handle: member.handle,
          kind: "writer",
          lane,
          drawing: projectDesignsIn(inputs.workspaceRoot),
          runsApp: opensApp(member),
          ...(member.pool === null ? {} : { ownApp: appAddressOf(member) }),
          ...(spec.database === "shared" ? { database: "shared" as const } : {}),
        },
      };
    });

  const memberFor = (threadId: ThreadId) =>
    Effect.gen(function* (): Effect.fn.Return<Option.Option<CrewThreadMember>> {
      const conversationId = conversationOfThread(threadId);
      const generation = generationOfThread(threadId);
      if (conversationId === undefined || generation === undefined) return Option.none();
      const state = yield* inputs.state;
      const member = memberOfConversation(state, conversationId);
      const applied = state.applied;
      const spec = applied?.definition.members.find((entry) => entry.handle === member?.handle);
      if (member === undefined || applied === null || spec === undefined) return Option.none();
      const agent = yield* inputs.agentOf(member.login);
      const hostsCrewTools = agent?.threadProfile?.tools === true;
      const current = (yield* inputs.generation(conversationId)) ?? 1;
      const shaped = generation === current ? yield* gateFor(state, member) : undefined;
      return Option.some({
        crew: crewIdOfOwner(state.ownerId),
        handle: member.handle,
        kind: member.kind,
        stint: generation,
        live: shaped !== undefined,
        gate: shaped?.gate ?? { kind: "deny-all" },
        prompt: {
          member: shaped?.prompt ?? {
            handle: member.handle,
            kind: member.kind === "lead" ? "lead" : "reader",
          },
          brief: applied.definition.brief,
          briefVersion: applied.briefVersion,
          job: spec.job,
          jobVersion: member.jobVersion,
          ...(spec.persona === undefined ? {} : { persona: spec.persona }),
          memory: hostsCrewTools,
          crewTools: hostsCrewTools,
        },
        ...(spec.context === undefined ? {} : { contextWindow: spec.context }),
        ...(member.model === null ? {} : { model: member.model }),
        ...(member.effort === null ? {} : { effort: member.effort }),
        // A shaped writer works in its lane; readers and the lead work in the tree itself.
        ...(shaped !== undefined && member.kind === "writer"
          ? { projectRoot: inputs.workspaceRoot }
          : {}),
      });
    });

  /** A tool call from the crewmate's running run, under that run's principal. */
  const tool = (member: CrewThreadMember, call: CrewToolCall) =>
    Effect.gen(function* () {
      const state = yield* inputs.state;
      const record = state.members[member.handle];
      const principal: Principal = record?.active?.principal ?? { kind: "engine" };
      const accepted = yield* inputs.ask(
        { _tag: "Tool", handle: member.handle, runId: record?.active?.runId ?? null, call },
        principal,
      );
      return accepted.reply ?? text("Noted.");
    }).pipe(Effect.catch((refusal) => Effect.succeed(error(refusal.detail ?? refusal.message))));

  /** The crewmate's open task as its state packet states it. */
  const memoryTask = (state: CrewState, handle: string): CrewMemoryTask | undefined => {
    const task = openTaskOf(state, handle);
    if (task === undefined) return undefined;
    const lastLine = task.check?.output.trimEnd().split("\n").at(-1)?.trim();
    return {
      assignment: task.id,
      number: task.number,
      title: task.title,
      brief: task.card.brief,
      doneWhen: task.card.doneWhen,
      state: task.state,
      attempt: task.counters.attempt,
      dispatchCommit: "",
      ...(task.check === null
        ? {}
        : { lastCheck: lastLine ? `${task.check.state}: ${lastLine}` : task.check.state }),
      resets: [],
    };
  };

  const sessionStart = (member: CrewThreadMember, source: ThreadSessionStart) =>
    Effect.gen(function* () {
      if (!member.prompt.memory) return undefined;
      const task = memoryTask(yield* inputs.state, member.handle);
      return yield* (
        source === "resume" ? inputs.memory.delta(member, task) : inputs.memory.packet(member, task)
      ).pipe(Effect.orElseSucceed(() => undefined));
    });

  const plan = (piece: number | undefined) =>
    Effect.gen(function* () {
      const state = yield* inputs.state;
      if (state.applied === null) return error("No crew is applied.");
      if (piece === undefined) return text(crewPlanText(state, state.applied));
      const whole = crewPieceText(state, piece);
      return whole === undefined ? error(`The crew has no piece ${piece}.`) : text(whole);
    });

  /**
   * The pictures `sender` names, read as it calls and kept for the crewmate that sees them: a file
   * may be gone by the time someone looks.
   */
  const picturesOf = (sender: CrewThreadMember, named: ReadonlyArray<string>, to: string) =>
    Effect.gen(function* () {
      if (named.length === 0) return [];
      const { members } = yield* inputs.state;
      const from = members[sender.handle]?.conversationId;
      const sees = members[to.replace(/^@/u, "")]?.conversationId;
      if (from === undefined || sees === undefined) return [];
      const own = yield* inputs.ownPictures(from, named);
      return yield* inputs.keepPictures(sees, named, (name) =>
        crewmateShows(sender.gate, name, own),
      );
    });

  const toolHost: CrewToolHost["Service"] = {
    report: (member, input) =>
      Effect.gen(function* () {
        if (input.lessons !== undefined && input.lessons.length > 0) {
          const state = yield* inputs.state;
          const open = openTaskOf(state, member.handle);
          yield* inputs.memory
            .recordLessons(member, input.lessons, open?.id)
            .pipe(
              Effect.ignore({ log: "Warn", message: "crew: a report's lessons were not recorded" }),
            );
        }
        const { pictures = [], ...said } = input;
        const shown = yield* picturesOf(member, pictures, member.handle);
        return yield* tool(member, {
          tool: "report",
          input: said,
          ...(shown.length === 0 ? {} : { shown }),
        });
      }).pipe(
        Effect.catchTags({
          CrewPictureUnread: ({ message }) =>
            Effect.succeed(error(`Nothing was reported: ${message}`)),
        }),
      ),
    plan: (_member, input) => plan(input.piece),
    diff: (member, input) =>
      Effect.gen(function* () {
        const state = yield* inputs.state;
        const handle = input.handle ?? member.handle;
        const source = diffSourceOf(state, handle);
        if (source.kind === "refusal") return error(source.refusal);
        if (source.kind === "changes-nothing") {
          const { reviews } = source;
          return text(
            `@${handle} changes no files, so it has no diff.` +
              (reviews === null
                ? ""
                : ` Its piece reviews piece ${reviews.number}, @${reviews.writer}'s: read that work with crew_diff handle="${reviews.writer}".`),
          );
        }
        // Its own copy is a crewmate's to work on; another's piece is judged as it was committed.
        const { piece } = source;
        const version = handle === member.handle ? undefined : source.version;
        const judged =
          input.since_your_verdict === true && piece !== undefined
            ? judgedBefore(state, member.handle, piece)
            : undefined;
        if (input.since_your_verdict === true && (judged === undefined || version?.tip == null)) {
          return error(
            "You gave no verdict on an earlier version of it that this one could be compared with: leave since_your_verdict out.",
          );
        }
        const changes = yield* inputs.reads.diff(source.host, seatOf(state, handle), input.path, {
          base: piece?.base ?? undefined,
          tip: version?.tip ?? undefined,
          since: judged?.tip,
        });
        const against = judged === undefined ? "your tree" : `version ${judged.version}`;
        const shown =
          changes.trim() === "" ? `@${handle} has no changes against ${against}.` : changes;
        if (piece === undefined || handle === member.handle) return text(shown);
        return text(
          (version === undefined
            ? `Piece ${piece.number} as its copy stands now: @${handle} is not done with it, so there is no version to judge yet.`
            : `Piece ${piece.number}, version ${version.number}${judged === undefined ? "" : ` against version ${judged.version}, which you judged`}: name this version in crew_review.`) +
            `\n\n${shown}`,
        );
      }).pipe(Effect.catch((failure) => Effect.succeed(error(failure.message)))),
    openApp: (member, input) =>
      Effect.gen(function* () {
        const handle = input.handle.replace(/^@/u, "");
        const path = input.path ?? "/";
        const app = appToOpen(yield* inputs.state, member, handle);
        if ("refusal" in app) return error(app.refusal);
        if (!APP_PATH.test(path)) return error(`${path}: give a path from the app's root, like /.`);
        const page = yield* inputs.reads.openApp(app.host, app.port, path);
        if (page.failure === "curl") return error(`${app.host} has no curl to open the app with.`);
        if (page.status === null) {
          return error(
            `Nothing answers on port ${app.port} in @${handle}'s copy on ${app.host}` +
              `${page.failure === "" ? "" : ` (${page.failure})`}: its app answers only while @${handle} runs it.`,
          );
        }
        return text(`GET ${path} → ${page.status} ${page.contentType}\n\n${page.body}`.trimEnd());
      }).pipe(Effect.catch((failure) => Effect.succeed(error(failure.message)))),
    showOnDev: (member, input) => tool(member, { tool: "show-on-dev", reason: input.reason }),
    takeLanded: (member) => tool(member, { tool: "take-landed" }),
    propose: (member, plan) =>
      Effect.gen(function* () {
        const shown = yield* Effect.forEach(plan, ({ pictures = [], owner }) =>
          picturesOf(member, pictures, owner),
        );
        return yield* tool(member, {
          tool: "propose",
          plan: plan.map(({ pictures: _named, ...piece }) => piece),
          ...(shown.every((each) => each.length === 0) ? {} : { shown }),
        });
      }).pipe(
        Effect.catchTags({
          CrewPictureUnread: ({ message }) =>
            Effect.succeed(error(`Nothing was proposed: ${message}`)),
        }),
      ),
    withdraw: (member, tasks) => tool(member, { tool: "withdraw", tasks }),
    edit: (member, input) => tool(member, { tool: "edit", input }),
    retry: (member, input) =>
      tool(member, { tool: "retry", piece: input.task, afresh: input.afresh }),
    message: (member, { pictures = [], ...input }) =>
      Effect.gen(function* () {
        const shown = yield* picturesOf(member, pictures, input.handle);
        return yield* tool(member, {
          tool: "message",
          input,
          ...(shown.length === 0 ? {} : { shown }),
        });
      }).pipe(
        Effect.catchTags({
          CrewPictureUnread: ({ message }) => Effect.succeed(error(`Nothing was sent: ${message}`)),
        }),
      ),
    review: (member, input) => tool(member, { tool: "review", input }),
    finish: (member, input) => tool(member, { tool: "finish", summary: input.summary }),
    memory: (member, op) =>
      Effect.gen(function* () {
        const state = yield* inputs.state;
        const open = openTaskOf(state, member.handle);
        return yield* inputs.memory.apply(
          member,
          op,
          open !== undefined && isOpenTask(open.state) ? open.id : undefined,
        );
      }).pipe(Effect.catch((failure) => Effect.succeed(error(failure.message)))),
    sessionStart,
    refused: (member, call) =>
      Effect.asVoid(tool(member, { tool: "refused", name: call.tool, said: call.said })),
  };

  /**
   * The state packet a crewmate's new session starts from (a rotation's seed): its memory, its
   * open task and its copy's ground, read as the crewmate is on its current session (an older
   * one is not live and knows no copy); none for a crewmate that keeps no memory.
   */
  const sessionPacket = (handle: string) =>
    Effect.gen(function* () {
      const state = yield* inputs.state;
      const member = state.members[handle];
      if (member === undefined) return null;
      const current = (yield* inputs.generation(member.conversationId)) ?? 1;
      const memberOf = yield* memberFor(providerThreadOf(member.conversationId, current));
      if (Option.isNone(memberOf) || !memberOf.value.prompt.memory) return null;
      return yield* inputs.memory
        .packet(memberOf.value, memoryTask(state, handle))
        .pipe(Effect.orElseSucceed(() => null));
    });

  const runOf = (conversationId: string) =>
    Effect.gen(function* (): Effect.fn.Return<CrewRunAsked | undefined> {
      const state = yield* inputs.state;
      const run = state.run;
      if (memberOfConversation(state, conversationId) === undefined) return undefined;
      if (run === null || run.state === "finished") return undefined;
      return {
        startedAt: run.startedAt,
        ...(run.from === undefined ? {} : { from: run.from.conversationId }),
      };
    });

  return {
    directory: { memberFor, runOf },
    sessionPacket,
    toolHost,
    /** The member a crewmate's conversation belongs to, for its workspace. */
    memberOfConversation,
  };
};
