import type {
  MateCheckNotice,
  MateConflictNotice,
  MateMessage,
  MateMessageItem,
  MateNoticeSettlement,
  MateRefusalNotice,
  MateSettledNoticeItem,
} from "@t3tools/contracts";
import { CLASHES_WITH_MAIN, type HqChange, MateBranchChange } from "@t3tools/shared/hqChanges";
import type { LinkedMate } from "@t3tools/shared/mateLink";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { checkOf, conflictOf, refusalOf } from "./admissionVerdict.ts";

type OpenChange = Pick<HqChange, "appId" | "number" | "standing"> & {
  readonly previewBuild?: Pick<NonNullable<HqChange["previewBuild"]>, "id" | "state">;
  readonly acceptedVersion?: Pick<NonNullable<HqChange["acceptedVersion"]>, "number">;
  readonly repos?: ReadonlyArray<
    Pick<HqChange["repos"][number], "repo" | "head"> &
      Partial<Pick<HqChange["repos"][number], "mergeability">>
  >;
  readonly next?: HqChange["next"];
};
type ChangeOutcome = Pick<LinkedMate, "appId"> & {
  readonly changes: ReadonlyArray<
    Pick<LinkedMate["changes"][number], "number" | "state" | "landedWith">
  >;
};

/**
 * Whose turn the clash of one side of the change is, by HQ's one next move: `run` where it is the Mate's
 * `merge-main`, a wait's or the other side's `wait`, `not-asked` where people hold it. HQ names one move for the
 * whole change and a Draft's comes first, so an Accepted version under a Draft waits. An older HQ sends no `next`:
 * `run`. A `null` one on an open change is a move this build does not know: `wait`.
 */
const clashTurn = (own: OpenChange, side: "draft" | "accepted"): "run" | "wait" | "not-asked" => {
  if (own.next === undefined) return "run";
  if (own.next === null) return "wait";
  if (side === "accepted" && own.standing?.draft != null) return "wait";
  // GitHub is disconnected: whoever connects it again goes first, and the clash is judged after.
  if (own.next.who === null || own.next.who === "structure-writers") return "wait";
  if (own.next.who !== "mate") return "not-asked";
  return own.next.move === "merge-main" ? "run" : "wait";
};

/**
 * Only the currently open, still conflicting Accepted version can start this notice's run, and only while HQ names
 * the merge of main as this Mate's next move (`clashTurn`): its standing a clash with main. A Merge that stopped on one (`not-merged`, reason `conflict`) says
 * only that it did, and HQ names a clash of now itself: once it has judged every repository of the
 * change clean the notice is over. Until then it waits while people hold the change, and runs under an
 * older HQ, which names no next move. It waits while HQ cannot say of that version
 * (merging or rebuilding it, waiting for GitHub to judge it, GitHub disconnected; all
 * ranked above conflict), and while HQ sends it to GitHub until HQ names the merge of main.
 * A Draft's own notice (`version` 0) starts its run while the Draft side still reads that it clashes
 * with main and the change stands at the notice's heads, in every repository it names. The branch read admits
 * work. The link can name how a change that left the branch ended.
 */
export function conflictNoticeDelivery(
  id: string,
  about: MateConflictNotice,
  branch: OpenChange | null | undefined,
  linked: ChangeOutcome | undefined,
): "run" | "wait" | MateSettledNoticeItem {
  if (branch === undefined) return "wait";
  const own = branch?.appId === about.appId && branch.number === about.number ? branch : null;
  const standing = own?.standing?.change;
  const notAsked = { id, kind: "notice", about, settled: "not-asked" } as const;
  if (own != null && about.conflict.version === 0) {
    const draft = own.standing?.draft;
    if (draft?.kind === "unknown") return "wait";
    // Every repository it was judged in: a push to any of them is a head HQ judges anew.
    const judged = Object.entries(about.conflict.heads ?? { [about.repo]: about.head });
    const stands = judged.every(
      ([repo, head]) => own.repos?.find((entry) => entry.repo === repo)?.head === head,
    );
    if (draft != null && "note" in draft && draft.note === CLASHES_WITH_MAIN && stands) {
      const turn = clashTurn(own, "draft");
      return turn === "not-asked" ? notAsked : turn;
    }
  } else if (own?.acceptedVersion?.number === about.conflict.version) {
    if (
      standing == null ||
      standing.kind === "unknown" ||
      standing.kind === "merging" ||
      standing.kind === "rebuilding" ||
      standing.kind === "blocked" ||
      (standing.kind === "merge-waits" && standing.reason === "checks")
    )
      return "wait";
    if (standing.kind === "sending")
      return own.next?.move === "merge-main" && clashTurn(own, "accepted") === "run"
        ? "run"
        : "wait";
    const turn = clashTurn(own, "accepted");
    if (standing.kind === "conflict") return turn === "not-asked" ? notAsked : turn;
    if (standing.kind === "not-merged" && standing.reason === "conflict") {
      const repos = own.repos ?? [];
      if (repos.length === 0 || repos.some((entry) => entry.mergeability !== "clean"))
        return turn === "run" ? "run" : "wait";
    }
  }
  return { id, kind: "notice", about, settled: settlementOf(about, standing, linked) };
}

/**
 * A refusal notice's run starts only while HQ still asks the Mate to repair its open change at the
 * head Core refused (`next.who` the Mate); while HQ merges or sends that head it waits, and a push,
 * a merge or a close ends it. At that head with HQ asking someone else, it was never the Mate's
 * (`not-asked`). A stopped Merge's notice (`mergeStopped`) asks nothing of `next`: its Mate hears
 * it while the change is open at that head. The branch read admits work, as a conflict notice's.
 */
