/**
 * Exhaustive right-panel availability and launcher copy.
 *
 * Availability controls whether a kind can be launched; it never reconciles
 * persisted surfaces. In particular, Code tabs remain visible when a Git or
 * topology answer arrives late or later becomes unavailable, and the
 * existing tab controls remain the way to close them. A `hidden` kind has no
 * launcher card at all: an `unavailable` one still draws a disabled card, and
 * that alone would say the surface exists.
 */
import { PROJECTS_PAGE_NAME } from "./components/zerops/projects/projectsView.logic";
import type { CrewStatus, VoicePageWord } from "@t3tools/contracts";

import type { RightPanelSurface } from "./rightPanelStore";

export type RightPanelKind = RightPanelSurface["kind"];

export type RightPanelAvailability = "available" | "unavailable" | "unknown" | "hidden";

export interface RightPanelAvailabilityInput {
  readonly projectOpen: boolean;
  /** The conversation's Helpers roster has a run, including one that has already ended. */
  readonly hasHelpers?: boolean;
  readonly zeropsProject: "available" | "unavailable" | "unknown";
  /**
   * The crew feed's latest status (`useCrew`); `null` before it answers. The
   * feed's capability alone would only say the method exists (seam 21).
   */
  readonly crewStatus: CrewStatus | null;
  /**
   * A Chief's conversation (`chief.ts`): the organization's, with no workspace or project of its
   * own to browse, so its panel offers only what it uses (`CHIEF_PANEL_KINDS`).
   */
  readonly chief?: boolean;
  /** The person's Adobe Express Labs switch is on in a build with Adobe's key (`useExpressOn`). */
  readonly express?: boolean;
  /** A crewmate's conversation: it offers none of its Mate's own pages (`MATE_ALONE_KINDS`). */
  readonly crewmate?: boolean;
}

/** What a Chief's panel offers: the organization's cards, its shell, its helpers and its tools. */
const CHIEF_PANEL_KINDS: ReadonlySet<RightPanelKind> = new Set([
  "overview",
  "terminal",
  "agents",
  "mcp",
]);

/**
 * What one Mate has once, whoever of its crew is talked to: opened from the Mate's menu, never from
 * a crewmate's, which would read as the crewmate's own. A crewmate's persona is on its own page
 * (`CrewmatePage`). What a crewmate's work needs opens from there: a page it drew from its reply, a
 * value or a tool it asks for from the ask.
 */
const MATE_ALONE_KINDS: ReadonlySet<RightPanelKind> = new Set([
  "design",
  "vault",
  "services",
  "mcp",
  "computer",
  "persona",
]);

interface RightPanelKindMeta {
  readonly launcher: {
    readonly label: string;
    readonly description: string;
    /** The launcher's letter: the label's first, or `null` where another page holds that one. */
    readonly shortcut: string | null;
    readonly unavailableHint: string;
    /** What the card says while its answer is `unknown`, where the unavailable hint would claim one. */
    readonly unknownHint?: string;
  } | null;
  readonly availability: (input: RightPanelAvailabilityInput) => RightPanelAvailability;
  /** The word a call asks for the page with, or why no call opens it. */
  readonly voice: { readonly word: VoicePageWord } | { readonly never: string };
}

const projectAvailability = (input: RightPanelAvailabilityInput): RightPanelAvailability =>
  input.projectOpen ? "available" : "unavailable";

/**
 * Launcher order: what is made (seen together), what it is made of, then the Mate itself, whose pages
 * that come and go (Helpers, Crew, Labs) stand last.
 */
