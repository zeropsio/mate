/**
 * What the project's designs ask of HQ under the Mate's own key: which of the Mate's Drafts are
 * open and still being worked on, a change opened for a design or a Draft a design joins, and a
 * Draft handed over again after a person put a newer design in it. HQ owns every one of these
 * facts: each is asked when it is needed, none is kept.
 */
import { MateBranchChange, type HqChange } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { requestWithMateKey, type ZeropsMateKeyReader } from "../ZeropsMateKey.ts";
import type { ZeropsMateState } from "../ZeropsMateState.ts";

/** How long one ask waits on HQ. */
const ASK_WAIT = "15 seconds";

/** One of this Mate's open Drafts of code. */
export interface DesignDraft {
  readonly number: number;
  readonly title: string;
  readonly branch: string;
  /** Its head in the project's setup repository; null while it holds nothing there. */
  readonly head: string | null;
  /** When it last moved: a Draft sent back to its Mate says so here alone. */
  readonly updatedAt: string | undefined;
}

/** A design's own change on its way into main: this Mate's, open, in the setup repository alone. */
export interface DesignLanding {
  readonly number: number;
  readonly branch: string;
}

export interface DesignChanges {
  readonly drafts: ReadonlyArray<DesignDraft>;
  readonly landings: ReadonlyArray<DesignLanding>;
}

export type DesignOpened =
  | {
      readonly _tag: "opened";
      readonly number: number;
      readonly branch: string;
      /** Joined to the Mate's Draft: it lands with that. Else a change of the design's own. */
      readonly joined: boolean;
    }
  | { readonly _tag: "refused"; readonly reason: string }
  | { readonly _tag: "silent" };

const decodeBranch = Schema.decodeUnknownOption(MateBranchChange);
/** The words a Draft was handed over with, kept by HQ once its code moved on. */
const decodeWords = Schema.decodeUnknownOption(
  Schema.Struct({
    change: Schema.Struct({
      body: Schema.String,
      revision: Schema.optionalKey(
        Schema.Struct({
          heads: Schema.Record(Schema.String, Schema.String),
          heldBody: Schema.optionalKey(Schema.String),
        }),
      ),
    }),
  }),
);
const decodeRefusal = Schema.decodeUnknownOption(
  Schema.Struct({ reason: Schema.optionalKey(Schema.String), code: Schema.String }),
);

