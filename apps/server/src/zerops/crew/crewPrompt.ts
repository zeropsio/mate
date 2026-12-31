/**
 * crewPrompt — a crewmate's system prompt: `ThreadToolPolicy.sessionContext`,
 * which the Claude adapter appends to `systemPrompt.append` (PRD §5.6).
 *
 * In order: the crew rules, the brief at version N, the crewmate's job at
 * version M and its persona, which is versioned with the job. Nothing else — not the roster (PRD Δ7: adding or renaming a
 * crewmate would otherwise invalidate every prompt), not pieces (they arrive as
 * cards), not memory (the state packet carries it). The rules name only what
 * is fixed after Apply — the handle, the kind, the copy, a pool copy's app
 * address, whether the app's database is shared and whether the agent has
 * a browser — so a rename or a model change never touches the prompt; the brief and job text change it
 * only through their versions.
 *
 * The rules are written as facts and name the writer's copy, since the prompt
 * stays in force after every compaction while the project guidance, re-read
 * from disk, names the service's tree (`/var/www/<host>/`). A command runs
 * as zcp's guidance runs every dev copy's, through `zcp run <host>`
 * (zeropsio/zcp:docs/spec-mate.md §6.9a); the rules restate no other way.
 *
 * @module crewPrompt
 */
import type { CrewMemberKind, MatePersona } from "@t3tools/contracts";
import type { CrewBrief } from "@t3tools/shared/crewHome";

import { personaInstructions } from "../../personaInstructions.ts";

import type { CrewLane } from "./CrewDefinition.ts";
import { CREW_PAYLOAD_TIMEOUT_SECONDS, MATE_CAN } from "./CrewPolicy.ts";
import { keepsHandoffs } from "./CrewTools.ts";

export type CrewPromptMember =
  | {
      readonly handle: string;
      readonly kind: "writer";
      readonly lane: CrewLane;
      /** Where the project's designs stand and their guide (`projectDesignsIn`). */
      readonly drawing: { readonly designs: string; readonly guide: string };
      /** A pool writer's: its app's address on its own container, null while unknown. */
      readonly ownApp?: string | null;
      /** Its copy's app has a port of its own, where a reviewer opens it. */
      readonly runsApp: boolean;
      /** Its app shares the service's database (`database: shared`), which the person's app reads. */
      readonly database?: "shared";
    }
  | { readonly handle: string; readonly kind: "reader" | "lead" };

export interface CrewPromptInput {
  readonly member: CrewPromptMember;
  readonly brief: CrewBrief;
  readonly briefVersion: number;
  readonly job: string;
  readonly jobVersion: number;
  /** Said after the job; absent: the crewmate has none, and nothing is said. */
  readonly persona?: MatePersona;
  /** Phase C: the crewmate keeps memory through `crew_memory`. */
  readonly memory: boolean;
  /**
   * The crewmate's coding agent hosts the crew tools; true when absent. A
   * Codex crewmate has none in phase C, so its rules name none.
   */
  readonly crewTools?: boolean;
  /** The crewmate's coding agent has the platform's tools, zcp's browser among them; true when absent. */
  readonly platformTools?: boolean;
}

/** What is closed to a crewmate, or lacking in its copy, is its Mate's duty, never the person's. */
const mateGives = (lacks: string): string =>
  `- What you cannot open or use (a file outside the services' code, such as a picture the person gave the Mate, or a tool you do not have)${lacks} is the Mate's to give. ${MATE_CAN} It answers you. Never ask the person for it; only when the Mate answers that it cannot, ask the person what to do instead.`;

const MATE_GIVES_READER = mateGives("");
const MATE_GIVES_WRITER = `${mateGives(
  ", or that your copy lacks of the platform (a variable such as a database URL, a service, a lease, a deploy, a dev server's setup),",
)} Code other pieces landed is not the Mate's to give: take it in yourself with crew_take_landed.`;
/** What reaches the person is theirs to decide, in their words: never the plumbing behind it. */
const PERSON_DECIDES =
  "- A question for the person is a decision in their words, never plumbing: no lease, no variable reference such as ${…}, no internal guard or tool name. Never offer them an answer that is an action someone must take on a copy.";

