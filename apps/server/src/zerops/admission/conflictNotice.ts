import type {
  MateConflictNotice,
  MateConflictNoticeSettlement,
  MateSettledConflictNoticeItem,
} from "@t3tools/contracts";
import { type HqChange, MateBranchChange } from "@t3tools/shared/hqChanges";
import type { LinkedMate } from "@t3tools/shared/mateLink";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";

type OpenChange = Pick<HqChange, "appId" | "number" | "standing"> & {
  readonly acceptedVersion?: Pick<NonNullable<HqChange["acceptedVersion"]>, "number">;
};
type ChangeOutcome = Pick<LinkedMate, "appId"> & {
  readonly changes: ReadonlyArray<
    Pick<LinkedMate["changes"][number], "repo" | "number" | "state" | "landedWith">
  >;
};

/**
 * Only the currently open, still conflicting Accepted version can start this notice's run; while
 * HQ is merging or sending that version (both short-lived, ranked above conflict) the notice waits.
 * The branch read admits work. The link can name how a change that left the branch ended.
 */
export function conflictNoticeDelivery(
  id: string,
  about: MateConflictNotice,
  branch: OpenChange | null | undefined,
  linked: ChangeOutcome | undefined,
): "run" | "wait" | MateSettledConflictNoticeItem {
  if (branch === undefined) return "wait";
  const own = branch?.appId === about.appId && branch.number === about.number ? branch : null;
  const standing = own?.standing?.change;
  if (own?.acceptedVersion?.number === about.conflict.version) {
    if (
      standing == null ||
      standing.kind === "unknown" ||
      standing.kind === "merging" ||
      standing.kind === "sending"
    )
      return "wait";
    if (standing.kind === "conflict") return "run";
  }
  const ended =
    linked?.appId === about.appId
      ? linked.changes.find(
          (change) => change.repo === about.repo && change.number === about.number,
        )
      : undefined;
  let settled: MateConflictNoticeSettlement = "obsolete";
  if (standing?.kind === "merged" || ended?.state === "merged" || ended?.landedWith !== undefined)
    settled = "merged";
  else if (standing?.kind === "dropped" || ended?.state === "closed") settled = "closed";
  return { id, kind: "notice", about, settled };
}

const decodeBranch = Schema.decodeUnknownOption(MateBranchChange);

/** Reads HQ with the Mate's project key. Silence is distinct from a branch with no open change. */
export const makeConflictNoticeRead = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  return (about: MateConflictNotice): Effect.Effect<HqChange | null | undefined> => {
    if (zerops === undefined) return Effect.undefined;
    const query = new URLSearchParams({ repo: about.repo, branch: about.branch });
    return requestWithMateKey(mateKey, (key) =>
      http.get(`${zerops.hqOrigin}/api/mate/changes?${query}`, {
        headers: { authorization: `Project ${key}`, accept: "application/json" },
      }),
    ).pipe(
      Effect.flatMap(({ response }) =>
        response?.status === 200
          ? Effect.map(response.json, (body) => Option.getOrUndefined(decodeBranch(body))?.change)
          : Effect.undefined,
      ),
      Effect.orElseSucceed(() => undefined),
      Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.undefined }),
    );
  };
});
