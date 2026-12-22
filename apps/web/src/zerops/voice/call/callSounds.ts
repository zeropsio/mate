/** The call's three short sounds: it is on, it is over, its message left. */
import offUrl from "~/assets/call-off.m4a";
import onUrl from "~/assets/call-on.m4a";
import sentUrl from "~/assets/call-sent.m4a";

const SOUNDS = { on: onUrl, off: offUrl, sent: sentUrl } as const;

export function playCallSound(which: keyof typeof SOUNDS): void {
  const sound = new Audio(SOUNDS[which]);
  sound.volume = 0.5;
  // A browser that keeps it back loses nothing but the sound.
  void sound.play().catch(() => undefined);
}
