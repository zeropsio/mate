/**
 * The provider runtime SPI — the declared contract between the ported
 * driver zone (`apps/server/src/provider/**`, `./provider*.ts` in this
 * package) and everything owned that consumes provider events
 * (`apps/server/src/spi/**` and, through it, the Zerops feeds).
 *
 * This module re-exports the event union rather than moving or renaming it:
 * `./providerRuntime.ts` stays upstream's file, edited on every port; this
 * file is the one owned place that names a version for what that union
 * currently guarantees, plus the owned enrichment `apps/server/src/spi/`
 * adds on top of it.
 *
 * SPI changelog:
 * - 2.0 (2026-08-29, SPI-1): declared. Surface = `ProviderRuntimeEventV2`
 *   (49 `type`-discriminated members) + the `streamEvents` port. No typed
 *   `toolCall` view yet (SPI-4); no versioned adapter gate reads this
 *   constant yet — it exists so a later slice has one to check against.
 * - 2.1 (2026-08-29, SPI-4): every `SpiEvent` the bus emits now carries an
 *   optional `toolCall: SpiToolCall`, populated on `item.started` /
 *   `item.updated` / `item.completed` when the driver's `payload.data`
 *   shape is recognized (`apps/server/src/spi/toolCall.ts`) — ANY tool, not
 *   only a `zerops_*` one. A tool-lifecycle item
 *   (`isToolLifecycleItemType(payload.itemType)`) whose shape is NOT
 *   recognized never resolves to a silent `undefined`: the bus also exposes
 *   `enrichmentFailures: Stream<SpiEnrichmentFailure>` and logs a warning,
 *   once per (provider, itemType, reason) signature
 *   (`apps/server/src/spi/ProviderRuntimeEventBus.ts`). Owned code under
 *   `apps/server/src/zerops/**` reads `event.toolCall` only — it never reads
 *   `payload.data` again.
 * - (no version bump, 2026-08-29, SPI-5): `apps/server/src/spi/driverHomes.ts`,
 *   `driverLaunch.ts`, `acpSupport.ts`, `openCodeRuntime.ts`, and
 *   `claudeProvider.ts` add small owned, typed capabilities (each with a
 *   contract test) wrapping the driver-internal filesystem/home-dir,
 *   launch-arg, ACP session, and model/effort surfaces `textGeneration/**`
 *   and `usage/**` previously imported from `provider/**` directly. Additive
 *   server-side wrapping only — `ProviderRuntimeEventV2` is unchanged.
 * - 2.2 (2026-09-04, S8b): `SpiToolCall.result` gains an optional `images`
 *   array (`apps/server/src/spi/toolCall.ts`'s `readContentText`-adjacent
 *   image reader), read from an MCP result's image content blocks — the
 *   `zerops_browser` screenshot is the first consumer. Two shapes are read:
 *   Claude's own (live-measured 2026-09-04, mirrors Anthropic's
 *   `ImageBlockParam`) nests `{data, media_type}` under `source`; a flat
 *   `{data, mimeType}` (the raw MCP protocol's own `ImageContent` shape) is
 *   the fallback for Codex, unmeasured. One image over 1 MiB of base64 is
 *   dropped rather than truncated (`imagesDropped: true` records that it
 *   happened — raised from an initial 256 KB once a real screenshot measured
 *   ~301 KB); the existing 48 KB `resultText` cap is unaffected — the two
 *   caps are independent. Additive: a reader that does not know about
 *   `images` still gets `text` exactly as before.
 * - 2.3 (2026-09-05, intake `c8f77e0d4`): `account.rate-limits.updated`'s payload
 *   is `{ limits: ProviderUsageLimitsUpdate }` (upstream `19d8ab2ae`), replacing
 *   `{ rateLimits: unknown }` — a renamed, now typed field. The driver snapshot's
 *   `usageLimits` is the primary carrier (Codex `account/rateLimits/read`, Claude
 *   `get_usage`); the event is an incremental update on top, and no owned reader
 *   existed. `thread.state.changed` gains optional `beforeTokens`/`afterTokens`
 *   (context compaction, `c5ba51d62`), additive.
 * - 2.4 (2026-09-26): `account.rate-limits.updated` gains an optional typed
 *   `blocked: ProviderUsageLimitBlock` (`{ window, resetsAt }`) — the window
 *   that now refuses new requests and when it reopens, emitted whether or not
 *   a turn runs, with `limits.windows` possibly empty. The orchestration usage
 *   pause (`orchestration/Layers/ThreadUsagePauseReactor.ts`) is its first
 *   reader; Claude emits it, the other drivers do not yet. Additive.
 * - 2.5 (2026-09-27): `turn.completed` gains an optional `terminalReason` —
 *   why the driver's agent loop ended (Claude's `terminal_reason`:
 *   `completed`, `prompt_too_long`, `rapid_refill_breaker`, `budget_exhausted`,
 *   `aborted_tools`, ...), passed through as the driver's own word so a
 *   driver that adds one never becomes a decode failure. Until now the
 *   reason reached owned code only as `errorMessage` prose. Added for the
 *   crew engine to tell how a crew turn ended; no owned code reads it yet.
 *   Claude emits it, the other drivers do not yet. Additive.
 * - 2.6 (2026-10-03): an item's lifecycle payload gains an optional
 *   `responseId` — the model response a call was written in, on the start of
 *   each of the agent's own calls (never a helper's) — and an optional
 *   `unreturned` on the completion a turn's end gives a call that never
 *   returned, its `status` kept for older readers. The live run card and the
 *   menu row's live step read a batch as one model response by it, and close
 *   an unreturned call as "No result". Claude emits both, the other drivers
 *   do not; a driver that names no response keeps the order of starts and
 *   returns. Additive.
 * - 2.7 (2026-10-07): an item's lifecycle payload gains an optional
 *   `presentation` — how a call presents itself where its tool name says
 *   too little: an MCP tool's own title and the server it comes from, by
 *   name and icon (`mcpToolPresentation`, `@t3tools/shared/toolActivity`).
 *   Claude emits it from Claude Code's `tool_use_meta`, in an update once
 *   its assistant frame names the call and on every step after; the other
 *   drivers do not yet. Additive.
 * - 2.8 (2026-10-07): an item's `status` gains `stopped` — the call was
 *   cancelled before it ran to an answer (Claude's `tool_result_meta`
 *   `non_execution_kind: "cancelled"`), told apart from a call that failed
 *   or that the person declined. Claude emits it, the other drivers do not
 *   yet. Additive.
 *
 * - 2.9 (2026-10-08): `account.rate-limits.updated` gains optional `refused`:
 *   a parked turn's provider refusal (`true`) or explicit window recovery (`false`),
 *   independent of any reset time. Claude emits it; the other adapters keep their
 *   terminal usage-limit errors. Codex also supplies the existing typed `blocked`
 *   reset on a refused turn when its snapshot names an exhausted window.
 * - 2.10 (2026-10-08): `turn.usage.completed` records own completed native turn
 *   identity, model lines and separately reported turn cost. Claude uses cumulative
 *   final-result ledgers minus a live native baseline, including Task/sidechains.
 *   Codex aggregates exact upstream response meters until the native turn completes.
 *   Zero meters emit nothing; historical models never stand in as participants.
 *   Invalid values remain unknown locally and never disable future facts. Native USD
 *   floats round to decimal nanodollars; pricing basis changes preserve cumulative deltas.
 *   The Claude replay goldens change from individual-response to final-turn facts;
 *   the fresh live baseline replies are constructed, not captured provider evidence.
 * - (no version bump, 2026-10-17): OpenCode emits `turn.usage.completed` too, before
 *   each turn's end (completed, failed, aborted or exited): its step-finish meters
 *   since the previous end, the session's and its subagents', one line per
 *   `provider/model`, with OpenCode's own cost estimate when it is above zero.
 *   Additive; the payload shape is unchanged.
 * - 2.11 (2026-10-18): `turn.usage.updated` tells a native turn's cost so far while it runs,
 *   each time it grows, under the native ids its `turn.usage.completed` will carry; the
 *   completed fact's `nativeCost` replaces it, never adds to it. OpenCode emits it from its
 *   step-finish meters (one turn is a whole automated task run); the other drivers do not.
 *   The task limits and the cost a task reports read it (`zerops/ZeropsTasks.ts`). A new member.
 *
 * - 2.12 (2026-11-19): Claude publishes the session's configured `autoCompactWindow` in
 *   `thread.token-usage.updated`. The context meter uses it when present. `maxTokens`
 *   still describes the model window.
 * - (no version bump, 2026-12-11): Antigravity and Grok emit
 *   `thread.token-usage.updated` from each `usage_update`: `used` as `usedTokens`, `size` as
 *   `maxTokens`, a fresh session's zero reading included. Additive; the payload shape is unchanged.
 * - (no version bump, 2026-12-11): Antigravity and Grok emit `turn.usage.completed` before each
 *   turn's end: the sum of the turn's `session/prompt` meters (an answered question's prompt
 *   included) under the session's model, its cost the growth of the session's reported cost.
 *   A completed turn whose agent reported no meter is a fact of unknown components, never
 *   absent; a cancelled or failed one without a meter emits nothing. Additive.
 * - (no version bump, 2026-12-11): Codex's `turn.usage.completed` names each line's model as
 *   Codex reported it (its thread's model, or the model a turn was rerouted to), one line per
 *   model, where it was always unknown. The payload shape is unchanged.
 * - 2.13 (2026-12-13): an item's `status` gains `withdrawn` — text the agent abandoned and
 *   wrote again in a later item, said on its `item.completed`; it closes with no words. Codex
 *   emits it at a completed turn's end for a message it abandoned when it reconnected
 *   mid-reply (`error` with `willRetry`) once a later final answer completed with words; the
 *   other drivers do not. Additive.
 * - (no version bump, 2026-12-26): `account.rate-limits.updated`'s `refused: false` is also the
 *   provider's word that the account takes work whatever its windows read: Claude sends it with
 *   every rate-limit event that admits (a window with room, extra usage in use), between turns
 *   too, and Codex when its snapshot has credits. The account's `refusedUntil` is read from it and
 *   from `blocked`. The payload shape is unchanged.
 * - 2.14 (2026-12-27): `user-input.resolved` says how the question closed. Only an answered
 *   question carries answers. Cancellation dismisses the question. A pending form lapses when
 *   its turn ends.
 * - 2.15 (2026-12-27): every `SpiEvent` of a completed tool call may carry `fileUse: SpiFileUse`,
 *   what the call did with files in one form for every driver
 *   (`apps/server/src/spi/fileUse.ts`): the shell text it ran (a runtime's `<shell> -lc "…"`
 *   unwrapped) and the folder it began in, the files it was shown whole or in part, and those
 *   it changed in place, wrote whole or took away, and whether the driver cut the answer its agent got.
 *   Read on the call's start too, from what it was given. A tool item of a driver whose call cannot be read so is
 *   reported on `enrichmentFailures` and logged once. Additive.
 * - 2.16 (2026-12-29): `user-input.requested` may carry `agentId`, the helper whose session
 *   asked, as `request.opened` already may. A helper's pending form or approval no longer lapses
 *   when its turn ends while that helper works: it stays open and answerable, and closes when the
 *   helper stops (OpenCode). Additive.
 *
 * @module providerRuntimeSpi
 */
