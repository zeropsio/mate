/**
 * The engine's one admission site (D6): whose login a run or a person's words spend is asked of
 * the `RunAdmission` port here, for every run at its admitted transition (`run.prepare`) and for
 * every steer before it reaches the agent (`provider.steer`). As a session opens, it is asked
 * whether the login is still theirs (`session.open`).
 *
 * @module engine/effects/admission
 */
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import type { Principal, RunAdmissionRefusal, RunTrigger } from "@t3tools/contracts";

import { RunAdmission, type RunRefused, type WhoseLogin } from "../ports.ts";
import { wordsOf } from "./shared.ts";

/** A refusal: its words, and the login it was for when admission named one. */
export interface AdmitRefusal {
  readonly words: string;
  readonly admission?: RunAdmissionRefusal;
  /** The door could not say now (`RunRefused.undetermined`): ask again before refusing. */
  readonly undetermined?: true;
  readonly forNow?: true;
}

/** What the door answered: its refusal, or whose login it is. */
interface Answer {
  readonly refused: AdmitRefusal | null;
  readonly login?: string;
}

interface Asked {
  readonly briefLogin?: string;
  readonly instanceId: string | null;
  readonly principal: Principal;
  readonly trigger: RunTrigger;
}

const askOf =
  (
    door: (input: Asked & { readonly instanceId: string }) => Effect.Effect<WhoseLogin, RunRefused>,
  ) =>
  ({ instanceId, principal, trigger, briefLogin }: Asked): Effect.Effect<Answer> =>
    door({
      instanceId: instanceId ?? "",
      principal,
      trigger,
      ...(briefLogin === undefined ? {} : { briefLogin }),
    }).pipe(
      Effect.map((login): Answer => ({ refused: null, ...(login === undefined ? {} : { login }) })),
      Effect.catchTags({
        RunRefused: (refusal): Effect.Effect<Answer> =>
          Effect.succeed<Answer>({
            refused: {
              words: refusal.message,
              ...(refusal.admission === undefined ? {} : { admission: refusal.admission }),
              ...(refusal.undetermined === true ? { undetermined: true as const } : {}),
              ...(refusal.forNow === true ? { forNow: true } : {}),
            },
          }),
      }),
      // An admission that broke admits nothing: its words are the refusal's.
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.failCause(cause)
          : Effect.succeed({
              refused: { words: `The run could not be admitted: ${wordsOf(cause)}` },
            }),
      ),
    );

/** Asks the door whether the run may start, and on whose login. */
export const makeAdmit = Effect.map(RunAdmission, (admission) => askOf(admission.admit));

/** Asks whether somebody admitted still has the login, and whose it is as it is asked. */
export const makeKeeps = Effect.map(RunAdmission, (admission) => askOf(admission.keeps));
