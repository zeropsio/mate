import {
  type ThreadTokenUsageSnapshot,
  TurnUsageCompletedPayload,
  type UsageComponents,
  type UsageModelLine,
  UsageNativeCost,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";

const completedUsage = Schema.decodeSync(TurnUsageCompletedPayload);
const decodeRecord = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));
const isNativeCost = Schema.is(UsageNativeCost);
function record(value: unknown): Record<string, unknown> | undefined {
  return Option.getOrUndefined(decodeRecord(value));
}
function text(value: unknown): string | null {
  return Predicate.isString(value) && value.trim().length > 0 ? value.trim() : null;
}
function quantity(value: unknown): string | null {
  if (!Predicate.isNumber(value) || !Number.isSafeInteger(value) || value < 0) return null;
  return String(value);
}
function cost(value: unknown, basis: string, currency = "USD"): UsageNativeCost | null {
  if (!Predicate.isNumber(value) || !Number.isFinite(value) || value < 0) return null;
  const [mantissa = "", exponent = "0"] = String(value).split("e");
  const [whole = "", fraction = ""] = mantissa.split(".");
  // Native numbers are rounded in decimal, avoiding both binary multiplication and float noise.
  const shift = 9 + Number(exponent) - fraction.length;
  const digits = BigInt(whole + fraction);
  const divisor = 10n ** BigInt(Math.max(0, -shift));
  const amount =
    shift >= 0
      ? digits * 10n ** BigInt(shift)
      : digits / divisor + ((digits % divisor) * 2n >= divisor ? 1n : 0n);
  const normalized: UsageNativeCost = { amount: String(amount), scale: 9, currency, basis };
  return isNativeCost(normalized) ? normalized : null;
}
function difference(current: string | null, previous: string | null): string | null {
  if (current === null || previous === null) return null;
  const delta = BigInt(current) - BigInt(previous);
  return delta < 0n ? null : String(delta);
}
function costDifference(current: UsageNativeCost | null, previous: UsageNativeCost | null) {
  if (!current || !previous) return null;
  if (current.currency !== previous.currency) return null;
  const delta = difference(current.amount, previous.amount);
  return delta === null ? null : { ...current, amount: delta };
}
const componentNames = [
  "uncachedInput",
  "cachedInput",
  "cacheCreation",
  "output",
  "reasoning",
  "inclusiveTotal",
] as const;
function subtract(current: UsageComponents, previous: UsageComponents): UsageComponents {
  return Object.fromEntries(
    componentNames.map((key) => [key, difference(current[key], previous[key])]),
  ) as UsageComponents;
}
function add(current: UsageComponents, next: UsageComponents): UsageComponents {
  return Object.fromEntries(
    componentNames.map((key) => [
      key,
      current[key] === null || next[key] === null
        ? null
        : String(BigInt(current[key]) + BigInt(next[key])),
    ]),
  ) as UsageComponents;
}
function normalizeComponents(components: UsageComponents): UsageComponents {
  const split = [
    components.uncachedInput,
    components.cachedInput,
    components.cacheCreation,
    components.output,
  ];
  return {
    ...components,
    reasoning:
      components.reasoning !== null &&
      components.output !== null &&
      BigInt(components.reasoning) > BigInt(components.output)
        ? null
        : components.reasoning,
    inclusiveTotal:
      components.inclusiveTotal !== null &&
      split.every((part) => part !== null) &&
      split.reduce((sum, part) => sum + BigInt(part!), 0n) !== BigInt(components.inclusiveTotal)
        ? null
        : components.inclusiveTotal,
  };
}
function hasTokens(components: UsageComponents): boolean {
  return componentNames.some((key) => components[key] !== null && components[key] !== "0");
}
function unknownModel(model: string | null): UsageModelLine {
  return {
    model,
    components: {
      uncachedInput: null,
      cachedInput: null,
      cacheCreation: null,
      output: null,
      reasoning: null,
      inclusiveTotal: null,
    },
    nativeCost: null,
  };
}
function claudeModels(value: unknown): UsageModelLine[] | null {
  const models = record(value);
  if (!models) return null;
  return Object.entries(models)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([model, raw]) => {
      const usage = record(raw);
      if (!usage) return unknownModel(model);
      return {
        model,
        components: normalizeComponents({
          uncachedInput: quantity(usage.inputTokens),
          cachedInput: quantity(usage.cacheReadInputTokens),
          cacheCreation: quantity(usage.cacheCreationInputTokens),
          output: quantity(usage.outputTokens),
          reasoning: quantity(usage.thinkingTokens),
          inclusiveTotal: null,
        }),
        nativeCost: cost(usage.costUSD, text(usage.costBasis) ?? "provider-reported-estimate"),
      };
    });
}
interface ClaudeLedger {
  readonly models: UsageModelLine[] | null;
  readonly nativeCost: UsageNativeCost | null;
}
function claudeLedger(models: unknown, totalCost: unknown): ClaudeLedger {
  return {
    models: claudeModels(models),
    nativeCost: cost(totalCost, "provider-reported-estimate"),
  };
}

