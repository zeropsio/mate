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
import type { OpensFolder } from "../workspace/callerFolders.ts";
import type { VcsStatusBroadcaster } from "./VcsStatusBroadcaster.ts";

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
  /** Which folders the caller may name (`callerFolders`). */
  readonly opensFolder: OpensFolder;
  /** Returns once the caller does not operate the Mate (`rpcCallerOperateLost`). */
  readonly operateLost?: Effect.Effect<void>;
}

export const registerVcsRpc = ({
  vcsStatusBroadcaster,
  gitCheckout,
  review,
  serverSettings,
  admit,
  opensFolder,
  operateLost = Effect.never,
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

  // A repository is the project's: one elsewhere in the container is its operator's to read.
  const outsideRefused = (operation: string, command: string, cwd: string) =>
    new GitCommandError({
      operation,
      command,
      cwd,
      detail: "Git is read only within the project's workspace and its worktrees.",
    });
  // The disk did not say where the folder leads: nothing is read, and it is not called outside.
  const unresolved = (operation: string, command: string, cwd: string) => (cause: unknown) =>
    new GitCommandError({
      operation,
      command,
      cwd,
      detail: "The Mate's disk did not answer where this folder leads.",
      cause,
    });
  const inOpenFolder = <A, E>(
    [operation, command, cwd]: readonly [operation: string, command: string, cwd: string],
    read: Effect.Effect<A, E>,
  ): Effect.Effect<A, E | GitCommandError> =>
    Effect.flatMap(
      Effect.mapError(opensFolder(cwd), unresolved(operation, command, cwd)),
      (opens): Effect.Effect<A, E | GitCommandError> =>
        opens ? read : Effect.fail(outsideRefused(operation, command, cwd)),
    );

  return {
    [WS_METHODS.subscribeVcsStatus]: (input) => {
      const read = ["VcsStatus.subscribe", "git status", input.cwd] as const;
      // A folder outside the project stays the caller's only while they operate the Mate.
      const folderKept = Effect.andThen(
        operateLost,
        Effect.flatMap(
          Effect.mapError(review.workspaceBound(input.cwd), unresolved(...read)),
          (inside) => (inside ? Effect.never : Effect.fail(outsideRefused(...read))),
        ),
      );
      return Stream.unwrap(
        inOpenFolder(
          read,
          Effect.sync(() =>
            Stream.merge(
              vcsStatusBroadcaster.streamStatus(input, {
                automaticRemoteRefreshInterval: automaticGitFetchInterval,
              }),
              Stream.fromEffect(folderKept),
              { haltStrategy: "left" },
            ),
          ),
        ),
      );
    },
    [WS_METHODS.vcsRefreshStatus]: (input) =>
      inOpenFolder(
        ["VcsStatus.refresh", "git status", input.cwd],
        vcsStatusBroadcaster.refreshStatus(input.cwd),
      ),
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
    [WS_METHODS.vcsListRefs]: (input) =>
      inOpenFolder(["VcsRefs.list", "git for-each-ref", input.cwd], gitCheckout.listRefs(input)),
    [WS_METHODS.reviewGetDiffPreview]: (input) =>
      admit(WS_METHODS.reviewGetDiffPreview, review.getDiffPreview(input)),
    [WS_METHODS.reviewGetDiffFileContents]: (input) =>
      admit(WS_METHODS.reviewGetDiffFileContents, review.getDiffFileContents(input)),
  } satisfies VcsRpcHandlers;
};