import type { EventId } from "./baseSchemas.ts";
import type { ProviderDriverKind } from "./providerInstance.ts";
import type { CanonicalItemType, ProviderRuntimeEvent } from "./providerRuntime.ts";

/**
 * The current SPI version. Bump this — and add a changelog entry above —
 * whenever a change to `ProviderRuntimeEventV2` (or the owned `toolCall`
 * enrichment) changes what owned code may depend on (a new member, a
 * renamed field, a narrowed payload shape).
 */
export const PROVIDER_RUNTIME_SPI_VERSION = "2.16";

/**
 * One image content block an MCP tool result carried, e.g. a
 * `zerops_browser` screenshot. `data` is base64, capped at 1 MiB — a larger
 * image is dropped, never truncated (see {@link SpiToolCall.result}'s
 * `imagesDropped`). `width`/`height` are the block's own device-pixel
 * dimensions when the tool reported them; Claude's own image blocks never
 * do (live-measured 2026-09-04) — usually absent in practice.
 */
export interface SpiToolCallImage {
  readonly mimeType: string;
  readonly data: string;
  readonly width?: number;
  readonly height?: number;
}

/**
 * The generic view of one tool call an item lifecycle payload's
 * driver-specific `data` describes — ANY tool, not only a `zerops_*` one.
 *
 * `name` has the `mcp__<server>__` prefix stripped when the driver reports
 * one that way (Claude embeds it in the wire name); `server` is that
 * prefix's middle segment, or the driver's separate server field (Codex),
 * when the call went through MCP — absent for a driver-native tool (Claude's
 * Bash, a subagent Task, ...). `result` is present once the call has
 * returned; absent on `item.started` and on an `item.updated` still in
 * flight.
 */
