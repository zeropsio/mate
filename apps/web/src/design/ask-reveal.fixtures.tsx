import { MessageId, TurnId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { ConversationWaitingIndicator } from "~/components/chat/ConversationWaitingIndicator";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Textarea } from "~/components/ui/textarea";
import type { TimelineEntry } from "~/session-logic";
import type { ChatMessage } from "~/types";
import {
  appId,
  ask,
  change,
  draftConversation,
  opened,
  thread,
  turnId,
} from "./conversation.fixtures";
import { fixtureTimeline, type EvidenceFixture } from "./mount";

const ASKS = [
  "Why does the product page take so long on a phone?",
  "Add a size filter to the catalogue, next to the colour one.",
  "The nightly import failed again. Can you see why?",
  "Make the cart remember what was in it after a sign-in.",
  "Check the checkout on stage with the test card.",
  "Rename the 'Sale' badge to 'Reduced' everywhere.",
  "Write a test for the shipping cost on orders over 50 euros.",
];

const ANSWERS = [
  "The product page loaded every picture at full size. It now asks for the size the screen shows, and the first paint on a phone went from 3.1 s to 0.9 s.",
  "The catalogue has a size filter beside the colour one. Both read from the same list of variants, so a size that is sold out in every colour does not show.",
  "The import stopped on a row with an empty price. Rows like that are skipped and listed in the import's report now, and last night's import ran again cleanly.",
  "The cart is kept with the account once someone signs in, and what they had before signing in is added to it rather than replacing it.",
  "Stage takes the test card: the order goes through, the confirmation mail arrives and the order shows in the admin with its paid mark.",
  "The badge says 'Reduced' on the product page, in the catalogue and in the mails. The translation keys kept their names, so nothing else had to move.",
  "The shipping cost has three tests now: just under 50 euros, exactly 50 and well over it. They all pass on the current rules.",
];

const COMMANDS = [
  "pnpm test --filter shop",
  "pnpm build",
  "git status --short",
  "pnpm lint",
  "curl -s localhost:3000/health",
];

/** The tall turn's answer: what it found, what it changed and what the Draft holds. */
const LONG_ANSWER = [
  "I opened the draft for review. The inventory page now shows only products in stock.",
  "",
  "The page read every product the catalogue holds and left the stock out of the query. A product whose last item sold kept its place in the list until someone opened it and met the empty size picker.",
  "",
  "What changed:",
  "",
  "1. the inventory query asks for products with at least one item in stock",
  "2. a product that sells out while the page is open fades out at the next refresh",
  "3. the admin's own list still shows every product, sold out or not",
  "4. the count over the list counts what it shows",
  "",
  "```ts",
  "export function inStock(products: ReadonlyArray<Product>) {",
  "  return products.filter((product) => product.variants.some((variant) => variant.stock > 0));",
  "}",
  "```",
  "",
  "I checked it on the Draft's site with a product set to one item: after a test order took it, the product left the list on the next refresh and the count went from 48 to 47.",
  "",
  "The search page reads the same list, so it hides sold-out products too. If the search should still find them, with a sold-out mark, say so and I add the mark instead.",
  "",
  "Nothing else moved: the product pages, the cart and the mails read what they read before.",
].join("\n");

const START = Date.parse("2026-11-20T06:00:00.000Z");
const minuteAt = (minute: number, second = 0) =>
  new Date(START + minute * 60_000 + second * 1000).toISOString();

function said(
  id: string,
  role: "user" | "assistant",
  text: string,
  turn: TurnId,
  at: string,
): ChatMessage {
  return {
    id: MessageId.make(id),
    role,
    text,
    turnId: turn,
    createdAt: at,
    updatedAt: at,
    streaming: false,
  };
}

function command(id: string, turn: TurnId, at: string, line: string): TimelineEntry {
  return {
    id,
    kind: "work",
    createdAt: at,
    entry: {
      id,
      createdAt: at,
      turnId: turn,
      toolCallId: `call-${id}`,
      label: "Run command",
      tone: "tool",
      itemType: "command_execution",
      command: line,
      toolLifecycleStatus: "completed",
    },
  };
}

/** An ordinary turn `minute` minutes into the day: the person's ask, a few commands, the answer. */
function turnAt(index: number, minute: number) {
  const turn = TurnId.make(`reveal-turn-${String(index)}`);
  const pick = <T,>(list: ReadonlyArray<T>) => list[index % list.length]!;
  const calls = 2 + (index % 3);
  return {
    turn,
    startedAt: minuteAt(minute),
    completedAt: minuteAt(minute, 10 + calls * 20),
    messages: [
      said(`reveal-ask-${String(index)}`, "user", pick(ASKS), turn, minuteAt(minute)),
      said(
        `reveal-answer-${String(index)}`,
        "assistant",
        pick(ANSWERS),
        turn,
        minuteAt(minute, 10 + calls * 20),
      ),
    ],
    commands: Array.from({ length: calls }, (_, call) =>
      command(
        `reveal-call-${String(index)}-${String(call)}`,
        turn,
        minuteAt(minute, 5 + call * 20),
        COMMANDS[(index + call) % COMMANDS.length]!,
      ),
    ),
  };
}