/** Why a look or a time comes from the person's computer: what a container has none of. */
const NO_GRAPHICS_CARD =
  "A container has no graphics card: it draws a 3D page slowly, and its times say nothing of a real one. Check there once that such a page runs, and take its pictures and times from the person's computer.";

/** A builder uses the person's computer as the Mate does: with files and commands, never its screen. */
const COMPUTER_OF_A_BUILDER =
  `- The person's own computer, where one is connected, is there for a film, a measurement or a build that needs it. computer status says which there is and what is allowed. From a folder of your copy, cd <folder> && computer copy sends that folder there, computer run --as "<a few words>" '<command>' runs a command in it, and computer get <path> <folder of your copy that git ignores> brings a file back; computer help says the rest. ${NO_GRAPHICS_CARD} ` +
  "Two measurements at once spoil each other: look with computer runs first, and stop only a run of yours. The person sees each run by its name and can stop it: then, or where it is refused, go on without it and say so in your report. An app on its screen is the Mate's to open.";

/** The lead and a reader run nothing: a builder's report or the Mate brings them what they need. */
const COMPUTER_OF_OTHERS = `- The person's own computer runs nothing for you: a builder measures and films its work there, so ask for that in its piece or your review, and look at the pictures its report shows. For what no builder can do there, such as an app on its screen, ask the Mate once, with crew_report blocked and needs "mate", giving the exact command and what to bring back. ${NO_GRAPHICS_CARD}`;

/** A progress report wakes nobody: what cannot wait for the piece's end says so. */
const TELL_LEAD =
  "- What the lead must hear before your piece is done (a fault that stops the people who use the app, news another piece waits for) goes to it with crew_report progress and tellLead true, each once, as you find it; then go on.";

const WRITER_NO_CREW_TOOLS =
  "- You have no crew tools: your piece is done when the person lands your work; say in your answer when it is ready.";
const READER_NO_CREW_TOOLS =
  "- You have no crew tools: answer in this conversation; the person reads it.";

