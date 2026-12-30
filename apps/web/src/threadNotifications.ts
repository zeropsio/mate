import type { ClientSettings } from "@t3tools/contracts/settings";

import completionUrl from "./assets/notification-completion.mp3";
import inputUrl from "./assets/notification-input.mp3";
import { getClientSettings } from "./hooks/useSettings";

type NotificationMode = ClientSettings["notificationMode"];

export const notificationMode = (alerts: boolean, sound: boolean): NotificationMode =>
  alerts ? (sound ? "notifications-and-sound" : "notifications") : sound ? "sound" : "off";

export function hasNotificationSound(mode: NotificationMode) {
  return mode === "sound" || mode === "notifications-and-sound";
}

/** Settings › Notifications, "While Mate is open": what an open Mate does about the other chats. */
export function otherChatsNotice(settings: {
  readonly inAppNotificationsEnabled: boolean;
  readonly notificationMode: NotificationMode;
}): "off" | "note" | "sound" | "both" {
  const sound = hasNotificationSound(settings.notificationMode);
  if (settings.inAppNotificationsEnabled) return sound ? "both" : "note";
  return sound ? "sound" : "off";
}

export const quietWhileOpen = () => otherChatsNotice(getClientSettings()) === "off";

export function hasDesktopNotifications(mode: NotificationMode) {
  return mode === "notifications" || mode === "notifications-and-sound";
}

let audioContext: AudioContext | undefined;
const buffers = new Map<string, Promise<AudioBuffer>>();

/** Called from a gesture so browsers allow later background playback. */
export function unlockNotificationAudio() {
  audioContext ??= new AudioContext();
  void audioContext.resume().catch(() => undefined);
}

export async function playNotificationSound(
  kind: "completion" | "input",
  shouldPlay: () => boolean,
) {
  if (!audioContext || audioContext.state !== "running") return;
  const context = audioContext;
  const url = kind === "completion" ? completionUrl : inputUrl;
  try {
    let buffer = buffers.get(url);
    if (!buffer) {
      buffer = fetch(url)
        .then((response) => response.arrayBuffer())
        .then((data) => context.decodeAudioData(data));
      buffers.set(url, buffer);
    }
    const decoded = await buffer;
    if (!shouldPlay() || context.state !== "running") return;
    const source = context.createBufferSource();
    source.buffer = decoded;
    source.connect(context.destination);
    source.start();
  } catch {
    buffers.delete(url);
  }
}
