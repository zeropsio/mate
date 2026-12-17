/**
 * What a person's message is about, where a page wrote it for something it shows: a change, by
 * its application and its number there, at the head the page showed when the person pressed. It
 * rides the message from the composer to the engine, which keeps it on the person's item, and the
 * turn the message starts names that change from its first second, on every device.
 *
 * @module messageAbout
 */
import * as Schema from "effect/Schema";

import { PositiveInt, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** A change, as a review's fix asks its Mate about it. */
export const MessageAbout = Schema.Struct({
  kind: Schema.Literal("change"),
  /**
   * The application the change is in, as the page that wrote it knew it: change numbers are per
   * application. Version rule: a client built before it sends none, and such a message names no
   * Draft for its run (`RunAbout`), though it still reads as aimed.
   */
  appId: Schema.optionalKey(TrimmedNonEmptyString),
  number: PositiveInt,
  /** The change's head as the page showed it; absent where HQ had not said it. */
  head: Schema.optionalKey(TrimmedNonEmptyString),
});
export type MessageAbout = typeof MessageAbout.Type;
