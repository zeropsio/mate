/**
 * Parses the one-line JSON `zcp mate status --json` / `zcp mate update
 * --json` print on stdout (spec-mate.md §2.9, §2.1a "Facts" MD-17). Both
 * share `DesiredRelease()` on the zcp side; this module only decodes what
 * they answer.
 *
 * Tolerant by design: an `error` field on a status answer is a normal,
 * degraded-but-successful result (the manifest was unreachable, the
 * installed version keeps serving — zcp `docs/mate-contract.md`, The release manifest), never a decode
 * failure.
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ExecutionEnvironmentUpdate, ExecutionEnvironmentZcp } from "@t3tools/contracts";
import { MATE_CHANGES_PROTOCOL, MATE_PREVIEWS_PROTOCOL } from "@t3tools/shared/mateLink";
import { zcpVersionText } from "./zcpVersion.ts";

export interface MateStatusResult {
  readonly installed: string;
  readonly latest: string;
  readonly contract: number;
  readonly updateAvailable: boolean;
  readonly checkedAt: string;
  readonly error?: string | undefined;
  readonly capabilities?: ReadonlyArray<string> | undefined;
  readonly updater?: ExecutionEnvironmentUpdate["automatic"] | undefined;
  /** zcp's own reading of itself; an older zcp sends none. */
  readonly zcp?: ExecutionEnvironmentUpdate["zcp"] | undefined;
  /** Only a container restart gets this Mate current (zcp behind, or a mate before protocol 1). */
  readonly restartNeeded?: boolean | undefined;
  /** zcp's one line saying why a restart is needed. */
  readonly why?: string | undefined;
  /** The release loader's word, when the loader runs this Mate (`loaderUpdateView.ts`). */
  readonly loader?: ExecutionEnvironmentUpdate["loader"] | undefined;
}

/**
 * The previews protocol zcp's capabilities allow (spec-mate §2.8e, "Who builds previews"): it
 * builds a change's previews in services of its own (`previews`), also puts them to sleep and
 * wakes them (`previews-wake` beside it), and also its dev pools (`pools-sleep` beside both,
 * §2.8f), which this server feeds the state file's `turn`, and also HQ's stage checks
 * (`previews-check` beside all three), which leave the Mate no check of its own; none where it
 * lists no `previews`.
 */
export const zcpPreviewsProtocol = (status: MateStatusResult | undefined): number | undefined => {
  const capabilities = status?.capabilities ?? [];
  if (!capabilities.includes("previews")) return undefined;
  const pools = capabilities.includes("previews-wake") && capabilities.includes("pools-sleep");
  if (pools && capabilities.includes("previews-check")) return MATE_PREVIEWS_PROTOCOL.check;
  if (pools) return MATE_PREVIEWS_PROTOCOL.pools;
  return capabilities.includes("previews-wake")
    ? MATE_PREVIEWS_PROTOCOL.wake
    : MATE_PREVIEWS_PROTOCOL.build;
};

/**
 * The changes protocol zcp's capabilities allow (spec-mate §2.8e, "Who reads a change across
 * repositories"): 2 while it also reads a change's repositories (`change-repos`), 1 while it only
 * names a change by its application's number alone (`change-numbers`); none otherwise.
 */
export const zcpChangesProtocol = (status: MateStatusResult | undefined): number | undefined => {
  const capabilities = status?.capabilities ?? [];
  if (capabilities.includes("change-repos")) return MATE_CHANGES_PROTOCOL.repos;
  return capabilities.includes("change-numbers") ? MATE_CHANGES_PROTOCOL.numbers : undefined;
};

const RawMateStatusResult = Schema.Struct({
  installed: Schema.String,
  latest: Schema.String,
  contract: Schema.Int,
  updateAvailable: Schema.Boolean,
  checkedAt: Schema.String,
  error: Schema.optional(Schema.String),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
  updater: ExecutionEnvironmentUpdate.fields.automatic,
  // Read on its own below: a reading of zcp this server cannot read never costs the mate status.
  zcp: Schema.optional(Schema.Unknown),
  restartNeeded: Schema.optional(Schema.Boolean),
  why: Schema.optional(Schema.String),
});

const decodeMateStatusResult = Schema.decodeUnknownOption(RawMateStatusResult);
const decodeZcpReading = Schema.decodeUnknownOption(ExecutionEnvironmentZcp);

/** The result of a `mate status` run, or undefined when the text is not one. Never throws. */
export const parseMateStatusOutput = (text: string): MateStatusResult | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return undefined;
  }
  const status = Option.getOrUndefined(decodeMateStatusResult(parsed));
  if (status === undefined) return undefined;
  const { zcp, ...rest } = status;
  const reading = zcp === undefined ? undefined : Option.getOrUndefined(decodeZcpReading(zcp));
  return reading === undefined
    ? rest
    : {
        ...rest,
        // zcp writes `v9.226.0`; the app reads and says `9.226.0`.
        zcp: {
          ...reading,
          installed: zcpVersionText(reading.installed),
          latest: zcpVersionText(reading.latest),
        },
      };
};

export const MateUpdateAction = Schema.Literals(["none", "installed", "updated"]);
export type MateUpdateAction = typeof MateUpdateAction.Type;

/**
 * zcp omits an empty `from`/`to` (`omitempty`): a refusal before anything
 * was read — outside a container, the gate off — names no versions, only
 * its `error`, and still decodes so that error reaches the caller.
 */
export interface MateUpdateResult {
  readonly action: MateUpdateAction;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly restarted: boolean;
  readonly started?: boolean | undefined;
  readonly error?: string | undefined;
}

const RawMateUpdateResult = Schema.Struct({
  action: MateUpdateAction,
  from: Schema.optional(Schema.String),
  to: Schema.optional(Schema.String),
  restarted: Schema.Boolean,
  started: Schema.optionalKey(Schema.Boolean),
  error: Schema.optional(Schema.String),
});

const decodeMateUpdateResult = Schema.decodeUnknownOption(RawMateUpdateResult);

/** `zcp mate update --request <id> --json`'s answer once the loader holds the request (C4). */
export interface MateUpdateAccepted {
  readonly request: string;
  readonly accepted: true;
}

const decodeMateUpdateAccepted = Schema.decodeUnknownOption(
  Schema.Struct({ request: Schema.String, accepted: Schema.Literal(true) }),
);

/** The acceptance of a loader request, or undefined when the text is not one. Never throws. */
export const parseMateUpdateAccepted = (text: string): MateUpdateAccepted | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return undefined;
  }
  return Option.getOrUndefined(decodeMateUpdateAccepted(parsed));
};

/**
 * The result of a `mate update` run, or undefined when the text is not one.
 * Parsed regardless of the process's exit code — a failed update is a
 * successful RPC carrying its JSON (spec-mate.md §2.9 MU-2). Never throws.
 */
export const parseMateUpdateOutput = (text: string): MateUpdateResult | undefined => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return undefined;
  }
  return Option.getOrUndefined(decodeMateUpdateResult(parsed));
};
