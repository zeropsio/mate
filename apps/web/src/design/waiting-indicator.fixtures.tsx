import type {
  ProcessMate,
  ProcessPiece,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { CardSide, WaitSource } from "@t3tools/client-runtime/zerops/work/waitingCards";
import type { WorkCardInput } from "@t3tools/client-runtime/zerops/work/workCard";
import type { ReactElement } from "react";

import { UpNextRow, WorkCard } from "~/components/zerops/process/WorkCard";
import { VaultAsk } from "~/components/zerops/vault/VaultAsk";
import type {
  VaultAsk as VaultAskModel,
  VaultAskState,
  VaultAskView,
} from "~/components/zerops/vault/vaultRequest.logic";
import { MessageBubble } from "~/components/ui/message-bubble";

import {
  at,
  crew,
  dana,
  eddaMate,
  lark,
  pax,
  processBlockStates,
  readerAt,
  theo,
} from "./process-block.fixtures";

/** One moment of a conversation's end: its rows, what waits, where each waiting card stands. */
export interface WaitingIndicatorFixture {
  readonly rows: ReadonlyArray<{ readonly key: string; readonly element: ReactElement }>;
  /** What waits, in the conversation's order: as its cards stand, top to bottom. */
  readonly waits: ReadonlyArray<WaitSource<ProcessMate>>;
  readonly sides: Readonly<Record<string, CardSide>>;
  /** The waits whose cards the read turns hold, top to bottom; every wait where unsaid. */
  readonly drawn?: ReadonlyArray<string>;
  /** The list opened. */
  readonly open?: boolean;
  /** The conversation column's width, where it is narrower than the window's. */
  readonly narrow?: boolean;
}

const nell = crew.lead;
const reader = readerAt("16:40");
const crewReader = readerAt("14:40");
const work = { process: "work", mate: lark, owner: dana } as const;
const crewWork = { ...work, crew } as const;
const nothing = () => {};

const card = (key: string, input: WorkCardInput, read = reader) => ({
  key,
  element: <WorkCard card={input} named onOpen={nothing} onPress={nothing} reader={read} />,
});
const upNext = (title: string) => ({
  key: title,
  element: <UpNextRow onOpen={nothing} title={title} />,
});
const said = (key: string, words: string) => ({
  key,
  element: (
    <div className="flex justify-end">
      <MessageBubble>{words}</MessageBubble>
    </div>
  ),
});

const WRAP = "Offer gift wrapping at checkout";
const crewCard = (key: string, process: WorkProcess) =>
  card(key, { place: "chapter", title: WRAP, process }, crewReader);
/** A process block step's work, drawn here as its chapter's card. */
const stepWork = (step: keyof typeof processBlockStates): WorkProcess => {
  const { process } = processBlockStates[step];
  if (process.process !== "work") throw new Error(`${step} draws no work`);
  return process;
};

const fee = "Does the $4 fee apply per plant or per order?";
const pieces = {
  wrap: { id: "wrap", title: "Wrap option in the cart", builder: theo },
  slip: { id: "slip", title: "Wrapped mark on the packing slip", builder: eddaMate },
  fee: { id: "fee", title: "$4 fee in the order total", builder: pax },
  tests: { id: "tests", title: "Checkout tests for wrapping", builder: theo },
} as const;
const feeAsks: ProcessPiece = {
  ...pieces.fee,
  state: "asks",
  since: at("14:28"),
  questions: [{ id: "fee-scope", text: fee, choices: ["Per plant", "Per order"] }],
};
const building = (wrap: ProcessPiece, slip: ProcessPiece, total: ProcessPiece): WorkProcess => ({
  ...crewWork,
  at: "building",
  plan: { at: at("14:04") },
  tookMs: 0,
  pieces: [wrap, slip, total, { ...pieces.tests, state: "queued" }],
});

const wait = (
  key: string,
  who: ProcessMate,
  title: string,
  need: string,
  since: string,
): WaitSource<ProcessMate> => ({
  key,
  who,
  title,
  need,
  since: at(since),
  conversations: ["lark-main"],
});

const footer = "Tidy the footer links";
const TIPS = wait("tips", lark, "Show care tips on each plant", "Merge", "13:20");
const SORT = wait("sort", lark, "Sort the plant list by price", "Accept", "15:00");
const PAX = wait("fee", pax, WRAP, "Answer", "14:28");
/** The day's end: the crew's card asks on screen, #13 and #9 further up, two tasks up next. */
const dayEnd = [
  crewCard(
    "wrap",
    building({ ...pieces.wrap, state: "running" }, { ...pieces.slip, state: "running" }, feeAsks),
  ),
  upNext("Remember the last address at checkout"),
  upNext("Show the pot size in the cart"),
];
/** The pick in the whole window: #9 above the view, the crew's card on it, #13 asked below. */
const whole = {
  rows: [...dayEnd, said("sort", "Let shoppers sort the plant list by price.")],
  waits: [TIPS, PAX, { ...SORT, since: at("16:45") }],
  sides: { tips: "above", fee: "here", sort: "below" },
} as const;

/** A value Lark asked for, its card in the conversation where it asked: answered there. */
const SECRET: VaultAskModel = {
  key: "ADMIN_PASSWORD_SECRET",
  label: null,
  scope: { kind: "shared" },
  sensitive: true,
  reason: "The admin sign-in needs it before the app starts.",
  askedAt: at("16:41"),
};
/** Asked and not given: it goes to the project's Shared vault, which holds no such key. */
const SECRET_STATE: VaultAskState = {
  kind: "open",
  ref: { kind: "shared" },
  scope: {
    ref: { kind: "shared" },
    id: "shared",
    hostname: null,
    kind: "shared",
    serviceType: null,
    editable: true,
    values: [],
    reads: [],
    startedAt: null,
    running: false,
    deploying: false,
  },
  held: null,
};
const SECRET_VIEW: VaultAskView = {
  state: { kind: "waiting" },
  where: { scope: "mate", detail: "every app" },
  title: "Add ADMIN_PASSWORD_SECRET to the Shared vault",
  why: SECRET.reason,
  body: { kind: "field", ready: true },
  main: { label: "Save to vault", does: "save" },
  warning: null,
  note: "Goes to the vault, not the chat",
  elsewhere: false,
  made: null,
};
const secretCard = {
  key: "secret",
  element: (
    <VaultAsk
      ask={SECRET}
      askId="secret"
      mateName="Lark"
      onNotNow={nothing}
      onSave={async () => true}
      onUseGiven={nothing}
      vault={SECRET_STATE}
      view={SECRET_VIEW}
    />
  ),
};
/** The asks the conversation holds open: the value on screen, a Board proposal further up. */
const asks = {
  rows: [said("admin", "Add an admin sign-in to the shop."), secretCard],
  waits: [
    wait("proposal", lark, "Gift cards at checkout", "Put on board", "16:20"),
    TIPS,
    wait("secret", lark, "ADMIN_PASSWORD_SECRET", "Add", "16:41"),
  ],
  sides: { secret: "here" },
} as const;

export const waitingIndicatorStates = {
  "p3-draft": {
    rows: [
      card("footer", {
        place: "chat",
        title: footer,
        draft: 11,
        process: { ...work, at: "draft", tookMs: 380_000, draft: 11 },
      }),
    ],
    waits: [wait("footer", lark, footer, "Accept", "09:49")],
    sides: { footer: "here" },
  },
  "p8-left": {
    rows: [
      card("date", {
        place: "chat",
        title: "Show the delivery date in the cart",
        process: { ...work, at: "left", tookMs: 192_000 },
      }),
    ],
    waits: [wait("date", lark, "Show the delivery date in the cart", "Open a Draft", "10:18")],
    sides: { date: "here" },
  },
  "p23-plan": {
    rows: [crewCard("wrap", stepWork("p23-plan"))],
    waits: [wait("plan", nell, WRAP, "Accept", "14:03")],
    sides: { plan: "here" },
  },
  "p36-asks": {
    rows: [crewCard("wrap", stepWork("p36-asks"))],
    waits: [wait("fee", pax, WRAP, "Answer", "14:31")],
    sides: { fee: "here" },
  },
  "p38-three": {
    rows: [
      crewCard(
        "wrap",
        building(
          {
            ...pieces.wrap,
            state: "failed",
            since: at("14:38"),
            word: "Check failed",
            reason: "The cart shows the fee twice with two wrapped plants.",
          },
          { ...pieces.slip, state: "review", since: at("14:39") },
          feeAsks,
        ),
      ),
    ],
    waits: [
      wait("wrap", theo, WRAP, "Fix", "14:38"),
      wait("slip", eddaMate, WRAP, "Accept", "14:39"),
      PAX,
    ],
    sides: { wrap: "here", slip: "here", fee: "here" },
  },
  "p39-next": {
    rows: [crewCard("wrap", stepWork("p39-failed-check"))],
    waits: [
      wait("wrap", theo, WRAP, "Fix", "14:36"),
      wait("slip", eddaMate, WRAP, "Accept", "14:37"),
    ],
    sides: { wrap: "here", slip: "here" },
  },
  "p74-day-end": {
    rows: dayEnd,
    waits: [TIPS, SORT, PAX],
    sides: { fee: "here" },
  },
  "p75-list": {
    rows: dayEnd,
    waits: [TIPS, SORT, PAX],
    sides: { fee: "here" },
    open: true,
  },
  "p79-two-up": {
    rows: [
      crewCard(
        "wrap",
        building(
          { ...pieces.wrap, state: "running" },
          { ...pieces.slip, state: "running" },
          { ...pieces.fee, state: "running" },
        ),
      ),
      said("button", "Make them use the new one."),
    ],
    waits: [TIPS, SORT],
    sides: {},
  },
  "p110-nothing": {
    rows: [
      crewCard(
        "wrap",
        building(
          { ...pieces.wrap, state: "running" },
          { ...pieces.slip, state: "running" },
          { ...pieces.fee, state: "running" },
        ),
      ),
    ],
    waits: [],
    sides: {},
  },
  "p110-one": {
    rows: [crewCard("wrap", stepWork("p36-asks"))],
    waits: [wait("fee", pax, WRAP, "Answer", "14:31")],
    sides: { fee: "here" },
  },
  "p74-asks": asks,
  "p75-asks-list": { ...asks, open: true },
  "p98-failed": {
    rows: [upNext("Remember the last address at checkout")],
    waits: [
      {
        ...wait("release:v0.4.2", lark, "Release v0.4.2", "Release again", "16:38"),
        cardless: true,
      },
    ],
    sides: {},
  },
  "unread-turns": {
    rows: [crewCard("wrap", stepWork("p36-asks"))],
    waits: [
      {
        ...wait("hours", lark, "Show opening hours in the footer", "Accept", "11:05"),
        conversations: [],
      },
      {
        ...wait("pots", lark, "Show the pot size in the cart", "Merge", "12:40"),
        conversations: [],
      },
      {
        ...wait("address", lark, "Remember the last address", "Accept", "13:15"),
        conversations: [],
      },
      PAX,
    ],
    sides: { fee: "here" },
    drawn: ["fee"],
    open: true,
  },
  "p118-whole": whole,
  "p117-list": { ...whole, open: true },
  "p119-narrow": { ...whole, open: true, narrow: true },
  "list-long-title": {
    ...whole,
    waits: [
      TIPS,
      wait(
        "toggle",
        lark,
        "Give the pricing page a yearly toggle with a saved choice",
        "Accept",
        "16:20",
      ),
      wait(
        "invoices",
        lark,
        "Send each customer a monthly invoice as a PDF, numbered per year, with the tax line split by country",
        "Merge",
        "16:30",
      ),
      PAX,
    ],
    sides: { ...whole.sides, toggle: "above", invoices: "above" },
    open: true,
  },
} satisfies Record<string, WaitingIndicatorFixture>;
