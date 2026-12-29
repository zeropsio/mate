/**
 * The jump box in the app (`JumpBox.tsx`): the menu's index and what finding and writing do.
 *
 * Finding opens the thing found: a Mate its conversation, as its row does (`useOpenMate`); a
 * project, a place, a change, the overview, a settings section or a setting its own page.
 *
 * Writing sends without opening anything, with what a send from the Mate's
 * own composer carries: the conversation's own model and modes, and what the
 * Mate has not been told of the changes that landed since it last spoke
 * (`agentTurnNotes`). A run already on reads it at its next step: the server
 * steers a message sent during a run into it — the composer's queue, which
 * holds a message for the next tool step so it can still be edited, is the
 * composer's, and there is no composer here. A question the Mate asks takes
 * the words as its answer (`thread.user-input.respond`), as the composer
 * does; several questions at once, or one that takes only its own answers,
 * open the conversation instead. A Mate nobody has asked anything yet opens
 * with the words sent from there (`requestSend`), since a first message is
 * the conversation's to send. A Mate another member signed in is theirs
 * (D6): it is not offered at all.
 *
 * An action does what it says from where the person is (`useJumpActions`): a Mate's file finder
 * and code search take the box's place, and the Mate's tools or persona open beside its
 * conversation.
 */
import { appsChangesNamed } from "@t3tools/client-runtime/data/projections/work";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";

import { useConversationToolsStore } from "~/conversationToolsStore";
import { useMentionedDesigns } from "./designs/panel/designData";
import { designMentions } from "./designs/panel/designMentions";
import { useDesignReveal } from "./designs/panel/designReveal";
import { useRightPanelStore } from "~/rightPanelStore";
import { useHqAssistants } from "~/zerops/assistants";
import { useConnectAppWindow } from "../assistants/connectApps";
import { zeropsMateAt } from "~/zerops/mateIdentities";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { keepBoxWords } from "~/zerops/boxWords";
import { holdMateWords, useHeldWords, wordsGoingTo } from "~/zerops/heldWords";
import { useBoxWords } from "~/zerops/useBoxWords";
import { useMateReach, useMateReadOnly, useReadOnlyMates } from "~/zerops/useMateReadOnly";
import type { SearchOverlayMode } from "../CommandPalette.logic";
import { panelDraws } from "./panelDoors.logic";

import { useClientSettings } from "~/hooks/useSettings";
import { spokenUpcomingTimestamp } from "~/timestampFormat";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useOpenMate as useShownMate } from "~/threadRoutes";
import { useMatesOpened } from "~/zerops/matesOpened";
import { useSwitchOrganization } from "./useOrganizationSwitch";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { mateEnvironmentOf, zeropsMatesAtom } from "~/zerops/useZeropsMates";

import {
  chooseJumpItem,
  JumpBoxView,
  useJumpBoxModel,
  useJumpBoxState,
  type JumpPages,
  type JumpWriteLine,
} from "./JumpBox";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";

import {
  CONNECT_APP_ACTION,
  jumpActions,
  jumpChangesOf,
  jumpWritePlan,
  withLiveMates,
  type JumpAction,
  type JumpActionId,
  type JumpDesign,
  type JumpMate,
  type JumpWriteAction,
  type SidebarMenuIndex,
} from "./JumpBox.logic";
import { useMateFaceViews } from "./mateFaceLine";
import { mateDecision } from "~/zerops/mateDecision.logic";

/** What Enter does now, in a word. */
const ENTER_WORD: Record<JumpWriteAction, string | undefined> = {
  send: "Send",
  answer: "Answer",
  "open-and-send": "Send",
  open: "Open",
  wait: "Send",
  none: undefined,
};

const NO_CHANGES = Atom.make<ReturnType<typeof appsChangesNamed.derive>>({});

