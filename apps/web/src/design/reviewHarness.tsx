/**
 * The conversation's header review door and the project's Review and Release examples.
 *
 * Served by the dev server at `/design-review.html` (`?theme=dark`, `?open=Orbit` opens Orbit's
 * popover, `?live=1500` changes Orbit's list on its own). Rows stand on the menu's ground as the menu draws them; the buttons under them change
 * a project's items live, so the count's roll, a tag's arrival and an item leaving an open
 * popover can be watched. Fixtures only, with invented names: nothing here ships.
 *
 */
import { mateWorkRows } from "@t3tools/client-runtime/zerops";
import { EnvironmentId } from "@t3tools/contracts";
import type { HqMateWork, HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  mateWorkLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import {
  pillStandingStates,
  standingFixture,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { conversationReadOnly } from "~/components/ChatView.logic";
import { Row as KitRow } from "~/components/ui/row";
import { Button } from "~/components/ui/button";
import { MateFace } from "~/components/zerops/primitives";
import {
  menuStandingItem,
  crewTaskReviewItem,
  HeaderReviewDoor,
  ProjectReviewMarks,
  ProjectReviewTags,
  type ProjectReviewItem,
} from "~/components/zerops/SidebarProjectReview";
import { mateHeaderReview } from "~/components/zerops/SidebarProjectReview.logic";
import { ZeropsNextStepStrip } from "~/components/zerops/ZeropsNextStepBanner";
import { ZeropsReadOnlyConversationFooter } from "~/components/zerops/ZeropsReadOnlyConversationFooter";
import { TooltipProvider } from "~/components/ui/tooltip";
import { ReviewContext, reviewTargetKey, type OpenReview } from "~/zerops/review";
import { releaseProgressOf } from "~/zerops/putLive.logic";
import "../index.css";

const params = new URLSearchParams(location.search);
const OPEN = params.get("open");
const ONLY_STATE = params.get("state");
/** Orbit's changes come and go on their own every `live` ms, so an open popover can be watched. */
const LIVE = Number(params.get("live") ?? 0);

const productionProgress = (state: string) => {
  const operation =
    state === "release-making"
      ? {
          id: "production-birth",
          kind: "put_live",
          phase: "project_requested",
          acceptedAt: "2026-11-24T10:00:00Z",
          at: "2026-11-24T10:00:00Z",
        }
      : undefined;
  const inFlight =
    state === "release-running" ? "v0.1.1" : state === "release-rollback" ? "v0.1.2" : undefined;
  return releaseProgressOf({
    putLive: operation,
    inFlight,
    rollbacks: new Map([["v0.1.2", "v0.1.0"]]),
  });
};

const pull = (repo: string, number: number, title: string): HqNavigationChange => ({
  ...navigationStandingLiteral(number, title, standingLiterals.mergeableAuthor),
  repo,
  mateProjectId: `mate-${repo}`,
});
const names: Readonly<Record<string, string>> = { ada: "Ada K.", sam: "Sam R.", dana: "Dana L." };
function itemOf(
  change: HqNavigationChange,
  groupId: string,
  by: NonNullable<ProjectReviewItem["by"]>,
  among: ReadonlyArray<HqNavigationChange> = [],
  userId = "dana",
): ProjectReviewItem {
  return menuStandingItem({
    change,
    among,
    groupId,
    by,
    reader: {
      mateName: by.name,
      userId,
      person: (id) => names[id],
      clock: (at) => at,
    },
  })!;
}

const NOVA = { name: "Nova", tint: "violet", shape: "clover" } as const;
const PIP = { name: "Pip", tint: "sky", shape: "gem", ownerName: "Tomas" } as const;
const ORBIT_PULLS = [
  pull("appdev", 12, "Add a due date to each todo and sort the list by it"),
  pull("apidev", 3, "Rate-limit the public API"),
  pull("appdev", 14, "Archive finished todos after a week"),
  pull("appdev", 15, "Translate the settings page"),
];
const orbitItem = (index: number): ProjectReviewItem => {
  const source = ORBIT_PULLS[index % ORBIT_PULLS.length]!;
  return itemOf(
    {
      ...source,
      number: source.number + Math.floor(index / ORBIT_PULLS.length) * 100,
      ...(index % 2 === 1 ? standingLiterals.mergeableReader : standingLiterals.mergeableAuthor),
    },
    "orbit",
    index % 2 === 1 ? PIP : NOVA,
    ORBIT_PULLS,
  );
};
const CREW_TASK = crewTaskReviewItem({
  environmentId: EnvironmentId.make("environment-orbit"),
  taskId: "task-7",
  title: "Write the scoring rules",
  by: { name: "Sid", tint: "amber", shape: "seal", crewOf: "Nova" },
  asks: true,
});

const WREN = { name: "Wren", tint: "olive", shape: "gem" } as const;

const limitedItem = (
  viewer: "dana" | "ada",
  groupId: string,
  by: typeof NOVA | typeof WREN,
  number: number,
  title: string,
  asked: boolean,
): ProjectReviewItem => {
  const answer = asked
    ? viewer === "ada"
      ? standingLiterals.mergeableMergerAsked
      : standingLiterals.mergeableAuthorHasAsked
    : viewer === "ada"
      ? standingLiterals.mergeableOtherMerger
      : standingLiterals.mergeableAuthorMayAsk;
  return itemOf(
    {
      ...pull("appdev", number, title),
      ...answer,
      mergeCandidates: ["ada", "sam"],
      ...(asked ? { asked: { userId: "ada", at: "2026-11-16T09:00:00Z" } } : {}),
    },
    groupId,
    by,
    [],
    viewer,
  );
};

const colleagueItem = (number: number, title: string): ProjectReviewItem =>
  itemOf(
    {
      ...pull("appdev", number, title),
      ...standingLiterals.mergeableReader,
    },
    "grove",
    { ...WREN, ownerName: "Sam R." },
  );

const LIMITED_PROJECTS: ReadonlyArray<Project> = [
  {
    id: "tea",
    name: "Tea",
    mate: "Nova",
    tint: "violet",
    items: [
      limitedItem("dana", "tea", NOVA, 21, "Add a gift note to the checkout", true),
      limitedItem("dana", "tea", NOVA, 22, "Show delivery days on the cart", false),
      limitedItem("dana", "tea", WREN, 23, "Tidy the tea list on small screens", false),
    ],
    release: undefined,
  },
  {
    id: "saucer",
    name: "Saucer",
    mate: "Wren",
    tint: "olive",
    items: [limitedItem("dana", "saucer", WREN, 4, "Round the product pictures", false)],
    release: undefined,
  },
  {
    id: "kettle",
    name: "Kettle",
    mate: "Wren",
    tint: "olive",
    items: [
      limitedItem("dana", "kettle", WREN, 7, "New colours for the landing page", true),
      limitedItem("dana", "kettle", WREN, 9, "Bigger buttons in the footer", true),
    ],
    release: undefined,
  },
  {
    id: "harbor",
    name: "Harbor",
    mate: "Nova",
    tint: "violet",
    items: [
      limitedItem("ada", "harbor", NOVA, 31, "Sort the ports by country", false),
      limitedItem("ada", "harbor", WREN, 32, "Redraw the harbor map legend", true),
    ],
    release: undefined,
  },
  {
    id: "grove",
    name: "Grove",
    mate: "Wren",
    tint: "olive",
    items: [
      colleagueItem(51, "Plant list with photos"),
      colleagueItem(52, "Opening hours in the footer"),
    ],
    release: undefined,
  },
  {
    id: "moor",
    name: "Moor",
    mate: "Wren",
    tint: "olive",
    items: [],
    release: { waiting: 2, atLeast: false, quiet: true },
  },
];

interface Project {
  readonly id: string;
  readonly name: string;
  readonly mate: string;
  readonly tint: "violet" | "coral" | "olive";
  readonly items: ReadonlyArray<ProjectReviewItem>;
  readonly release:
    | { readonly waiting: number; readonly atLeast: boolean; readonly quiet?: true }
    | undefined;
}

function Row({ project }: { readonly project: Project }) {
  return (
    <div className="flex items-start">
      <KitRow
        className="flex-1"
        lead={<MateFace shape="clover" size={32} state="idle" tint={project.tint} />}
        line="Merged the due dates; the list sorts by them now."
        meta="3m"
        size="lg"
        title={
          <>
            {project.name}{" "}
            <span className="font-normal text-sidebar-muted-foreground">· {project.mate}</span>
          </>
        }
      />
      <span className="ms-3 me-3.5 flex h-15.75 items-center">
        <ProjectReviewTags
          groupId={project.id}
          items={project.items}
          projectName={project.name}
          release={project.release}
        />
      </span>
    </div>
  );
}

const workStates: Readonly<
  Record<
    string,
    { label: string; work: HqMateWork; changes: ReadonlyArray<HqNavigationChange>; linked: boolean }
  >
> = {
  "P-list": {
    label: "Work in the list",
    work: {
      ...mateWorkLiterals.list,
      lines: [
        { ...mateWorkLiterals.list.lines[0], address: "https://footer-fix.example.test/" },
        mateWorkLiterals.list.lines[1],
      ],
    },
    changes: mateWorkLiterals.listChanges,
    linked: true,
  },
  "P-inventory-only": {
    label: "Inventory only",
    work: mateWorkLiterals.footer,
    changes: [],
    linked: true,
  },
  "P-working-drafts": {
    label: "Two working drafts",
    work: mateWorkLiterals.footer,
    changes: mateWorkLiterals.workingDrafts,
    linked: true,
  },
  "P-list-offline": {
    label: "Work last seen",
    work: mateWorkLiterals.offline,
    changes: mateWorkLiterals.listChanges,
    linked: false,
  },
};

function Harness() {
  if (ONLY_STATE === null) return <ProjectReviews />;
  if (ONLY_STATE === "single-working-draft") return <WorkingDraftDoors />;
  const progress = productionProgress(ONLY_STATE);
  if (progress !== undefined)
    return (
      <div
        className="flex min-h-screen flex-col items-start gap-12 bg-background p-10"
        data-kit-state={`review/${ONLY_STATE}`}
      >
        <div className="flex h-9 items-center">
          <MateFace size={24} state="idle" tint="olive" />
          <span className="ms-2 font-medium">Wren</span>
          <HeaderReviewDoor groupId="app" review={undefined} progress={progress} />
        </div>
      </div>
    );
  const fixture = workStates[ONLY_STATE];
  const scenario = fixture ?? pillStandingStates[ONLY_STATE];
  if (scenario === undefined) return <ProjectReviews />;
  const { mateName, ownerName, rows, strip } = standingFixture(scenario);
  const readAlong = conversationReadOnly({
    mateName,
    owner: ownerName === undefined ? undefined : { isViewer: false, called: ownerName },
    readOnly: true,
    reason: undefined,
  });
  const inventory = mateWorkRows(fixture?.work, scenario.changes, fixture?.linked ?? true, {
    projectId: "mate-wren",
    name: mateName,
  });
  return (
    <TooltipProvider>
      <div
        className="flex min-h-screen flex-col items-start gap-44 bg-background p-10 text-foreground"
        data-kit-state={`review/${ONLY_STATE}`}
      >
        <div className="flex h-9 items-center">
          <MateFace size={24} state="idle" tint="olive" />
          <span className="ms-2 font-medium">{mateName}</span>
          <HeaderReviewDoor
            defaultOpen={fixture !== undefined && ONLY_STATE !== "P-inventory-only"}
            groupId="app"
            onOpenAddress={() => {}}
            review={mateHeaderReview(
              rows,
              mateName,
              fixture === undefined
                ? undefined
                : {
                    rows: inventory.notDraftYet,
                    mateName,
                    lastSeen: inventory.lastSeen?.slice(11, 16) ?? null,
                  },
            )}
          />
        </div>
        {ONLY_STATE === "P-colleague" && strip !== undefined && readAlong !== null ? (
          <div className="w-full max-w-3xl rounded-card border border-rule">
            <ZeropsReadOnlyConversationFooter
              change={<ZeropsNextStepStrip onOpen={() => {}} strip={strip} tint="olive" />}
              environmentId={EnvironmentId.make("environment-wren")}
              pendingApprovals={[]}
              pendingUserInputs={[]}
              readOnly={readAlong}
            />
          </div>
        ) : null}
      </div>
    </TooltipProvider>
  );
}

function WorkingDraftDoors() {
  const [opened, setOpened] = useState<string>();
  const changes = [navigationStandingLiteral(3, "Add the contact page", standingLiterals.working)];
  const { mateName, rows } = standingFixture({ changes, label: "One working Draft" });
  const items = changes.flatMap((change) => {
    const item = menuStandingItem({
      change,
      among: changes,
      groupId: "app",
      by: undefined,
      reader: { mateName, person: () => undefined, clock: (at) => at },
    });
    return item === undefined ? [] : [item];
  });
  return (
    <TooltipProvider>
      <ReviewContext value={(target) => setOpened(reviewTargetKey(target))}>
        <div
          className="min-h-screen bg-background p-10"
          data-kit-state="review/single-working-draft"
        >
          <div className="flex h-9 items-center">
            <MateFace size={24} state="working" tint="olive" />
            <span className="ms-2 font-medium">{mateName}</span>
            <HeaderReviewDoor groupId="app" review={mateHeaderReview(rows, mateName)} />
          </div>
          <div className="mt-6 flex w-[435px] items-center gap-2 rounded-card bg-sidebar px-3 py-2">
            <MateFace size={32} state="working" tint="olive" />
            {mateName}
            <ProjectReviewMarks
              groupId="app"
              projectName="Sprig"
              items={items}
              release={undefined}
            />
          </div>
          <output className="mt-3 block text-muted-foreground">{opened}</output>
        </div>
      </ReviewContext>
    </TooltipProvider>
  );
}

function ProjectReviews() {
  const [orbit, setOrbit] = useState(3);
  const [crew, setCrew] = useState(true);
  const [release, setRelease] = useState(true);
  const [opened, setOpened] = useState("nothing yet");
  const openReview: OpenReview = (target) => setOpened(reviewTargetKey(target));
  const orbitItems = Array.from({ length: orbit }, (_, index) => orbitItem(index));
  const projects: ReadonlyArray<Project> = [
    {
      id: "orbit",
      name: "Orbit",
      mate: "Nova",
      tint: "violet",
      items: crew ? [...orbitItems, CREW_TASK] : orbitItems,
      release: release ? { waiting: 3, atLeast: false } : undefined,
    },
    {
      id: "lumen",
      name: "Lumen storefront",
      mate: "Rook",
      tint: "coral",
      items: [
        itemOf(pull("shopdev", 8, "Show stock on the product page"), "lumen", {
          name: "Rook",
          tint: "coral",
          shape: "clover",
        }),
      ],
      release: undefined,
    },
    {
      id: "quay",
      name: "Quay",
      mate: "Wren",
      tint: "olive",
      items: [],
      release: { waiting: 12, atLeast: true },
    },
    ...LIMITED_PROJECTS,
  ];
  useEffect(() => {
    if (LIVE <= 0) return;
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      setOrbit([3, 2, 3, 4][step % 4]!);
    }, LIVE);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (OPEN === null) return;
    const tag = document.querySelector<HTMLButtonElement>(
      `[data-zerops-surface="sidebar-project-review"][aria-label$="in ${OPEN}"]`,
    );
    tag?.click();
  }, []);
  return (
    <ReviewContext value={openReview}>
      <div className="flex min-h-screen gap-8 bg-background p-8 text-foreground">
        <div
          style={{ width: 435 }}
          className="flex flex-col gap-0.5 rounded-card bg-sidebar p-2 text-sidebar-foreground"
          data-harness="menu"
        >
          {projects.map((project) => (
            <Row key={project.id} project={project} />
          ))}
          <div
            className="mt-6 flex flex-col items-start gap-2 px-2 pb-2"
            data-harness="header-doors"
          >
            {LIMITED_PROJECTS.map((project) => (
              <div className="flex h-9 items-center gap-1" key={project.id}>
                <span className="w-16 text-caption text-sidebar-muted-foreground">
                  {project.name}
                </span>
                <ProjectReviewTags
                  groupId={project.id}
                  items={project.items}
                  projectName={project.name}
                  release={project.release}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 text-body">
          <p>Opened: {opened}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="xs" variant="secondary" onClick={() => setOrbit((n) => n + 1)}>
              + change
            </Button>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => setOrbit((n) => Math.max(0, n - 1))}
            >
              − change
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setCrew((on) => !on)}>
              crew task
            </Button>
            <Button size="xs" variant="secondary" onClick={() => setRelease((on) => !on)}>
              release
            </Button>
          </div>
        </div>
      </div>
    </ReviewContext>
  );
}

const host = document.getElementById("design");
if (ONLY_STATE === "open-long-conversation") {
  void import("./changeHarness");
} else if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
