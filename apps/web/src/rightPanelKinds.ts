/**
 * Exhaustive right-panel availability, launcher copy, and page headers.
 *
 * Availability controls whether a kind can be launched; it never reconciles
 * persisted surfaces. In particular, Code tabs remain visible when a Git or
 * topology answer arrives late or later becomes unavailable, and the
 * existing tab controls remain the way to close them. A `hidden` kind has no
 * launcher card at all: an `unavailable` one still draws a disabled card, and
 * that alone would say the surface exists.
 */
import type { CrewStatus } from "@t3tools/contracts";

import type { RightPanelSurface } from "./rightPanelStore";

export type RightPanelKind = RightPanelSurface["kind"];

export type RightPanelAvailability = "available" | "unavailable" | "unknown" | "hidden";

export interface RightPanelAvailabilityInput {
  readonly projectOpen: boolean;
  readonly gitRepo: boolean | null;
  readonly serverThread: boolean;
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
  /** The build carries Adobe's key, so Adobe Express shows (`expressAvailable`). */
  readonly express?: boolean;
  /** A crewmate's conversation: its persona is its crew's (`CrewmatePage`), not its Mate's. */
  readonly crewmate?: boolean;
}

/** What a Chief's panel offers: the organization's cards, its shell, its helpers and its tools. */
const CHIEF_PANEL_KINDS: ReadonlySet<RightPanelKind> = new Set([
  "overview",
  "terminal",
  "agents",
  "mcp",
]);

interface RightPanelKindMeta {
  readonly launcher: {
    readonly label: string;
    readonly description: string;
    /** The launcher's letter: the label's first, or `null` where another page holds that one. */
    readonly shortcut: string | null;
    /** A second letter, opening the page at its second part (Code's D: what changed). */
    readonly alias?: string;
    readonly unavailableHint: string;
    /** What the card says while its answer is `unknown`, where the unavailable hint would claim one. */
    readonly unknownHint?: string;
  } | null;
  /**
   * The page's head (`RightPanelPage`): its title and one line saying what it shows, `mate` the
   * Mate's name or "this Mate"; the line `null` where the page's own first row says it. `null`
   * where the page wears a head of its own.
   */
  readonly page: {
    readonly title: string;
    readonly line: ((mate: string) => string) | null;
  } | null;
  readonly availability: (input: RightPanelAvailabilityInput) => RightPanelAvailability;
}

const projectAvailability = (input: RightPanelAvailabilityInput): RightPanelAvailability =>
  input.projectOpen ? "available" : "unavailable";

const resourcePage = {
  launcher: null,
  page: null,
  availability: () => "hidden",
} as const satisfies RightPanelKindMeta;