export function SidebarJumpBox({
  index: drawn,
  reading,
  open,
  setOpen,
  openOverlayMode,
}: {
  readonly index: SidebarMenuIndex;
  /** The menu has not drawn its Mates yet. */
  readonly reading: boolean;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** Hands the palette to the file finder or the code search. */
  readonly openOverlayMode: (mode: SearchOverlayMode) => void;
}) {
  const state = useJumpBoxState();
  // What each Mate is doing now, as its row reads it, over what the menu
  // last drew: a phone's menu is put away while the box is open.
  const activity = useMatesActivity();
  const faceOf = useMateFaceViews();
  // Read of the account, not of the menu: a phone's menu put away reads no project's changes.
  const orgId = useAccountOrgId();
  const appIds = useMemo(() => drawn.projects.map(({ groupId }) => groupId), [drawn.projects]);
  const changes = useProjection(
    appsChangesNamed,
    orgId === null ? null : { orgId, appIds },
    NO_CHANGES,
  );
  const index = useMemo(
    () => ({
      changes: jumpChangesOf(drawn, changes),
      ...withLiveMates(
        drawn,
        (mate) =>
          activity.ofProject(mate.projectId) ??
          (mate.connected && mate.environmentId !== undefined
            ? activity.ofEnvironment(EnvironmentId.make(mate.environmentId))
            : undefined),
        (ask) => faceOf(ask).view.face,
      ),
    }),
    [activity, changes, drawn, faceOf],
  );
  const close = useCallback(() => {
    setOpen(false);
  }, [setOpen]);
  const {
    here: hereNow,
    actions: actionsNow,
    act,
    findsDesigns,
  } = useJumpActions(close, openOverlayMode);
  // A box fading out still offers what it was opened from, not what its last press opened.
  const [{ here, actions }, setFrom] = useState({ here: hereNow, actions: actionsNow });
  if (open && (here !== hereNow || actions !== actionsNow))
    setFrom({ here: hereNow, actions: actionsNow });
  const readOnly = useReadOnlyMates();
  const opened = useMatesOpened();
  const designs = useJumpDesigns(open && findsDesigns);
  const model = useJumpBoxModel(state, index, {
    readOnly,
    actions,
    here,
    opened,
    ...(designs === null ? {} : { findDesigns: designs.find }),
  });
  const pages = useJumpPages(act, designs?.open);
  const write = useJumpWrite(model.target, close, pages.openMate);
  useBoxWords(state, {
    open,
    close,
    target: model.target,
    words: model.words,
    listed: reading ? null : index.mates,
  });

  return (
    <JumpBoxView
      model={model}
      onChoose={(item) => {
        if (item.kind === "organization") keepBoxWords();
        chooseJumpItem(item, { model, close, pages });
      }}
      onSend={write.send}
      reading={reading}
      write={write.line}
    />
  );
}

/**
 * The open conversation's Mate's designs, screens and components Search finds, read while the box is
 * open and the Design tab draws for the person; a pick opens the canvas there. Null: none to find.
 */
function useJumpDesigns(finds: boolean): {
  readonly find: (text: string) => ReadonlyArray<JumpDesign>;
  readonly open: (design: JumpDesign) => void;
} | null {
  const { threadRef } = useShownMate();
  const { designs } = useMentionedDesigns(threadRef?.environmentId ?? null, finds ? "all" : "none");
  return useMemo(
    () =>
      !finds || threadRef === null
        ? null
        : {
            find: (text) =>
              designMentions(designs, text).map((mention) => ({
                key: mention.id,
                kind: mention.kind,
                design: mention.design,
                designName: mention.designName,
                file: mention.file,
                name: mention.name,
              })),
            // The conversation's door opens the tab where the design opens (`useDesignTabs`).
            open: (design) => {
              useDesignReveal
                .getState()
                .show({ design: design.design, file: design.file, lines: null });
            },
          },
    [designs, finds, threadRef],
  );
}

/**
 * Where a find goes on its own: a Mate's conversation — or its own view while that cannot be
 * opened, the listing not holding it yet included (`useOpenMate`) — and every other thing's page.
 */
function useJumpPages(
  act: (id: JumpActionId) => void,
  openDesign: ((design: JumpDesign) => void) | undefined,
): JumpPages {
  const router = useRouter();
  const openMateOf = useOpenMate();
  const openOrganization = useSwitchOrganization();
  return useMemo(
    () => ({
      ...(openDesign === undefined ? {} : { openDesign }),
      openMate: (mate) => {
        openMateOf({ projectId: mate.projectId });
      },
      openProject: (groupId) => {
        void router.navigate({ to: "/group/$groupId/settings", params: { groupId } });
      },
      openOrganization,
      openStop: (stop) => {
        void router.navigate(placePageLocation(stop.groupId, stop.projectId));
      },
      openChange: (change) => {
        void router.navigate({
          to: "/change/$groupId/$number",
          params: { groupId: change.groupId, number: String(change.number) },
        });
      },
      // A setting opens on its section scrolled to it and marked, as the settings' own search
      // leaves it (`SettingsPageContainer` reads the hash).
      openPage: (page) => {
        void router.navigate({
          to: page.to,
          ...(page.hash === undefined ? {} : { hash: page.hash }),
          hashScrollIntoView: false,
        });
      },
      newProject: () => {
        void router.navigate({ to: "/zerops/new" });
      },
      act,
    }),
    [act, openDesign, openMateOf, openOrganization, router],
  );
}

/**
 * The box's actions from where the person is: the Mate whose conversation the page shows, and
 * what of it the viewer's reach draws (`panelDraws`); its persona for a Mate's own conversation,
 * never the Chief's.
 */
