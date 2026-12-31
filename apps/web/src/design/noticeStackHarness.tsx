/**
 * The composer's notice stack, the conversation's change and Mate notices, and the new version's.
 *
 * Served by the dev server at `/design-notice-stack.html` (`?theme=dark`). Fixtures only: nothing
 * here ships, and no route imports this module.
 */
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { CpuIcon, PlugZapIcon } from "lucide-react";
import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import type { Reachability } from "@t3tools/client-runtime/zerops/environments";
import {
  navigationStandingLiteral,
  noticeStackLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";

import {
  ComposerBannerStack,
  type ComposerBannerStackItem,
} from "~/components/chat/ComposerBannerStack";
import { mateVoiceBannerItem } from "~/components/chat/EnvironmentConnectionBanner";
import { servicesNotBuiltBannerItem } from "~/components/chat/ServicesNotBuiltBanner";
import { SidebarNewVersionPill } from "~/components/sidebar/SidebarNewVersionPill";
import { Button } from "~/components/ui/button";
import { TooltipProvider } from "~/components/ui/tooltip";
import { MateMessageRow } from "~/components/zerops/MateMessageRow";
import { makeNewVersionNotice } from "~/lib/newVersion";
import { hqPeopleAtom } from "~/state/zerops";
import { mateNoticeVoice } from "~/zerops/mateNoticeVoice";
import { FixedNowContext } from "~/zerops/useNowMs";
import { NOW } from "./time.fixtures";
import { useWantedDoor } from "~/components/chat/ComputerDoorBanner";
import {
  entered,
  fixtureDoor,
  fixtureEntries,
  newBrowser,
  shutByDevice,
  shutFor,
  shutMac,
  view,
} from "./your-computer.fixtures";
import "../index.css";

const CPU: ComposerBannerStackItem = {
  id: "cpu",
  variant: "default",
  icon: <CpuIcon />,
  title: "Fen is under CPU pressure",
};
const REFUSED: ComposerBannerStackItem = {
  id: "refused",
  variant: "error",
  icon: <PlugZapIcon />,
  title: "Couldn't connect to Fen",
  description: "Fen refused the connection.",
  actions: (
    <Button size="md" variant="primary">
      Try again
    </Button>
  ),
};

const WORKER = {
  name: "worker",
  serviceId: "s-worker",
  processId: "p-1",
  code: "zeropsYamlSetupNotFound",
};
const SEARCH = {
  name: "searchindexerworker",
  serviceId: "s-search",
  processId: "p-2",
  code: "commandExec",
};

/** A service of the Mate's project that never built, over the composer: a reader with no Mate to ask. */
function ServicesNotBuilt({
  services,
  label,
  behind = [],
}: {
  readonly services: Parameters<typeof servicesNotBuiltBannerItem>[1];
  readonly label: string;
  readonly behind?: ReadonlyArray<ComposerBannerStackItem>;
}) {
  const item = servicesNotBuiltBannerItem("p-wren", services);
  return <Composer items={[...(item === null ? [] : [item]), ...behind]} label={label} />;
}

const WREN = EnvironmentId.make("notice-stack-wren");

/** A Mate's link over its conversation, in the words and with the presses the app gives them. */
function MateLinkNotice({
  label,
  reachability,
  busy = false,
}: {
  readonly label: string;
  readonly reachability: Reachability;
  readonly busy?: boolean;
}) {
  const voice = mateNoticeVoice({
    reachability,
    conversationShown: true,
    linkHeld: true,
    linkSlow: true,
    mateName: "Wren",
    nowMs: 0,
    operates: true,
  });
  const item = mateVoiceBannerItem({
    environmentId: WREN,
    voice,
    busy,
    onRetry: () => undefined,
    presses: { start: () => undefined, restart: () => undefined },
    projects: <span />,
    projectUrl: "https://app.example.test/project/wren",
  });
  return <Composer items={item === null ? [] : [item]} label={label} />;
}

/** The Mate asked for a computer that closed: the question over the conversation it asked in. */
function ComputerDoorNotice({
  label,
  door,
  runs = [],
}: {
  readonly label: string;
  readonly door: Parameters<typeof shutMac>[0];
  readonly runs?: NonNullable<Parameters<typeof shutMac>[1]>["runs"];
}) {
  const item = useWantedDoor({
    view: view(shutMac({ ...door, wanted: true }, { runs })),
    mateName: "Wren",
    door: fixtureDoor,
    entries: fixtureEntries,
    onAct: () => new Promise(() => undefined),
  });
  return <Composer items={item === null ? [] : [item]} label={label} />;
}

const MATE_LINKS: ReadonlyArray<readonly [string, Reachability]> = [
  ["Its address stops answering: nothing here", { kind: "address-unreachable" }],
  ["Stopped", { kind: "container", container: { level: "inactive", status: "STOPPED" } }],
  ["Failed", { kind: "container", container: { level: "inactive", status: "FAILED" } }],
  ["Not answering", { kind: "not-answering", overdue: true }],
  ["No public address", { kind: "no-address", reason: "no-subdomain" }],
  ["Refused", { kind: "refused-credential" }],
];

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
      <div className="chat-composer-glass-shell relative w-full">
        <div className="chat-composer-glass-host relative z-10 w-full">
          <ComposerBannerStack items={items} />
          <div className="relative z-10 rounded-sheet" data-chat-composer-main-surface="true">
            <div className="px-4 pt-3 pb-12 text-placeholder text-body">
              Describe what you want to build or change…
            </div>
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

/** A newer build heard: the menu's foot says so, over the account row it stands above. */
function NewVersion() {
  useEffect(() => hearLiveBuild("0.15.101+f2a4852"), []);
  return (
    <TooltipProvider>
      <div
        className="flex h-screen bg-background text-foreground"
        data-kit-state={`notice-stack/${state ?? ""}`}
      >
        <div className="flex w-96 flex-col justify-end border-e bg-sidebar p-2">
          <SidebarNewVersionPill />
        </div>
        <div className="min-w-0 flex-1" />
      </div>
    </TooltipProvider>
  );
}

function shown(name: string | null) {
  switch (name) {
    case "N-mate":
      return conversationNotices();
    case "N-new-version":
      return <NewVersion />;
    case "N-services-not-built":
      return (
        <TooltipProvider>
          <div
            className="flex min-h-screen flex-col items-center gap-10 bg-background p-4 text-foreground"
            data-kit-state={`notice-stack/${name}`}
          >
            <ServicesNotBuilt label="One service" services={[WORKER]} />
            <ServicesNotBuilt label="A cause nobody can read" services={[SEARCH]} />
            <ServicesNotBuilt label="Several" services={[WORKER, SEARCH]} />
            <ServicesNotBuilt behind={[CPU]} label="Over another notice" services={[WORKER]} />
          </div>
        </TooltipProvider>
      );
    case "N-computer-door":
      return (
        <TooltipProvider>
          <div
            className="flex min-h-screen flex-col items-center gap-10 bg-background p-4 text-foreground"
            data-kit-state={`notice-stack/${name}`}
          >
            <FixedNowContext value={NOW}>
              <ComputerDoorNotice door={shutFor([entered])} label="Somebody came in" />
              <ComputerDoorNotice
                door={shutByDevice}
                label="It may have been their other computer"
              />
              <ComputerDoorNotice door={shutFor([newBrowser])} label="A new browser gave it work" />
              <ComputerDoorNotice
                door={shutFor([entered], { knows: ["another"] })}
                label="The computer doesn't know this browser"
              />
            </FixedNowContext>
          </div>
        </TooltipProvider>
      );
    case "N-mate-link":
      return (
        <div
          className="flex min-h-screen flex-col items-center gap-6 bg-background p-4 text-foreground"
          data-kit-state={`notice-stack/${name}`}
        >
          {MATE_LINKS.map(([label, reachability]) => (
            <MateLinkNotice key={label} label={label} reachability={reachability} />
          ))}
        </div>
      );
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