/** Launcher order: the steady pages first, then those that come and go (Helpers, Crew, Express). */
const RIGHT_PANEL_KIND_META = {
  // The organization's cards, a Chief's alone: its header's Overview opens them too.
  overview: {
    launcher: {
      label: "Overview",
      description: "Your organization's projects, side by side.",
      shortcut: "O",
      unavailableHint: "Available in your Chief's conversation.",
    },
    page: null,
    availability: (input) => (input.chief === true ? "available" : "hidden"),
  },
  browser: {
    launcher: {
      label: "Browser",
      description: "Open your app's sites.",
      shortcut: "B",
      unavailableHint: "Available in a Zerops project.",
    },
    // The site under its Mate bar fills the panel, with no head over it (the owner, 2026-10-18).
    page: null,
    availability: (input) => input.zeropsProject,
  },
  mac: {
    launcher: {
      label: "Mac",
      description: "Watch and use the app on the paired Mac.",
      shortcut: null,
      unavailableHint: "Available in a Zerops project.",
    },
    page: { title: "Mac", line: (mate) => `The app ${mate} opened on your paired Mac.` },
    availability: (input) => input.zeropsProject,
  },
  // Where the Mate's work is and what changed: its project and changes, then the diff.
  git: {
    launcher: {
      label: "Code",
      description: "See where the work is, and what changed.",
      shortcut: "G",
      alias: "D",
      unavailableHint: "Available for Git repositories.",
    },
    page: {
      title: "Code",
      line: (mate) => `Where ${mate}'s work is, and what changed.`,
    },
    // The project's side needs a Zerops project; what changed needs only a repository: a Mate's
    // workspace is no repository of its own, but the services' checkouts below it are.
    availability: (input) =>
      input.zeropsProject === "available" || (input.serverThread && input.gitRepo === true)
        ? "available"
        : input.zeropsProject === "unknown" || (input.serverThread && input.gitRepo === null)
          ? "unknown"
          : "unavailable",
  },
  files: {
    launcher: {
      label: "Files",
      description: "Browse and read workspace files.",
      shortcut: "F",
      unavailableHint: "Available when a project is open.",
    },
    page: { title: "Files", line: (mate) => `The files ${mate} works on.` },
    availability: projectAvailability,
  },
  file: {
    launcher: null,
    page: null,
    availability: projectAvailability,
  },
  data: {
    launcher: {
      label: "Data",
      description: "Browse databases and storage.",
      // D opens what changed on Code, and a letter that does not start the name is never guessed.
      shortcut: null,
      unavailableHint: "Available in a Zerops project.",
    },
    page: { title: "Data", line: () => "The project's databases and storage." },
    availability: (input) => input.zeropsProject,
  },
  vault: {
    launcher: {
      label: "Vault",
      description: "Settings and secrets your apps use.",
      shortcut: "V",
      unavailableHint: "Available in a Zerops project.",
    },
    page: { title: "Vault", line: () => "Settings and secrets your apps read." },
    availability: (input) => input.zeropsProject,
  },
  // What the Mate runs on Zerops: the same list as its settings' Services page (the owner, 12-19).
  services: {
    launcher: {
      label: "Services",
      description: "What this Mate runs on Zerops, and what it costs.",
      shortcut: "S",
      unavailableHint: "Available in a Zerops project.",
    },
    // The list's head row says whose Zerops project and opens it, so the page adds no line.
    page: { title: "Services", line: null },
    availability: (input) => input.zeropsProject,
  },
  terminal: {
    launcher: {
      label: "Terminal",
      description: "Start a shell in this workspace.",
      shortcut: "T",
      unavailableHint: "Available when a project is open.",
    },
    page: { title: "Terminal", line: (mate) => `A shell on ${mate}'s computer.` },
    availability: projectAvailability,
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
    page: {
      title: "Tools",
      line: (mate) => `${mate}'s agents use these while they work.`,
    },
    availability: () => "available",
  },
  // How the Mate works and talks in every chat (the owner, 12-13: back in the side panel).
  persona: {
    launcher: {
      label: "Persona",
      description: "How this Mate works and talks in every chat.",
      shortcut: "P",
      unavailableHint: "Available from a Mate's conversation.",
    },
    page: {
      title: "Persona",
      line: (mate) => `How ${mate} works with you, and what it focuses on.`,
    },
    availability: (input) => (input.crewmate === true ? "hidden" : "available"),
  },
  agents: {
    launcher: {
      label: "Subagents",
      description: "Follow this Mate's subagents and their work.",
      shortcut: "H",
      unavailableHint: "Available from a chat.",
    },
    page: { title: "Subagents", line: (mate) => `The subagents ${mate} starts, and their work.` },
    availability: (input) =>
      input.chief === true || input.hasHelpers === true ? "available" : "hidden",
  },
  crew: {
    launcher: {
      label: "Crew",
      description: "Set up a crew and follow its plan.",
      shortcut: "C",
      unavailableHint: "Available in a Zerops project with crew mode on.",
    },
    page: null,
    availability: (input) =>
      input.zeropsProject === "available" &&
      (input.crewStatus === "none" || input.crewStatus === "applied")
        ? "available"
        : "hidden",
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
    page: null,
    // Only a build with Adobe's key offers it (`expressAvailable`).
    availability: (input) => (input.express === true ? "available" : "hidden"),
  },
  change: resourcePage,
} satisfies Record<RightPanelKind, RightPanelKindMeta>;

export const RIGHT_PANEL_KINDS = Object.keys(RIGHT_PANEL_KIND_META) as readonly RightPanelKind[];

/** The head a side-panel page opens with; `mate` is the Mate's name while it is known. */
export function rightPanelPageHead(
  kind: RightPanelKind,
  mate: string | undefined,
): { readonly title: string; readonly line: string | undefined } | null {
  const page = RIGHT_PANEL_KIND_META[kind].page;
  if (page === null) return null;
  const name = mate ?? "this Mate";
  return {
    title: page.title,
    line: page.line?.(name),
  };
}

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
      input.chief === true && !CHIEF_PANEL_KINDS.has(kind)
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
