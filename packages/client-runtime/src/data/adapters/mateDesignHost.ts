/**
 * The account's designs: one demanded stream per Mate and folder, shared by every view that holds
 * it and stopped with the last, and the writes a canvas makes. Gone with the account.
 */
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import { designWriteSend } from "../operations/executors/mateDesignWrite.ts";
import type { AccountStore } from "../store.ts";
import { makeMateDesignWire, startMateDesign } from "./mateDesign.ts";
import {
  designAssetSend,
  designCarrySend,
  designCopySend,
  designMoveSend,
  makeDesignWrites,
} from "./mateDesignWrites.ts";

export function makeMateDesigns(options: {
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
  readonly makeId: () => string;
}) {
  const { store, registry } = options;
  const held = new Map<string, { count: number; readonly stop: () => void }>();
  let closed = false;
  const writes = makeDesignWrites({
    store,
    send: designWriteSend(registry),
    sendAsset: designAssetSend(registry),
    sendCopy: designCopySend(registry),
    sendMove: designMoveSend(registry),
    sendCarry: designCarrySend(registry),
    current: () => !closed,
    makeId: options.makeId,
  });
  return {
    data: store.data,
    /** Holds one design's stream until the returned release; a closed account holds nothing. */
    hold(key: MateDesignKey): () => void {
      if (closed) return () => {};
      const id = mateDesignId(key);
      let entry = held.get(id);
      if (entry === undefined) {
        entry = {
          count: 0,
          ...startMateDesign({ key, store, wire: makeMateDesignWire({ registry, key }) }),
        };
        held.set(id, entry);
      }
      entry.count++;
      const holding = entry;
      let released = false;
      return () => {
        if (released || closed) return;
        released = true;
        if (--holding.count === 0) {
          holding.stop();
          held.delete(id);
        }
      };
    },
    write: writes.write,
    putAsset: writes.putAsset,
    copy: writes.copy,
    move: writes.move,
    merge: writes.merge,
    addToDraft: writes.addToDraft,
    close() {
      closed = true;
      for (const entry of held.values()) entry.stop();
      held.clear();
    },
  };
}

export type MateDesigns = ReturnType<typeof makeMateDesigns>;
