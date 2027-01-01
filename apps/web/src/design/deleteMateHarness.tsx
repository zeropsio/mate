/** Fixture-backed deletion page and Mate dialog for the design kit. */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type {
  HqDeletionChoice,
  HqDeletionPart,
  HqDeletionPlan,
  HqOperation,
} from "@t3tools/client-runtime/zerops/hq";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import {
  hqOperationOf,
  mateDeletionOf,
  operationFailureDetails,
} from "@t3tools/client-runtime/data";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { SidebarZeropsTree } from "~/components/zerops/SidebarZeropsTree";
import { mateDeletionLine } from "~/components/zerops/SidebarMateRow.logic";
import {
  deletionAnswered,
  deletionAskedAgain,
  deletionOffer,
  deletionPageState,
  deletionPlanView,
  deletionReviewFor,
  deletionUnanswered,
  deletionWaitingPerson,
  type DeletionProject,
  type DeletionReview,
} from "~/components/zerops/deletion.logic";
import { ZeropsDeleteDialog } from "~/components/zerops/ZeropsDeleteDialog";
import { ZeropsDeletionPage } from "~/components/zerops/ZeropsDeletionPage";
import {
  deleteMateServiceCount,
  deleteMateWords,
} from "~/components/zerops/ZeropsDeleteMateDialog.logic";
import { Page } from "~/components/ui/page";
import { SidebarContent, SidebarProvider } from "~/components/ui/sidebar";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { RegistryContext } from "@effect/atom-react";
import { emptyInventoryRegistry } from "./mount";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import type { ZeropsMateOwner } from "~/zerops/useZeropsMateOwners";
import type { AppRouter } from "~/router";
import "../index.css";

const params = new URLSearchParams(location.search);
const STATE = params.get("state") ?? "idle";
const SERVICES = params.get("services") ?? "3";
/** `&stage=<name>`: Quinn is that Stage's own Mate, and its dialog says the Stage goes with it. */
const STAGE = params.get("stage") ?? undefined;
const MENU_WIDTH = 435;

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

type Candidate = CandidateRow & {
  readonly services?: {
    readonly hostnames: ReadonlyArray<string>;
    readonly deployedAt: string | undefined;
    readonly deployable: ReadonlyArray<{ readonly serviceId: string; readonly hostname: string }>;
    readonly statuses: ReadonlyArray<{
      readonly hostname: string;
      readonly status: string;
      readonly runtime: boolean;
    }>;
    readonly pools: ReadonlyArray<string>;
  };
};

function mate(bot: string, hostnames: ReadonlyArray<string> | undefined): Candidate {
  const id = `acme-docs-${bot.toLowerCase()}`;
  return {
    key: `${id}:zcp`,
    presence: "known",
    group: "connected",
    environmentId: EnvironmentId.make(`env-${id}`),
    project: {
      id,
      name: bot,
      status: "ACTIVE",
      tagList: ["mate"],
      hq: { appId: "acme", appName: "Acme Docs", kind: "mate", mate: { face: "" } },
    },
    service: { id: `zcp-${id}`, name: "zcp", status: "ACTIVE" },
    ...(hostnames === undefined
      ? {}
      : {
          services: {
            hostnames,
            deployedAt: undefined,
            deployable: [],
            statuses: hostnames.map((hostname) => ({ hostname, status: "ACTIVE", runtime: true })),
            pools: [],
          },
        }),
  };
}

/** What goes with Quinn: its developer's services, or none read. */
const QUINN_SERVICES: ReadonlyArray<string> | undefined =
  SERVICES === "unread"
    ? undefined
    : ["api", "db", "web"].slice(0, Math.max(0, Math.min(3, Number(SERVICES) || 0)));

const FEN = mate("Fen", ["api", "db"]);
const QUINN = mate("Quinn", QUINN_SERVICES);
const ADA = mate("Ada", ["web"]);
const MATES: ReadonlyArray<Candidate> = [FEN, QUINN, ADA];