/** Final native results include Task/sidechain usage. Their ledger is cumulative, including resume history. */
export function makeClaudeTurnUsage(baseline: unknown) {
  const session = record(record(baseline)?.session);
  const initial = claudeLedger(session?.model_usage, session?.total_cost_usd);
  let ledger: ClaudeLedger | null = initial.models === null ? null : initial;
  let nativeSession: string | null = null;
  const results = new Map<string, string>();
  const resets = new Map<string, string>();
  const retiredSessions = new Set<string>();
  const read = (message: unknown): ReadonlyArray<TurnUsageCompletedPayload> => {
    const envelope = record(message);
    if (envelope?.type !== "result") return [];
    const nativeThreadId = text(envelope.session_id);
    const nativeTurnId = text(envelope.uuid);
    if (!nativeThreadId || !nativeTurnId) throw new Error("Claude result has no native identity");
    if (retiredSessions.has(nativeThreadId))
      throw new Error("Claude result belongs to a retired native ledger");
    const current = claudeLedger(envelope.modelUsage, envelope.total_cost_usd);
    const encoded = JSON.stringify(current);
    const receipt = JSON.stringify([nativeThreadId, nativeTurnId]);
    const prior = results.get(receipt);
    if (prior) {
      if (prior !== encoded)
        throw new Error("Claude repeated a result identity with changed usage");
      return [];
    }
    const previous = ledger;
    if (previous === null || (nativeSession !== null && nativeSession !== nativeThreadId)) {
      ledger = current;
      nativeSession = nativeThreadId;
      results.set(receipt, encoded);
      throw new Error(
        previous === null
          ? "Claude usage baseline was unavailable; this turn's usage is unknown"
          : "Claude native session changed; its first result supplies a new baseline",
      );
    }
    const oldModels = new Map((previous.models ?? []).map((line) => [line.model, line]));
    const models = (current.models ?? []).map((line) => {
      const old = oldModels.get(line.model);
      return {
        ...line,
        components: normalizeComponents(
          previous.models === null
            ? unknownModel(line.model).components
            : old
              ? subtract(line.components, old.components)
              : line.components,
        ),
        nativeCost:
          previous.models === null
            ? null
            : old
              ? costDifference(line.nativeCost, old.nativeCost)
              : line.nativeCost,
      };
    });
    const participating = models.filter(
      (line) =>
        hasTokens(line.components) || (line.nativeCost !== null && line.nativeCost.amount !== "0"),
    );
    const nativeCost = costDifference(current.nativeCost, previous.nativeCost);
    // A disappeared model is unknown, not zero: its next appearance cannot bridge the gap.
    ledger =
      current.models === null
        ? current
        : {
            ...current,
            models: [
              ...current.models,
              ...(previous.models ?? [])
                .filter((old) => !current.models!.some((line) => line.model === old.model))
                .map((old) => unknownModel(old.model)),
            ],
          };
    nativeSession = nativeThreadId;
    results.set(receipt, encoded);
    if (participating.length === 0 && (nativeCost === null || nativeCost.amount === "0")) return [];
    const fact = completedUsage({
      nativeThreadId,
      nativeTurnId: nativeTurnId,
      models: participating,
      nativeCost,
      parentId: null,
    });
    return [fact];
  };
  return Object.assign(read, {
    resetNativeLedger: (resetId: string, retiredSessionId: string): void => {
      const prior = resets.get(resetId);
      if (prior !== undefined) {
        if (prior !== retiredSessionId)
          throw new Error("Claude repeated a reset identity with changed session");
        return;
      }
      // Native conversation_reset precedes CostLedger.reset: USD becomes zero and models empty.
      // The following native result occurs after that reset and reports its own new session id.
      resets.set(resetId, retiredSessionId);
      retiredSessions.add(retiredSessionId);
      ledger = claudeLedger({}, 0);
      nativeSession = null;
      results.clear();
    },
  });
}