function useJumpActions(
  close: () => void,
  openOverlayMode: (mode: SearchOverlayMode) => void,
): {
  /** The project of the Mate whose conversation is open. */
  readonly here: string | undefined;
  readonly actions: ReadonlyArray<JumpAction>;
  readonly act: (id: JumpActionId) => void;
  /** The Design tab draws for the person on the open conversation's Mate: Search finds its designs. */
  readonly findsDesigns: boolean;
} {
  const { threadRef } = useShownMate();
  const environmentId = threadRef?.environmentId ?? null;
  const reach = useMateReach(environmentId);
  const mates = useAtomValue(zeropsMatesAtom);
  const at = environmentId === null ? null : zeropsMateAt(mates, environmentId);
  const mate = at?.kind === "mate" ? at.mate : undefined;
  const connectsApps = useHqAssistants() !== null;
  const actions = useMemo(
    () => [
      ...jumpActions(
        mate === undefined
          ? undefined
          : {
              name: mate.name,
              files: panelDraws({ kind: "files" }, reach),
              tools: panelDraws({ kind: "mcp" }, reach),
              persona: mate.chief !== true && panelDraws({ kind: "persona" }, reach),
              design: panelDraws({ kind: "design" }, reach),
            },
      ),
      ...(connectsApps ? [CONNECT_APP_ACTION] : []),
    ],
    [connectsApps, mate, reach],
  );
  const act = (id: JumpActionId) => {
    switch (id) {
      case "find-file":
        openOverlayMode("files");
        return;
      case "search-code":
        openOverlayMode("content");
        return;
      case "tools":
        close();
        if (threadRef !== null) useConversationToolsStore.getState().open(threadRef);
        return;
      case "persona":
        close();
        if (threadRef !== null) useRightPanelStore.getState().open(threadRef, "persona");
        return;
      case "design":
        close();
        if (threadRef !== null) useRightPanelStore.getState().open(threadRef, "design");
        return;
      case "connect-app":
        close();
        useConnectAppWindow.getState().open();
        return;
    }
  };
  return {
    here: mate?.projectId,
    actions,
    act,
    findsDesigns: threadRef !== null,
  };
}

/**
 * Writing to the picked Mate: what the line under the field says, and the
 * send Enter makes. Its conversation is read while it is picked — what it
 * asks, and what it last said — and the words Enter sends are held for that
 * Mate (`heldWords`) until it took them, so no send goes without what the
 * Mate's own composer would carry, and none goes to another Mate. The
 * Mate is held connected while it is picked (`useMateHeld`): a parked one
 * connects for the read and the send, and parks again once the box lets it go.
 */
function useJumpWrite(
  target: JumpMate | undefined,
  close: () => void,
  openMate: (mate: JumpMate) => void,
): { readonly line: JumpWriteLine | undefined; readonly send: (text: string) => void } {
  // As HQ names it: the menu's row knows its own only once this tab is connected to the Mate.
  const orgId = useAccountOrgId();
  const environmentId = useAtomValue(mateEnvironmentOf(target?.projectId ?? "")) ?? null;
  const threadId =
    target?.conversation === undefined ? null : ThreadId.make(target.conversation.threadId);
  const write = useMateWrite(environmentId, threadId, target?.name ?? "The Mate");
  const { shell, detail, requests } = write;
  const readOnly = useMateReadOnly(environmentId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // Words sent to this Mate and not taken yet (`useHeldWordsSend` sends them).
  const held = useHeldWords((state) =>
    target === undefined ? undefined : wordsGoingTo(state.byProject, target.projectId),
  );
  const sending = held !== undefined || write.act.view.busy;

  const decision =
    target?.conversation === undefined
      ? undefined
      : mateDecision({
          name: target.name,
          kind: target.conversation.kind,
          read: detail !== undefined,
          approvals: requests.approvals,
          userInputs: requests.userInputs,
          failure: detail?.session?.lastError ?? undefined,
          failureDriver: detail?.session?.providerName ?? null,
        });
  const plan =
    target?.conversation === undefined
      ? undefined
      : jumpWritePlan({
          name: target.name,
          owner: target.owner,
          conversation: target.conversation,
          usageLimited: target.usageLimited,
          pausedUntilLabel:
            target.pausedUntil === undefined
              ? undefined
              : spokenUpcomingTimestamp(target.pausedUntil, timestampFormat),
          started: shell === undefined ? undefined : shell.latestUserMessageAt !== null,
          readOnly,
          decision,
        });
  // Every send carries what the Mate's composer would: nothing goes before
  // its conversation is read.
  const action: JumpWriteAction | undefined =
    plan === undefined
      ? undefined
      : detail === undefined && (plan.action === "send" || plan.action === "answer")
        ? "wait"
        : plan.action;

  /** What Enter does with the words, as the plan reads now. */
  const send = (raw: string) => {
    const text = raw.trim();
    if (sending || target === undefined || plan === undefined || plan.action === "none") return;
    if (text.length === 0) {
      if (plan.action !== "open") return;
      close();
      openMate(target);
      return;
    }
    if (threadId === null) return;
    // From here they are this Mate's, whatever the box shows next: `useHeldWordsSend` sends them
    // once its conversation is read, or opens it with them where they are not to be sent from here.
    holdMateWords({
      ...(orgId === null ? {} : { orgId }),
      projectId: target.projectId,
      name: target.name,
      threadId,
      text,
    });
  };

  return {
    line:
      plan === undefined || action === undefined
        ? undefined
        : {
            hint: plan.hint,
            enter: ENTER_WORD[action],
            opens: action === "open",
            error: write.act.view.failure ?? undefined,
            sending,
            line: write.act.view.line,
          },
    send,
  };
}
