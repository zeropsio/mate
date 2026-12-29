"use client";

import { useNavigate, useParams } from "@tanstack/react-router";
import {
  Suspense,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAtomValue } from "@effect/atom-react";

import { useTheme } from "../hooks/useTheme";
import { afterPaint } from "../lib/afterPaint";
import { appLazy } from "../lib/appChunks";
import { useRecordMateOpened } from "../zerops/matesOpened";
import { useRecordOrganizationOpened } from "../zerops/organizationsOpened";
import { keepBoxWords } from "../zerops/boxWords";
import { useCoversConversation, useFoldsForAsk } from "../zerops/inFront";
import { useMateReach } from "../zerops/useMateReadOnly";
import { onOpenCommandPalette } from "../commandPaletteBus";
import { dropWaitingFiles, filesWait, useFilesAskForMate } from "../sharedFiles";
import { isTerminalFocused } from "../lib/terminalFocus";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { resolveThreadRouteTarget } from "../threadRoutes";
import { reduceCommandPaletteUiState, type SearchOverlayMode } from "./CommandPalette.logic";
import { panelDraws } from "./zerops/panelDoors.logic";
import { slashKeyOpensJumpBox } from "./zerops/jumpSlash";
import { useOrganizationKeys } from "./zerops/OrganizationKeys";
import { primaryServerKeybindingsAtom } from "../state/server";
import { resolveShortcutCommand } from "../keybindings";
import { CommandDialog } from "./ui/command";
import { ConnectAppHost } from "./assistants/ConnectAppHost";
import { ComposerHandleContext } from "../composerHandleContext";
import type { ChatComposerHandle } from "./chat/ChatComposer";
import { noticeDoor } from "~/lib/notices";
import { APPEARANCE_OPTIONS, notifyThemeSaveFailure } from "./appearanceOptions";

/** The palette itself (`CommandPaletteDialog.tsx`): its code loads on its first opening. */
const CommandPaletteDialog = appLazy(() =>
  import("./CommandPaletteDialog").then((module) => ({ default: module.CommandPaletteDialog })),
);

const OVERLAY_MODE_BY_COMMAND = {
  "commandPalette.toggle": "command",
  "filePicker.toggle": "files",
  "projectSearch.toggle": "content",
} as const satisfies Partial<Record<string, SearchOverlayMode>>;

function overlayModeForCommand(command: string | null): SearchOverlayMode | null {
  if (command === null) return null;
  return command in OVERLAY_MODE_BY_COMMAND
    ? OVERLAY_MODE_BY_COMMAND[command as keyof typeof OVERLAY_MODE_BY_COMMAND]
    : null;
}