const CODEX_METERS = [
  "inputTokens",
  "cachedInputTokens",
  "cacheWriteInputTokens",
  "outputTokens",
  "reasoningOutputTokens",
  "totalTokens",
] as const;
type CodexMeters = Readonly<Record<(typeof CODEX_METERS)[number], string | null>>;
const codexMeters = (read: (meter: (typeof CODEX_METERS)[number]) => string | null): CodexMeters =>
  Object.fromEntries(CODEX_METERS.map((meter) => [meter, read(meter)])) as CodexMeters;

function codexComponents(usage: CodexMeters): UsageComponents {
  const { inputTokens: input, cachedInputTokens: cached, cacheWriteInputTokens: written } = usage;
  const uncached =
    input !== null && cached !== null && written !== null
      ? BigInt(input) - BigInt(cached) - BigInt(written)
      : null;
  return normalizeComponents({
    uncachedInput: uncached !== null && uncached >= 0n ? String(uncached) : null,
    cachedInput: cached,
    cacheCreation: written,
    output: usage.outputTokens,
    reasoning: usage.reasoningOutputTokens,
    inclusiveTotal: usage.totalTokens,
  });
}
/**
 * What a thread's running total grew by; null where nothing was billed. A total said again and
 * the estimate after a compaction bill nothing; a smaller total is Codex setting it anew.
 */
function codexGrowth(before: CodexMeters, now: CodexMeters): CodexMeters | null {
  const growth = codexMeters((meter) => {
    const [from, to] = [before[meter], now[meter]];
    return from === null || to === null ? null : String(BigInt(to) - BigInt(from));
  });
  const values = Object.values(growth);
  return values.some((value) => value?.startsWith("-")) ||
    [growth.inputTokens, growth.outputTokens].every((value) => value === "0")
    ? null
    : growth;
}
interface CodexTurn {
  /** What each model was billed: the model the runtime knew the thread ran on, if any. */
  readonly byModel: Map<string | null, UsageComponents>;
  readonly parentId: string | null;
  completed: boolean;
}
/**
 * Counts what each thread's running token total grows by, under the turn and the model it grew in.
 * A resumed thread says its total again under its last turn, which never ends here: the count
 * goes on from it, and no earlier answer is counted twice.
 */
