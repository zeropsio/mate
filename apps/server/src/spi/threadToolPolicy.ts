// @effect-diagnostics nodeBuiltinImport:off - the drivers' requirements stay as they are, so the project's AGENTS.md is read directly.
/**
 * threadToolPolicy — the provider-neutral thread tool policy SPI.
 *
 * One of the two files the ported zone may import from `spi/` (the other is
 * `claudeThreadProfile.ts`); neither imports anything from `provider/**`, so
 * the two directories never import each other. A driver asks the installed
 * policy for a thread's profile when it starts a session: none installed, or
 * no profile for the thread, and the driver runs exactly as it would without
 * this file.
 *
 * A profile carries what a gated thread runs with: the context appended to
 * the system prompt, the context window, an optional spend cap, optional
 * model and effort overrides, a per-call tool decision, and in-process tools.
 * Each driver translates it; Claude's translation is `claudeThreadProfile.ts`.
 * A thread with no profile may still get tools of the policy's (`toolsFor`):
 * the driver serves them as it serves a profile's and changes nothing else.
 *
 * @module threadToolPolicy
 */
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type { ModelSelection, ProviderInstanceId, RuntimeMode, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as JsonSchema from "effect/JsonSchema";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";

export type ToolDecision =
  | { readonly kind: "allow"; readonly updatedInput?: Record<string, unknown> }
  | { readonly kind: "deny"; readonly reason: string };

export interface ThreadTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema.JsonSchema;
  /**
   * Its description says when to call it, so a driver that lists tools by name and loads one on
   * demand (Claude Code) sends this one whole.
   */
  readonly inEveryRequest?: boolean;
  readonly run: (
    input: unknown,
  ) => Effect.Effect<{ readonly text: string; readonly isError: boolean }>;
}

/** When a session hears what its thread is told: as it starts, goes on, or once its talk was summed up. */
export type ThreadSessionStart = "startup" | "resume" | "compact" | "clear";

export interface ThreadToolProfile {
  /** Appended after the driver's own runtime instructions. */
  readonly sessionContext: string;
  /**
   * Tokens the thread compacts at; each driver maps it (Claude: `autoCompactWindow`). Absent: the
   * driver's own setting, as for any other thread.
   */
  readonly contextWindow?: number;
  /**
   * Model slug as `ModelSelection.model` carries it. Applied when the
   * session starts and again on every turn, so a change takes effect at the
   * thread's next turn without a new conversation.
   */
  readonly model?: string;
  /** The effort option's value; applies only when a model is known. */
  readonly effort?: string;
  /**
   * The thread never changes files, but reads all it needs. Its gate refuses
   * every write either way; a driver with a sandbox also runs the thread in a
   * read-only one, and lets the commands that sandbox holds run there unasked.
   */
  readonly readOnly?: boolean;
  /**
   * What a thread that only reads reads beside the system's own files: these folders, but none of
   * these paths in them. A driver whose reads are a sandbox's holds them to it from the session's
   * start, where the others' reach `decideTool`; absent, its sandbox holds writes only.
   */
  readonly reads?: {
    readonly under: ReadonlyArray<string>;
    readonly never: ReadonlyArray<string>;
  };
  /**
   * How to write calls so the gate allows them as they are, for a driver
   * that cannot run a call the gate rewrote (Codex answers an approval with
   * a decision only). Such a driver adds it after `sessionContext`.
   */
  readonly exactCallsContext?: string;
  /**
   * The project the thread works below in a git repository of its own (a
   * crew writer's lane). The project's AGENTS.md applies there too: Codex and
   * Claude Code do not bring it there themselves (`projectGuidanceFor`), so
   * their sessions start with it; zcp lists it for OpenCode.
   */
  readonly projectRoot?: string;
  readonly decideTool: (call: {
    readonly toolName: string;
    readonly input: unknown;
    readonly toolUseId: string;
    /** The provider's session the call runs in, where the driver's hook names it (Claude's). */
    readonly sessionId?: string;
  }) => Effect.Effect<ToolDecision>;
  readonly tools: ReadonlyArray<ThreadTool>;
  /**
   * What the session is told as it starts, goes on, or once its talk was summed up; `undefined`
   * adds nothing. Claude and Codex ask it in their own session-start hook.
   */
  readonly onSessionStart?: (source: ThreadSessionStart) => Effect.Effect<string | undefined>;
  /**
   * Tools the gate refuses whatever the call, left out of what the model is
   * sent so a request carries no description the thread may not use. A
   * driver that cannot leave a tool out lists it, and the gate refuses it.
   */
  readonly unlistedTools?: ReadonlyArray<string>;
}

