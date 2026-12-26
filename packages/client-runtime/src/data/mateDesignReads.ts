/**
 * Surface bindings of the account's designs: a design is held while a view observes its read, and
 * the hands on it are read from what the account already holds.
 */
import { Atom } from "effect/reactivity";
import type { MateDesigns } from "./adapters/mateDesignHost.ts";
import type { MateDesignKey } from "./families/mateDesign.ts";
import { mateDesign, type MateDesignRead } from "./projections/mateDesign.ts";

/** The signed-in account's designs; `null` between accounts. */
export const mateDesignsAtom = Atom.make<MateDesigns | null>(null).pipe(Atom.keepAlive);

const READING: MateDesignRead = {
  state: "reading",
  files: new Map(),
  assets: new Map(),
  clashes: null,
  removedBy: new Map(),
  gone: null,
  order: null,
  versions: new Map(),
};

const designAtoms = Atom.family((id: string) => {
  const [environmentId, path] = JSON.parse(id) as [string, string];
  const key: MateDesignKey = { environmentId, path };
  const demand = Atom.make((get) => {
    const host = get(mateDesignsAtom);
    if (host !== null) get.onObserved(() => host.hold(key));
    return host;
  });
  return Atom.make((get): MateDesignRead => {
    const host = get(demand);
    return host === null ? READING : get(host.data.project(mateDesign, key));
  });
});

/** One design's files and where its stream stands; observing it holds the stream. */
export const mateDesignAtom = (key: MateDesignKey) =>
  designAtoms(JSON.stringify([key.environmentId, key.path]));
