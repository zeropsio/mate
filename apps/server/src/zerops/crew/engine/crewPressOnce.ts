/**
 * A press sent again. The page names each direct press once (`pressId`) and sends it again under
 * the same name when it lost the answer: the crew takes it once, and every later copy hears what
 * the first one heard.
 *
 * @module crew/engine/crewPressOnce
 */
import { CommandId, crewPressKept, type CommandResult, type CrewCommand } from "@t3tools/contracts";
import { usageDigest as digest } from "@t3tools/shared/agentUsage";
import * as Effect from "effect/Effect";

import type { CrewPressPrincipal } from "../crewMateVerbs.ts";

/** The receipt a press is kept under, and what it asked for. */
export interface CrewPressKey {
  readonly commandId: CommandId;
  readonly requestKey: string;
}

/** The press's own words: a file sent again was uploaded again, so its upload names nothing. */
const wordsOf = (press: CrewCommand) =>
  press._tag === "message"
    ? {
        ...press,
        attachments: press.attachments.map((file) => [
          file.type,
          file.name,
          file.mimeType,
          file.sizeBytes,
        ]),
      }
    : press;

/**
 * None for a press whose receipt cannot answer it (`crewPressKept`) or that has no name. The name is
 * its person's own, so two people who send the same one make two presses.
 */
export const crewPressKey = (
  press: CrewCommand,
  principal: CrewPressPrincipal,
  pressId: string | undefined,
): CrewPressKey | undefined =>
  pressId === undefined || principal.kind !== "session" || !crewPressKept(press)
    ? undefined
    : {
        commandId: CommandId.make(`crew-press:${digest([principal.subject, pressId])}`),
        requestKey: digest(wordsOf(press)),
      };

/**
 * `allowed` comes before the receipt, so nobody hears of a press they may no longer make. A press
 * that fails before the crew takes it, as one whose upload its first copy already took, looks once
 * more: only without a receipt is the failure its answer.
 */
export const pressOnce = <A, E, R>(ports: {
  readonly allowed: Effect.Effect<void, E, R>;
  readonly receipt: Effect.Effect<CommandResult | null, E, R>;
  readonly act: Effect.Effect<A, E, R>;
  readonly answered: (result: CommandResult) => Effect.Effect<A, E, R>;
}): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    yield* ports.allowed;
    const told = yield* ports.receipt;
    if (told !== null) return yield* ports.answered(told);
    return yield* ports.act.pipe(
      Effect.catch((failure) =>
        Effect.flatMap(ports.receipt, (since) =>
          since === null ? Effect.fail(failure) : ports.answered(since),
        ),
      ),
    );
  });
