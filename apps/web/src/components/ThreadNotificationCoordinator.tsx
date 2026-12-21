import { useAtomValue } from "@effect/atom-react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { matesAttention, type MateAttentionRead } from "@t3tools/client-runtime/data";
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
  type WatchedMate,
} from "./ThreadNotificationCoordinator.logic";
import { threadStatusToneTextClass } from "./Sidebar.logic";
import { cn } from "~/lib/utils";
import { noticeDoor } from "~/lib/notices";

const NO_ATTENTION_READ: Readonly<Record<string, MateAttentionRead>> = {};
const NO_ATTENTION = Atom.make(NO_ATTENTION_READ);

/**
 * Notifications for every Mate the person may observe, off its attention (`matesAttention`): no
 * socket to a Mate is needed for its chats to ring. What is known of a Mate when its word comes to be of now is its baseline; while its word is
 * not of now — its link or HQ's broke — nothing of it rings, and the next look is a baseline again,
 * so nothing that happened meanwhile is replayed. Its count is the dock's badge.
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
  const watched = useMemo(() => {
    const mates = new Map<string, WatchedMate>();
    for (const projectId of projectIds) {
      const overview = told?.get(projectId);
      const read = attention[projectId];
      const titled = (threadId: string) =>
        overview?.threads?.list.find((digest) => digest.id === threadId)?.title ?? "";
      const look =
        read !== undefined && read.attention !== null && read.live
          ? attentionWatch(read.attention, titled)
          : undefined;
      if (look !== undefined) mates.set(projectId, look);
    }
    return mates;
  }, [attention, projectIds, told]);
  const mode = useClientSettings((settings) => settings.notificationMode);
  const inAppNotificationsEnabled = useClientSettings(
    (settings) => settings.inAppNotificationsEnabled,
  );
  const hq = useOfficialHq();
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

  if (mode === "off" && !inAppNotificationsEnabled) return null;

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
      const { environmentId, threadId, kind, status } = ring;
      if (bellMates?.mates != null && !mateRings(bellMates, ring.projectId)) continue;
      // The glyph and its colour are the sidebar row's for the same status.
      const NotificationIcon =
        kind === "completion"
          ? CircleCheckIcon
          : status === "approval"
            ? ShieldQuestionIcon
            : status === "failed"
              ? CircleAlertIcon
              : MessageCircleQuestionIcon;
      const title =
        kind === "completion"
          ? "Thread completed"
          : status === "approval"
            ? "Approval needed"
            : status === "failed"
              ? "Thread failed"
              : status === "planReady"
                ? "Plan ready"
                : "Input needed";
      if (hasNotificationSound(mode)) {
        void playNotificationSound(kind, () =>
          hasNotificationSound(getClientSettings().notificationMode),
        );
      }
      const foreground = isTabShown() && document.hasFocus();
      if (
        inAppNotificationsEnabled &&
        foreground &&
        (activeEnvironmentId !== environmentId || activeThreadId !== threadId)
      ) {
        const toastId = noticeDoor.add({
          type: kind === "completion" ? "success" : status === "failed" ? "error" : "warning",
          title,
          description: maskSecrets(ring.title),
          data: {
            hideCopyButton: true,
            leadingIcon: (
              <NotificationIcon
                aria-hidden
                className={cn(
                  "size-4",
                  threadStatusToneTextClass(
                    kind === "completion" ? "success" : toneIdForKind(status),
                  ),
                )}
              />
            ),
          },
          actionProps: {
            children: "Open thread",
            onClick: () => {
              noticeDoor.close(toastId);
              void navigate({
                to: "/$environmentId/$threadId",
                params: { environmentId, threadId },
              });
            },
          },
        });
        continue;
      }
      if (
        !hasDesktopNotifications(mode) ||
        ringsHere ||
        kind === "completion" ||
        foreground ||
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
      )
        continue;
      try {
        const notification = new Notification(title, {
          body: maskSecrets(ring.title),
          tag: `${environmentId}:${threadId}`,
          silent: true,
        });
        onNotification(environmentId, notification);
        notification.addEventListener("click", () => {
          notification.close();
          window.focus();
          void navigate({
            to: "/$environmentId/$threadId",
            params: { environmentId, threadId },
          });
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