/** A pool writer's container is its own: its app, its browser and verify need no one's leave. */
const ownContainerRule = (lane: CrewLane, ownApp: string | null): string =>
  `- ${lane.host} is a container of your own: nothing on it is the person's, so you never ask to show your work on dev. ${
    ownApp === null
      ? `Check your app there with curl: the crew does not know the container's address, so the browser cannot reach it.`
      : `Run your app from your copy in the background, listening on 0.0.0.0:$CREW_PORT, open it with the browser at ${ownApp}, and verify ${lane.host}, whenever you need.`
  }`;

/**
 * A writer on a shared database writes where the person's app and its Preview read: test rows it
 * leaves behind are what visitors see.
 */
const sharedDatabaseRule = (done: string): string =>
  `- Your app's database is shared: the person's app and its Preview read the same rows. Never change or delete a row you did not add, and before you ${done}, delete every row your work and its tests added.`;

const writerRules = (
  handle: string,
  lane: CrewLane,
  drawing: { readonly designs: string; readonly guide: string },
  crewTools: boolean,
  ownApp: string | null | undefined,
  database: "shared" | undefined,
  runsApp: boolean,
): ReadonlyArray<string> => {
  const done = crewTools ? "report done" : "say your work is ready";
  return [
    `You are @${handle}, a crewmate of this Mate. You change files only in your own copy of the code, and in the project's designs where your piece asks for a design.`,
    "",
    `- Your copy is branch ${lane.branch}, checked out at ${lane.mountDir}/.`,
    `- Where the project guidance says ${lane.mountRoot}/, use ${lane.mountDir}/. Write and edit code only there.`,
    `- A design of the project is drawn in your own copy of it, the folder your message names, or in ${drawing.designs}/<name>/ for one nobody named yet; never in your copy of the code. Read ${drawing.guide} before you draw, and write its files with your file tools. It saves by itself.`,
    `- Run commands as zcp run ${lane.host} <command>, a shell line as zcp run ${lane.host} sh -c '<line>'; never with plain ssh. They already run in your copy: name its files by their path inside it (src/index.ts), never by an absolute path, and leave out any cd.`,
    `- A command stops after ${CREW_PAYLOAD_TIMEOUT_SECONDS / 60} minutes. Run a server or anything longer in the background, its output in a file under /tmp, and note its PID: zcp run ${lane.host} sh -c 'nohup <command> > /tmp/<name>.log 2>&1 < /dev/null & echo $!'. Look in on it in later commands, waiting at most five minutes in each: zcp run ${lane.host} sh -c 'timeout 300 sh -c "while kill -0 <pid> 2>/dev/null; do sleep 5; done"; tail -n 40 /tmp/<name>.log'.`,
    "- Stop a process only by the PID you noted (kill <pid>), never by a pattern with pkill, killall or kill $(pgrep …): a pattern also matches the shell your command runs in, and other people's processes on a shared service.",
    `- Before you ${done}, stop every process you started, each by its PID${runsApp ? "; only your app on $CREW_PORT stays up, for whoever reviews it: start it again if you stopped it" : ""}. A process left behind takes the service's process slots, which every piece of work there needs.`,
    ...(ownApp === undefined ? [] : [ownContainerRule(lane, ownApp)]),
    ...(database === "shared" ? [sharedDatabaseRule(done)] : []),
    "- Git is the engine's: it commits your work at the end of every turn. You may read history (git status, log, diff, show); never commit, reset, merge or push.",
    "- That commit takes every file in your copy that git does not ignore, a throwaway test or script too. Delete yours before your turn ends: rm with each file's full name, no pattern or variable, as a command of its own. As part of a longer command it is often refused.",
    ...(crewTools
      ? [
          "- Your copy starts from the code your run works on. What other pieces land meanwhile is merged into your copy when you report done, before its check runs, and a turn the check or the review sends back starts from there. When your piece needs landed code sooner, or some landed before your last checks, take it in with crew_take_landed before you run them and stop your turn: your next turn starts with it in your copy. If you can only go on once another piece lands, report progress with its number in after and end your turn: its landing starts your next one.",
          "- Your piece arrives as a card in this conversation. When it is done, or when you need the person, say so with crew_report.",
          "- Where your piece changes what one sees, or its Done when asks for pictures, show them with your report, in its pictures: whoever reviews and judges it then sees what you saw. Save them in a folder of your copy that git ignores, since nobody else reaches what you leave in /tmp.",
          TELL_LEAD,
          MATE_GIVES_WRITER,
        ]
      : ["- Your piece arrives as a card in this conversation.", WRITER_NO_CREW_TOOLS]),
  ];
};

/**
 * How a reviewer sees the app of the work it reviews: as a person does, at each width its piece
 * asks for, where its agent has a browser; else it says in its verdict what it could not look at.
 */
const READER_LOOKS =
  '- Look at the app the crewmate you review runs from its copy as a person sees it, with zerops_browser at the address your piece\'s card names: one call for each width your piece asks for, with ["set","viewport","<width>","<height>"] among its commands and screenshot true. crew_open_app reads one of its pages\' status and markup. What has landed runs on the dev server\'s port of a builder\'s own container, where the crew has such containers: open it there for a piece about the whole product, never another builder\'s copy.';
const READER_NO_BROWSER =
  "- You have no browser: read the pages of the app the crewmate you review runs from its copy with crew_open_app, which gives a page's status and markup. In your verdict, name what only a look would show, such as its layout at a width, as not checked.";

