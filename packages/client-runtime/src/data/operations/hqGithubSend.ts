/**
 * One change sent to GitHub once (`POST /api/apps/:appId/changes/:number/github-sends`): HQ's own
 * operation, which pushes the commit the card showed to a branch of a GitHub repository and opens a
 * pull request from it. It is over once the application's detail (`githubSends`) shows its id done
 * or failed, and a failure is said in the send's own words. Sent again under the press's own id
 * after a lost answer, it never makes a second pull request.
 *
 * @module data/operations/hqGithubSend
 */
import { githubSendRefusalWords } from "../../zerops/hq/refusals.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "send-change-to-github": {
      readonly orgId: string;
      readonly appId: string;
      /** The operation's id, the press's own. */
      readonly id: string;
      /** The change's number in the application. */
      readonly change: number;
      /** The code repository the change touches: `app`. */
      readonly repo: string;
      /** The GitHub repository: `owner/name`. */
      readonly repository: string;
      /** The organization's app to go through; absent: the one whose installation reaches it. */
      readonly githubAppId?: number;
      readonly branch: string;
      readonly title: string;
      readonly body: string;
      /** The change's head in `repo` the card showed: the commit HQ sends. */
      readonly seen: string;
    };
  }
}

type SendIntent = IntentOf<"send-change-to-github">;

/** HQ's word of the send, by the press's id; undefined while its detail names none. */
export function githubSendOf(read: ProjectionReads, intent: Pick<SendIntent, "appId" | "id">) {
  const sends = read.fact("hqAppDetail", `${intent.appId}/githubSends`);
  return sends.kind === "known" && sends.value.kind === "githubSends"
    ? sends.value.value.find((each) => each.id === intent.id)
    : undefined;
}

/** How the send ended as HQ's detail says it; `null` while it runs or is not there yet. */
export function githubSendSettlement(send: ReturnType<typeof githubSendOf>): Settlement | null {
  if (send?.state === "done") return { kind: "succeeded" };
  if (send?.state === "failed")
    return {
      kind: "failed",
      reason: githubSendRefusalWords(send.refused ?? { code: "conflict" }),
    };
  return null;
}

export const sendChangeToGithub: OperationKind<"send-change-to-github"> = {
  kind: "send-change-to-github",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => githubSendOf(read, intent)?.state === "done",
  settledBy: (read, intent) => githubSendSettlement(githubSendOf(read, intent)),
  effectHandles: (read, intent) => (githubSendOf(read, intent) === undefined ? [] : [intent.id]),
  observedIn: (intent) => ({ family: "hqAppDetail", ownerId: intent.appId }),
};
