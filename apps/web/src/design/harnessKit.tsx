import {
  mateStandingRows,
  mateStandingStrip,
} from "~/components/zerops/SidebarProjectReview.logic";
import type { HqPreview } from "@t3tools/shared/hqChanges";
import type { MateFlowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { changeWorkKey } from "@t3tools/client-runtime/data";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";

export {
  acceptingAlreadyBuiltLiteral,
  baseStandingLiterals,
  failedDraftTold,
  failedDraftWaiting,
  newerDraftReader,
  readyDraftReader,
  rebuildingPreviewLiteral,
  theoStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";

/**
 * The kit on the design harness's own page, where no app runs: the components and the harness's
 * pages as flows, its view in the address like `/kit`'s. Fixtures only: no account, no Mate.
 */
import "../index.css";

import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { accountReadsAtom, makeAccountStore } from "@t3tools/client-runtime/data";
import { fixtureOrganization, liveProjects, ORG } from "@t3tools/client-runtime/data/fixtures";
import { AtomRegistry } from "effect/reactivity";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { TooltipProvider } from "~/components/ui/tooltip";
import { kitSearchQuery, validateKitSearch, type KitSearch } from "~/kit/kitAppearance";
import { KIT_FLOWS } from "~/kit/kitFlows";
import { KitPage } from "~/kit/KitPage";

const readSearch = (): KitSearch =>
  validateKitSearch(Object.fromEntries(new URLSearchParams(location.search)));

/** The empty roster the legacy pages use beside their own fixture facts. */
export function emptyInventoryRegistry(registry = AtomRegistry.make()): AtomRegistry.AtomRegistry {
  const store = makeAccountStore(registry);
  for (const input of liveProjects(ORG, [])) store.dispatch(input);
  registry.set(accountReadsAtom, {
    organization: fixtureOrganization(ORG),
    data: store.data,
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  return registry;
}

function HarnessKit() {
  const [search, setSearch] = useState(readSearch);
  // Back and forward move between the kit's pages as on `/kit`.
  useEffect(() => {
    const onPop = () => setSearch(readSearch());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return (
    <KitPage
      flows={KIT_FLOWS}
      onSearchChange={(next, mode) => {
        const query = kitSearchQuery(next);
        const address = `${location.pathname}${query === "" ? "" : `?${query}`}`;
        if (mode === "push") history.pushState(null, "", address);
        else history.replaceState(null, "", address);
        setSearch(next);
      }}
      search={search}
    />
  );
}

export function mountHarnessKit() {
  const router = createRouter({
    routeTree: createRootRoute({ component: HarnessKit }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  document.title = "Mate — Kit";

  const host = document.getElementById("design");
  if (host) {
    createRoot(host).render(
      <StrictMode>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </StrictMode>,
    );
  }
}

export interface StandingScenario {
  readonly label: string;
  readonly changes: ReadonlyArray<MateFlowChange>;
  readonly mateName?: string;
  readonly viewerUserId?: string;
  /** Who owns the Mate: Dana unless named; null for an automated Mate, which no person owns. */
  readonly ownerUserId?: string | null;
  readonly related?: ReadonlyArray<MateFlowChange>;
  readonly previews?: ReadonlyArray<HqPreview> | undefined;
}

const fixturePeople: Readonly<Record<string, string>> = {
  ada: "Ada K.",
  dana: "Dana",
  sam: "Sam R.",
  "u-sam": "Sam R.",
};

export function standingFixture(scenario: StandingScenario) {
  const mateName = scenario.mateName ?? "Wren";
  const userId = scenario.viewerUserId ?? "dana";
  const ownerId = scenario.ownerUserId === undefined ? "dana" : scenario.ownerUserId;
  const ownerName = ownerId === null ? undefined : (fixturePeople[ownerId] ?? ownerId);
  const rows = mateStandingRows(
    scenario.changes,
    {
      mateName,
      userId,
      person: (id) => fixturePeople[id],
      clock: (time) => time.slice(11, 16),
      relatedChange: (repo, number) =>
        scenario.related?.find((change) => change.repo === repo && change.number === number),
    },
    "pill",
    undefined,
    scenario.previews,
    fixtureWorkAsks(scenario.changes),
  );
  return {
    mateName,
    ownerName,
    rows,
    strip: mateStandingStrip(rows, mateName),
  };
}
export function fixtureWorkAsks(
  changes: ReadonlyArray<MateFlowChange>,
): ReadonlyMap<string, HqWorkAsk> {
  return new Map(
    changes.flatMap((change) =>
      change.asks === true
        ? [[changeWorkKey(change.repo, change.number), { kind: "review", since: change.updatedAt }]]
        : [],
    ),
  );
}
