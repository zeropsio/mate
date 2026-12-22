/**
 * The design harness page's boot entry on a dev server, as `src/boot.ts` is the app's: inlined in
 * the page's head, it watches the files the page names, so a page whose module graph lost a
 * request reloads once. It opens no HQ, which is all the app's entry does beside.
 */
import { watchBootFiles } from "./lib/staleChunk";

watchBootFiles();