export function refusalNoticeDelivery(
  id: string,
  about: MateRefusalNotice,
  branch: OpenChange | null | undefined,
  linked: ChangeOutcome | undefined,
): "run" | "wait" | MateSettledNoticeItem {
  // HQ's silence admits nothing yet; a branch without this change says it moved on.
  const own =
    branch === undefined
      ? undefined
      : branch?.appId === about.appId && branch.number === about.number
        ? branch
        : null;
  if (own === undefined) return "wait";
  const standing = own?.standing?.change;
  const head = own?.repos?.find((entry) => entry.repo === about.repo)?.head;
  if (head === about.head) {
    if (about.mergeStopped === true) {
      if (standing?.kind === "unknown" || standing?.kind === "merging") return "wait";
      if (standing?.kind !== "merged" && standing?.kind !== "dropped") return "run";
    }
    // HQ merging or sending it, or a standing it cannot name, settles nothing yet.
    if (
      standing?.kind === "unknown" ||
      standing?.kind === "merging" ||
      standing?.kind === "sending"
    )
      return "wait";
    // A move this build does not know: whether it is the Mate's is not said.
    if (own?.next === null) return "wait";
    if (own?.next?.who === "mate") return "run";
  }
  const settled = settlementOf(about, standing, linked);
  return {
    id,
    kind: "notice",
    about,
    settled: settled === "obsolete" && head === about.head ? "not-asked" : settled,
  };
}

/**
 * A check notice's run starts only while the failure it tells is still the change's own: the change
 * stands at the notice's head in its repository and, for a failed preview build, HQ's change still
 * answers that build, failed or ended `unavailable` (HQ answering none leaves the head to say). A later build, a push, a
 * merge or a close ends it; HQ silent, merging or sending it, it waits. Who acts next is not
 * asked: HQ tells an Accept's failure to the Mate while its author holds the next move.
 */
export function checkNoticeDelivery(
  id: string,
  about: MateCheckNotice,
  branch: OpenChange | null | undefined,
  linked: ChangeOutcome | undefined,
): "run" | "wait" | MateSettledNoticeItem {
  // HQ's silence admits nothing yet; a branch without this change says it moved on.
  const own =
    branch === undefined
      ? undefined
      : branch?.appId === about.appId && branch.number === about.number
        ? branch
        : null;
  if (own === undefined) return "wait";
  const standing = own?.standing?.change;
  if (own !== null) {
    // An Accepted version still sending to GitHub does not hold a Draft's failed check: the
    // Draft's repair is what lets it move.
    if (standing?.kind === "unknown" || standing?.kind === "merging") return "wait";
    const build = own.previewBuild;
    // HQ names the build its change stands on, at the head that counts (a restack keeps an
    // Accepted version's frozen head, a partial merge drops a landed repository's): that build
    // decides. Named none, the notice's head must still be the change's.
    const current =
      about.failed.includes("preview-build") && about.buildId !== undefined && build !== undefined
        ? build.id === about.buildId && (build.state === "failed" || build.state === "unavailable")
        : own.repos?.find((entry) => entry.repo === about.repo)?.head === about.head;
    if (current && standing?.kind !== "merged" && standing?.kind !== "dropped") return "run";
  }
  return { id, kind: "notice", about, settled: settlementOf(about, standing, linked) };
}

/** How a notice's change ended, by its standing on the branch, else the link; else obsolete. */
function settlementOf(
  about: Pick<MateConflictNotice, "appId" | "number">,
  standing: NonNullable<HqChange["standing"]>["change"] | undefined,
  linked: ChangeOutcome | undefined,
): MateNoticeSettlement {
  const ended =
    linked?.appId === about.appId
      ? linked.changes.find((change) => change.number === about.number)
      : undefined;
  if (standing?.kind === "merged" || ended?.state === "merged" || ended?.landedWith !== undefined)
    return "merged";
  if (standing?.kind === "dropped" || ended?.state === "closed") return "closed";
  return "obsolete";
}

/** The change a clash's, a refused merge's or a failed check's notice is about; none for any other message. */
export const changeNoticeOf = (message: MateMessage | MateMessageItem | undefined) =>
  conflictOf(message) ?? refusalOf(message) ?? checkOf(message);

/** What HQ's word on its change leaves of a message, by its kind; one about no such change runs. */
export function noticeDelivery(
  message: MateMessage | MateMessageItem,
  branch: OpenChange | null | undefined,
  linked: ChangeOutcome | undefined,
): "run" | "wait" | MateSettledNoticeItem {
  const conflict = conflictOf(message);
  if (conflict !== undefined) return conflictNoticeDelivery(message.id, conflict, branch, linked);
  const refusal = refusalOf(message);
  if (refusal !== undefined) return refusalNoticeDelivery(message.id, refusal, branch, linked);
  const check = checkOf(message);
  return check === undefined ? "run" : checkNoticeDelivery(message.id, check, branch, linked);
}

const decodeBranch = Schema.decodeUnknownOption(MateBranchChange);

/** Reads HQ with the Mate's project key. Silence is distinct from a branch with no open change. */
export const makeNoticeChangeRead = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  return (
    about: Pick<MateConflictNotice, "repo" | "branch">,
  ): Effect.Effect<HqChange | null | undefined> => {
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
