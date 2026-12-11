/**
 * The page's boot entry: a few lines the page runs ahead of the app's bundle (`index.html`), while
 * that bundle still downloads and compiles. It watches the files of the build the page names, so
 * a page whose bundle a deploy left missing recovers though no line of the app runs
 * (`lib/staleChunk.ts`). A signed-in reload has the data layer's HQ adapter begin its opening from
 * here — a ticket and the socket (`data/adapters/hqStreamAhead.ts`), with the sign-in this browser
 * keeps; the app's HQ client takes the socket over when it starts. A reload of a conversation or a
 * Mate's page asks that Mate's ticket the same way (`data/adapters/mateTicketAhead.ts`), and the
 * app's first ticket request takes HQ's answer. Where there is nothing to open —
 * no sign-in kept, a desktop window, storage refused — it does nothing, and the app opens its own
 * stream as it always did.
 *
 * It imports only those two modules, and the stream's module only the Mate's ticket's, which imports
 * nothing: whatever it imported would have to load before it could run.
 */
import { openHqStreamAhead } from "@t3tools/client-runtime/data/hqStreamAhead";
import { watchBootFiles } from "./lib/staleChunk";

watchBootFiles();

try {
  // A desktop window's sign-in is not this origin's storage.
  if (window.desktopBridge === undefined) {
    openHqStreamAhead(
      import.meta.env.VITE_HQ_ORIGIN ?? "",
      window.localStorage,
      window.location.pathname,
    );
  }
} catch {
  // Storage the browser refuses to hand out: the app opens its own stream.
}