/** The page draws the same review as the product, answered by the fixture's plan (`acmePlan`). */
const PAGE_STATES = [
  "page",
  "production",
  "slide-confirmed",
  "name-empty",
  "name-differs",
  "name-held",
  "mate-still-works",
  "name-matches",
  "all-goes",
  "stage-stays",
  "code-kept",
  "plain",
  "not-admin",
  "project",
  "nothing",
  "running",
  "running-stays",
  "waiting",
  "waiting-other",
  "stopped",
  "stopped-token",
  "stopped-member",
  "page-refused",
  "page-gone",
  "start-refused",
  "unread",
  "plan-unread",
  "let-go",
  "delete-again",
  "birth-setup",
];
const PAGE = PAGE_STATES.includes(STATE);
const LAST = PAGE || STATE === "last-member";
const CODE_ONLY = ["code-kept", "project"].includes(STATE);
const NO_MATE = ["plain", "project", "nothing", "page-refused"].includes(STATE);
const ACME = "Acme Docs";
const HOLDINGS = { utilities: [], openChanges: 2 };

/** HQ's deletion of Acme Docs as its navigation shows it, in each state the dialog says. */
const ACME_DELETIONS: Readonly<Record<string, HqOperation>> = {
  running: {
    id: "acme-deletion",
    kind: "app_deletion",
    phase: "accepted",
    at: minutesAgo(0),
    acceptedAt: minutesAgo(1),
    steps: [
      { part: "mate", projectId: "acme-docs-quinn", state: "gone" },
      { part: "stage", projectId: "acme-docs-stage", state: "deleting" },
      { part: "code", state: "pending" },
    ],
  },
  "running-stays": {
    id: "acme-deletion",
    kind: "app_deletion",
    phase: "accepted",
    at: minutesAgo(0),
    acceptedAt: minutesAgo(1),
    steps: [
      { part: "mate", projectId: "acme-docs-quinn", state: "gone" },
      { part: "stage", projectId: "acme-docs-stage", state: "deleting" },
    ],
  },
  waiting: {
    id: "acme-deletion",
    kind: "app_deletion",
    phase: "accepted",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: { step: "delete_project", code: "token_expired", at: minutesAgo(2), origin: "hq" },
    continueBy: "theo",
    steps: [
      { part: "mate", projectId: "acme-docs-quinn", state: "gone" },
      { part: "stage", projectId: "acme-docs-stage", state: "deleting" },
      { part: "code", state: "pending" },
    ],
  },
  stopped: {
    id: "acme-deletion",
    kind: "app_deletion",
    phase: "accepted",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: {
      step: "delete_project",
      code: "insufficientPermissions",
      at: minutesAgo(2),
      origin: "zerops",
      zerops: { words: "Forbidden." },
    },
    offers: ["again"],
    steps: [
      { part: "mate", projectId: "acme-docs-quinn", state: "gone" },
      { part: "stage", projectId: "acme-docs-stage", state: "deleting" },
      { part: "code", state: "pending" },
    ],
  },
  "stopped-token": {
    id: "deletion",
    kind: "app_deletion",
    phase: "accepted",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: { step: "token", code: "token_delete_refused", at: minutesAgo(2), origin: "hq" },
    offers: [],
    steps: [
      { part: "kept_production", projectId: "p-production", name: "production", state: "deleting" },
      { part: "mate", projectId: "p-mate", name: "workspace", state: "pending" },
      { part: "stage", projectId: "p-stage", name: "stage", state: "pending" },
      { part: "code", state: "pending" },
    ],
  },
};
const ACME_OPERATION =
  STATE === "waiting" || STATE === "waiting-other"
    ? {
        ...ACME_DELETIONS.waiting!,
        // HQ offers Continue only to the person it waits for: the viewer, Nina, in `waiting`.
        continueBy: STATE === "waiting" ? "nina" : "theo",
        offers: [STATE === "waiting" ? "continue" : "end"],
      }
    : STATE === "delete-again"
      ? ACME_DELETIONS.stopped
      : STATE === "stopped-member"
        ? { ...ACME_DELETIONS.stopped!, offers: [] }
        : ACME_DELETIONS[STATE];
