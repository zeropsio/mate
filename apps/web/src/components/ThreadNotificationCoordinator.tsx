import { useAtomValue } from "@effect/atom-react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { crewWaits, matesAttention, type MateAttentionRead } from "@t3tools/client-runtime/data";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { digestCrewWorks } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewNeedAct } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentId } from "@t3tools/contracts";
import { toneIdForKind } from "@t3tools/shared/threadStatus";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
} from "lucide-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getClientSettings, useClientSettings } from "../hooks/useSettings";
import { hqMatesAtom } from "../state/zerops";
import { useNewBrowsers } from "../zerops/browsers";
import type { Ring } from "../appShell/bell.logic";
import { isTabShown } from "../zerops/browserSignals";
import { useRingsHere } from "../zerops/bellDevice";
import { useMateBells } from "../zerops/bellMates";
import { useBellHere } from "../zerops/bellSettings";
import { askInFront } from "../zerops/inFront";
import { NO_MATE_ROWS, rowFace, rowName } from "../zerops/mateRowFallback";
import { crewWaitingNeed } from "../zerops/waiting.logic";
import { crewAskWords } from "../zerops/waitingKinds";
import { askNotice, ringWords } from "../zerops/waitingNotice";
import { openCrewWait } from "../zerops/waitingOpens";
import { useAccountOrgId, useProjection } from "../zerops/ZeropsAccountData";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  playNotificationSound,
  setNotificationBadge,
  unlockNotificationAudio,
} from "../threadNotifications";
import {
  browserNotifications,
  holdFrontWindow,
  attentionWatch,
  observedEnvironments,
  watchMates,
  type MatesBaseline,
  type WatchedCrewAsk,
  type WatchedMate,
} from "./ThreadNotificationCoordinator.logic";
import { threadStatusToneTextClass } from "./Sidebar.logic";
import { cn } from "~/lib/utils";
import { noticeDoor } from "~/lib/notices";

const NO_ATTENTION_READ: Readonly<Record<string, MateAttentionRead>> = {};
const NO_ATTENTION = Atom.make(NO_ATTENTION_READ);
const NO_CREW_WAITS = Atom.make<Readonly<Record<string, never>>>({});

/**
 * Notifications for every Mate the person may observe, off its attention (`matesAttention`): no
 * socket to a Mate is needed for its chats to ring. What is known of a Mate when its word comes to be of now is its baseline; while its word is
 * not of now — its link or HQ's broke — nothing of it rings, and the next look is a baseline again,
 * so nothing that happened meanwhile is replayed. Its count is the dock's badge.
 *
 * A crew rings what Needs you lists of it (`needsYou`): only the viewer's own Mates' crews, in the
 * words Needs you says each in, of the Mates whose word is of now (`crewWaits`).
 */
