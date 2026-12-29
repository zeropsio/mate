import * as NodeEvents from "node:events";

import { expect, it } from "vite-plus/test";

import { exitWhenAnswered } from "./exitWhenAnswered.ts";

/** A turn of the event loop: what was scheduled for the next one has run. */
const turn = () => new Promise<void>((done) => setImmediate(done));

// witness: apps/server/src/zerops/exitWhenAnswered.ts | response.once("finish", once); → setImmediate(once);
it("RH-EXITANSWERED: The release loader asks a Mate to exit for its update; the Mate ends its process only once its answer, exiting, has left whole, however many turns the answer takes to be written, and once only; breaks: the loader reads a reset line as a refusal, abandons the new version and the Mate stays on the old one", async () => {
  const said: string[] = [];
  const answer = new NodeEvents.EventEmitter();
  exitWhenAnswered(answer as unknown as Parameters<typeof exitWhenAnswered>[0], () =>
    said.push("exit"),
  );
  await turn();
  await turn();
  said.push("answered");
  answer.emit("finish");
  answer.emit("close");
  await turn();
  expect(said).toEqual(["answered", "exit"]);
});
