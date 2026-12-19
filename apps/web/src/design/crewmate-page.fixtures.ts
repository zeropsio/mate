/**
 * A crewmate's page in the Guestbook crew, as the Crew tab opens it: Theo, a builder who has
 * worked here, on Opus 5.5 at High with the Careful engineer persona, Ines leading; Pax, new from
 * a ghost seat's "New crewmate…", before Add; a job that runs long; a builder that has not worked
 * here yet; Ines herself, whose Runs on offers only the agents that host the crew tools; and a
 * builder pinned to one of three places. The persona and Runs on popovers open from the page's
 * own presses. Literal inputs of `CrewmatePage`.
 */
import type { MatePersona } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { CrewmatePage } from "~/components/zerops/crew/CrewmatePage";

import { CREW_AGENTS, crewLogin } from "./crew-logins.fixtures";
import type states from "./crewmate-page.states";

type Props = ComponentProps<typeof CrewmatePage>;

const noop = () => {};

/** Zerops's Careful engineer as a Mate keeps its copy: its text and its reference. */
const carefulEngineer: MatePersona = {
  name: "Careful engineer",
  instructions: `Work like a careful senior engineer.
- Read the surrounding code first and follow its conventions, naming and structure.
- For a change in behaviour, write or update a failing test first, then make it pass.
- Keep each change small and focused.`,
  template: { source: "premade", id: "careful-engineer", revision: 1 },
};

/** Claude Code and Codex, and an agent that cannot host the crew tools, with a free model. */
const catalog = [
  ...CREW_AGENTS,
  {
    ...crewLogin("opencode", "opencode", "OpenCode", [
      ["sonnet", "Sonnet 5.5"],
      ["deepseek-v4-1-flash-free", "DeepSeek V4.1 Flash 1214 Free"],
    ]),
    threadProfile: { tools: false },
  },
];

const theo: Props = {
  crewName: "Guestbook crew",
  need: null,
  showFailed: null,
  agentRefused: null,
  model: {
    fresh: false,
    conversation: "open",
    menu: { clear: true },
    seat: { leadTaken: "Ines" },
    worksIn: true,
    persona: true,
    add: null,
  },
  name: "Theo",
  tint: "amber",
  runsOn: { login: "claudeAgent", model: "claude-opus-5-5", effort: "high" },
  catalog,
  seat: "writer",
  persona: carefulEngineer,
  org: {
    state: "ready",
    failure: null,
    orgName: "Acme",
    mayWrite: false,
    templates: [
      {
        id: "house-style",
        name: "House style",
        description: "Our tokens, our tone, nothing invented.",
        revision: 1,
        instructions: "Use the design tokens and the tone of the style guide; invent neither.",
      },
    ],
  },
  job: "Build what the lead hands you, one piece at a time.",
  places: ["appdev", "apidev"],
  place: null,
  refused: null,
  busy: false,
  onBack: noop,
  onName: noop,
  onTint: noop,
  onRunsOn: noop,
  onPersona: noop,
  onJob: noop,
  onJobDone: noop,
  onSeat: noop,
  onPlace: noop,
  onOpenConversation: noop,
  onClear: noop,
  onRemove: noop,
  onAdd: noop,
};

export const crewmatePageFixtures: Record<(typeof states.states)[number]["id"], Props> = {
  page: theo,
  new: {
    ...theo,
    model: {
      fresh: true,
      conversation: null,
      menu: null,
      seat: null,
      worksIn: false,
      persona: true,
      add: true,
    },
    name: "Pax",
    tint: "sky",
    runsOn: { login: "claudeAgent", model: "claude-opus-5-5", effort: "high" },
    persona: null,
    job: "",
    places: ["appdev"],
  },
  "long-job": {
    ...theo,
    job: `Build what the lead hands you, one piece at a time.
Start from the part's tests: write the case the piece asks for first, then make it pass.
Keep each change to one concern, and say in its description what you checked and how.
When a piece touches the guestbook's form, check it at phone and desktop widths before you hand it in.
Ask the lead before adding a dependency, and leave the database's schema to the migrations you are given.`,
  },
  "no-conversation": {
    ...theo,
    model: { ...theo.model, conversation: "off", menu: { clear: false } },
    name: "Pax",
    tint: "sky",
    persona: null,
  },
  lead: {
    ...theo,
    model: { ...theo.model, seat: { leadTaken: null }, worksIn: false },
    name: "Ines",
    tint: "violet",
    seat: "lead",
    runsOn: { login: "claudeAgent", model: "claude-opus-5-5", effort: "max" },
    job: "Split the task into pieces, hand them out and land what passes review.",
  },
  places: {
    ...theo,
    places: ["appdev", "apidev", "workerdev"],
    place: "apidev",
  },
  // OpenCode's free model refused both its turns: the reason under the picker that changes it.
  refused: {
    ...theo,
    name: "Rex",
    tint: "coral",
    runsOn: { login: "opencode", model: "deepseek-v4-1-flash-free", effort: "high" },
    agentRefused:
      "Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models.",
  },
};