const RIGHT_PANEL_KIND_META = {
  // The organization's cards, a Chief's alone: its header's Overview opens them too.
  overview: {
    launcher: {
      label: PROJECTS_PAGE_NAME,
      description: "Your organization's projects, side by side.",
      shortcut: "O",
      unavailableHint: "Available in your Chief's conversation.",
    },
    availability: (input) => (input.chief === true ? "available" : "hidden"),
    voice: { word: "projects" },
  },
  browser: {
    launcher: {
      label: "Browser",
      description: "Open your app's sites.",
      shortcut: "B",
      unavailableHint: "Available in a Zerops project.",
    },
    // The site under its Mate bar fills the panel, with no head over it (the owner, 2026-10-18).
    availability: (input) => input.zeropsProject,
    voice: { never: "opened on a version or a place, never by itself" },
  },
  // Screens drawn with the Mate, files in its code.
  design: {
    launcher: {
      label: "Design",
      description: "Draw screens with your Mate.",
      // Data holds D, Express E, Services S: the next of its letters.
      shortcut: "I",
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "design" },
  },
  // What changed in the Mate's code: the files and their diff.
  git: {
    launcher: {
      label: "Code",
      description: "See what changed, file by file.",
      shortcut: "G",
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "code" },
  },
  files: {
    launcher: {
      label: "Files",
      description: "Browse and read workspace files.",
      shortcut: "F",
      unavailableHint: "Available when a project is open.",
    },
    availability: projectAvailability,
    voice: { word: "files" },
  },
  file: {
    launcher: null,
    availability: projectAvailability,
    voice: { never: "one file, opened from Files" },
  },
  data: {
    launcher: {
      label: "Data",
      description: "Browse databases and storage.",
      shortcut: "D",
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "data" },
  },
  vault: {
    launcher: {
      label: "Vault",
      description: "Settings and secrets your apps use.",
      shortcut: "V",
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "vault" },
  },
  // What the Mate runs on Zerops: the same list as its settings' Services page (the owner, 12-19).
  services: {
    launcher: {
      label: "Services",
      description: "What this Mate runs on Zerops, and what it costs.",
      shortcut: "S",
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "services" },
  },
  terminal: {
    launcher: {
      label: "Terminal",
      description: "A shell in this Mate's workspace.",
      shortcut: "T",
      unavailableHint: "Available when a project is open.",
    },
    availability: projectAvailability,
    voice: { never: "its press starts a shell" },
  },
  // Every Mate's agents take MCP servers; the page asks the Mate, not Zerops (Tools
  // stays in the side panel). "MCP server" is said only where one is added or inspected.
  mcp: {
    launcher: {
      label: "Tools",
      description: "Add and check the tools this Mate's agents use.",
      // Terminal holds T.
      shortcut: null,
      unavailableHint: "Available from a conversation.",
    },
    availability: () => "available",
    voice: { word: "tools" },
  },
  computer: {
    launcher: {
      label: "Your computers",
      description: "Let your Mate work on your Mac, PC or Linux machine.",
      shortcut: null,
      unavailableHint: "Available in a Zerops project.",
    },
    availability: (input) => input.zeropsProject,
    voice: { word: "computers" },
  },
  // How the Mate works and talks in every chat (the owner, 12-13: back in the side panel).
  persona: {
    launcher: {
      label: "Persona",
      description: "How this Mate works and talks in every chat.",
      shortcut: "P",
      unavailableHint: "Available from a Mate's conversation.",
    },
    availability: () => "available",
    voice: { word: "persona" },
  },
  agents: {
    launcher: {
      label: "Subagents",
      description: "Follow this Mate's subagents and their work.",
      shortcut: "H",
      unavailableHint: "Available from a chat.",
    },
    availability: (input) =>
      input.chief === true || input.hasHelpers === true ? "available" : "hidden",
    voice: { word: "helpers" },
  },
  crew: {
    launcher: {
      label: "Crew",
      description: "Set up a crew and follow its plan.",
      shortcut: "C",
      unavailableHint: "Available in a Zerops project with crew mode on.",
    },
    availability: (input) =>
      input.zeropsProject === "available" &&
      (input.crewStatus === "none" || input.crewStatus === "applied")
        ? "available"
        : "hidden",
    voice: { word: "crew" },
  },
  express: {
    launcher: {
      // Adobe's product name is said in full, never "Express" (its partner brand guide).
      label: "Adobe Express",
      description: "Design pictures with Adobe Express.",
      shortcut: "E",
      unavailableHint: "Not set up in this build.",
    },
    // Its own head carries Adobe's mark, and its editor fills the panel with no head over it.
    // A Labs preview: nothing of it shows until the person turns it on (`useExpressOn`).
    availability: (input) => (input.express === true ? "available" : "hidden"),
    voice: { never: "a Labs preview" },
  },
} satisfies Record<RightPanelKind, RightPanelKindMeta>;

export const RIGHT_PANEL_KINDS = Object.keys(RIGHT_PANEL_KIND_META) as readonly RightPanelKind[];

/** What a page is called, as its tab and a screen reader say it; `undefined` for an open file. */
export const rightPanelKindLabel = (kind: RightPanelKind): string | undefined =>
  RIGHT_PANEL_KIND_META[kind].launcher?.label;

/** The page a call asks for with this word; `undefined` where no page is asked for so. */
export const pageAskedBy = (word: string): RightPanelKind | undefined =>
  RIGHT_PANEL_KINDS.find((kind) => {
    const { voice }: RightPanelKindMeta = RIGHT_PANEL_KIND_META[kind];
    return "word" in voice && voice.word === word;
  });

export type RightPanelLauncherKind = {
  [Kind in RightPanelKind]: (typeof RIGHT_PANEL_KIND_META)[Kind]["launcher"] extends null
    ? never
    : Kind;
}[RightPanelKind];

const rightPanelKindHasLauncher = (kind: RightPanelKind): kind is RightPanelLauncherKind =>
  RIGHT_PANEL_KIND_META[kind].launcher !== null;

export function resolveRightPanelAvailability(
  input: RightPanelAvailabilityInput,
): Record<RightPanelKind, RightPanelAvailability> {
  return Object.fromEntries(
    RIGHT_PANEL_KINDS.map((kind) => [
      kind,
      (input.chief === true && !CHIEF_PANEL_KINDS.has(kind)) ||
      (input.crewmate === true && MATE_ALONE_KINDS.has(kind))
        ? "hidden"
        : RIGHT_PANEL_KIND_META[kind].availability(input),
    ]),
  ) as Record<RightPanelKind, RightPanelAvailability>;
}

export function launcherActions(availability: Record<RightPanelKind, RightPanelAvailability>) {
  return RIGHT_PANEL_KINDS.filter(rightPanelKindHasLauncher)
    .filter((kind) => availability[kind] !== "hidden")
    .map((kind) => {
      const { unknownHint, ...launcher }: NonNullable<RightPanelKindMeta["launcher"]> =
        RIGHT_PANEL_KIND_META[kind].launcher;
      const waiting = availability[kind] === "unknown" && unknownHint !== undefined;
      return {
        kind,
        ...launcher,
        unavailableHint: waiting ? unknownHint : launcher.unavailableHint,
        /** Its card waits for an answer: the hint is the wait's, not the refusal's. */
        waiting,
        available: availability[kind] === "available",
      };
    });
}