/** Acme Docs as HQ's structure holds it in each state. */
const HAS_MATE = !NO_MATE && ACME_OPERATION === undefined;
const HAS_STAGE = !CODE_ONLY && STATE !== "plain" && STATE !== "nothing";
const HAS_PRODUCTION = [
  "page",
  "production",
  "slide-confirmed",
  "name-empty",
  "name-differs",
  "name-held",
  "name-matches",
  "all-goes",
  "nothing",
  "start-refused",
  "unread",
  "plan-unread",
  "let-go",
  "running-stays",
].includes(STATE);
const ACME_PROJECT: DeletionProject = {
  appId: "acme",
  name: ACME,
  placements: [
    ...(HAS_MATE ? [{ projectId: QUINN.project.id, kind: "mate" }] : []),
    ...(HAS_STAGE ? [{ projectId: "acme-docs-stage", kind: "stage" }] : []),
    ...(STATE === "plain" ? [{ projectId: "acme-docs-plain", kind: "plain" }] : []),
    ...(HAS_PRODUCTION ? [{ projectId: "acme-docs-live", kind: "production" }] : []),
  ],
  // A Mate still being set up beside Quinn, its project made: the project's one deletion takes it.
  births:
    STATE === "birth-setup"
      ? [
          {
            id: "birth-wren",
            projectId: "acme-docs-wren",
            name: "Wren",
          },
        ]
      : [],
  deleteApp:
    STATE !== "last-member" && STATE !== "page-refused" && STATE !== "stopped-member"
      ? "allowed"
      : "refused",
  keeps: [
    ...(STATE === "plain" ? ["Zerops project"] : []),
    ...(HAS_STAGE ? ["Stage"] : []),
    ...(HAS_PRODUCTION ? ["Production"] : []),
  ],
  records: [],
  deletion: hqOperationOf(ACME_OPERATION, "app_deletion"),
  ...(ACME_OPERATION?.steps === undefined
    ? {}
    : {
        steps: ACME_OPERATION.steps.map((step) =>
          step.part === "stage" && step.projectId !== undefined
            ? { ...step, name: step.projectId }
            : step,
        ),
      }),
};
const PAGE_MATE =
  HAS_MATE && STATE !== "mate-still-works"
    ? { projectId: QUINN.project.id, name: QUINN.project.name }
    : undefined;
const ACME_OFFER = deletionOffer({ mate: PAGE_MATE, project: ACME_PROJECT });
const PAGE_STATE = deletionPageState({
  structureRead: true,
  project: STATE === "page-gone" ? undefined : ACME_PROJECT,
  mate: PAGE_MATE,
  past: STATE === "delete-again" ? ACME_OPERATION?.id : undefined,
});

