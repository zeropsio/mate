/**
 * A notification, the browser's or the iPhone app's own: pressed, this page opens what it speaks of;
 * come while the page is in front, the page says whether the person sees its conversation already.
 */
import { shell } from "../shell";
import { askInFront, seesConversation } from "../zerops/inFront";
import { conversationAsked, pathToOpen, ringOf } from "./bell.logic";

function openPressed(path: string, open: (path: string) => void): void {
  open(path);
  askInFront();
}

/** What the worker (`sw.ts`) says or asks. */
export function hearWorker(
  { data, ports }: Pick<MessageEvent<unknown>, "data" | "ports">,
  open: (path: string) => void,
): void {
  const path = pathToOpen(data);
  if (path !== null) openPressed(path, open);
  const conversation = conversationAsked(data);
  if (conversation !== null) ports[0]?.postMessage(seesConversation(conversation));
}

/**
 * One pressed before this page ran is taken as it starts, so a press that started the app opens too.
 * `quiet`: the person chose that an open Mate says nothing.
 */
export function followShellPresses(open: (path: string) => void, quiet: () => boolean): void {
  const { bell } = shell();
  if (bell === undefined) return;
  const take = async () => {
    const pressed = await bell.takePressed();
    if (pressed !== null) openPressed(ringOf(pressed).path, open);
  };
  bell.onRinging?.((conversation) => quiet() || seesConversation(conversation));
  bell.onPressed(() => void take());
  void take();
}