export function ThreadNotificationCoordinator() {
  const view = useAtomValue(hqMatesAtom);
  const orgId = useAccountOrgId();
  const attention = useProjection(matesAttention, orgId, NO_ATTENTION);
  const projectIds = useMemo(
    () => [...new Set([...(view?.mates.keys() ?? []), ...Object.keys(attention)])].toSorted(),
    [view, attention],
  );
  const told = view?.mates ?? null;
  // What the viewer's own Mates' crews wait on them for, as Needs you words each, by Mate: only of
  // the Mates whose word is of now.
  const waits = useProjection(crewWaits, orgId, NO_CREW_WAITS);
  const mateRows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const crewAsks = useMemo(() => {
    const asks = new Map<string, Array<WatchedCrewAsk>>();
    for (const [projectId, items] of Object.entries(waits)) {
      const crew = told?.get(projectId)?.crew;
      asks.set(
        projectId,
        items.map((item) => {
          const need = crewWaitingNeed(item);
          return {
            // One ask, one key: whose, and its row, its piece or its chat's turn.
            key: JSON.stringify([item.handle, need]),
            title: crewAskWords(item.name, need, item.title),
            word: crewNeedAct(item.name, need).word,
            wait: { crewmate: { handle: item.handle }, need },
            // A finished piece to accept waits silent while its crew still works.
            silent:
              need.kind === "ready" &&
              crew?.status === "applied" &&
              digestCrewWorks(crew, need.taskId),
          };
        }),
      );
    }
    return asks;
  }, [told, waits]);
  const watched = useMemo(() => {
    const mates = new Map<string, WatchedMate>();
    for (const projectId of projectIds) {
      const overview = told?.get(projectId);
      const read = attention[projectId];
      const titled = (threadId: string) =>
        overview?.threads?.list.find((digest) => digest.id === threadId)?.title ?? "";
      if (read === undefined || read.attention === null || !read.live) continue;
      const place = {
        projectId,
        name: rowName(mateRows, projectId),
        ...rowFace(mateRows, projectId),
        environmentId: read.attention.source.environmentId,
      };
      const yours = mateRows[projectId]?.actsForViewer === true;
      mates.set(projectId, {
        name: place.name,
        ...attentionWatch(read.attention, titled, (question) =>
          askNotice(question, { place, overview, yours }),
        ),
        crew: crewAsks.get(projectId) ?? null,
      });
    }
    return mates;
  }, [attention, crewAsks, mateRows, projectIds, told]);
  const mode = useClientSettings((settings) => settings.notificationMode);
  const inAppNotificationsEnabled = useClientSettings(
    (settings) => settings.inAppNotificationsEnabled,
  );
  const ringsHere = useBellHere();
  useBrowserNotifications(hasDesktopNotifications(mode), ringsHere);
  const pending = useRef(
    new Map<string, { environmentId: EnvironmentId; notification: Notification }>(),
  );
  const onNotification = useCallback((environmentId: EnvironmentId, notification: Notification) => {
    pending.current.get(notification.tag)?.notification.close();
    pending.current.set(notification.tag, { environmentId, notification });
    setNotificationBadge(pending.current.size);
  }, []);

  // A pending notification closes once its Mate leaves what is known — as last known, so a
  // stream that broke for a moment closes none.
  const known = told;
  const said = useMemo(
    () =>
      Object.values(attention).flatMap((read) => (read.attention === null ? [] : [read.attention])),
    [attention],
  );
  useEffect(() => {
    const observed = observedEnvironments(known, said);
    const count = pending.current.size;
    for (const [tag, { environmentId, notification }] of pending.current) {
      if (observed.has(environmentId)) continue;
      notification.close();
      pending.current.delete(tag);
    }
    if (count !== pending.current.size) setNotificationBadge(pending.current.size);
  }, [known, said]);

  useEffect(() => {
    const clear = () => {
      for (const { notification } of pending.current.values()) notification.close();
      pending.current.clear();
      setNotificationBadge(0);
    };
    clear();
    if (!ringsHere && !hasDesktopNotifications(mode)) return;
    window.addEventListener("focus", clear);
    return () => {
      window.removeEventListener("focus", clear);
      clear();
    };
  }, [mode, ringsHere]);

  useEffect(() => {
    if (!hasNotificationSound(mode)) return;
    document.addEventListener("pointerdown", unlockNotificationAudio);
    document.addEventListener("keydown", unlockNotificationAudio);
    return () => {
      document.removeEventListener("pointerdown", unlockNotificationAudio);
      document.removeEventListener("keydown", unlockNotificationAudio);
    };
  }, [mode]);

  if (mode === "off" && !inAppNotificationsEnabled && !ringsHere) return null;

  return <MatesNotifications mates={watched} onNotification={onNotification} />;
}