export function makeCodexTurnUsage() {
  const turns = new Map<string, CodexTurn>();
  const totals = new Map<string, CodexMeters>();
  return (method: string, payload: unknown): ReadonlyArray<TurnUsageCompletedPayload> => {
    const envelope = record(payload);
    if (!envelope) return [];
    if (method === "usage/threadTotal") {
      const threadId = text(envelope.threadId),
        turnId = text(envelope.turnId);
      const usage = record(envelope.tokenUsage);
      const total = record(usage?.total),
        last = record(usage?.last);
      if (!threadId || !turnId || !total || !last)
        throw new Error("Codex reported a token total without its thread, turn or meters");
      const now = codexMeters((meter) => quantity(total[meter]));
      const before = totals.get(threadId);
      totals.set(threadId, now);
      // A thread first heard of here: its last answer alone, never what came before it.
      const growth = before
        ? codexGrowth(before, now)
        : codexGrowth(
            codexMeters(() => "0"),
            codexMeters((meter) => quantity(last[meter])),
          );
      if (growth === null) return [];
      const key = JSON.stringify([threadId, turnId]);
      const turn = turns.get(key) ?? {
        byModel: new Map(),
        parentId: text(envelope.parentThreadId),
        completed: false,
      };
      if (turn.completed) throw new Error("Codex token total grew after its turn completed");
      const model = text(envelope.model);
      const components = codexComponents(growth);
      const counted = turn.byModel.get(model);
      turn.byModel.set(model, counted ? add(counted, components) : components);
      turns.set(key, turn);
      return [];
    }
    if (
      method !== "turn/completed" &&
      method !== "usage/turnCompleted" &&
      method !== "collabAgent/turnCompleted"
    )
      return [];
    const threadId = text(
      method === "collabAgent/turnCompleted" ? envelope.agentThreadId : envelope.threadId,
    );
    const turnId = text(record(envelope.turn)?.id);
    if (!threadId || !turnId) return [];
    const turn = turns.get(JSON.stringify([threadId, turnId]));
    if (!turn || turn.completed) return [];
    turn.completed = true;
    const models = [...turn.byModel]
      .map(([model, components]) => ({
        model,
        components: normalizeComponents(components),
        nativeCost: null,
      }))
      .filter((line) => hasTokens(line.components))
      .sort((a, b) => ((a.model ?? "") < (b.model ?? "") ? -1 : 1));
    if (models.length === 0) return [];
    return [
      completedUsage({
        nativeThreadId: threadId,
        nativeTurnId: turnId,
        models,
        nativeCost: null,
        parentId: turn.parentId,
      }),
    ];
  };
}

/** OpenCode's meters: `input` excludes both cache counts and `output` excludes `reasoning`. */
function openCodeComponents(tokens: Record<string, unknown> | undefined): UsageComponents {
  const cache = record(tokens?.cache);
  const output = quantity(tokens?.output),
    reasoning = quantity(tokens?.reasoning);
  const parts = {
    uncachedInput: quantity(tokens?.input),
    cachedInput: quantity(cache?.read),
    cacheCreation: quantity(cache?.write),
    output:
      output !== null && reasoning !== null ? String(BigInt(output) + BigInt(reasoning)) : null,
  };
  const split = Object.values(parts);
  // OpenCode's meter names no total: it is its parts'.
  return normalizeComponents({
    ...parts,
    reasoning,
    inclusiveTotal: split.every((part) => part !== null)
      ? String(split.reduce((sum, part) => sum + BigInt(part!), 0n))
      : null,
  });
}
/**
 * How full a session's context is after one OpenCode step: the step's prompt and its answer,
 * what the next call starts from, against the model's window when OpenCode lists it.
 * OpenCode compacts the session itself when it overflows.
 */
