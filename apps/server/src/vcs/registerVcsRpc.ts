import {
  DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL,
  GitCommandError,
  WS_METHODS,
  type WsRpcGroup,
} from "@t3tools/contracts";
import { resolveServerBackgroundActivitySettings } from "@t3tools/shared/backgroundActivitySettings";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { GitCheckout } from "../git/GitCheckout.ts";
import type { ReviewService } from "../review/ReviewService.ts";
import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { ServerSettingsService } from "../serverSettings.ts";
import type { VcsStatusBroadcaster } from "./VcsStatusBroadcaster.ts";
import type { MateReach } from "@t3tools/shared/mateReach";

type VcsRpcTag =
  | typeof WS_METHODS.subscribeVcsStatus
  | typeof WS_METHODS.vcsRefreshStatus
  | typeof WS_METHODS.vcsPull
  | typeof WS_METHODS.vcsListRefs
  | typeof WS_METHODS.reviewGetDiffPreview
  | typeof WS_METHODS.reviewGetDiffFileContents;

type VcsRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: VcsRpcTag }>;

type VcsRpcHandlers = {
  readonly [Current in VcsRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current, never>;
};

interface RegisterVcsRpcDeps {
  readonly vcsStatusBroadcaster: VcsStatusBroadcaster["Service"];
  readonly gitCheckout: GitCheckout["Service"];
  readonly review: ReviewService["Service"];
  readonly serverSettings: ServerSettingsService["Service"];
  readonly admit: RpcAdmit;
  /** The caller's doors now: a folder outside the workspace is theirs only through the work door. */
  readonly reach: Effect.Effect<MateReach>;
  /** Returns once the caller no longer reaches the door (`rpcCallerReachLost`). */
  readonly reachLost?: (door: "work") => Effect.Effect<void>;
}

export const registerVcsRpc = ({
  vcsStatusBroadcaster,
  gitCheckout,
  review,
  serverSettings,
  admit,
  reach,
  reachLost = () => Effect.never,
}: RegisterVcsRpcDeps) => {
  const automaticGitFetchInterval = serverSettings.getSettings.pipe(
    Effect.map(
      (settings) => resolveServerBackgroundActivitySettings(settings).automaticGitFetchInterval,
    ),
    Effect.catch((cause) =>
      Effect.logWarning("Failed to read automatic Git fetch interval setting", {
        detail: cause.message,
      }).pipe(Effect.as(DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL)),
    ),
  );

  const refreshGitStatus = (cwd: string) =>
    vcsStatusBroadcaster
      .refreshStatus(cwd)
      .pipe(Effect.ignoreCause({ log: true }), Effect.forkDetach, Effect.asVoid);

  return {
    // A status is the workspace's: a folder elsewhere in the container is the work door's.
    [WS_METHODS.subscribeVcsStatus]: (input) => {
      const outsideRefused = new GitCommandError({
        operation: "VcsStatus.subscribe",
        command: "git status",
        cwd: input.cwd,
        detail: "A status is read only within the workspace and its worktrees.",
      });
      const bound = review.workspaceBound(input.cwd).pipe(
        Effect.mapError(
          (cause) =>
            new GitCommandError({
              operation: "VcsStatus.subscribe",
              command: "git status",
              cwd: input.cwd,
              detail: cause.detail,
            }),
        ),
      );
      // A folder outside the roots stays the caller's only while the work door stays open to them.
      const workKept = Effect.andThen(
        reachLost("work"),
        Effect.flatMap(bound, (inside) => (inside ? Effect.never : Effect.fail(outsideRefused))),
      );
      return Stream.unwrap(
        Effect.gen(function* () {
          const caller = yield* reach;
          if (!caller.work && !(yield* bound)) return yield* Effect.fail(outsideRefused);
          const status = vcsStatusBroadcaster.streamStatus(input, {
            automaticRemoteRefreshInterval: automaticGitFetchInterval,
          });
          return caller.work
            ? Stream.merge(status, Stream.fromEffect(workKept), { haltStrategy: "left" })
            : status;
        }),
      );
    },
    [WS_METHODS.vcsRefreshStatus]: (input) => vcsStatusBroadcaster.refreshStatus(input.cwd),
    [WS_METHODS.vcsPull]: (input) =>
      admit(
        WS_METHODS.vcsPull,
        gitCheckout.pullCurrentBranch(input.cwd).pipe(
          Effect.matchCauseEffect({
            onFailure: (cause) => Effect.failCause(cause),
            onSuccess: (result) =>
              refreshGitStatus(input.cwd).pipe(Effect.ignore({ log: true }), Effect.as(result)),
          }),
        ),
      ),
    [WS_METHODS.vcsListRefs]: (input) => gitCheckout.listRefs(input),
    [WS_METHODS.reviewGetDiffPreview]: (input) =>
      admit(WS_METHODS.reviewGetDiffPreview, review.getDiffPreview(input)),
    [WS_METHODS.reviewGetDiffFileContents]: (input) =>
      admit(WS_METHODS.reviewGetDiffFileContents, review.getDiffFileContents(input)),
  } satisfies VcsRpcHandlers;
};
