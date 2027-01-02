import type { CrewTabLine } from "@t3tools/client-runtime/zerops/crew/crewTabLine";

import {
  type CrewTaskCardState,
  CrewTaskScene,
  type CrewTaskSceneProps,
  type CrewTaskTabCrew,
} from "~/components/ask/__fixtures__/crewTask";

import { organizationEvidence } from "./add-mate.fixtures";
import {
  BOARD_TASK,
  CARD,
  CHANGES,
  CHAPTER,
  CREWS,
  CREW_NAME,
  RUNS,
  FRAME,
  GUESTBOOK,
  NEEDS_UPDATE,
  PROPOSALS,
  SITES,
  TASK,
  OFF_MAIN,
  ON_DRAFT,
  UNSHIPPED,
  WRITTEN,
  changeOf,
  run,
  withNoDraft,
} from "./crew-task.fixtures";
import { defineFlow } from "./mount";
import states from "./crew-task.states";

const SAID = {
  propose:
    "This one splits into the API, the pages and the pictures. A crew can build them at once.",
  standing: "Catalogue crew can take this one.",
  small: "A small crew can read the services and report.",
  made: "Catalogue crew stands now. Start it on the catalogue when you are ready.",
  board: "Catalogue crew can take this task from the Board.",
} as const;

/** A state's scene: the Mate's words over the task's card, and what stands beside it. */
const scene = (
  card: CrewTaskCardState,
  more: Partial<Omit<CrewTaskSceneProps, "frame" | "card">> = {},
): CrewTaskSceneProps => ({ frame: FRAME, said: SAID.propose, card, ...more });

/** The task's crew on the tab: its faces at what the card's crew is at. */
const onTab = (line: CrewTabLine, work?: CrewTaskTabCrew["work"]): CrewTaskTabCrew => ({
  name: CREW_NAME,
  line,
  ...(work === undefined ? {} : { work }),
});
/** A part's address opens beside the conversation through the viewer's session. */
const signedIn = (props: CrewTaskSceneProps) => ({
  kind: "evidence" as const,
  evidence: organizationEvidence,
  props,
});
const WORKING = { kind: "work" } as const;
const FREE = { kind: "give", off: null, need: null } as const;
const SERVICES = "List this project's services and what each runs";