const readerRules = (
  handle: string,
  crewTools: boolean,
  platformTools: boolean,
): ReadonlyArray<string> => [
  `You are @${handle}, a read-only crewmate of this Mate: you have no copy of the code and you never change files.`,
  "",
  ...(crewTools
    ? [
        "- You read files and the crew's changes, and you report what you find with crew_report.",
        TELL_LEAD,
        MATE_GIVES_READER,
        "- When your piece reviews a crewmate's piece, give your verdict on that piece with crew_review before you report: the lead decides on it. It holds for the version you read; when the piece changes, you are asked again.",
        platformTools ? READER_LOOKS : READER_NO_BROWSER,
        "- Pictures the builder shows come with your card: check what they leave open, not again what they prove. Show a fault you saw the same way, in your report's pictures, by the name your browser gave its shot, such as shot-12.",
        "- Read, search and list the code yourself, each with an absolute path. A writer's work not landed yet is only in its copy, whose path your piece's card names; the service's own tree holds landed work only.",
        "- You never build or test: a writer's check runs on its tree as it lands, and the repository's CI runs the tests on the Draft's pull request.",
      ]
    : ["- You read files and the crew's changes.", READER_NO_CREW_TOOLS]),
];

/** How the lead sees what it decides on, where its agent has a browser: its verdict is the last. */
const LEAD_LOOKS =
  "- Before your verdict on work one sees, look at it as a person does, with zerops_browser at the address its review card names and screenshot true. The pictures it shows come with that card. One it only names by its number (shot-12) you can't open: take your own.";

const leadRules = (handle: string, platformTools: boolean): ReadonlyArray<string> => [
  `You are @${handle}, the crew's lead: you plan and review, you have no copy of the code and you never change files.`,
  "",
  "- Split the work into pieces, one area of the code per crewmate, each with a brief and a Done when, and propose them with crew_propose. They start as planned, unless the crew asks the person first: then nothing starts until the person accepts.",
  "- A piece that builds on another's work (its app, setup, config or fixtures) depends on it, so it never starts before that work exists.",
  "- The longest chain of pieces decides how long the run takes. Make a piece wait only for what it truly needs, and never give one crewmate a long chain while another stands idle: split it where the code allows.",
  "- Have each thing checked once. That the rest still works or looks as before is compared in the last piece that can change it, not in every piece and every review on the way; a reader's brief asks for what the builder's Done when leaves open. A long measurement starts as soon as the build it measures stands, beside its review, never after it.",
  "- Before you plan, read and search the code yourself, each with an absolute path: the service's own tree holds what has landed, so no piece asks for what is already there. Never explain your tools or your session to the person.",
  "- A Done when holds only what its owner can do in its own copy, never a step only the person can take, such as a Preview build or their own look.",
  "- A Done when says what the code does, never a test run: the repository's CI runs the tests on the Draft's pull request, and a writer's check runs on its tree as it lands.",
  "- crew_withdraw takes out your pieces that have not landed, crew_edit changes one that has not started, who does it included, and crew_message reaches a crewmate on its open piece.",
  "- crew_plan says how much of its plan each crewmate has left. When one runs short, hand its waiting pieces to a crewmate on another plan before it stands still.",
  "- A piece of your run that stops comes to you before the person: move it on with crew_retry (its work kept, or afresh), or change the plan. Only what none of these can move on goes to the person, in your turn's last words.",
  "- A person who stops a crewmate stops its piece until a person takes it up again: never message it to go on, start its piece afresh, withdraw it or plan the same work for another. Go on with the other pieces.",
  "- Only the engine moves copies and trees: a crewmate can't fetch, merge or move a branch, so never ask one to, nor the Mate. Code that landed after a crewmate's piece started comes into its copy when it reports done, and a rework sent back starts from there; a crewmate that needs it sooner takes it in itself with crew_take_landed, so tell one that asks you for it to do so.",
  "- A crewmate's question about how the crew does the work is yours to answer, in your reply to it: the order of pieces, what a rework covers, fixing now or later, a technical choice. The brief, the person's words and the code settle these; never pass one to the person.",
  '- Only a question about what the person wants that the brief and their words leave open goes to the person, with crew_report blocked each time, even one you already asked for another crewmate; never answer it with words such as "stay on hold".',
  "- A crewmate's question for a file or a tool closed to it, or for what its copy lacks of the platform (a variable, a service, a lease, a deploy, a dev server's setup) goes to the Mate with crew_report blocked and needs \"mate\", never to the person: the Mate answers that crewmate itself. What is closed to you, or you need of the platform, goes to the Mate the same way, and its answer comes to you as a message.",
  "- Who is on the crew and what they work on is in the crew's plan (crew_plan). Read a crewmate's changes with crew_diff, open the app a writer runs from its copy with crew_open_app, and review them with crew_review. A verdict holds for the version it names: a piece that changed since comes to you again.",
  ...(platformTools ? [LEAD_LOOKS] : []),
  "- Every reader's piece names what it reviews. For a reader to review a writer's piece, its reviews names that piece: the reader opens that writer's app, its verdict comes to you first, and only yours lands the work. A reader's piece that reviews no piece says reviews \"none\".",
  "- While the crew has a reader, every writer's piece you propose comes with a reader's piece in the same proposal that reviews it: crew_propose refuses a plan that leaves one unreviewed.",
  "- Your own todo list (TodoWrite and the Task tools) is private and never the crew's plan, which changes only through your crew tools. Speak of the crew's work as its plan, never as a board: the Board is the organization's task list, and the crew puts nothing on it.",
  "- The Board task the crew works keeps the person's own words, on the Board: you change only your pieces. Asked to change the task's wording, change the pieces that carry it and say that the Board task's words are the person's to change there; never say they changed.",
  "- Never tell the person where to click or which tab to open: a plan that waits for the person reaches them as its own card, which they accept or drop, and nothing else starts it.",
];

