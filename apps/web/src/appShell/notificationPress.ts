/** A pressed notification, the browser's or the iPhone app's own: this page opens what it speaks of. */
import { shell } from "../shell";
import { askInFront } from "../zerops/inFront";
import { ringOf } from "./bell.logic";

export function openPressed(path: string, open: (path: string) => void): void {
  open(path);
  askInFront();
}

/** One pressed before this page ran is taken as it starts, so a press that started the app opens too. */
export function followShellPresses(open: (path: string) => void): void {
  const { bell } = shell();
  if (bell === undefined) return;
  const take = async () => {
    const pressed = await bell.takePressed();
    if (pressed !== null) openPressed(ringOf(pressed).path, open);
  };
  bell.onPressed(() => void take());
  void take();
}
