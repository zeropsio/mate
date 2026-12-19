/**
 * The composer's notice stack, the conversation's change and Mate notices, and the new version's.
 *
 * Served by the dev server at `/design-notice-stack.html` (`?theme=dark`). Fixtures only: nothing
 * here ships, and no route imports this module.
 */
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { CpuIcon, EllipsisIcon, PlugZapIcon } from "lucide-react";
import { RegistryContext } from "@effect/atom-react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { AtomRegistry } from "effect/reactivity";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import {
  navigationStandingLiteral,
  noticeStackLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";

import {
  ComposerBannerStack,
  type ComposerBannerStackItem,
} from "~/components/chat/ComposerBannerStack";
import { PreviewPanelShell } from "~/components/RightPanelShell";
import { Button } from "~/components/ui/button";
import { PageBody } from "~/components/ui/page";
import { PageHeader } from "~/components/ui/page-header";
import { ToastProvider } from "~/components/ui/toast";
import { TooltipProvider } from "~/components/ui/tooltip";
import { MateMessageRow } from "~/components/zerops/MateMessageRow";
import { makeNewVersionNotice } from "~/lib/newVersion";
import { hqPeopleAtom } from "~/state/zerops";
import "../index.css";

const CPU: ComposerBannerStackItem = {
  id: "cpu",
  variant: "default",
  layout: "centered",
  icon: <CpuIcon />,
  title: "Fen is under CPU pressure",
};
const REFUSED: ComposerBannerStackItem = {
  id: "refused",
  variant: "error",
  layout: "centered",
  icon: <PlugZapIcon />,
  title: "Couldn't connect to Fen",
  description: "Fen refused the connection.",
  actions: (
    <Button size="md" variant="primary">
      Try again
    </Button>
  ),
};

function Composer({
  items,
  label,
}: {
  readonly items: ComposerBannerStackItem[];
  readonly label: string;
}) {
  return (
    <section className="flex w-full max-w-3xl flex-col gap-2">
      <span className="text-caption font-medium text-muted-foreground">{label}</span>
      <div className="pt-6">
        <ComposerBannerStack className="relative z-0" items={items} />
        <div
          className="relative z-10 w-full overflow-hidden rounded-sheet border border-border bg-card"
          data-chat-composer-main-surface="true"
        >
          <div className="px-4 pt-3 pb-12 text-placeholder text-body">
            Describe what you want to build or change…
          </div>
        </div>
      </div>
    </section>
  );
}

const params = new URLSearchParams(location.search);
const state = params.get("state");

function conversationNotices() {
  const { changes, people, previewFailure } = noticeStackLiterals;
  const [change] = changes;
  const registry = AtomRegistry.make({
    initialValues: [
      [hqPeopleAtom, people],
      [
        shownHqAppChangesAtom,
        {
          [change.appId]: [navigationStandingLiteral(change.number, change.title, change)],
        },
      ],
    ],
  });
  // Keep each fixture seed through the routed state's first render.
  registry.mount(hqPeopleAtom);
  registry.mount(shownHqAppChangesAtom);
  return (
    <RegistryContext value={registry}>
      <TooltipProvider>
        <div
          className="flex min-h-screen justify-center bg-background p-10 text-foreground"
          data-kit-state={`notice-stack/${state}`}
        >
          <div className="w-full min-w-0 max-w-3xl">
            <MateMessageRow
              {...previewFailure}
              markdownCwd={undefined}
              threadRef={undefined}
              skills={[]}
            />
          </div>
        </div>
      </TooltipProvider>
    </RegistryContext>
  );
}

const hearLiveBuild = makeNewVersionNotice("0.15.101+2352cd8");

/** `N-new-version-panel`: a side panel stands inline at the right edge, a page's head in it. */
const WITH_PANEL = state === "N-new-version-panel";

function NewVersion() {
  // Runs after the provider's own effects, which hear the toast.
  useEffect(() => hearLiveBuild("0.15.101+f2a4852"), []);
  return (
    <ToastProvider>
      <div
        className="flex h-screen bg-background text-foreground"
        data-kit-state={`notice-stack/${state ?? ""}`}
      >
        <div className="min-w-0 flex-1" />
        {WITH_PANEL ? (
          <PreviewPanelShell mode="inline" widthStorageKey="mate:design-notice:panel-width">
            <PageBody>
              <PageHeader
                actions={
                  <>
                    <Button size="sm" variant="secondary">
                      Open conversation
                    </Button>
                    <Button aria-label="Lark's menu" size="icon-sm" variant="ghost">
                      <EllipsisIcon aria-hidden="true" />
                    </Button>
                  </>
                }
                size="panel"
                title="Lark"
              />
            </PageBody>
          </PreviewPanelShell>
        ) : null}
      </div>
    </ToastProvider>
  );
}

// The toasts read the conversation in view off the route.
const newVersionRouter = createRouter({
  routeTree: createRootRoute({ component: NewVersion }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

function shown(name: string | null) {
  switch (name) {
    case "N-mate":
      return conversationNotices();
    case "N-new-version":
    case "N-new-version-panel":
      return <RouterProvider router={newVersionRouter} />;
    default:
      return undefined;
  }
}

function Harness() {
  return (
    <div className="flex min-h-screen flex-col items-center gap-10 bg-background p-10 text-foreground">
      <Composer items={[CPU]} label="One notice" />
      <Composer items={[REFUSED, CPU]} label="Two notices" />
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  const notice = shown(state);
  if (notice !== undefined) {
    document.documentElement.classList.toggle("dark", params.get("theme") === "dark");
  }
  createRoot(host).render(<StrictMode>{notice ?? <Harness />}</StrictMode>);
}
