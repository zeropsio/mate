/**
 * Whether the person is here, for what reads and connects on their behalf. A tab they look at says
 * so by itself; a call they are on says it for a tab they do not look at. A line lost under a call
 * is asked for again at once, and what the call is told of the work stays read.
 */
import type { PageSource } from "@t3tools/client-runtime/zerops/knowledge";

export function makeAttendance(tab: PageSource) {
  let held = 0;
  const hearing = new Set<Parameters<PageSource["listen"]>[0]>();
  const hidden = () => held === 0 && tab.hidden();
  const say = () => {
    for (const hear of hearing) hear({ type: "visibility", hidden: hidden() });
  };
  /** The tab, hidden only while nobody is here. */
  const page: PageSource = {
    ...tab,
    hidden,
    listen: (hear) => {
      hearing.add(hear);
      const stop = tab.listen((event) =>
        hear(event.type === "visibility" ? { type: "visibility", hidden: hidden() } : event),
      );
      return () => {
        hearing.delete(hear);
        stop();
      };
    },
  };
  /** The person is here, whatever the tab shows, until the returned function is called. */
  const attend = () => {
    let here = true;
    held += 1;
    say();
    return () => {
      if (!here) return;
      here = false;
      held -= 1;
      say();
    };
  };
  return { page, attend };
}
