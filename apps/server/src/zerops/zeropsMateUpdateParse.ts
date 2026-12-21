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
  /** zcp's status contract; the loader's record has none. */
  readonly contract?: number;
  readonly updateAvailable: boolean;
  readonly checkedAt: string;
  readonly error?: string | undefined;
  readonly capabilities?: ReadonlyArray<string> | undefined;
  /** zcp's own reading of itself; an older zcp sends none. */
  readonly zcp?: ExecutionEnvironmentUpdate["zcp"] | undefined;
  /** The release loader's word, when the loader runs this Mate (`loaderUpdateView.ts`). */
  readonly loader?: ExecutionEnvironmentUpdate["loader"] | undefined;
}

/**
 * The previews protocol zcp builds by (spec-mate §2.8e): every zcp at the Mate release's zcp floor
 * (9.613.0) lists `stage-hold`, so it is the newest; none while zcp's status is unread.
 */
export const zcpPreviewsProtocol = (status: MateStatusResult | undefined): number | undefined =>
  status?.capabilities?.includes("stage-hold") ? MATE_PREVIEWS_PROTOCOL.stageHold : undefined;

/**
 * The changes protocol zcp reads by (spec-mate §2.8e): every zcp at the floor lists
 * `change-new-parts`, so it is the newest; none while zcp's status is unread.
 */
export const zcpChangesProtocol = (status: MateStatusResult | undefined): number | undefined =>
  status?.capabilities?.includes("change-new-parts") ? MATE_CHANGES_PROTOCOL.newParts : undefined;

const RawMateStatusResult = Schema.Struct({
  installed: Schema.String,
  latest: Schema.String,
  contract: Schema.Int,
  updateAvailable: Schema.Boolean,
  checkedAt: Schema.String,
  error: Schema.optional(Schema.String),
  capabilities: Schema.optional(Schema.Array(Schema.String)),
  // Read on its own below: a reading of zcp this server cannot read never costs the mate status.
  zcp: Schema.optional(Schema.Unknown),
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

const MateUpdateAction = Schema.Literals(["none", "installed", "updated"]);
type MateUpdateAction = typeof MateUpdateAction.Type;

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
