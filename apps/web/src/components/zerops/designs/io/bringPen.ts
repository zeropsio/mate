/**
 * A pen.dev file dropped, brought into the design as one change: read in a worker, the person
 * picking its screens when it holds more than a few dozen; those screens where they stood on its
 * canvas, the components and icons they use, its theme added to the design's, its pages and notes
 * the design's. The person is told how far it is, and at its end what came and what could not.
 */
import {
  MANIFEST_FILE,
  readManifest,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";
import type { PenImport } from "@t3tools/shared/design/io/pen";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords } from "@t3tools/shared/listWords";

import { screenBox, type DesignSessionStore, type FileChange } from "../designSession";
import { broughtPlaces, joinTheme } from "./bringFigma";
import { pickPenScreens } from "./PenPicker";
import type { PenAsk, PenTold } from "./penWorker";

/** Past this many screens, the person picks which come. */
const PICK_ABOVE = 40;

function convertPen(ask: PenAsk, told: (done: number, total: number) => void): Promise<PenImport> {
  const worker = new Worker(new URL("./penWorker.ts", import.meta.url), { type: "module" });
  return new Promise<PenImport>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<PenTold>) => {
      const message = event.data;
      if (message.kind === "progress") {
        told(message.done, message.total);
        return;
      }
      worker.terminate();
      if (message.kind === "done") resolve(message.design);
      else reject(new Error(message.message));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || "That pen.dev file could not be read."));
    };
    worker.postMessage(ask, [ask.bytes]);
  });
}

/** The parts a set of files names, and those they name in turn. */
function partsUsed(texts: ReadonlyMap<string, string>, from: ReadonlyArray<string>): Set<string> {
  const found = new Set<string>();
  const queue = [...from];
  while (queue.length > 0) {
    const text = texts.get(queue.pop()!) ?? "";
    for (const [, name] of text.matchAll(/<x-([a-z0-9-]+)/gu)) {
      const file = `parts/${name}.html`;
      if (name === "set" || found.has(file) || !texts.has(file)) continue;
      found.add(file);
      queue.push(file);
    }
  }
  return found;
}

export async function bringPen(
  store: DesignSessionStore,
  file: File,
  /**
   * Where how far it is goes: the canvas's notice, or the sheet that says a new design's file
   * comes (`StartFromFile`), its words the one place.
   */
  howFar: (words: string) => void = (words) => store.getState().say(words),
): Promise<boolean> {
  const s = () => store.getState();
  howFar("Reading the pen.dev file");
  let saidAt = 0;
  const told = (done: number, total: number) => {
    const now = performance.now();
    if (now - saidAt < 250 && done < total) return;
    saidAt = now;
    howFar(`Bringing in ${done} of ${countWords(total, "page")}`);
  };
  let design: PenImport;
  try {
    design = await convertPen(
      { bytes: await file.arrayBuffer(), taken: [...s().files.keys()] },
      told,
    );
  } catch (error) {
    s().say(failureWords(error, "That pen.dev file could not be read."));
    return false;
  }
  const picked =
    design.screens.length > PICK_ABOVE
      ? await pickPenScreens(design)
      : new Set(design.screens.map((screen) => screen.id));
  if (picked === null || picked.size === 0) {
    s().say("Nothing of the pen.dev file was brought in.");
    return false;
  }
  const screens = design.screens.filter((screen) => picked.has(screen.id));
  const texts = new Map(design.files.map((entry) => [entry.file, entry.text]));
  const parts = partsUsed(
    texts,
    screens.map((screen) => screen.file),
  );
  // Each screen where it stood on pen.dev's canvas, under what stands on the design already.
  const placed = broughtPlaces(
    store,
    Object.fromEntries(screens.map((screen) => [screen.file, design.places[screen.file]!])),
  );
  const changes: FileChange[] = [
    ...[...screens.map((screen) => screen.file), ...parts].map((name) => ({
      file: name,
      apply: (current: string | null) => (current === null ? (texts.get(name) ?? "") : undefined),
      refused: `${name} was made meanwhile by someone else, so pen.dev's was not saved.`,
    })),
    ...(texts.has(THEME_FILE)
      ? [
          {
            file: THEME_FILE,
            apply: (current: string | null) => joinTheme(current, texts.get(THEME_FILE)!),
            refused: "The design's theme changed meanwhile, so pen.dev's variables were not added.",
          },
        ]
      : []),
    {
      file: MANIFEST_FILE,
      apply: (current: string | null) => {
        const manifest = readManifest(current);
        const files = new Set(screens.map((screen) => screen.file));
        const pages = manifest.pages.map((page) => ({
          name: page.name,
          screens: [...page.screens],
        }));
        for (const page of design.pages) {
          const own = page.screens.filter((screen) => files.has(screen));
          if (own.length === 0) continue;
          const same = pages.find((each) => each.name === page.name);
          if (same) same.screens.push(...own.filter((screen) => !same.screens.includes(screen)));
          else pages.push({ name: page.name, screens: own });
        }
        const at = new Date().toISOString();
        return writeManifest(current, {
          ...manifest,
          places: {
            ...manifest.places,
            ...placed,
          },
          pages,
          notes: [
            ...manifest.notes,
            ...design.notes.map((note, index) => ({
              id: `pen-${Date.now().toString(36)}-${index}`,
              text: note.text,
              by: "pen.dev",
              at,
              screen: null,
              done: false,
              color: null,
              picture: null,
              replies: [],
              x: note.x,
              y: note.y,
            })),
          ],
        });
      },
      refused: "The design's pages changed meanwhile, so pen.dev's were not added.",
    },
  ];
  s().changeDesign({ files: changes });
  // Shown whole, nothing chosen: no card or sheet comes over what just came.
  s().see(screens.flatMap((screen) => screenBox(s(), screen.file) ?? []));
  const lost = [...design.left].map(([one, { many, count }]) => countWords(count, one, many));
  // What came, each only when some did: never "0 components".
  const came = [
    ...(screens.length > 0 ? [countWords(screens.length, "page")] : []),
    ...(parts.size > 0 ? [countWords(parts.size, "component")] : []),
  ];
  s().say(
    `From pen.dev: ${came.length > 0 ? listWords(came) : "layers"}.${lost.length > 0 ? `\nCould not come: ${listWords(lost)}.` : ""}`,
  );
  return true;
}
