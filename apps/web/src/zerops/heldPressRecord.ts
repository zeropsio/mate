import { CommandId, MessageId, ModelSelection } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

/**
 * A Send pressed before the Mate could take it: it goes by itself once the Mate can, from the
 * conversation's composer or, the person gone elsewhere, from the layout (`HeldPressSender`). It is
 * kept with its draft, so another page or a reload keeps it, and with its ids, so two tabs that
 * let it go make one command.
 */
export const PressedAhead = Schema.Struct({
  intent: Schema.Literals(["foreground", "background"]),
  /**
   * The model and mode it was pressed with, where it waits only for its pictures and files: one
   * that waits for its Mate goes with those the composer shows then (null).
   */
  settingsKey: Schema.NullOr(Schema.String),
  at: Schema.Number,
  commandId: CommandId,
  messageId: MessageId,
  /** The model the composer showed at the press, and the words its effort puts first; none known yet: null. */
  model: Schema.NullOr(
    Schema.Struct({ selection: ModelSelection, promptEffort: Schema.NullOr(Schema.String) }),
  ),
});
export type PressedAhead = typeof PressedAhead.Type;
const isHeldPress = Schema.is(PressedAhead);

/** Past it a press left behind by a closed page would surprise: its words stay unsent. */
export const HELD_PRESS_KEPT_MS = 10 * 60_000;

/** A stored press that may still go: one that waits for its Mate, pressed lately, `whole` with all it was pressed with. */
export const heldPressKept = (
  stored: unknown,
  whole: boolean,
  nowMs: number,
): PressedAhead | undefined =>
  whole &&
  isHeldPress(stored) &&
  stored.settingsKey === null &&
  nowMs - stored.at <= HELD_PRESS_KEPT_MS
    ? stored
    : undefined;