/** HQ's plan of Acme Docs in each state, for the choices the person set. */
function acmePlan(choices: ReadonlyArray<HqDeletionChoice>): HqDeletionPlan {
  const chosen = (id: string) => choices.find((choice) => choice.id === id)?.fate;
  const parts: Array<HqDeletionPart> = [];
  if (HAS_MATE)
    parts.push({
      part: "mate",
      id: QUINN.project.id,
      name: "acme-docs-quinn",
      fate: "goes",
      may: [],
      line: "The Mate, its workspace and conversations go.",
    });
  if (STATE === "birth-setup")
    parts.push({
      part: "birth",
      id: "birth-wren",
      name: "Wren",
      fate: "goes",
      may: [],
      with: ["acme-docs-wren"],
      line: "The setup stops. What it made goes.",
    });
  const zerops = (part: "plain" | "stage", id: string) => {
    const closed = STATE === "not-admin";
    const fate = closed ? "stays" : (chosen(id) ?? "goes");
    parts.push({
      part,
      id,
      name: id,
      fate,
      may: closed ? [] : ["goes", "stays"],
      ...(closed ? { why: "not_project_admin" } : {}),
      line: closed
        ? "Stays. Only an Admin of this Zerops project can delete it."
        : fate === "goes"
          ? "The project, services and data go."
          : "The project, services and data stay.",
    });
  };
  if (STATE === "plain") zerops("plain", "acme-docs-plain");
  if (HAS_STAGE) zerops("stage", "acme-docs-stage");
  if (HAS_PRODUCTION) {
    const letsGo = STATE === "let-go";
    const fate = chosen("acme-docs-live") ?? "stays";
    parts.push({
      part: "production",
      id: "acme-docs-live",
      name: "acme-docs-live",
      fate,
      may: ["stays", letsGo ? "let_go" : "goes"],
      line:
        fate === "goes"
          ? "The project, services and data go."
          : fate === "let_go"
            ? "Its deploy key is turned off. The Zerops project and services keep running."
            : "Production stays online.",
      ...(fate === "goes" ? { confirm: "slide" as const } : {}),
    });
  }
  const projectStays = parts.some(
    ({ part, fate }) => fate === "stays" && ["plain", "stage", "production"].includes(part),
  );
  for (const repo of ["docs", "web"]) {
    // Stage and Production are pushed from `docs`: it stays while one of them does.
    const pushed = projectStays && repo === "docs";
    const fate = pushed ? "stays" : (chosen(repo) ?? (projectStays ? "stays" : "goes"));
    parts.push({
      part: "repo",
      id: repo,
      name: repo,
      fate,
      may: pushed ? [] : projectStays ? ["stays", "goes"] : ["goes", "stays"],
      ...(pushed ? { why: "pushed_from" } : {}),
      line: pushed
        ? "Stays: Production acme-docs-live deploys from it."
        : fate === "stays"
          ? "The repository stays."
          : "The repository goes, with its history.",
    });
  }
  const nothingStays = parts.every(({ fate }) => fate !== "stays");
  if (nothingStays)
    parts.push({
      part: "setup",
      fate: "goes",
      may: [],
      line: "Setup files go with the project.",
    });
  return {
    appId: "acme",
    act: "app_deletion",
    parts,
    may: { act: "app_deletion", basis: `basis-${JSON.stringify(choices)}` },
    summary: nothingStays
      ? `Delete ${ACME} and its setup.`
      : `Delete the selected parts of ${ACME}.`,
  };
}

/** The fixture answers a question at once, as HQ does over the wire. */
const answer = (held: DeletionReview): DeletionReview =>
  held.answered === held.ask ? held : deletionAnswered(held, held.ask, acmePlan(held.choices));

function pageReview(): DeletionReview {
  const goes = STATE === "let-go" ? "let_go" : "goes";
  const choices: ReadonlyArray<HqDeletionChoice> = [
    ...([
      "production",
      "all-goes",
      "slide-confirmed",
      "name-empty",
      "name-differs",
      "name-held",
      "name-matches",
      "let-go",
    ].includes(STATE)
      ? [{ part: "production", id: "acme-docs-live", fate: goes } as const]
      : []),
    ...(STATE === "stage-stays"
      ? [{ part: "stage", id: "acme-docs-stage", fate: "stays" } as const]
      : []),
    ...(STATE === "code-kept" ? [{ part: "repo", id: "docs", fate: "stays" } as const] : []),
  ];
  const held = answer({ ...deletionReviewFor(undefined, "acme", STATE), choices });
  if (STATE === "start-refused") return answer(deletionAskedAgain(held, true));
  if (STATE === "plan-unread") {
    const line = "Details unavailable. Read the project again.";
    return deletionAnswered(held, held.ask, {
      appId: "acme",
      act: "app_deletion",
      parts: [
        {
          part: "unread",
          fate: "stays",
          may: [],
          why: "unread",
          line: "Not everything in this project could be read.",
        },
      ],
      may: { act: "app_deletion", not: "unread", line },
      summary: line,
    });
  }
  if (STATE === "unread") {
    const again = deletionAskedAgain(held);
    return deletionUnanswered(again, again.ask, {
      invalid: false,
      words: "Not everything in this project could be read. Read it again.",
    });
  }
  const slides = [
    "all-goes",
    "slide-confirmed",
    "name-empty",
    "name-differs",
    "name-matches",
  ].includes(STATE)
    ? deletionPlanView({
        project: ACME_PROJECT,
        plan: acmePlan(choices),
        review: held,
        mateNames: {},
        holdings: HOLDINGS,
      }).rows.flatMap(({ key, slide }) => (slide === undefined ? [] : [[key, slide.says] as const]))
    : [];
  return {
    ...held,
    slid: Object.fromEntries(slides),
    projectName: [
      "all-goes",
      "stage-stays",
      "code-kept",
      "name-held",
      "name-matches",
      "let-go",
    ].includes(STATE)
      ? ACME
      : STATE === "name-differs"
        ? "Acme"
        : "",
  };
}