function MatesNotifications({
  mates,
  onNotification,
}: {
  /** Each Mate whose word is of now, as the watch reads it. */
  mates: ReadonlyMap<string, WatchedMate>;
  onNotification: (environmentId: EnvironmentId, notification: Notification) => void;
}) {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const inAppNotificationsEnabled = useClientSettings(
    (settings) => settings.inAppNotificationsEnabled,
  );
  const navigate = useNavigate();
  const { environmentId: activeEnvironmentId, threadId: activeThreadId } = useParams({
    strict: false,
  });
  // A Mate that does not ring the person is still watched, so turning it on rings for what happens
  // after and never for what it missed.
  const bells = useMateBells();
  const ringsHere = useRingsHere() !== null;
  const previous = useRef<MatesBaseline | null>(null);
  const [lookedAt, setLookedAt] = useState(0);

  useEffect(() => {
    const { next, rings, lookAgainMs } = watchMates(
      previous.current,
      mates,
      Math.max(Date.now(), lookedAt),
    );
    previous.current = next;
    const timer =
      lookAgainMs === null ? undefined : setTimeout(() => setLookedAt(Date.now()), lookAgainMs);
    for (const ring of rings) {
      if (bells !== null && bells[ring.projectId]?.rings !== true) continue;
      // A ring as it is told: its sound, its glyph in the sidebar row's colour, where it opens. A
      // crew's ask opens its Mate's main chat, at the crewmate that asks.
      const words = ringWords(ring);
      const notice =
        ring.kind === "crew"
          ? {
              environmentId: ring.environmentId,
              threadId: ring.mainThreadId,
              sound: "input" as const,
              type: "warning" as const,
              Icon: MessageCircleQuestionIcon,
              iconTone: toneIdForKind("input"),
              tag: `${ring.environmentId}:crew:${ring.key}`,
            }
          : {
              environmentId: ring.environmentId,
              threadId: ring.threadId,
              sound: ring.kind,
              type:
                ring.kind === "completion"
                  ? ("success" as const)
                  : ring.status === "failed"
                    ? ("error" as const)
                    : ("warning" as const),
              // The glyph and its colour are the sidebar row's for the same status.
              Icon:
                ring.kind === "completion"
                  ? CircleCheckIcon
                  : ring.status === "approval"
                    ? ShieldQuestionIcon
                    : ring.status === "failed"
                      ? CircleAlertIcon
                      : MessageCircleQuestionIcon,
              iconTone:
                ring.kind === "completion" ? ("success" as const) : toneIdForKind(ring.status),
              tag: `${ring.environmentId}:${ring.threadId}`,
            };
      const { environmentId, threadId } = notice;
      const open = () => {
        if (threadId === null) return;
        void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
        askInFront();
        if (ring.kind === "crew") openCrewWait({ environmentId, threadId }, ring.wait);
      };
      if (hasNotificationSound(mode)) {
        void playNotificationSound(notice.sound, () =>
          hasNotificationSound(getClientSettings().notificationMode),
        );
      }
      const foreground = isTabShown() && document.hasFocus();
      if (
        inAppNotificationsEnabled &&
        foreground &&
        (activeEnvironmentId !== environmentId || activeThreadId !== threadId)
      ) {
        const { Icon } = notice;
        const toastId = noticeDoor.add({
          type: notice.type,
          title: words.title,
          ...(words.body === undefined ? {} : { description: words.body }),
          data: {
            hideCopyButton: true,
            leadingIcon: (
              <Icon
                aria-hidden
                className={cn("size-4", threadStatusToneTextClass(notice.iconTone))}
              />
            ),
          },
          ...(threadId === null
            ? {}
            : {
                actionProps: {
                  children: words.word,
                  onClick: () => {
                    noticeDoor.close(toastId);
                    open();
                  },
                },
              }),
        });
        continue;
      }
      // Where HQ rings, it rings the chats' own asks; a crew's is told by the open tab.
      const alerts =
        ring.kind === "crew"
          ? ringsHere || hasDesktopNotifications(mode)
          : hasDesktopNotifications(mode) && !ringsHere;
      if (
        !alerts ||
        ring.kind === "completion" ||
        foreground ||
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
      )
        continue;
      try {
        const notification = new Notification(words.title, {
          ...(words.body === undefined ? {} : { body: words.body }),
          tag: notice.tag,
          silent: true,
        });
        onNotification(environmentId, notification);
        notification.addEventListener("click", () => {
          notification.close();
          window.focus();
          open();
        });
      } catch {
        // Some browsers expose Notification but reject desktop presentation.
      }
    }
    return () => clearTimeout(timer);
  }, [
    activeEnvironmentId,
    activeThreadId,
    bells,
    inAppNotificationsEnabled,
    lookedAt,
    mates,
    mode,
    navigate,
    onNotification,
    ringsHere,
  ]);

  return null;
}

function followFrontWindow() {
  let release: (() => void) | undefined;
  const changed = () => {
    release?.();
    release = undefined;
    if (!isTabShown() || !document.hasFocus()) return;
    release = holdFrontWindow();
  };
  changed();
  window.addEventListener("focus", changed);
  window.addEventListener("blur", changed);
  document.addEventListener("visibilitychange", changed);
  return () => {
    release?.();
    window.removeEventListener("focus", changed);
    window.removeEventListener("blur", changed);
    document.removeEventListener("visibilitychange", changed);
  };
}

function showBrowserNotification(words: Ring, click: () => void) {
  const notification = new Notification(words.title, { body: words.body, tag: words.tag });
  notification.addEventListener("click", click);
  return notification;
}

function useBrowserNotifications(alerts: boolean, push: boolean) {
  const { questions } = useNewBrowsers();
  const desktop = typeof window !== "undefined" && window.desktopBridge !== undefined;
  const watch = useMemo(
    () =>
      browserNotifications(
        showBrowserNotification,
        () => window.focus(),
        () => window.sessionStorage,
      ),
    [],
  );
  useEffect(() => {
    if (desktop) return followFrontWindow();
  }, [desktop]);
  useEffect(() => {
    if (!desktop) return;
    watch(questions, {
      desktop,
      alerts:
        alerts && typeof Notification !== "undefined" && Notification.permission === "granted",
      push,
      foreground: isTabShown() && document.hasFocus(),
    });
  }, [desktop, watch, questions, alerts, push]);
  useEffect(
    () => () => watch([], { desktop, alerts: false, push: false, foreground: false }),
    [watch, desktop],
  );
}