export function openCodeContextUsage(
  tokens: unknown,
  maxTokens: number | undefined,
): ThreadTokenUsageSnapshot | undefined {
  const meter = record(tokens);
  const cache = record(meter?.cache);
  const count = (value: unknown) =>
    Predicate.isNumber(value) && Number.isSafeInteger(value) && value > 0 ? value : 0;
  const input = count(meter?.input),
    cachedInput = count(cache?.read),
    cacheWrite = count(cache?.write),
    output = count(meter?.output),
    reasoning = count(meter?.reasoning);
  const usedTokens = input + cachedInput + cacheWrite + output + reasoning;
  if (usedTokens === 0) return undefined;
  return {
    usedTokens,
    ...(maxTokens !== undefined && Number.isSafeInteger(maxTokens) && maxTokens > 0
      ? { maxTokens }
      : {}),
    inputTokens: input + cachedInput + cacheWrite,
    cachedInputTokens: cachedInput,
    outputTokens: output,
    reasoningOutputTokens: reasoning,
    compactsAutomatically: true,
  };
}
const addCost = (a: UsageNativeCost | null, b: UsageNativeCost | null) =>
  a === null ? b : b === null ? a : { ...a, amount: String(BigInt(a.amount) + BigInt(b.amount)) };
interface OpenCodeStep {
  readonly messageId: string;
  readonly components: UsageComponents;
  readonly nativeCost: UsageNativeCost | null;
}
/**
 * Each `session.step.ended` (or `.failed`) is one model call's exact meter, its assistant message's own; the
 * step's `session.step.started` names its model. Steps of the session and its subagents count
 * once, at the turn's end; their cost so far is read on the way (`running`), the same sum the
 * end's fact carries.
 */
export function makeOpenCodeTurnUsage() {
  const modelByMessage = new Map<string, string>();
  const pending = new Map<string, OpenCodeStep>();
  const counted = new Set<string>();
  // The running cost last read, so each read tells only a change; summed again only after a step.
  let told: string | undefined;
  let stepped = false;
  return {
    observe: (event: unknown): void => {
      const envelope = record(event);
      const data = record(envelope?.data);
      const messageId = text(data?.assistantMessageID);
      if (!messageId) return;
      if (envelope?.type === "session.step.started") {
        const model = record(data?.model);
        const provider = text(model?.providerID),
          id = text(model?.id);
        if (provider && id) modelByMessage.set(messageId, `${provider}/${id}`);
        return;
      }
      // A failed step (an interrupted one among them) bills what it spent before it failed.
      const ended =
        envelope?.type === "session.step.ended" || envelope?.type === "session.step.failed";
      if (!ended || counted.has(messageId)) return;
      const charge = cost(data?.cost, "provider-reported-estimate");
      stepped = true;
      pending.set(messageId, {
        messageId,
        components: openCodeComponents(record(data?.tokens)),
        // OpenCode reports 0 for a model it has no price for: unknown, never free.
        nativeCost: charge === null || charge.amount === "0" ? null : charge,
      });
    },
    /** The turn's cost so far, when its steps moved it since the last read; else nothing. */
    running: (): UsageNativeCost | undefined => {
      // Every event of the session passes here; only a finished step can move the sum.
      if (!stepped) return undefined;
      stepped = false;
      const total = [...pending.values()].reduce<UsageNativeCost | null>(
        (sum, step) => addCost(sum, step.nativeCost),
        null,
      );
      if (total === null || total.amount === told) return undefined;
      told = total.amount;
      return total;
    },
    complete: (
      nativeThreadId: string,
      nativeTurnId: string,
    ): ReadonlyArray<TurnUsageCompletedPayload> => {
      const lines = new Map<string | null, UsageModelLine>();
      for (const [id, step] of pending) {
        counted.add(id);
        const model = modelByMessage.get(step.messageId) ?? null;
        const line = lines.get(model);
        lines.set(
          model,
          line
            ? {
                model,
                components: add(line.components, step.components),
                nativeCost: addCost(line.nativeCost, step.nativeCost),
              }
            : { model, components: step.components, nativeCost: step.nativeCost },
        );
      }
      pending.clear();
      told = undefined;
      const models = [...lines.values()]
        .map((line) => ({ ...line, components: normalizeComponents(line.components) }))
        .filter((line) => hasTokens(line.components))
        .sort((a, b) => ((a.model ?? "") < (b.model ?? "") ? -1 : 1));
      if (models.length === 0) return [];
      return [
        completedUsage({
          nativeThreadId,
          nativeTurnId,
          models,
          nativeCost: models.reduce<UsageNativeCost | null>(
            (total, line) => addCost(total, line.nativeCost),
            null,
          ),
          parentId: null,
        }),
      ];
    },
  };
}