export interface SpiToolCall {
  readonly name: string;
  readonly rawName: string;
  readonly server?: string;
  readonly arguments?: unknown;
  readonly result?: {
    readonly text: string;
    readonly failed: boolean;
    /** Image content blocks the result carried, each under the 1 MiB cap. Absent when none did. */
    readonly images?: ReadonlyArray<SpiToolCallImage>;
    /** `true` when at least one image content block was dropped for exceeding the cap. */
    readonly imagesDropped?: boolean;
  };
}

/**
 * The event type owned code depends on. `toolCall` is owned enrichment
 * (`apps/server/src/spi/toolCall.ts`) layered on top of what the driver
 * itself emits — populated by the bus, never decoded from `payload.data` by
 * anything outside that one file.
 */
export type SpiEvent = ProviderRuntimeEvent & {
  readonly toolCall?: SpiToolCall;
  readonly fileUse?: SpiFileUse;
};

/**
 * What one completed tool call did with files, the same for every driver (owned enrichment,
 * `apps/server/src/spi/fileUse.ts`). Paths are as the call named them: a relative one stands in
 * `cwd`, or, where `carried`, in the folder the thread's shell was left in.
 */
export interface SpiFileUse {
  /** The shell text it ran, as the shell got it. */
  readonly shell?: string;
  /** The folder it began in, where the driver says so for the call. */
  readonly cwd?: string;
  /** The driver keeps one shell per thread: a call that names no folder begins where the last left it. */
  readonly carried?: true;
  /** Files it was shown by a read tool: whole, or a range of them. */
  readonly read: ReadonlyArray<{ readonly path: string; readonly whole: boolean }>;
  /** Files it changed where they stood: an edit, a patch. */
  readonly edited: ReadonlyArray<string>;
  /** Files it wrote whole. */
  readonly written: ReadonlyArray<string>;
  /** Files it took away by name: a delete in a patch or a file change. */
  readonly removed?: ReadonlyArray<string>;
  /** Its driver showed the agent only part of the call's answer: a long output cut. */
  readonly cut?: true;
}

/**
 * Reported on the bus's `enrichmentFailures` side channel (and logged, once
 * per (provider, itemType, reason) signature) when an item the driver marked
 * as a tool (`isToolLifecycleItemType(payload.itemType)`) carries a `data`
 * shape `apps/server/src/spi/toolCall.ts` does not recognize — the signal
 * that a ported driver changed a tool-call shape and stopped reaching
 * `event.toolCall`, instead of that happening silently.
 */
export interface SpiEnrichmentFailure {
  readonly eventId: EventId;
  readonly provider: ProviderDriverKind;
  readonly itemType: CanonicalItemType;
  readonly reason: string;
}
