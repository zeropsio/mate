/**
 * The jump box in the app (`JumpBox.tsx`): the menu's index and what finding and writing do.
 *
 * Finding goes to the thing found. A Mate, or words in its conversation, open
 * that conversation, as its row does (`useOpenMate`). A project, a place or a
 * change is shown where it is in the menu — its project opened, its row
 * focused and flashed — or, on the settings pages, whose menu is their own,
 * that thing's own page. The overview, a settings section or a setting opens.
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
 */
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { spokenUpcomingTimestamp } from "~/timestampFormat";
import { useSidebarJump } from "./sidebarJump";
import { holdMateWords, setWritingTo, useHeldWords } from "~/zerops/heldWords";
import { useMateReadOnly } from "~/zerops/useMateReadOnly";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { mateEnvironmentOf } from "~/zerops/useZeropsMates";

import {
  chooseJumpItem,
  JumpBoxView,
  useJumpBoxModel,
  useJumpBoxState,
  type JumpPages,
  type JumpWriteLine,
} from "./JumpBox";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";

const NO_READ_ONLY: ReadonlySet<string> = new Set();
import {
  jumpWritePlan,
  withLiveMates,
  type JumpMate,
  type JumpWriteAction,
  type SidebarJumpIndex,
} from "./JumpBox.logic";
import { useMateFaceViews } from "./mateFaceLine";
import { mateDecision } from "~/zerops/mateDecision.logic";

/** Enter's word in the keys row, for what Enter does now. */
const ENTER_WORD: Record<JumpWriteAction, string | undefined> = {
  send: "Send without opening",
  answer: "Answer",
  "open-and-send": "Open and send",
  open: "Open",
  wait: "Send without opening",
  none: undefined,
};

export function SidebarJumpBox({
  index: drawn,
  setOpen,
  onCommands,
}: {
  readonly index: SidebarJumpIndex;
  readonly setOpen: (open: boolean) => void;
  readonly onCommands: (value: string) => void;
}) {
  const state = useJumpBoxState();
  // What each Mate is doing now, as its row reads it, over what the menu
  // last drew: a phone's menu is put away while the box is open.
  const activity = useMatesActivity();
  const faceOf = useMateFaceViews();
  const index = useMemo(
    () =>
      withLiveMates(
        drawn,
        (mate) =>
          activity.ofProject(mate.projectId) ??
          (mate.connected && mate.environmentId !== undefined
            ? activity.ofEnvironment(EnvironmentId.make(mate.environmentId))
            : undefined),
        (ask) => faceOf(ask).view.face,
      ),
    [activity, drawn, faceOf],
  );
  const model = useJumpBoxModel(state, index, NO_READ_ONLY);
  const showable = useSidebarJump((store) => store.showable);
  const pages = useJumpPages();
  const close = () => {
    setOpen(false);
  };
  const write = useJumpWrite(model.target, close);

  return (
    <JumpBoxView
      model={model}
      onChoose={(item) => {
        chooseJumpItem(item, { model, showable, close, pages });
      }}
      onCommands={onCommands}
      onSend={write.send}
      write={write.line}
    />
  );
}

/**
 * Where a find goes on its own: a Mate's conversation — or its own view while that cannot be
 * opened, the listing not holding it yet included (`useOpenMate`) — and every other thing's page.
 */
function useJumpPages(): JumpPages {
  const router = useRouter();
  const openMateOf = useOpenMate();
  return useMemo(
    () => ({
      openMate: (mate) => {
        openMateOf({ projectId: mate.projectId });
      },
      openProject: (groupId) => {
        void router.navigate({ to: "/group/$groupId/settings", params: { groupId } });
      },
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
    }),
    [openMateOf, router],
  );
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
): { readonly line: JumpWriteLine | undefined; readonly send: (text: string) => void } {
  // As HQ names it: the menu's row knows its own only once this tab is connected to the Mate.
  const environmentId = useAtomValue(mateEnvironmentOf(target?.projectId ?? "")) ?? null;
  const threadId =
    target?.conversation === undefined ? null : ThreadId.make(target.conversation.threadId);
  const write = useMateWrite(environmentId, threadId, target?.name ?? "The Mate");
  const { shell, detail, requests } = write;
  const readOnly = useMateReadOnly(environmentId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  // Words sent to this Mate and not taken yet (`useHeldWordsSend` sends them).
  const held = useHeldWords((state) =>
    target === undefined ? undefined : state.byProject[target.projectId],
  );
  const sending = held !== undefined || write.act.view.busy;
  useEffect(() => {
    setWritingTo(target === undefined ? null : { projectId: target.projectId, close });
    return () => setWritingTo(null);
  });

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
    if (text.length === 0 || sending) return;
    if (target === undefined || plan === undefined || plan.action === "none") return;
    if (threadId === null) return;
    // From here they are this Mate's, whatever the box shows next: `useHeldWordsSend` sends them
    // once its conversation is read, or opens it with them where they are not to be sent from here.
    holdMateWords({ projectId: target.projectId, name: target.name, threadId, text });
  };

  return {
    line:
      plan === undefined || action === undefined
        ? undefined
        : {
            hint: plan.hint,
            enter: ENTER_WORD[action],
            error: write.act.view.failure ?? undefined,
            sending,
            line: write.act.view.line,
          },
    send,
  };
}