/** The tall turn: the inventory ask, three commands, the Draft opened, the long answer. */
const TALL_AT = Date.parse(ask.createdAt);
const tallAt = (second: number) => new Date(TALL_AT + second * 1000).toISOString();
const tallAnswer = said("reveal-tall-answer", "assistant", LONG_ANSWER, turnId, tallAt(200));
const tallCommands = [0, 1, 2].map((call) =>
  command(`reveal-tall-call-${String(call)}`, turnId, tallAt(20 + call * 30), COMMANDS[call]!),
);

/** What the composer covers of the list's end: its one-line box and the room under it. */
const COMPOSER_ROOM = 64;
/** The band over the composer that holds the indicator (`CONVERSATION_END_BAND`). */
const END_BAND = 52;
const NOVA = {
  name: "Nova",
  tint: "sky",
  shape: "gem",
  project: "Inventory",
  projectUrl: "https://app.example.test/project/design-nova",
  connected: true,
} as const;
/** The Draft waits on its Accept: its card's key and the anchor its answer's row names it by. */
const DRAFT_WAITS = [
  {
    key: `change:${appId}/${change.repo}#${String(change.number)}`,
    anchor: `change:${change.repo}#${String(change.number)}`,
    who: { id: "design-nova", name: NOVA.name, tint: NOVA.tint, shape: NOVA.shape },
    title: change.title,
    need: "Accept",
    since: change.updatedAt,
    conversations: [thread.threadId],
  },
];

/** The composer's foot as ChatView stacks it: the indicator over the composer's box. */
const foot = (
  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pb-4">
    <div className="mx-auto w-full max-w-3xl pb-2">
      <ConversationWaitingIndicator
        mate={NOVA}
        mine
        more={DRAFT_WAITS}
        start={undefined}
        threadRef={thread}
      />
    </div>
    <div className="pointer-events-auto mx-auto w-full max-w-3xl" data-footer-composer="">
      <ComposerFrame className="w-full">
        <Textarea
          aria-label="Ask anything..."
          className="flex-1"
          placeholder="Ask Nova anything…"
          rows={1}
          size="line"
        />
        <Button disabled shape="round" size="sm">
          Send
        </Button>
      </ComposerFrame>
    </div>
  </div>
);

/**
 * A long conversation whose one waiting card, the inventory Draft, ends a tall turn: its answer
 * runs long and the card stands under it. `before` turns come ahead of it and `after` turns follow,
 * so from the conversation's end the card's row stands far up, out of what the list has drawn.
 */
export function revealConversation(
  before: number,
  after: number,
): EvidenceFixture<ComponentProps<typeof ConversationTranscript>> {
  const tallMinute = (TALL_AT - START) / 60_000;
  const turns = [
    ...Array.from({ length: before }, (_, index) =>
      turnAt(index, tallMinute - (before - index) * 12),
    ),
    ...Array.from({ length: after }, (_, index) =>
      turnAt(before + index, tallMinute + (index + 1) * 12),
    ),
  ];
  const { threadKey, entries } = fixtureTimeline(
    thread,
    [ask, tallAnswer, ...turns.flatMap((each) => each.messages)],
    [opened],
  );
  const all = [...entries, ...tallCommands, ...turns.flatMap((each) => each.commands)].toSorted(
    (left, right) => left.createdAt.localeCompare(right.createdAt),
  );
  const last = turns.at(-1);
  const base = draftConversation([opened], true);
  return {
    ...base,
    props: {
      overlay: foot,
      timeline: {
        ...base.props.timeline,
        open: threadKey,
        timeline: {
          ...base.props.timeline.timeline,
          routeThreadKey: threadKey,
          timelineEntries: all,
          contentInsetEndAdjustment: COMPOSER_ROOM + END_BAND,
          // Read up from the end: nothing lands, so the end is not followed.
          liveFollowEnabled: false,
          latestTurn:
            last === undefined || after === 0
              ? {
                  turnId,
                  state: "completed",
                  startedAt: ask.createdAt,
                  completedAt: tallAnswer.createdAt,
                }
              : {
                  turnId: last.turn,
                  state: "completed",
                  startedAt: last.startedAt,
                  completedAt: last.completedAt,
                },
        },
      },
    },
  };
}
