/**
 * The pages of one demanded design that agents' calls are writing now: the Mate's stream of each
 * call's text so far (`DesignWriting`), folded into one fact beside the design's. It runs while the
 * design's own stream runs (`mateDesignHost.ts`).
 */
import { WS_METHODS, type DesignWriting, type EnvironmentId } from "@t3tools/contracts";
import * as Stream from "effect/Stream";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { mateDesignId, type MateDesignKey } from "../families/mateDesign.ts";
import {
  mateDesignWritingLink,
  mateDesignWritingScope,
  type MateDesignWritingValue,
} from "../families/mateDesignWriting.ts";
import type { AccountStore } from "../store.ts";
import { makeMateFrameSink, makeMateFrameWire, startMateFrameStream } from "./mateFrameStream.ts";

const NONE: MateDesignWritingValue = new Map();

/**
 * The pages after one word of the stream: a call's text grows where it says; a text that does not
 * follow what is held (a word lost) is left out until the call's next whole one; an end says how
 * its call ended, and a page's next call replaces it.
 */
export function foldWriting(
  held: MateDesignWritingValue,
  word: DesignWriting,
): MateDesignWritingValue {
  const was = held.get(word.file);
  const same = was !== undefined && was.call === word.call;
  if (word.text === null) {
    if (!same || was.ended !== null) return held;
    return new Map(held).set(word.file, {
      ...was,
      ended: word.failed === true ? "failed" : "written",
    });
  }
  if (word.at > 0 && (!same || was.text.length !== word.at)) return held;
  return new Map(held).set(word.file, {
    call: word.call,
    text: word.at === 0 ? word.text : was!.text + word.text,
    whole: word.whole === true,
    ended: null,
    place: word.place ?? (same ? was.place : null),
  });
}

export function startMateDesignWriting(options: {
  readonly key: MateDesignKey;
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
}) {
  const { store, key } = options;
  const id = mateDesignId(key);
  const scope = mateDesignWritingScope(key);
  let pages = NONE;
  const sink = makeMateFrameSink<DesignWriting>(store, {
    scope,
    linkFact: `mateDesignWriting:${id}`,
    // A new session tells each call whole again: nothing of the last stands.
    begin: () => {
      pages = NONE;
    },
    rowsOf: (word, revision) => {
      pages = foldWriting(pages, word);
      return [{ family: "mateDesignWriting", id, value: pages, revision }];
    },
    deny: () =>
      store.dispatch({ kind: "access", family: "mateDesignWriting", id, access: "denied" }),
  });
  const wire = makeMateFrameWire<DesignWriting>({
    registry: options.registry,
    environmentId: key.environmentId as EnvironmentId,
    subscribe: (client) =>
      client[WS_METHODS.subscribeDesignWriting]({ path: key.path }).pipe(
        Stream.catchTag("DesignError", (error) =>
          Stream.fail({ message: error.message, refused: true as const }),
        ),
      ),
  });
  return startMateFrameStream({
    key: mateDesignWritingLink(key),
    scope,
    store,
    sink,
    wire,
    ended: "The Mate stopped telling the pages being written.",
  });
}
