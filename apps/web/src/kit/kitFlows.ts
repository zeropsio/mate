import type { FlowStates } from "../design/mount";
import type { KitFlow, KitFlowState } from "./flowAddress";

/**
 * The design harness's pages as the kit's flows: a surface's states over made-up data, drawn from
 * the kit's components. A build serves them where it carries the harness (the dev server and every
 * hosted setup, `zerops.yml`); a build without it lists none and bundles none.
 */
const sources: Readonly<Record<string, string>> =
  import.meta.env.VITE_DESIGN_HARNESS === ""
    ? {}
    : import.meta.glob<string>("/design*.html", { query: "?raw", import: "default", eager: true });

const definitions: Readonly<Record<string, FlowStates>> =
  import.meta.env.VITE_DESIGN_HARNESS === ""
    ? {}
    : import.meta.glob<FlowStates>("/src/design/*.states.ts", { import: "default", eager: true });

const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&#39;": "'",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

const metaOf = (source: string, name: string): string | undefined => {
  const content = new RegExp(
    `<meta\\s+name="${name}"\\s+content=(?:'([^']*)'|"([^"]*)")`,
    "u",
  ).exec(source);
  const raw = content?.[1] ?? content?.[2];
  return raw?.replace(/&(?:amp|#39|quot|lt|gt);/gu, (entity) => ENTITIES[entity] ?? entity);
};

const isState = (value: unknown): value is KitFlowState =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  typeof value.id === "string" &&
  "label" in value &&
  typeof value.label === "string" &&
  "search" in value &&
  typeof value.search === "string";

/** A page's states; a meta that does not parse lists none, and the page still shows. */
const statesOf = (source: string): readonly KitFlowState[] | undefined => {
  const raw = metaOf(source, "kit-states");
  if (raw === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isState) : undefined;
  } catch {
    return undefined;
  }
};

const htmlFlows = Object.entries(sources).map(([path, source]): KitFlow => {
  const area = metaOf(source, "kit-area");
  const states = statesOf(source);
  return {
    id: path.slice(1, -".html".length),
    title: (/<title>([^<]*)<\/title>/u.exec(source)?.[1] ?? path)
      .replace(/^Mate — (?:the )?/u, "")
      .replace(/ harness$/u, "")
      .replace(/^\p{Ll}/u, (first) => first.toUpperCase()),
    href: `${import.meta.env.BASE_URL}${path.slice(1)}`,
    module: /<script[^>]*\bsrc="([^"]+)"/u.exec(source)?.[1] ?? "",
    ...(area === undefined ? {} : { area }),
    ...(states === undefined ? {} : { states }),
  };
});

/** A flow's name is its states file's name, as the server that answers its address reads it (`vite.config.ts`). */
const flowNameOf = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1, -".states.ts".length);

const definedFlows = Object.entries(definitions).map(([path, flow]): KitFlow => ({
  id: `design-${flowNameOf(path)}`,
  title: flow.title,
  area: flow.area,
  href: `${import.meta.env.BASE_URL}design-${flowNameOf(path)}.html`,
  module: path.replace(/\.states\.ts$/u, ".flow.tsx"),
  states: flow.states.map(({ id, label }) => ({
    id,
    label,
    search: new URLSearchParams({ state: id }).toString(),
  })),
}));

export const KIT_FLOWS: readonly KitFlow[] = [...htmlFlows, ...definedFlows].toSorted(
  (left, right) => left.title.localeCompare(right.title),
);