/**
 * What a driver's adapter declares it does with a thread's profile
 * (`ProviderAdapterCapabilities.threadProfile`). An adapter that declares
 * none never asks for one, so a thread that has one would run on it
 * ungated: owned code refuses to put such a thread on it.
 */
export interface ThreadProfileSupport {
  /**
   * It serves the profile's `tools` to the model. Without them it still
   * runs the context, the gate, read-only and the overrides.
   */
  readonly tools: boolean;
}

/**
 * The model selection a profiled thread runs with on a driver whose effort
 * option is `effortOption`: the profile's model and effort over the thread's
 * own choice, the thread's other options kept. Effort needs a model, so an
 * effort-only profile on a thread with no selection changes nothing.
 */
export function profileModelSelection(
  profile: ThreadToolProfile | undefined,
  instanceId: ProviderInstanceId,
  selection: ModelSelection | undefined,
  effortOption: string | undefined,
): ModelSelection | undefined {
  const effort = effortOption === undefined ? undefined : profile?.effort;
  const model = profile?.model ?? selection?.model;
  if (!profile || !model || (profile.model === undefined && effort === undefined)) {
    return selection;
  }
  const kept = (selection?.options ?? []).filter(
    (option) => effort === undefined || option.id !== effortOption,
  );
  const options =
    effort === undefined || effortOption === undefined
      ? kept
      : [...kept, { id: effortOption, value: effort }];
  return { instanceId, model, ...(options.length > 0 ? { options } : {}) };
}

/**
 * The runtime mode a profiled thread runs in on a driver whose gate is its
 * own permission ask (the ACP agents, OpenCode): the asking one, whatever the
 * thread names, since a mode that approves on its own (`full-access`,
 * accepting edits) would let calls run without ever reaching the gate.
 */
export const profiledRuntimeMode = (profiled: boolean, mode: RuntimeMode): RuntimeMode =>
  profiled ? "approval-required" : mode;

export interface ThreadToolPolicy {
  readonly profileFor: (thread: {
    readonly threadId: ThreadId;
    readonly instanceId: ProviderInstanceId;
    readonly cwd?: string;
  }) => Effect.Effect<ThreadToolProfile | undefined>;
  /**
   * The tools a thread with no profile (a person's) gets beside its agent's own: served for its
   * session like a profile's, and called under the thread's own approvals, with no gate. Asked
   * only for a thread `profileFor` gave none.
   */
  readonly toolsFor: (thread: {
    readonly threadId: ThreadId;
    readonly instanceId: ProviderInstanceId;
  }) => Effect.Effect<ReadonlyArray<ThreadTool>>;
}

export interface InstallSlot<P> {
  /** Makes `entry` current for the life of the caller's scope; a later install wins. */
  readonly install: (entry: P) => Effect.Effect<void, never, Scope.Scope>;
  readonly current: Effect.Effect<Option.Option<P>>;
}

/**
 * The one-entry slot behind both registries. Closing an install's scope
 * clears the slot only while that entry is still the current one, so an
 * earlier install's release never removes a later one.
 */
