/**
 * A change's review, in the states it really reaches, in both of its frames: the dialog that
 * opens over the conversation and the change's own page.
 *
 * Served by the dev server at `/design-change.html`. It renders the real review with made-up
 * reads and no session, so there is no door to get through and nothing live to disturb.
 * `?review=<id>` shows one state alone, `?review=all` every one (the default); `?theme=dark` the
 * dark palette. `?review=draft` shows the current review alongside the Draft panes.
 * The page's states are `page`, `page-settle` and `page-reading`; `settle` is the
 * dialog's reads landing late, to set its first frame against its settled one. `?release=<id>`
 * opens the release's sheet in that state (`open` the plain one, `journey` reading to live,
 * `reading-play` its wait for HQ's plan through time), its change rows stepping into each change's
 * review and back; `?sheet=change` opens the change's.
 *
 * Fixtures only. Nothing here ships in the app bundle — `design-change.html` is not
 * `index.html`, and no route imports this module.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import type { AppRouter } from "~/router";
import { RegistryContext } from "@effect/atom-react";
import { emptyInventoryRegistry } from "./harnessKit";
import { FixedNowContext } from "~/zerops/useNowMs";

import { SidebarProvider } from "~/components/ui/sidebar";
import {
  CHANGE_KIT_STATES,
  REVIEW_STATES,
  ChangeKitState,
  DraftLookStage,
  ReleaseDialogTry,
  ReviewDialogTry,
  ReviewPageStage,
  ReviewPanelExample,
  ReviewStage,
} from "./reviewHarnessStates";
import { NOW } from "./time.fixtures";
import "../index.css";

const SEARCH = new URLSearchParams(location.search);
const STATE = SEARCH.get("state");
/** `?review=<id>` shows one review state alone; `?review=all` every one. */
const REVIEW = SEARCH.get("review") ?? "all";
/**
 * `?release=<id>`: the release's dialog open as the page loads, in that state of it
 * (`RELEASE_SHEETS`); `open` is the plain release, `journey` one from reading to live.
 */
const RELEASE = SEARCH.get("release");
const RELEASE_STATE =
  RELEASE === null
    ? undefined
    : RELEASE === "open"
      ? "release"
      : RELEASE === "running"
        ? "release-running-steps"
        : RELEASE === "create"
          ? "release-create"
          : RELEASE;
/**
 * `?sheet=change`: the change's sheet open as the page loads; `?sheet=<id>`, one of the review's
 * states standing in the sheet's frame.
 */
const SHEET = SEARCH.get("sheet");
const SHEET_OPEN = SHEET !== null;

function Harness() {
  if (STATE === "P-panel") return <ReviewPanelExample />;
  if (STATE === "P-comments") return <ReviewDialogTry openAtStart state={STATE} />;
  if (STATE === "open-long-conversation") {
    return <ReviewDialogTry openAtStart state="long-conversation" />;
  }
  const state = CHANGE_KIT_STATES.find((entry) => entry.id === STATE);
  if (state !== undefined) return <ChangeKitState state={state} />;
  if (REVIEW === "draft") return <DraftLookStage />;
  const shown =
    REVIEW === "all" ? REVIEW_STATES : REVIEW_STATES.filter((entry) => entry.id === REVIEW);
  return (
    <div className="flex flex-col gap-8 bg-background p-6">
      <ReviewDialogTry
        openAtStart={SHEET_OPEN}
        state={SHEET === null || SHEET === "change" ? undefined : SHEET}
      />
      <ReleaseDialogTry
        openAtStart={RELEASE_STATE !== undefined}
        search={SEARCH}
        state={RELEASE_STATE}
      />
      {shown.map((entry) =>
        entry.page === true ? (
          <ReviewPageStage key={entry.id} label={entry.label}>
            {entry.node}
          </ReviewPageStage>
        ) : (
          <ReviewStage key={entry.id} label={entry.label}>
            {entry.node}
          </ReviewStage>
        ),
      )}
    </div>
  );
}

const inventoryRegistry = emptyInventoryRegistry();

/** A description's markdown asks the account what its commands may do: stand-ins that answer nothing. */
function Standins({ children }: { readonly children: ReactNode }) {
  return <RegistryContext value={inventoryRegistry}>{children}</RegistryContext>;
}

// The review dialog reads the location (a pipeline opened over it), so the harness stands in a
// router of its own.
const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      <SidebarProvider className="block">
        <Standins>
          <Harness />
        </Standins>
      </SidebarProvider>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
}) as unknown as AppRouter;

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <FixedNowContext value={NOW}>
        <RouterProvider router={router} />
      </FixedNowContext>
    </StrictMode>,
  );
}
