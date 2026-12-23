/**
 * A design open beside the running app, for `app.flow.tsx`: the made-up roaster's checkout design
 * with a page of Juno's app on its canvas, as `design.json`'s live pages name it, and the
 * conversation's addresses saying where that page runs now. The page is a static one this folder
 * serves (`app-page.htm`): the Home screen as a first build made it.
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { DesignText } from "@t3tools/shared/design/model";

import { AddLivePage } from "~/components/zerops/designs/app/AddLivePage";
import { BuildThis } from "~/components/zerops/designs/app/BuildThis";
import { CompareView, type CompareMode } from "~/components/zerops/designs/app/CompareView";
import { DesignAppProvider } from "~/components/zerops/designs/app/DesignApp";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import { DesignPanelView } from "~/components/zerops/designs/panel/DesignPanelView";
import { DrawnDesign } from "~/components/zerops/designs/panel/DrawnDesign";
import type { DesignSource } from "~/components/zerops/designs/source";

import { memoryWrite, noAssets, textOf } from "./canvas.fixtures";

import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";
import { NOW } from "./time.fixtures";

const ignore = () => undefined;
const JUNO = { projectId: "design-juno", name: "Juno" };
const FROM = { kind: "conversation", mateProjectId: JUNO.projectId } as const;

/** The built page, served by the dev server beside this file. */
const PAGE_URL = new URL("./app-page.htm?no-inline", import.meta.url).href;

const devCopy: AppAddress = {
  key: "appdev-a001-3000.prg1.zerops.app",
  host: "appdev-a001-3000.prg1.zerops.app",
  url: PAGE_URL,
  place: "draft",
  kind: "dev",
  mate: JUNO,
  part: "appdev",
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Dev · appdev",
  line: ["Dev", "appdev"],
  versionKey: undefined,
};

const asleepDraft: AppAddress = {
  key: "apppool-3-3000.prg1.zerops.app",
  host: "apppool-3-3000.prg1.zerops.app",
  url: "https://apppool-3-3000.prg1.zerops.app",
  place: "draft",
  kind: "draft",
  mate: JUNO,
  part: "apppool",
  change: { number: 3, part: "appstage" },
  state: "live",
  answers: "unknown",
  open: false,
  listed: true,
  sleep: "asleep",
  tab: "Draft #3",
  line: ["Draft", "A warmer home page", "#3"],
  versionKey: undefined,
};

interface LivePageEntry {
  readonly id: string;
  readonly service?: string;
  readonly path?: string;
  /** A page of another site instead. */
  readonly url?: string | null;
  readonly screen?: string;
  readonly x?: number;
  readonly y?: number;
}

const filesWith = (live: ReadonlyArray<LivePageEntry>): ReadonlyMap<string, DesignText> => {
  const files = new Map(PANEL_DESIGN_FILES[CHECKOUT_PATH]);
  files.set(
    "design.json",
    textOf(
      "design.json",
      `${JSON.stringify({ name: "Checkout", live: live.map((page) => ({ width: 1440, height: 900, ...page })) }, null, 2)}\n`,
    ),
  );
  return files;
};

/** The page built from Home, as design.json pairs it. */
const BUILT_HOME = {
  id: "built-home",
  service: "app",
  path: "/",
  url: null,
  screen: "home.html",
  title: null,
  placed: false,
  x: 0,
  y: 0,
  width: 1440,
  height: 900,
} as const;

export interface AppScene {
  readonly source: DesignSource;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly session: () => DesignSessionStore | null;
  readonly onSession: (session: DesignSessionStore) => void;
  /** The comparison of Home and its built page, open over the canvas. */
  readonly compare?: CompareMode;
}

/** The open design's tab, wide, with the app beside it. */
export function AppSceneView(scene: AppScene) {
  return (
    <DesignAppProvider
      value={{
        addresses: scene.addresses,
        from: FROM,
        groupId: undefined,
        openSite: ignore,
        drawAsScreen: ignore,
        compare: ignore,
      }}
    >
      <DesignPanelView
        looks={[]}
        canvas={
          <div className="relative flex min-h-0 flex-1 flex-col">
            <DrawnDesign
              acts={<BuildThis onBuild={ignore} screen="home.html" />}
              asked={null}
              mate="Juno"
              onAsk={ignore}
              onBack={ignore}
              onPoint={ignore}
              onSession={scene.onSession}
              onShown={ignore}
              pageTool={<AddLivePage session={scene.session} />}
              source={scene.source}
            />
            {scene.compare === undefined ? null : (
              <CompareView
                assets={noAssets}
                files={scene.source.files}
                mode={scene.compare}
                onClose={ignore}
                onFix={ignore}
                page={BUILT_HOME}
              />
            )}
          </div>
        }
        drawers={() => null}
        onMove={async () => null}
        list={{ state: "reading" }}
        mate="Juno"
        now={NOW}
        onOpen={ignore}
        onStart={async () => null}
        onWayIn={ignore}
        open={scene.source}
        picture={() => null}
        wayIn="list"
      />
    </DesignAppProvider>
  );
}

/** One state: the design in memory, written as the Mate writes it, and the app's addresses. */
function appScene(
  live: ReadonlyArray<LivePageEntry>,
  addresses: ReadonlyArray<AppAddress>,
  compare?: CompareMode,
): AppScene {
  let files = filesWith(live);
  let session: DesignSessionStore | null = null;
  const sourceNow = (): DesignSource => ({
    path: CHECKOUT_PATH,
    state: "live",
    files,
    assets: noAssets,
    mayEdit: true,
    write,
    putAsset: async (file) => `assets/${file.name}`,
    hands: [],
  });
  const write = memoryWrite(
    () => files,
    (next) => {
      files = next;
      session?.getState().sync(sourceNow());
    },
  );
  return {
    source: sourceNow(),
    addresses,
    session: () => session,
    ...(compare === undefined ? {} : { compare }),
    onSession: (store) => {
      session = store;
    },
  };
}

export const appScenes = {
  page: appScene([{ id: "page-1", service: "app", path: "/", x: 0, y: 1100 }], [devCopy]),
  asleep: appScene([{ id: "page-1", service: "app", path: "/", x: 0, y: 1100 }], [asleepDraft]),
  "not-running": appScene([{ id: "page-1", service: "api", path: "/", x: 0, y: 1100 }], [devCopy]),
  web: appScene([{ id: "page-1", url: "https://example.com/", x: 0, y: 1100 }], [devCopy]),
  paired: appScene([BUILT_HOME], [devCopy]),
  "compare-side": appScene([BUILT_HOME], [devCopy], "side"),
  "compare-slider": appScene([BUILT_HOME], [devCopy], "slider"),
  "compare-difference": appScene([BUILT_HOME], [devCopy], "difference"),
};
