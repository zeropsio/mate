/**
 * The design harness page's boot entry on a dev server, as `src/boot.ts` is the app's: inlined in
 * the page's head, it watches the files the page names, so a page whose module graph lost a
 * request reloads once. It opens no HQ, which is all the app's entry does beside. It also says when
 * a page (each frame of the kit by itself) asks for more than one connection to a Draft's address carries (1,000 requests): its
 * modules come in one answer (`scripts/designPageModules.ts`), so what is left is loaded later.
 */
import { staleChunkRecovery, watchBootFiles } from "./lib/staleChunk";

const MOST_REQUESTS = 900;

watchBootFiles();

// Without the one answer the page would ask for each module alone: it reloads, once a minute.
window.addEventListener(
  "error",
  ({ target }) => {
    if (target instanceof HTMLScriptElement && target.src.includes("/@design-modules"))
      staleChunkRecovery.recoverFiles([]);
  },
  true,
);

let asked = 0;
new PerformanceObserver((list, observer) => {
  asked += (list.getEntries() as PerformanceResourceTiming[]).filter(
    // A module brought in the one answer is an entry too, but went over no connection.
    ({ name, nextHopProtocol }) =>
      name.startsWith(location.origin) && nextHopProtocol.startsWith("h"),
  ).length;
  if (asked <= MOST_REQUESTS) return;
  observer.disconnect();
  console.error(
    `This design page asked for over ${MOST_REQUESTS} files. Zerops' balancer closes a connection after 1,000, so the page may stay blank through a Draft's address. Load less at once.`,
  );
}).observe({ type: "resource", buffered: true });