export function CommandPalette({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reduceCommandPaletteUiState, {
    open: false,
    mode: "command",
  });
  const setOpen = useCallback((open: boolean) => dispatch({ _tag: "SetOpen", open }), []);
  // The palette's code loads on its first opening, and stays for the closing's animation.
  const [opened, setOpened] = useState(false);
  if (state.open && !opened) setOpened(true);
  const toggleMode = useCallback(
    (mode: SearchOverlayMode) => dispatch({ _tag: "ToggleMode", mode }),
    [],
  );
  useRecordMateOpened();
  useRecordOrganizationOpened();
  // It goes away for something else than its person's closing: words to a Mate wait at that Mate.
  const fold = useCallback(() => {
    keepBoxWords();
    setOpen(false);
  }, [setOpen]);
  useOrganizationKeys(fold);
  // Asking which Mate gets shared files, it stays: closed, it drops them.
  const asksForFiles = state.open && state.mode === "share";
  useFoldsForAsk(state.open && !asksForFiles, fold);
  useCoversConversation(asksForFiles);
  const navigate = useNavigate();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { appearanceMode, setAppearanceMode } = useTheme();
  const composerHandleRef = useRef<ChatComposerHandle | null>(null);
  const routeTarget = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  const routeThreadRef = routeTarget?.kind === "server" ? routeTarget.threadRef : null;
  const filesDrawn = panelDraws(
    { kind: "file" },
    useMateReach(routeThreadRef?.environmentId ?? null),
  );
  const terminalOpen = useTerminalUiStateStore((state) =>
    routeThreadRef
      ? selectThreadTerminalUiState(state.terminalUiStateByThreadKey, routeThreadRef).terminalOpen
      : false,
  );

  // On Escape the finder and the search go back to the jump box; everything else closes.
  const backToBox = state.mode === "files" || state.mode === "content";
  useEffect(() => {
    if (!state.open || !backToBox) return;
    const onEscapeKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      toggleMode("command");
    };
    window.addEventListener("keydown", onEscapeKeyDown, true);
    return () => window.removeEventListener("keydown", onEscapeKeyDown, true);
  }, [backToBox, state.open, toggleMode]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // "/" opens the palette too, wherever nothing is being typed.
      if (slashKeyOpensJumpBox(event)) {
        event.preventDefault();
        setOpen(true);
        return;
      }
      // Resolve with the complete shortcut context so customized bindings
      // using any documented `when` condition work.
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          terminalFocus: isTerminalFocused(),
          terminalOpen,
          modelPickerOpen: composerHandleRef.current?.isModelPickerOpen() ?? false,
        },
      });
      if (command === "appearance.cycle") {
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        const nextMode =
          appearanceMode === "system" ? "light" : appearanceMode === "light" ? "dark" : "system";
        if (!setAppearanceMode(nextMode)) {
          notifyThemeSaveFailure();
        } else {
          noticeDoor.add({
            id: "appearance-cycle",
            title: `Appearance: ${APPEARANCE_OPTIONS.find((option) => option.mode === nextMode)?.label}`,
            timeout: 1500,
          });
        }
        return;
      }
      if (command === "usage.open") {
        event.preventDefault();
        event.stopPropagation();
        fold();
        void navigate({ to: "/usage" });
        return;
      }
      const mode = overlayModeForCommand(command);
      if (mode === null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (mode !== "command" && !filesDrawn) return;
      toggleMode(mode);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    appearanceMode,
    filesDrawn,
    fold,
    keybindings,
    navigate,
    setAppearanceMode,
    setOpen,
    terminalOpen,
    toggleMode,
  ]);

  // Files shared to the app wait until the Mates can be listed and nothing else is open here (words
  // to a Mate may be half written), then ask which one gets them. Any way out of that drops them,
  // and with none left to ask about (given, the account closed) it closes.
  const filesAsk = useFilesAskForMate();
  const asking = state.open && state.mode === "share";
  useEffect(() => {
    if (filesAsk === "now" && !state.open && filesWait()) toggleMode("share");
    if (asking && filesAsk === "no") setOpen(false);
  }, [asking, filesAsk, setOpen, state.open, toggleMode]);
  useEffect(() => (asking ? dropWaitingFiles : undefined), [asking]);

  // Making the whole app inert restyles all of it (20-40 ms): it waits for the palette's first
  // frame, which then paints on the key's own commit. It ends with the palette, before focus returns.
  const [inertSince, setInertSince] = useState(false);
  useEffect(() => {
    if (!state.open) return;
    let live = true;
    afterPaint(() => {
      if (live) setInertSince(true);
    });
    return () => {
      live = false;
      setInertSince(false);
    };
  }, [state.open]);

  useEffect(
    () =>
      onOpenCommandPalette(() => {
        setOpen(true);
      }),
    [setOpen],
  );

  return (
    <ComposerHandleContext value={composerHandleRef}>
      <CommandDialog
        open={state.open}
        onOpenChange={(open, eventDetails) => {
          if (!open && eventDetails.reason === "escape-key" && backToBox) {
            eventDetails.cancel();
            toggleMode("command");
            return;
          }
          setOpen(open);
        }}
      >
        {/* Block background focus calls for the entire time the palette is open. */}
        <div className="contents" inert={state.open && inertSince}>
          {children}
        </div>
        {/* "Use Mate in another app", which the palette offers and Settings opens too. */}
        <ConnectAppHost />
        {opened ? (
          <Suspense fallback={null}>
            <CommandPaletteDialog
              mode={state.mode}
              open={state.open}
              setOpen={setOpen}
              openOverlayMode={toggleMode}
            />
          </Suspense>
        ) : null}
      </CommandDialog>
    </ComposerHandleContext>
  );
}