export default defineFlow(states, {
  view: CrewTaskScene,
  frame: "page",
  states: {
    "propose-new": scene({ proposal: PROPOSALS.fresh }),
    "propose-job": scene({ proposal: PROPOSALS.fresh }),
    "propose-lead-only": scene(
      {
        proposal: PROPOSALS.leadOnly,
        title: "Read the repository's README and name its first heading",
      },
      { said: "Here is a crew of one for it." },
    ),
    "propose-held": scene({ proposal: PROPOSALS.held }),
    "propose-across-repos": scene({ proposal: PROPOSALS.acrossRepos }),
    "propose-sign-in": scene({ proposal: PROPOSALS.signIn }),
    "propose-standing": scene({ proposal: PROPOSALS.standing }, { said: SAID.standing }),
    "propose-busy": scene(
      { proposal: PROPOSALS.busy, title: "Let shoppers save a cart for later" },
      { said: SAID.standing },
    ),
    "propose-behind": scene({ proposal: PROPOSALS.behind }),
    "propose-run": scene(
      { proposal: PROPOSALS.inDraft, title: "Add search to the catalogue" },
      { said: "Catalogue crew can go on in the Draft it opened." },
    ),
    "propose-board": scene(
      { proposal: PROPOSALS.standing, title: "Let shoppers save a cart for later" },
      { said: "Catalogue crew can take this task from the Board." },
    ),
    "propose-edited": scene({ proposal: PROPOSALS.edited }, { tab: [GUESTBOOK, WRITTEN] }),
    "no-crew": scene({ run: RUNS.noCrew }),
    pick: scene({ run: RUNS.pick, pick: CREWS }),
    made: scene({ proposal: PROPOSALS.standing }, { said: SAID.made }),
    pressed: scene({ proposal: PROPOSALS.fresh, pressed: true }),
    "up-next": scene(
      {
        proposal: PROPOSALS.standing,
        pressed: true,
        upNext: { crew: "Catalogue crew", behind: "Release notes crew", key: "1" },
      },
      { said: SAID.standing },
    ),
    setup: scene(CARD.setup),
    "setup-failed": scene(CARD.setupFailed),
    refused: scene({ proposal: PROPOSALS.standing, run: run("refused") }, { said: SAID.standing }),
    "with-mate": scene(
      { proposal: PROPOSALS.standing, run: run("withMate") },
      { said: SAID.standing },
    ),
    "refused-update": scene(
      { proposal: PROPOSALS.standing, refused: NEEDS_UPDATE },
      { said: SAID.standing },
    ),
    unshipped: scene(
      { proposal: PROPOSALS.standing, held: { kind: "unshipped", refusal: UNSHIPPED } },
      { said: SAID.standing },
    ),
    "missed-turn": scene(
      {
        proposal: {
          ...PROPOSALS.standing,
          where: "Builds on the merged code, not on Draft · Add search",
        },
        held: { kind: "offMain", refusal: ON_DRAFT },
        missed: true,
      },
      { said: SAID.standing },
    ),
    "off-main": scene(
      { proposal: PROPOSALS.standing, held: { kind: "offMain", refusal: OFF_MAIN } },
      { said: SAID.standing },
    ),
    planning: scene(CARD.planning),
    "planning-near": scene({ run: run("planningNear") }),
    "planning-asks": scene({ run: run("leadAsks") }),
    plan: scene(CARD.plan),
    // Press Accept: the crew answered 770 ms after the press, its record showed the plan taken at
    // 850 ms and the builders' first pieces at 3.65 s (a live Mate, 12-14).
    "plan-accepted": scene(CARD.plan, {
      play: [
        { atMs: 770, answer: true },
        { atMs: 850, card: CARD.accepted },
        { atMs: 3650, card: CARD.started },
      ],
    }),
    building: scene(CARD.building),
    "wrapping-up": scene(CARD.wrappingUp),
    "building-open": scene({ ...CARD.building, piecesOpen: true }),
    "building-long": scene({ run: run("long"), piecesOpen: true }),
    review: scene(CARD.review),
    "review-open": scene({ run: RUNS.reviewYours, piecesOpen: true }),
    "review-yours": scene({ run: RUNS.reviewYours }),
    question: scene({ run: run("choice") }),
    // Press a choice: the answer and the record come at the pace a plan's Accept met live.
    "question-answered": scene(
      { run: run("choice") },
      {
        play: [
          { atMs: 770, answer: true },
          { atMs: 850, card: { run: run("answered") } },
        ],
      },
    ),
    short: scene({
      run: run("planning"),
      short: {
        handle: "lead",
        words: "I couldn't read the code: my commands were declined, so I have no plan yet.",
      },
    }),
    "finish-left": scene({ run: run("finishLeft") }),
    near: scene({ run: run("near") }),
    held: scene({ run: run("held") }),
    "held-all": scene({ run: run("heldAll") }),
    "past-usage": scene({ run: run("pastUsage") }),
    "ended-time": scene({ run: RUNS.pastTime }),
    "cant-start": scene({ run: RUNS.cantStart }),
    "two-stopped": scene({ run: RUNS.twoStopped }),
    "two-stopped-closed": scene({ run: RUNS.twoStopped, closed: true }),
    "cant-start-closed": scene({ run: RUNS.cantStart, closed: true }),
    "question-closed": scene({ run: run("choice"), closed: true }),
    "waits-closed": scene({ run: run("blocked"), closed: true }),
    opening: scene({ run: withNoDraft("added"), opening: true }),
    draft: signedIn(scene({ ...CARD.built, change: changeOf(CHANGES.draft, true, SITES.dev) })),
    checking: scene({ ...CARD.built, change: changeOf(CHANGES.checking) }),
    checked: signedIn(
      scene({ ...CARD.built, change: changeOf(CHANGES.checked, true, SITES.preview) }),
    ),
    merging: scene({ ...CARD.built, change: changeOf(CHANGES.merging) }),
    merged: scene({ ...CARD.built, change: changeOf(CHANGES.merged) }),
    live: scene({ ...CARD.built, change: changeOf(CHANGES.live) }),
    "draft-row": signedIn(
      scene(
        { ...CARD.built, endedWhen: "9:36 AM" },
        {
          later: {
            said: "Every piece is in: I opened Draft #11 for them.",
            change: changeOf(CHANGES.draft, true, SITES.dev, 11),
          },
        },
      ),
    ),
    "draft-derived": signedIn(
      scene(
        { run: RUNS.onMain, endedWhen: "9:36 AM" },
        {
          later: {
            said: "I shipped the crew's work into Draft #14 for you to accept.",
            change: changeOf(CHANGES.draft, true, SITES.dev, 14),
          },
        },
      ),
    ),
    stopped: scene(CARD.stopped),
    "stopped-open": scene(CARD.stopped),
    "stopped-review": scene({ run: withNoDraft("stoppedReview"), endedWhen: "11:42 AM" }),
    "stopped-draft": scene(CARD.stoppedInDraft),
    nothing: scene(
      { run: run("nothing"), endedWhen: "11:42 AM", title: SERVICES },
      { said: SAID.small },
    ),
    "removed-mid": scene({ run: run("working"), removed: true, endedWhen: "11:42 AM" }),
    "removed-after": scene({ ...CARD.stopped, removed: true }),
    "not-now": scene({ proposal: PROPOSALS.fresh, putOff: "Not now" }),
    "taken-again": scene(
      {
        run: run("nothing"),
        endedWhen: "11:42 AM",
        title: BOARD_TASK,
        task: CHAPTER.working,
        takenAgain: true,
      },
      { said: SAID.board },
    ),
    "taken-again-unstarted": scene(
      {
        proposal: PROPOSALS.standing,
        title: BOARD_TASK,
        task: CHAPTER.working,
        takenAgain: true,
      },
      { said: SAID.board },
    ),
    settled: scene({ run: run("replaced"), endedWhen: "11:42 AM" }),
    chapter: scene(
      { ...CARD.building, title: BOARD_TASK, task: CHAPTER.working },
      { said: SAID.board },
    ),
    "chapter-done": scene(
      { run: run("nothing"), endedWhen: "11:42 AM", title: BOARD_TASK, task: CHAPTER.done },
      { said: SAID.board },
    ),
    folded: scene({ ...CARD.building, folded: true }),
    "folded-review": scene({ ...CARD.review, folded: true }),
    "folded-draft": scene({
      ...CARD.built,
      change: changeOf(CHANGES.draft, true),
      folded: true,
    }),
    "panel-proposed": scene({ proposal: PROPOSALS.fresh }, { panel: true }),
    "panel-plan": scene(CARD.plan, { panel: true }),
    "panel-review": scene({ run: RUNS.reviewYours }, { panel: true }),
    "panel-building": scene(CARD.building, { panel: true }),
    "panel-draft": signedIn(
      scene({ ...CARD.built, change: changeOf(CHANGES.draft, true, SITES.dev) }, { panel: true }),
    ),
    "tab-proposed": scene({ proposal: PROPOSALS.fresh }, { tab: [GUESTBOOK] }),
    "tab-edited": scene({ proposal: PROPOSALS.edited }, { tab: [GUESTBOOK, WRITTEN] }),
    "tab-setup": scene(CARD.setup, { tab: [GUESTBOOK, onTab({ kind: "setup", need: null })] }),
    "tab-setup-failed": scene(CARD.setupFailed, {
      tab: [
        GUESTBOOK,
        onTab({
          kind: "setup-failed",
          handle: "frontend",
          said: "Frontend's set-up failed: its copy could not be made",
          need: null,
        }),
      ],
    }),
    "tab-planning": scene(CARD.planning, {
      tab: [GUESTBOOK, onTab(WORKING, { title: TASK })],
    }),
    "tab-plan": scene(CARD.plan, {
      tab: [
        GUESTBOOK,
        onTab(WORKING, {
          title: TASK,
          need: { words: "Accept Nell's plan", more: 0 },
        }),
      ],
    }),
    "tab-building": scene(CARD.building, {
      tab: [GUESTBOOK, onTab(WORKING, { title: TASK })],
    }),
    "tab-shown": scene(CARD.building, {
      shown: true,
      tab: [GUESTBOOK, onTab(WORKING, { title: TASK })],
    }),
    "tab-review": scene(CARD.review, {
      tab: [GUESTBOOK, onTab(WORKING, { title: TASK })],
    }),
    "tab-stopped": scene(CARD.stopped, { tab: [GUESTBOOK, onTab(FREE)] }),
  },
});