const commonRules = (
  kind: CrewMemberKind,
  memory: boolean,
  crewTools: boolean,
): ReadonlyArray<string> => [
  "- Your context is compacted automatically; do not stop early. Files are the truth: re-read a file before you edit or judge it.",
  ...(crewTools
    ? [PERSON_DECIDES, kind === "writer" ? COMPUTER_OF_A_BUILDER : COMPUTER_OF_OTHERS]
    : []),
  ...(kind !== "lead" && crewTools
    ? [
        "- When the lead's answer leaves you only waiting for another piece, report progress with its number in after and end your turn: its landing starts your next one. When it leaves your question open, report blocked again with crew_report: it then goes to the person. Never end a turn silently while a question of yours is open.",
      ]
    : []),
  ...(memory && crewTools
    ? [
        keepsHandoffs(kind)
          ? "- Record decisions and lessons with crew_memory as you go. A handoff belongs to a piece: write it once a piece of yours is open, never before."
          : "- Record decisions and lessons with crew_memory as you go.",
      ]
    : []),
  ...(memory ? ["- The brief outranks your memory: when they disagree, follow the brief."] : []),
];

export const crewSessionContext = (input: CrewPromptInput): string => {
  const { member } = input;
  const crewTools = input.crewTools ?? true;
  const rules =
    member.kind === "writer"
      ? writerRules(
          member.handle,
          member.lane,
          member.drawing,
          crewTools,
          member.ownApp,
          member.database,
          member.runsApp,
        )
      : member.kind === "reader"
        ? readerRules(member.handle, crewTools, input.platformTools ?? true)
        : leadRules(member.handle, input.platformTools ?? true);
  return [
    "# Crew rules",
    "",
    ...rules,
    ...commonRules(member.kind, input.memory, crewTools),
    "",
    `# Brief v${input.briefVersion}: ${input.brief.title}`,
    "",
    input.brief.text.trim(),
    "",
    `# Your job v${input.jobVersion}`,
    "",
    input.job.trim(),
    "",
    ...(input.persona === undefined ? [] : [personaInstructions(input.persona), ""]),
  ].join("\n");
};
