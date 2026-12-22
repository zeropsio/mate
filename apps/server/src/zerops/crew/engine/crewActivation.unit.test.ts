import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { crewActivation } from "./crewActivation.ts";

const watched = () => {
  const calls: Array<string> = [];
  const activation = crewActivation(
    Effect.sync(() => {
      calls.push("installed");
    }),
    () =>
      Effect.sync(() => {
        calls.push("tools replaced");
        return true;
      }),
  );
  return { calls, activation };
};

// witness: apps/server/src/zerops/crew/engine/crewActivation.ts | first ? Effect.asVoid( → !first ? Effect.asVoid(
it.effect(
  "CD-FIRSTAPPLY: A Mate's first Apply installs the crew's verbs, then has every open session take them, once; a Mate that booted with a crew replaces nothing; breaks: the conversation that proposed the crew has no crew_answer or crew_tell_lead, so its person has to relay",
  () =>
    Effect.gen(function* () {
      const fresh = watched();
      yield* fresh.activation.atApply;
      yield* fresh.activation.atApply;
      expect(fresh.calls).toEqual(["installed", "tools replaced"]);

      const booted = watched();
      yield* booted.activation.atBoot;
      yield* booted.activation.atApply;
      expect(booted.calls).toEqual(["installed"]);
    }),
);
