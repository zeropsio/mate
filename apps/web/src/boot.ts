/**
 * The page's boot entry: a few lines the page runs ahead of the app's bundle (`index.html`), while
 * that bundle still downloads and compiles. It watches the files of the build the page names, so
 * a page whose bundle a deploy left missing recovers though no line of the app runs
 * (`lib/staleChunk.ts`), asks for the files of the page's address (`lib/pageFiles.ts`), and begins the page's opening: Zerops HQ's session, the person and HQ's
 * connection, which the app takes over when it starts (`zerops/openingAhead.ts`). Where it cannot
 * (a desktop window, storage refused), it does nothing, and the app opens each by itself.
 *
 * It imports only modules that load nothing else: whatever it imported would have to load before
 * it could run.
 */
import { askPageFiles } from "./lib/pageFiles";
import { watchBootFiles } from "./lib/staleChunk";
import { beginOpening } from "./zerops/openingAhead";

watchBootFiles();
askPageFiles();

try {
  beginOpening();
} catch {
  // Storage the browser refuses to hand out: the app opens everything by itself.
}
