/**
 * The settings nav (`SettingsSidebarNav`) at the owner's 435 px: its sections grouped by whose
 * settings they are, Appearance open, for a made-up viewer in the organization Acme.
 *
 * Served by the dev server at `/design-settings-nav.html` (`?theme=dark`); open it at
 * 1786 × 1000. `?org=none` signed in without an organization: Team and Personas leave the nav.
 * `?page=` another section's path (`/settings/zerops`). `?jump=appear` opens ⌘K's jump box over
 * it with that typed, over a made-up menu (Tea Shop's Mate Nova, its Production and Stage):
 * what it finds of the settings, the account menu's pages and the places.
 * `?share=1` opens the box as files shared to the app do: which Mate gets the photo.
 * Fixtures only: no route imports this module.
 */
import { StrictMode, useEffect, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";

import { DiagnosticsSettingsPanel } from "~/components/settings/DiagnosticsSettings";
import { KeybindingsSettingsPanel } from "~/components/settings/KeybindingsSettings";
import { ProviderSettingsPanel } from "~/components/settings/ProviderSettingsPanel";
import { SettingsBreadcrumb } from "~/components/settings/SettingsBreadcrumb";
import {
  AppearanceSettingsPanel,
  ArchivedThreadsPanel,
  GeneralSettingsPanel,
} from "~/components/settings/SettingsPanels";
import { ZeropsSettings } from "~/components/settings/ZeropsSettings";
import { ProviderUpdatePrimaryNotification } from "~/components/ProviderUpdatePrimaryNotification";
import { SettingsSidebarNav } from "~/components/settings/SettingsSidebarNav";
import { COMMAND_PALETTE_ID } from "~/commandPaletteBus";
import { CommandDialog, CommandDialogPopup } from "~/components/ui/command";
import { Sidebar, SidebarProvider } from "~/components/ui/sidebar";
import {
  chooseJumpItem,
  JumpBoxSharing,
  JumpBoxView,
  useJumpBoxModel,
  useJumpBoxState,
} from "~/components/zerops/JumpBox";
import {
  EMPTY_JUMP_INDEX,
  JUMP_FROM_NOWHERE,
  jumpMateOf,
  type SidebarJumpIndex,
} from "~/components/zerops/JumpBox.logic";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import { legacyStateElement } from "./mount";
import "../index.css";

const params = new URLSearchParams(location.search);
const sections = {
  appearance: AppearanceSettingsPanel,
  general: GeneralSettingsPanel,
  archived: ArchivedThreadsPanel,
  providers: ProviderSettingsPanel,
  diagnostics: DiagnosticsSettingsPanel,
  keybindings: KeybindingsSettingsPanel,
  zerops: ZeropsSettings,
};
const requested = params.get("page")?.split("/").at(-1);
const section =
  requested !== undefined && Object.hasOwn(sections, requested)
    ? (requested as keyof typeof sections)
    : "appearance";
const page = `/settings/${section}` as const;
const Panel = sections[section];
const MENU_WIDTH = 435;

const VIEWER = {
  user: { id: "u-dana" },
  activeOrganization:
    params.get("org") === "none" ? null : { id: "org-acme", name: "Acme", roleCode: "OWNER" },
} as unknown as ZeropsSessionValue;

const JUMP = params.get("jump");
const SHARE = params.has("share");

const INDEX: SidebarJumpIndex = {
  ...EMPTY_JUMP_INDEX,
  mates: [
    jumpMateOf({
      projectId: "tea-nova",
      name: "Nova",
      tint: "olive",
      shape: "squircle",
      projectName: "Tea Shop",
      environmentId: undefined,
      owner: undefined,
      face: "sleep",
      connected: false,
      activity: undefined,
    }),
  ],
  projects: [{ groupId: "tea", name: "Tea Shop", mates: 1 }],
  stops: [
    {
      projectId: "tea-prod",
      groupId: "tea",
      title: "Production",
      projectName: "Tea Shop",
      line: "v1.4.0",
      dot: "ok",
      word: "Production v1.4.0, running",
    },
    {
      projectId: "tea-stage",
      groupId: "tea",
      title: "Stage",
      projectName: "Tea Shop",
      line: "3f9c1b2",
      dot: "ok",
      word: "Stage 3f9c1b2, running",
    },
  ],
};

const NONE_OPENED: ReadonlyArray<string> = [];
const READ_ONLY: ReadonlySet<string> = new Set();

/** ⌘K's jump box with `?jump=` typed; what a choice does is logged, as nothing navigates here. */
function HarnessJump({ text }: { readonly text: string }) {
  const state = useJumpBoxState();
  const { setRawValue } = state;
  useEffect(() => {
    setRawValue(text);
  }, [setRawValue, text]);
  const model = useJumpBoxModel(state, INDEX, { ...JUMP_FROM_NOWHERE, opened: NONE_OPENED });
  const log = (what: string) => {
    console.info(`jump: ${what}`);
  };
  return (
    <CommandDialog open>
      <CommandDialogPopup aria-label="Jump to" data-command-palette="true" id={COMMAND_PALETTE_ID}>
        <JumpBoxView
          model={model}
          onChoose={(item) => {
            chooseJumpItem(item, {
              model,
              close: () => {},
              pages: {
                openMate: (mate) => log(mate.name),
                openProject: log,
                openStop: (stop) => log(stop.projectId),
                openChange: (change) => log(change.key),
                openPage: (page) => log(`${page.to}#${page.hash ?? ""}`),
                newProject: () => log("new project"),
                act: (id) => log(`act ${id}`),
              },
            });
          }}
          onSend={() => {}}
          write={undefined}
        />
      </CommandDialogPopup>
    </CommandDialog>
  );
}

function HarnessSharing() {
  return (
    <CommandDialog open>
      <CommandDialogPopup aria-label="Jump to" data-command-palette="true" id={COMMAND_PALETTE_ID}>
        <JumpBoxSharing
          mates={INDEX}
          onChoose={(item) => {
            console.info(`share: ${item.value}`);
          }}
          readOnlyMates={READ_ONLY}
          sharing="the photo"
        />
      </CommandDialogPopup>
    </CommandDialog>
  );
}

function HarnessPage() {
  return (
    <>
      <SidebarProvider
        className="flex h-dvh"
        style={{ "--sidebar-width": `${String(MENU_WIDTH)}px` } as CSSProperties}
      >
        <Sidebar side="left">
          <SettingsSidebarNav pathname={page} />
        </Sidebar>
        <main className="min-w-0 flex-1 overflow-auto">
          <SettingsBreadcrumb pathname={page} />
          <Panel />
        </main>
      </SidebarProvider>
      <ProviderUpdatePrimaryNotification />
      {SHARE ? <HarnessSharing /> : null}
      {JUMP === null ? null : <HarnessJump text={JUMP} />}
    </>
  );
}

createRoot(document.getElementById("design")!).render(
  <StrictMode>
    {legacyStateElement(
      <HarnessPage />,
      { viewer: VIEWER },
      {
        path: "/settings/$section",
        entry: page,
      },
    )}
  </StrictMode>,
);