/** Quinn's deletion as HQ's navigation shows it on its project, in each state the row says. */
const QUINN_DELETIONS: Readonly<Record<string, HqOperation>> = {
  deleting: {
    id: "quinn-deletion",
    kind: "mate_deletion",
    phase: "delete_accepted",
    at: minutesAgo(0),
    acceptedAt: minutesAgo(0),
  },
  waiting: {
    id: "quinn-deletion",
    kind: "mate_deletion",
    phase: "accepted",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: { step: "delete_project", code: "token_expired", at: minutesAgo(2), origin: "hq" },
    continueBy: "theo",
  },
  failed: {
    id: "quinn-deletion",
    kind: "mate_deletion",
    phase: "delete_requested",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: {
      step: "delete_project",
      code: "insufficientPermissions",
      at: minutesAgo(2),
      origin: "zerops",
      zerops: { words: "Forbidden." },
    },
  },
  "failed-hq": {
    id: "quinn-deletion",
    kind: "mate_deletion",
    phase: "delete_requested",
    at: minutesAgo(2),
    acceptedAt: minutesAgo(3),
    failure: { step: "delete_project", code: "project_not_gone", at: minutesAgo(2), origin: "hq" },
  },
};

/** The three Mates, Quinn's project showing `operation`. */
function matesWith(operation: HqOperation | undefined): ReadonlyArray<Candidate> {
  if (operation === undefined) return MATES;
  const hq = QUINN.project.hq;
  if (hq === undefined) return MATES;
  return MATES.map((candidate) =>
    candidate === QUINN
      ? { ...QUINN, project: { ...QUINN.project, hq: { ...hq, operation } } }
      : candidate,
  );
}

function activity(
  candidate: Candidate,
  said: Partial<ZeropsAgentActivity> & { readonly task: string },
): ZeropsAgentActivity {
  return {
    threadId: ThreadId.make(`thread-${candidate.project.id}`),
    kind: "idle",
    status: null,
    face: "idle",
    subject: said.task,
    at: minutesAgo(42),
    snippet: undefined,
    unread: false,
    pausedUntil: undefined,
    threadKey: `${candidate.environmentId}:thread-${candidate.project.id}`,
    ...said,
  };
}

const ACTIVITY = new Map<string, ZeropsAgentActivity>([
  [
    FEN.project.id,
    activity(FEN, {
      task: "Add the changelog page",
      kind: "working",
      face: "working",
      at: minutesAgo(3),
      runSince: minutesAgo(3),
      liveStep: { words: "Running the tests" },
    }),
  ],
  [
    QUINN.project.id,
    activity(QUINN, {
      task: "Index the docs for search",
      snippet: "Search reads the new index; results show in 40 ms.",
      at: minutesAgo(64),
    }),
  ],
  [
    ADA.project.id,
    activity(ADA, {
      task: "Fix the broken links in the guides",
      snippet: "All 14 links point to live pages now.",
      at: minutesAgo(18),
      unread: true,
    }),
  ],
]);

