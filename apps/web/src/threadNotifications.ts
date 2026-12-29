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

let originalFavicon: HTMLLinkElement | undefined;
let badgeFavicon: HTMLLinkElement | undefined;

export function setNotificationBadge(count: number) {
  // The Mac app counts on its Dock icon; a tab on its own.
  if (window.desktopBridge) {
    window.desktopBridge.setBadge(count);
    return;
  }
  let image: string | null = null;
  if (count > 0) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#e5484d";
      context.beginPath();
      context.arc(32, 32, 28, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "white";
      context.font = `600 ${count > 9 ? 30 : 40}px "Segoe UI", sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(count > 9 ? "9+" : String(count), 32, 34);
      image = canvas.toDataURL("image/png");
    }
  }
  if (image) {
    if (!badgeFavicon) {
      originalFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]') ?? undefined;
      badgeFavicon = document.createElement("link");
      badgeFavicon.rel = "icon";
      badgeFavicon.type = "image/png";
      badgeFavicon.sizes.value = "64x64";
      originalFavicon?.remove();
      document.head.append(badgeFavicon);
    }
    badgeFavicon.href = image;
  } else if (badgeFavicon) {
    badgeFavicon.remove();
    badgeFavicon = undefined;
    if (originalFavicon) document.head.append(originalFavicon);
    originalFavicon = undefined;
  }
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