export const makeInstallSlot = <P>(): Effect.Effect<InstallSlot<P>> =>
  Effect.map(Ref.make(Option.none<P>()), (slot) => ({
    install: (entry) =>
      Effect.acquireRelease(Ref.set(slot, Option.some(entry)), () =>
        Ref.update(slot, (current) =>
          Option.isSome(current) && current.value === entry ? Option.none() : current,
        ),
      ),
    current: Ref.get(slot),
  }));

/** A thread's profile, from whatever policy is installed now; none installed means none. */
export const threadProfileFor = (
  policies: Option.Option<InstallSlot<ThreadToolPolicy>>,
  thread: Parameters<ThreadToolPolicy["profileFor"]>[0],
): Effect.Effect<ThreadToolProfile | undefined> =>
  Option.isNone(policies)
    ? Effect.succeed(undefined)
    : Effect.flatMap(policies.value.current, (policy) =>
        Option.isNone(policy) ? Effect.succeed(undefined) : policy.value.profileFor(thread),
      );

/**
 * The Mate's own verbs a person's thread gets whatever policy is installed (the engine's
 * `queue_after_this`, the designs' `make_picture`): served beside the policy's tools, under the
 * thread's own approvals.
 */
export interface ThreadVerbs {
  readonly toolsFor: (thread: { readonly threadId: ThreadId }) => ReadonlyArray<ThreadTool>;
}

/** Entries that stand side by side, each for the life of its installer's scope. */
export interface InstallSet<P> {
  readonly install: (entry: P) => Effect.Effect<void, never, Scope.Scope>;
  readonly current: Effect.Effect<ReadonlyArray<P>>;
}

export const makeInstallSet = <P>(): Effect.Effect<InstallSet<P>> =>
  Effect.map(Ref.make<ReadonlyArray<P>>([]), (entries) => ({
    install: (entry) =>
      Effect.acquireRelease(
        Ref.update(entries, (all) => [...all, entry]),
        () => Ref.update(entries, (all) => all.filter((one) => one !== entry)),
      ),
    current: Ref.get(entries),
  }));

/**
 * An unprofiled thread's tools: the installed policy's, none when none is installed, and the
 * Mate's own verbs the registry holds.
 */
export const threadToolsFor = (
  policies: Option.Option<
    InstallSlot<ThreadToolPolicy> & { readonly verbs?: InstallSet<ThreadVerbs> }
  >,
  thread: Parameters<ThreadToolPolicy["toolsFor"]>[0],
): Effect.Effect<ReadonlyArray<ThreadTool>> =>
  Option.isNone(policies)
    ? Effect.succeed([])
    : Effect.gen(function* () {
        const policy = yield* policies.value.current;
        const tools = Option.isNone(policy) ? [] : yield* policy.value.toolsFor(thread);
        const verbs = policies.value.verbs === undefined ? [] : yield* policies.value.verbs.current;
        return [...tools, ...verbs.flatMap((verb) => verb.toolsFor(thread))];
      });

/** The most words a thread keeps waiting: a blind retry loop repeats itself, never news. */
const UNHEARD_PER_THREAD = 10;

/**
 * A gate's refusal a driver could not tell its agent: an ACP agent takes an option as the answer to
 * a permission ask and Codex a decision, so where Codex's hook did not tell it either
 * (`codexGateHook`), the agent learns that a call was refused, never why.
 * The words wait here, per thread, until the engine sends that thread's conversation its next
 * prompt, which carries them once.
 */
export interface UnheardRefusals {
  readonly note: (thread: ThreadId, words: string) => Effect.Effect<void>;
  /** The words of every thread `owns` claims, in the order noted; each is given once. */
  readonly take: (owns: (thread: ThreadId) => boolean) => Effect.Effect<ReadonlyArray<string>>;
}