const NINA: ZeropsMateOwner = {
  name: "Nina Hale",
  called: "Nina",
  initials: "NH",
  avatarUrl: null,
  isViewer: true,
};
const THEO: ZeropsMateOwner = {
  name: "Theo Park",
  called: "Theo",
  initials: "TP",
  avatarUrl: null,
  isViewer: false,
};
/** HQ's people by user id, as the live page reads what each is called. */
const PEOPLE: Readonly<Record<string, ZeropsMateOwner>> = { nina: NINA, theo: THEO };
const OWNERS = new Map<string, ZeropsMateOwner>([
  [FEN.project.id, NINA],
  [QUINN.project.id, STATE === "colleague" ? THEO : NINA],
  [ADA.project.id, NINA],
]);

/** The menu at the owner's width, as the app draws it: the project, its three Mates. */
function Menu({ candidates }: { readonly candidates: ReadonlyArray<Candidate> }) {
  return (
    <aside
      className="flex h-screen shrink-0 flex-col border-e border-border bg-sidebar text-sidebar-foreground"
      data-sidebar="sidebar"
      style={{ width: MENU_WIDTH }}
    >
      <SidebarContent>
        <div className="ps-2.25 pe-2 pt-4 pb-1">
          <SidebarZeropsTree
            activeProjectId={ADA.project.id}
            candidates={candidates}
            complete
            getActivity={(item) => ACTIVITY.get(item.project.id)}
            getMateActions={(_item, live) => ({
              muted: false,
              operation: [],
              ...(live?.face === "working" ? { stop: () => {} } : {}),
            })}
            getOwner={(item) => OWNERS.get(item.project.id)}
            onBrowseProjects={() => {}}
            onSelect={() => {}}
            timestampFormat="24-hour"
          />
        </div>
      </SidebarContent>
    </aside>
  );
}

declare global {
  interface Window {
    __deleteHarness?: {
      readonly answer: () => void;
      readonly deleteQuinn: () => void;
      readonly pressed: number;
    };
  }
}