export const makeDesignHq = Effect.fn("designHq.make")(function* (options: {
  readonly hqOrigin: string;
  readonly mateKey: ZeropsMateKeyReader;
  readonly mateState: ZeropsMateState["Service"];
}) {
  const http = yield* HttpClient.HttpClient;
  const { hqOrigin, mateKey } = options;

  /** One call on the Mate's door: its status and body, null while HQ does not answer. */
  const ask = (request: HttpClientRequest.HttpClientRequest) =>
    requestWithMateKey(mateKey, (key) =>
      http.execute(
        HttpClientRequest.setHeaders(request, {
          authorization: `Project ${key}`,
          accept: "application/json",
        }),
      ),
    ).pipe(
      Effect.flatMap(({ response }) =>
        response === undefined
          ? Effect.succeedNone
          : Effect.map(response.json, (body) => Option.some({ status: response.status, body })),
      ),
      Effect.timeout(ASK_WAIT),
      Effect.option,
      Effect.map(Option.flatten),
    );

  const readBranch = (branch: string) =>
    ask(
      HttpClientRequest.get(
        `${hqOrigin}/api/mate/changes?${new URLSearchParams({ repo: RECIPE_REPO, branch }).toString()}`,
      ),
    );
  /** The Mate's open change on a branch; undefined while HQ is silent, null for none. */
  const changeOn = (branch: string) =>
    Effect.map(readBranch(branch), (answer): HqChange | null | undefined =>
      Option.isNone(answer) || answer.value.status !== 200
        ? undefined
        : Option.getOrUndefined(decodeBranch(answer.value.body))?.change,
    );

  return {
    /** The Mate's open Drafts of code, and the designs on their way into main; null: HQ is silent. */
    changes: Effect.map(options.mateState.current, (state): DesignChanges | null => {
      if (state === null) return null;
      const drafts: Array<DesignDraft> = [];
      const landings: Array<DesignLanding> = [];
      for (const { state: standing, number, title, branch, repos, updatedAt } of state.changes) {
        if (standing !== "open" || branch === undefined) continue;
        if (repos.every(({ repo }) => repo === RECIPE_REPO)) landings.push({ number, branch });
        else
          drafts.push({
            number,
            title,
            branch,
            head: repos.find(({ repo }) => repo === RECIPE_REPO)?.head ?? null,
            updatedAt,
          });
      }
      return { drafts, landings };
    }),

    /**
     * Whose move a Draft is: its Mate's, still working on it; being checked, which nothing may
     * disturb; or handed over, for a person to review or already accepted. Null while HQ is silent,
     * which a save never takes for leave.
     */
    standing: (draft: DesignDraft) =>
      Effect.map(changeOn(draft.branch), (change): "working" | "checking" | "handed" | null => {
        if (change === undefined) return null;
        const checked = change?.previewBuild?.state;
        if (checked === "queued" || checked === "building" || change?.merge?.state === "claimed")
          return "checking";
        return change?.number === draft.number && change.revision?.state === "working"
          ? "working"
          : "handed";
      }),

    /** Opens a change for `branch` in the setup repository, or joins it to the Draft on that branch. */
    open: (input: { readonly branch: string; readonly title: string }) =>
      Effect.map(
        ask(
          HttpClientRequest.post(`${hqOrigin}/api/mate/changes`).pipe(
            HttpClientRequest.bodyJsonUnsafe({ repo: RECIPE_REPO, ...input }),
          ),
        ),
        (answer): DesignOpened => {
          if (Option.isNone(answer) || answer.value.status >= 500) return { _tag: "silent" };
          if (answer.value.status !== 200)
            return {
              _tag: "refused",
              reason: Option.match(decodeRefusal(answer.value.body), {
                onNone: () => `status ${String(answer.value.status)}`,
                onSome: (refusal) => refusal.reason ?? refusal.code,
              }),
            };
          const change = Option.getOrUndefined(decodeBranch(answer.value.body))?.change;
          if (change == null) return { _tag: "refused", reason: "nothing_to_deliver" };
          return {
            _tag: "opened",
            number: change.number,
            branch: change.branch ?? input.branch,
            joined: change.repos.some(({ repo }) => repo !== RECIPE_REPO),
          };
        },
      ),

    /** Closes a change of this Mate's own that nothing was put in. */
    close: (number: number) =>
      Effect.asVoid(
        ask(HttpClientRequest.post(`${hqOrigin}/api/mate/changes/${String(number)}/close`)),
      ),

    /**
     * Hands a Draft over again with the words it was handed over with, at its heads as they stand
     * now: a person put a newer design in it and reviews it as they would the Mate's own handover.
     * False where HQ took it not: the Draft then stays its Mate's to hand over.
     */
    handOverAgain: (draft: DesignDraft) =>
      Effect.gen(function* () {
        const read = yield* readBranch(draft.branch);
        const change = Option.isNone(read)
          ? undefined
          : Option.getOrUndefined(decodeWords(read.value.body))?.change;
        const body = change?.revision?.heldBody ?? change?.body ?? "";
        if (change?.revision === undefined || body.trim() === "") return false;
        const answer = yield* ask(
          HttpClientRequest.patch(`${hqOrigin}/api/mate/changes/${String(draft.number)}`).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              body,
              expectedHeads: change.revision.heads,
              handover: true,
            }),
          ),
        );
        return Option.isSome(answer) && answer.value.status === 200;
      }),
  };
});

export type DesignHq = Effect.Success<ReturnType<typeof makeDesignHq>>;
