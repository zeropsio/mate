/**
 * A member's take-over as their page reads it: the tokens the member minted, as HQ last listed them,
 * where this account's last replace stands, and which tokens an operation it started is replacing.
 */
import type { HqTakeOverItem, HqTakeOverList, HqTakeOverStarted } from "@t3tools/shared/hqTakeOver";
import type { HqOperation } from "../../zerops/hq/client.ts";
import { knownStructure } from "../families/hqNavigation.ts";
import { takeOverId, takeOverScope, type TakeOverKey } from "../families/hqTakeOver.ts";
import { operationResult } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { actionOf, type AutomationAction } from "./hqAutomation.ts";
import { hqOperationOf } from "./hqOperation.ts";
import { deployKeyOperation } from "./placeOperations.ts";

export interface MemberTakeOverRead {
  readonly list:
    | { readonly state: "unread" | "reading" | "withheld" }
    | {
        readonly state: "known";
        readonly list: HqTakeOverList;
        /** Its last read failed: what is shown is what HQ said before. */
        readonly stale: boolean;
      }
    | { readonly state: "failed"; readonly words: string };
  readonly action: AutomationAction<"replace">;
  /** By token, the kind of the operation this account's replace started, until it is seen failed. */
  readonly replacing: Readonly<Record<string, HqTakeOverStarted["kind"]>>;
}

/**
 * The operation that replaces a listed token, where navigation shows it: on the Mate's project for
 * its key, on the environment's application for a deploy token.
 */
export function takeOverOperation(
  read: ProjectionReads,
  item: HqTakeOverItem,
): HqOperation | undefined {
  const placement = read.fact("placement", item.projectId);
  if (placement.kind !== "known") return undefined;
  const { operation, appId } = placement.value;
  if (item.kind === "mate-key") return operation?.kind === "mate_handover" ? operation : undefined;
  return appId == null ? undefined : deployKeyOperation(knownStructure(read, appId));
}

export const memberTakeOver: Projection<TakeOverKey, MemberTakeOverRead> = {
  name: "memberTakeOver",
  keyOf: takeOverId,
  derive: (read, key) => {
    const fact = read.fact("hqTakeOver", takeOverId(key));
    const stream = read.stream(takeOverScope(key));
    const list: MemberTakeOverRead["list"] =
      fact.kind === "known"
        ? { state: "known", list: fact.value, stale: stream.fault !== null }
        : fact.kind === "withheld"
          ? { state: "withheld" }
          : stream.fault !== null
            ? { state: "failed", words: stream.fault.message }
            : {
                state:
                  stream.phase === "baselining" || stream.phase === "connecting"
                    ? "reading"
                    : "unread",
              };
    const requests = read.fact("hqTakeOverRequest", takeOverId(key));
    const newest = requests.kind === "known" ? requests.value.at(-1) : undefined;
    if (requests.kind !== "known" || newest === undefined)
      return { list, action: { kind: "idle" }, replacing: {} };
    const items = fact.kind === "known" ? fact.value.items : [];
    const replacing = requests.value.flatMap(({ requestId, tokenId }) => {
      const item = items.find((one) => one.tokenId === tokenId);
      const record = read.operation(requestId);
      const started =
        record === undefined ? undefined : operationResult(record, "take-over-token")?.started;
      if (item === undefined || started == null) return [];
      const shown = hqOperationOf(takeOverOperation(read, item), started.kind);
      return shown.kind === "failed" && shown.id === started.operationId
        ? []
        : [[tokenId, started.kind] as const];
    });
    return {
      list,
      action: actionOf(
        read.operation(newest.requestId),
        () => "replace",
        "This token may have been replaced. The list shows what is left once it is read again.",
      ),
      replacing: Object.fromEntries(replacing),
    };
  },
  equals: sameValue,
};