/** Types the name into the surface's last field as a person would: React hears the input. */
function typeInto(form: string, value: string): void {
  const input = [
    ...document.querySelectorAll<HTMLInputElement>(
      `[data-zerops-surface="${form}"] input:not([type="range"])`,
    ),
  ].at(-1);
  if (input === undefined) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function Harness() {
  const [open, setOpen] = useState(true);
  const dialog = STATE !== "menu" && STATE !== "before";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(0);
  const [review, setReview] = useState(pageReview);
  // The menu's state: Quinn's deletion as HQ's navigation shows it.
  const [quinnDeletion, setQuinnDeletion] = useState<HqOperation | undefined>(
    QUINN_DELETIONS[params.get("deletion") ?? (STATE === "menu" ? "deleting" : "")],
  );
  const deletion = mateDeletionOf({
    operation: quinnDeletion,
    status: QUINN.project.status,
  });
  const deletionLine = mateDeletionLine(deletion);
  const failed =
    deletion.kind === "failed" && deletionLine?.kind === "deletion-failed"
      ? { line: deletionLine.text, details: operationFailureDetails(deletion.failure) }
      : undefined;

  useEffect(() => {
    window.__deleteHarness = {
      answer: () => {
        setPending(false);
        setError("Zerops rejected the request (forbidden).");
      },
      deleteQuinn: () => {
        setQuinnDeletion(QUINN_DELETIONS.deleting);
      },
      pressed,
    };
  }, [pressed]);

  useEffect(() => {
    if (!dialog || LAST || STATE === "idle" || STATE === "colleague") return;
    const form = "delete-mate-form";
    const typing = window.setTimeout(() => {
      typeInto(form, "Quinn");
    }, 250);
    const pressing =
      STATE === "deleting" || STATE === "refused"
        ? window.setTimeout(() => {
            document
              .querySelector<HTMLButtonElement>(
                `[data-zerops-surface="${form}"] button[type="submit"]`,
              )
              ?.click();
          }, 450)
        : undefined;
    const refusing =
      STATE === "refused"
        ? window.setTimeout(() => {
            window.__deleteHarness?.answer();
          }, 900)
        : undefined;
    return () => {
      window.clearTimeout(typing);
      if (pressing !== undefined) window.clearTimeout(pressing);
      if (refusing !== undefined) window.clearTimeout(refusing);
    };
  }, [dialog]);

  const owner = OWNERS.get(QUINN.project.id);
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <SidebarProvider className="block w-auto shrink-0 max-md:hidden">
        <Menu
          candidates={
            LAST
              ? ACME_OPERATION === undefined && STATE !== "project"
                ? [QUINN]
                : []
              : matesWith(quinnDeletion)
          }
        />
      </SidebarProvider>
      {PAGE ? (
        <main className="min-w-0 flex-1 overflow-y-auto" data-zerops-surface="delete-page">
          <Page width="column">
            <ZeropsDeletionPage
              state={PAGE_STATE}
              error={null}
              holdings={HOLDINGS}
              review={review}
              onReview={(change) => setReview((held) => answer(change(held)))}
              mate={
                PAGE_STATE.kind === "form" && PAGE_STATE.offer.mate !== undefined
                  ? {
                      projectId: QUINN.project.id,
                      name: QUINN.project.name,
                      services: deleteMateServiceCount(QUINN, QUINN.services),
                    }
                  : undefined
              }
              mateNames={{ [QUINN.project.id]: { name: "Quinn" } }}
              tintOf={() => "sky"}
              canGoBack
              onAgain={() => {}}
              onCancel={() => {}}
              onReturn={() => {}}
              onConfirm={() => {
                setPressed((count) => count + 1);
                setPending(true);
              }}
              pending={pending}
              waiting={
                PAGE_STATE.kind === "standing" && PAGE_STATE.offer.deletion.kind === "waiting"
                  ? {
                      person: deletionWaitingPerson(
                        PEOPLE[PAGE_STATE.offer.deletion.continueBy]?.called,
                      ),
                      press: PAGE_STATE.offer.deletion.press,
                      ...(PAGE_STATE.offer.deletion.yours
                        ? { onContinue: () => {} }
                        : { onEnd: () => {} }),
                    }
                  : undefined
              }
            />
          </Page>
        </main>
      ) : (
        <main className="flex min-w-0 flex-1 items-start justify-center p-10">
          <p className="max-w-md text-body text-muted-foreground">The conversation opens here.</p>
        </main>
      )}
      {!PAGE && dialog && open ? (
        <ZeropsDeleteDialog
          error={error}
          subject="Mate"
          failed={failed}
          name="Quinn"
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setPressed((count) => count + 1);
            setError(null);
            setPending(true);
          }}
          onOpenChange={setOpen}
          open={open}
          pending={pending}
          words={deleteMateWords({
            name: "Quinn",
            environment: QUINN.project.name,
            services: QUINN.services?.hostnames.length,
            owner: owner === undefined || owner.isViewer ? undefined : owner.name,
            stage: STAGE,
            stays:
              ACME_OFFER.kind === "last-mate-only" || ACME_OFFER.kind === "mate"
                ? ACME_OFFER.stays
                : undefined,
          })}
        />
      ) : null}
    </div>
  );
}

openAccountLifetime("design-delete-harness");

// The menu asks the account's projects which environments an application has: none here, the
// fixtures' own structure says them.
const inventoryRegistry = emptyInventoryRegistry();
// The signed-in viewer the menu reads; whose each Mate is stays with `OWNERS`.
const VIEWER = {
  user: { id: "u-harness" },
  activeOrganization: null,
} as unknown as ZeropsSessionValue;

const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      <ZeropsSessionContext.Provider value={VIEWER}>
        <RegistryContext value={inventoryRegistry}>
          <Harness />
        </RegistryContext>
      </ZeropsSessionContext.Provider>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
}) as unknown as AppRouter;

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
