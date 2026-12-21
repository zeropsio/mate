import { useAtomValue } from "@effect/atom-react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { matesAttention, needsYou, type MateAttentionRead } from "@t3tools/client-runtime/data";
import { orgMateRows, type MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { digestCrewWorks } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import type { EnvironmentId } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";
import { toneIdForKind } from "@t3tools/shared/threadStatus";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
} from "lucide-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef } from "react";

import {
  getClientSettings,
  useClientSettings,
  useUpdateClientSettings,
} from "../hooks/useSettings";
import { hqMatesAtom } from "../state/zerops";
import { isTabShown } from "../zerops/browserSignals";
import { useOfficialHq } from "../zerops/accountHq";
import { ringHereAsAllowed, useRingsHere } from "../zerops/bellDevice";
import { mateRings, readBellMates, useBellMates } from "../zerops/bellMates";
import { crewAskWords, crewWaitingNeed } from "../zerops/waiting.logic";
import { useAccountOrgId, useProjection } from "../zerops/ZeropsAccountData";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  notificationMode,
  playNotificationSound,
  setNotificationBadge,
  unlockNotificationAudio,
} from "../threadNotifications";
import {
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
const NO_NEEDS = Atom.make({ items: [] as const, count: 0, byMate: {}, whole: false });
const NO_ROWS = Atom.make<Readonly<Record<string, MateRowFacts>>>({});

/**
 * Notifications for every Mate the person may observe, off its attention (`matesAttention`): no
 * socket to a Mate is needed for its chats to ring. What is known of a Mate when its word comes to be of now is its baseline; while its word is
 * not of now — its link or HQ's broke — nothing of it rings, and the next look is a baseline again,
 * so nothing that happened meanwhile is replayed. Its count is the dock's badge.
 *
 * A crew rings what Needs you lists of it (`needsYou`): only the viewer's own Mates' crews, in the
 * words Needs you says each in, and only a Mate's that sends its crews' pulse; one that sends none
 * rings nothing of its crews.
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
  // What the viewer's own Mates' crews wait on them for, as Needs you words each, by Mate.
  const { items: waits } = useProjection(needsYou, orgId, NO_NEEDS);
  const mateRows = useProjection(orgMateRows, orgId, NO_ROWS);
  const crewAsks = useMemo(() => {
    const asks = new Map<string, Array<WatchedCrewAsk>>();
    for (const item of waits) {
      if (item.kind !== "crew") continue;
      const need = crewWaitingNeed(item);
      const crew = told?.get(item.projectId)?.crew;
      // A finished piece to accept waits silent while its crew still works.
      const silent =
        need.kind === "ready" && crew?.status === "applied" && digestCrewWorks(crew, need.taskId);
      const list = asks.get(item.projectId) ?? [];
      list.push({
        // One ask, one key: whose, and its row, its piece or its chat's turn.
        key: JSON.stringify([item.handle, need]),
        title: crewAskWords(item.name, need, item.title),
        place: mateRows[item.projectId]?.name ?? "",
        silent,
      });
      asks.set(item.projectId, list);
    }
    return asks;
  }, [mateRows, told, waits]);
  const watched = useMemo(() => {
    const mates = new Map<string, WatchedMate>();
    for (const projectId of projectIds) {
      const overview = told?.get(projectId);
      const read = attention[projectId];
      const titled = (threadId: string) =>
        overview?.threads?.list.find((digest) => digest.id === threadId)?.title ?? "";
      if (read === undefined || read.attention === null || !read.live) continue;
      const crew = overview?.crew;
      mates.set(projectId, {
        ...attentionWatch(read.attention, titled),
        crew:
          overview?.presence.overview !== "live"
            ? null
            : crew?.status !== "applied" || crew.crews === undefined
              ? []
              : (crewAsks.get(projectId) ?? []),
      });
    }
    return mates;
  }, [attention, crewAsks, projectIds, told]);
  const mode = useClientSettings((settings) => settings.notificationMode);
  const inAppNotificationsEnabled = useClientSettings(
    (settings) => settings.inAppNotificationsEnabled,
  );
  const hq = useOfficialHq();
  const ringsHere = useRingsHere() !== null;
  // Which Mates ring the person changes with whose Mates they are: asked again as they change.
  const listed = projectIds.join(" ");
  useEffect(() => {
    if (hq !== null) void readBellMates(hq.orgId, hq.api);
  }, [hq, listed]);
  // Alerts of an open tab were this browser's own; allowed once, HQ rings here instead, closed too.
  const updateSettings = useUpdateClientSettings();
  useEffect(() => {
    if (hq === null || !hasDesktopNotifications(mode)) return;
    void ringHereAsAllowed(hq.api).then(
      (rings) => {
        if (rings)
          updateSettings({ notificationMode: notificationMode(false, hasNotificationSound(mode)) });
      },
      () => undefined,
    );
  }, [hq, mode, updateSettings]);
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
    if (!hasDesktopNotifications(mode)) return;
    const unsubscribe = window.desktopBridge?.onNotificationBadgeClear?.(clear);
    window.addEventListener("focus", clear);
    return () => {
      unsubscribe?.();
      window.removeEventListener("focus", clear);
      clear();
    };
  }, [mode]);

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
  const orgId = useAccountOrgId();
  const bellMates = useBellMates()[orgId ?? ""];
  const ringsHere = useRingsHere() !== null;
  const previous = useRef<MatesBaseline | null>(null);

  useEffect(() => {
    const { next, rings } = watchMates(previous.current, mates, Date.now());
    previous.current = next;
    for (const ring of rings) {
      if (bellMates?.mates != null && !mateRings(bellMates, ring.projectId)) continue;
      // A ring as it is told: its sound, its words, its glyph in the sidebar row's colour, where it
      // opens. A crew's ask, in the words Needs you says it in under its Mate's name, opens its
      // Mate's main chat, where its crews' asks stand.
      const notice =
        ring.kind === "crew"
          ? {
              environmentId: ring.environmentId,
              threadId: ring.mainThreadId,
              sound: "input" as const,
              type: "warning" as const,
              Icon: MessageCircleQuestionIcon,
              iconTone: toneIdForKind("input"),
              title: ring.title,
              body: ring.place,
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
              title:
                ring.kind === "completion"
                  ? "Thread completed"
                  : ring.status === "approval"
                    ? "Approval needed"
                    : ring.status === "failed"
                      ? "Thread failed"
                      : ring.status === "planReady"
                        ? "Plan ready"
                        : "Input needed",
              body: ring.title,
              tag: `${ring.environmentId}:${ring.threadId}`,
            };
      const { environmentId, threadId } = notice;
      const open = () => {
        if (threadId === null) return;
        void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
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
          title: notice.title,
          description: maskSecrets(notice.body),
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
                  children: "Open thread",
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
        const notification = new Notification(notice.title, {
          body: maskSecrets(notice.body),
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
  }, [
    activeEnvironmentId,
    activeThreadId,
    bellMates,
    inAppNotificationsEnabled,
    mates,
    mode,
    navigate,
    onNotification,
    ringsHere,
  ]);

  return null;
}