const makeUnheardRefusals = Effect.map(
  Ref.make<ReadonlyArray<{ readonly thread: ThreadId; readonly words: string }>>([]),
  (waiting): UnheardRefusals => ({
    note: (thread, words) =>
      Ref.update(waiting, (all) => {
        const own = all.filter((entry) => entry.thread === thread);
        if (own.some((entry) => entry.words === words)) return all;
        const dropped = own.length >= UNHEARD_PER_THREAD ? own[0] : undefined;
        return [...all.filter((entry) => entry !== dropped), { thread, words }];
      }),
    take: (owns) =>
      Ref.modify(waiting, (all) => [
        all.filter((entry) => owns(entry.thread)).map((entry) => entry.words),
        all.filter((entry) => !owns(entry.thread)),
      ]),
  }),
);

/** The installed policy, the Mate's own verbs, and the refusals its gate gave that a driver could not tell. */
export interface ThreadToolPolicies extends InstallSlot<ThreadToolPolicy> {
  readonly unheard: UnheardRefusals;
  readonly verbs: InstallSet<ThreadVerbs>;
}

export const makeThreadToolPolicies: Effect.Effect<ThreadToolPolicies> = Effect.gen(function* () {
  const slot = yield* makeInstallSlot<ThreadToolPolicy>();
  return {
    ...slot,
    unheard: yield* makeUnheardRefusals,
    verbs: yield* makeInstallSet<ThreadVerbs>(),
  };
});

export class ThreadToolPolicyRegistry extends Context.Service<
  ThreadToolPolicyRegistry,
  ThreadToolPolicies
>()("t3/spi/threadToolPolicy/ThreadToolPolicyRegistry") {
  static readonly layer = Layer.effect(ThreadToolPolicyRegistry, makeThreadToolPolicies);
}

/** zcp's own rules in a project, and the line zcp keeps in AGENTS.md pointing at them (zcp `MateRulesPointer`). */
const ZCP_RULES = ".zcp/AGENTS.zcp.md";
const ZCP_RULES_POINTER = /^.*@\.zcp\/AGENTS\.zcp\.md[ \t]*(?:\r?\n|$)/gmu;

/** The rules' own imports, one a line, from the project's root: they lead nowhere from elsewhere. */
const IMPORT_LINE = /^@\S+[ \t]*(?:\r?\n|$)/gmu;

const textAt = (path: string) =>
  Effect.promise(() => NodeFSP.readFile(path, "utf8").catch(() => undefined));

/**
 * The project's AGENTS.md for a thread below the project (`projectRoot`), whose agent does not
 * bring it there itself: Codex reads AGENTS.md only from the git root down; Claude Code walks up to
 * the project's CLAUDE.md, but leaves out what that file imports from outside the thread's
 * directory, and all it holds is the import of AGENTS.md. In the words Codex uses for one it
 * loads itself. The pointer's path leads nowhere from the thread's directory, so it never stays:
 * `rules` puts the rules' own text there (Claude), without them it goes (Codex, which has them
 * whole from its own home). The rules' imports of each repository's CLAUDE.md go too: Claude Code
 * reads the one above the thread itself. None for a thread at the project's root, without the file,
 * or where nothing is left of it.
 */
export const projectGuidanceFor = (
  profile: ThreadToolProfile | undefined,
  { rules }: { readonly rules: boolean },
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const root = profile?.projectRoot;
    if (root === undefined) return undefined;
    const agents = yield* textAt(NodePath.join(root, "AGENTS.md"));
    if (agents === undefined) return undefined;
    const zcpRules = rules ? yield* textAt(NodePath.join(root, ZCP_RULES)) : undefined;
    const text = agents.replace(ZCP_RULES_POINTER, () =>
      zcpRules === undefined ? "" : `${zcpRules.replace(IMPORT_LINE, "").trimEnd()}\n`,
    );
    return text.trim() === ""
      ? undefined
      : `# AGENTS.md instructions for ${root}\n\n<INSTRUCTIONS>\n${text}\n</INSTRUCTIONS>`;
  });
