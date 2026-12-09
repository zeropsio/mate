import {
  EnvironmentId,
  EventId,
  MessageId,
  ThreadId,
  TurnId,
  type OrchestrationThreadActivity,
} from "@t3tools/contracts";
import type { ComponentProps } from "react";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { ChatMessage } from "~/types";
import { watchedConversation } from "./conversation.fixtures";
import { fixtureTimeline } from "./mount";

/**
 * A run whose description of its Draft zcp refused for want of a picture: the Mate takes one and
 * describes it again, then cannot read where the work stands. While it works neither refusal is an
 * alarm; once it ended, the one nothing undid says so.
 */
const turnId = TurnId.make("cart-badge-draft");
const thread = {
  environmentId: EnvironmentId.make("design-refused-call"),
  threadId: ThreadId.make("cart-badge-draft"),
};
const ago = (seconds: number) => new Date(Date.now() - seconds * 1_000).toISOString();
const service = "apppool-7";
const branch = "cart-badge-count";

function said(id: string, role: "user" | "assistant", at: string, text: string): ChatMessage {
  return {
    id: MessageId.make(id),
    role,
    text,
    turnId,
    createdAt: at,
    updatedAt: at,
    streaming: false,
  };
}

const ask = said("draft-ask", "user", ago(140), "Put the cart badge change up for review.");
const note = said(
  "draft-note",
  "assistant",
  ago(60),
  "The Draft needs a picture first: I'm taking one of the cart and describing it again.",
);
const answer = said(
  "draft-answer",
  "assistant",
  ago(15),
  "The cart badge change is described, with a picture of the cart. I couldn't read its checks yet.",
);

function workflow(
  id: string,
  seconds: number,
  input: Readonly<Record<string, unknown>>,
  status: "failed" | "completed",
  result: object,
): OrchestrationThreadActivity {
  return {
    id: EventId.make(id),
    kind: "tool.completed",
    tone: "tool",
    summary: "Tool call",
    createdAt: ago(seconds),
    turnId,
    payload: {
      toolCallId: id,
      status,
      data: {
        toolName: "zerops_workflow",
        input,
        zerops: { toolName: "zerops_workflow", resultText: JSON.stringify(result) },
      },
    },
  };
}

const description = "The cart badge counts items as they go in, without a reload.";
const activities = [
  workflow("describe-refused", 80, { action: "describe-change", service, description }, "failed", {
    code: "PREREQUISITE_MISSING",
    error: `The Draft on ${service} needs a picture.`,
    suggestion:
      'Name the pages that show the work in shoot=[{"path":"/","caption":"what it shows"}]: zcp pictures them where the Draft\'s copy serves it and adds them to the description.',
  }),
  workflow(
    "describe-done",
    35,
    {
      action: "describe-change",
      service,
      description,
      shoot: [{ path: "/cart", caption: "The badge counting two items" }],
    },
    "completed",
    {
      service,
      branch,
      pullRequest: 4,
      pullRequestUrl: "https://hq.example.test/changes/shop/storefront/4",
    },
  ),
  workflow("status-refused", 25, { action: "status", service }, "failed", {
    code: "UPSTREAM_TIMEOUT",
    error: `status for ${service} timed out reaching HQ. HQ did not answer in time.`,
  }),
];

/** The same Draft described twice, both calls through: the worked line counts them by what they did. */
const through = [
  workflow("describe-first", 80, { action: "describe-change", service, description }, "completed", {
    service,
    branch,
    pullRequest: 4,
  }),
  activities[1]!,
];

function conversation(
  working: boolean,
  calls: ReadonlyArray<OrchestrationThreadActivity> = activities,
): {
  readonly kind: "route";
  readonly route: { readonly path: "/conversation"; readonly entry: "/conversation" };
  readonly props: ComponentProps<typeof ConversationTranscript>;
} {
  const { threadKey, entries } = fixtureTimeline(
    thread,
    working ? [ask, note] : [ask, note, answer],
    calls,
  );
  return {
    kind: "route",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      timeline: {
        ...watchedConversation.timeline,
        open: threadKey,
        timeline: {
          ...watchedConversation.timeline.timeline,
          routeThreadKey: threadKey,
          activeThreadEnvironmentId: thread.environmentId,
          timelineEntries: entries,
          watching: false,
          asker: undefined,
          isWorking: working,
          activeTurnStartedAt: working ? ask.createdAt : null,
          runningTurnId: working ? turnId : null,
          latestTurn: {
            turnId,
            state: working ? "running" : "completed",
            startedAt: ask.createdAt,
            completedAt: working ? null : answer.createdAt,
          },
        },
      },
      watcher: undefined,
    },
  };
}

export const refusedCallStates = {
  "call-refused-working": conversation(true),
  "call-refused-ended": conversation(false),
  "workflow-calls-ended": conversation(false, through),
};
