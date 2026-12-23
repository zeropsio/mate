/**
 * A pen.dev file read and turned into design files off the page's own thread: a large one holds
 * a hundred thousand layers. Its lucide icons are drawn from lucide's own drawings (ISC), loaded
 * only for the icons the file uses. Asked once, it tells how far it is and answers every screen;
 * the person picks which come.
 */
import dynamicIconImports from "lucide-react/dynamicIconImports";

import { penToDesign, readPenFile, type PenImport } from "@t3tools/shared/design/io/pen";
import { failureWords } from "@t3tools/shared/failureWords";

export type PenAsk = { readonly bytes: ArrayBuffer; readonly taken: ReadonlyArray<string> };

export type PenTold =
  | { readonly kind: "progress"; readonly done: number; readonly total: number }
  | { readonly kind: "done"; readonly design: PenImport; readonly readMs: number }
  | { readonly kind: "failed"; readonly message: string };

const port = globalThis as unknown as {
  onmessage: ((event: MessageEvent<PenAsk>) => void) | null;
  postMessage(message: PenTold): void;
};

type IconNode = ReadonlyArray<readonly [string, Readonly<Record<string, string>>]>;
const importers = dynamicIconImports as unknown as Readonly<
  Record<string, () => Promise<{ readonly __iconNode?: IconNode }>>
>;

/** Every lucide icon a file names. */
function lucideNames(node: unknown, into: Set<string>) {
  if (typeof node !== "object" || node === null) return;
  const record = node as Record<string, unknown>;
  if (record.type === "icon" && record.library === "lucide" && typeof record.icon === "string")
    into.add(record.icon);
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) for (const child of value) lucideNames(child, into);
    else if (typeof value === "object") lucideNames(value, into);
  }
}

const drawing = (node: IconNode) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${node
    .map(
      ([tag, attributes]) =>
        `<${tag} ${Object.entries(attributes)
          .filter(([name]) => name !== "key")
          .map(([name, value]) => `${name}="${value}"`)
          .join(" ")} />`,
    )
    .join("")}</svg>`;

port.onmessage = async (event) => {
  try {
    const began = performance.now();
    const doc = readPenFile(new TextDecoder().decode(event.data.bytes));
    const names = new Set<string>();
    lucideNames(doc, names);
    const icons = new Map<string, string>();
    await Promise.all(
      [...names].map(async (name) => {
        const load = importers[name];
        const node = load ? (await load()).__iconNode : undefined;
        if (node) icons.set(name, drawing(node));
      }),
    );
    const readMs = performance.now() - began;
    const taken = new Set(event.data.taken);
    const design = penToDesign(doc, {
      taken: (file) => taken.has(file),
      icon: (library, name) => (library === "lucide" ? (icons.get(name) ?? null) : null),
      progress: (done, total) => port.postMessage({ kind: "progress", done, total }),
    });
    port.postMessage({ kind: "done", design, readMs });
  } catch (error) {
    port.postMessage({
      kind: "failed",
      message: failureWords(error, "That pen.dev file could not be read."),
    });
  }
};