/**
 * One ACP prompt's meter (`session/prompt`'s `usage`). ACP leaves open whether `inputTokens` holds
 * the cache reads and writes; the reported total says which (agy's leaves them out).
 */
function acpComponents(usage: Record<string, unknown>): UsageComponents {
  const input = quantity(usage.inputTokens),
    read = quantity(usage.cachedReadTokens),
    written = quantity(usage.cachedWriteTokens),
    output = quantity(usage.outputTokens),
    total = quantity(usage.totalTokens);
  let uncached: string | null = null;
  if (input !== null && read !== null && written !== null && output !== null && total !== null) {
    const i = BigInt(input),
      cached = BigInt(read) + BigInt(written),
      o = BigInt(output),
      t = BigInt(total);
    if (i + cached + o === t) uncached = input;
    else if (i + o === t && i >= cached) uncached = String(i - cached);
  }
  return normalizeComponents({
    uncachedInput: uncached,
    cachedInput: read,
    cacheCreation: written,
    output,
    reasoning: quantity(usage.thoughtTokens),
    inclusiveTotal: total,
  });
}
/** How full an ACP session's context is, from its `usage_update`. */
export function acpContextUsage(update: {
  readonly used: number;
  readonly size: number;
}): ThreadTokenUsageSnapshot | undefined {
  if (!Number.isSafeInteger(update.used) || update.used < 0) return undefined;
  return {
    usedTokens: update.used,
    ...(Number.isSafeInteger(update.size) && update.size > 0 ? { maxTokens: update.size } : {}),
  };
}
/**
 * An ACP session's turns: each prompt's own meter, summed over the prompts one turn takes (an
 * answered question is a prompt of its own), and the session's cumulative cost its `usage_update`
 * tells, whose growth over a turn is that turn's cost. A completed turn whose agent reported no
 * meter is a turn of unknown consumption, never an absent one.
 */
export function makeAcpTurnUsage() {
  const meters = new Map<string, UsageComponents>();
  let told: UsageNativeCost | null = null;
  // The cumulative cost when the last turn ended: unknown until a turn of this session ended.
  let settled: UsageNativeCost | null = null;
  return {
    /** A `usage_update`'s cumulative session cost, when it carries one. */
    observe: (update: { readonly cost?: unknown }): void => {
      const charge = record(update.cost);
      const currency = text(charge?.currency);
      const next = currency ? cost(charge?.amount, "provider-reported-session", currency) : null;
      if (next !== null) told = next;
    },
    /** One prompt of the turn answered, with or without its meter. */
    prompt: (turnId: string, usage: unknown): void => {
      const meter = record(usage);
      if (!meter) return;
      const components = acpComponents(meter);
      const before = meters.get(turnId);
      meters.set(turnId, before ? normalizeComponents(add(before, components)) : components);
    },
    complete: (input: {
      readonly nativeThreadId: string;
      readonly nativeTurnId: string;
      readonly model: string | null;
      readonly completed: boolean;
    }): ReadonlyArray<TurnUsageCompletedPayload> => {
      const components = meters.get(input.nativeTurnId);
      meters.delete(input.nativeTurnId);
      const nativeCost = settled === null || told === null ? null : costDifference(told, settled);
      settled = told;
      if (components === undefined && !input.completed) return [];
      return [
        completedUsage({
          nativeThreadId: input.nativeThreadId,
          nativeTurnId: input.nativeTurnId,
          // The session's cost is the turn's, never allocated to its model.
          models: [
            components === undefined
              ? unknownModel(input.model)
              : { model: input.model, components, nativeCost: null },
          ],
          nativeCost,
          parentId: null,
        }),
      ];
    },
  };
}
