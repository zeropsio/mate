import { expect, it } from "vite-plus/test";

import type { ZeropsDoor } from "./api.ts";
import { letComputerIn } from "./computerEntry.ts";
import { ZeropsApiError } from "./errors.ts";

/** Zerops that takes a key only in sudo mode, and a person who answers its prompts. */
const zerops = (inSudo: boolean, says: "confirmed" | "cancelled") => {
  const keys: Array<string> = [];
  const asked: Array<string> = [];
  let sudo = inSudo;
  const door = ((path: string, init?: RequestInit) => {
    if (!sudo) {
      return Promise.reject(
        new ZeropsApiError("Not in sudo mode", "forbidden", 403, "notInSudoMode"),
      );
    }
    keys.push(`${path} ${String(init?.body)}`);
    return Promise.resolve(undefined);
  }) as ZeropsDoor;
  const prompt = () => {
    asked.push("sudo");
    if (says === "confirmed") sudo = true;
    return Promise.resolve(says);
  };
  return { keys, asked, door, prompt };
};

// witness: packages/client-runtime/src/zerops/computerEntry.ts | cause.code !== "notInSudoMode" → cause.code !== ""
it("ZV-COMPUTERIN: A computer's key goes to Zerops from the person's own session, each time right after their Mate wrote the yes down, asked for once more where its sudo ran out, and never where the person or the Mate said no; breaks: a press ends in a refusal the person can't answer, or a key is in that no Mate can take back", async () => {
  const ranOut = zerops(false, "confirmed");
  const thought = { sudoAhead: () => Promise.resolve("confirmed" as const), sudo: ranOut.prompt };
  const yes = (order: Array<string>, says?: string) => () => {
    order.push("yes");
    return Promise.resolve(says);
  };
  const ended = letComputerIn(ranOut.door, thought, "P1", "KEY=", yes(ranOut.asked)).catch(
    () => "refused",
  );
  expect(await ended).toBe("in");
  expect(ranOut.keys).toEqual(['/project/P1/vpn {"publicKey":"KEY="}']);
  expect(ranOut.asked).toEqual(["yes", "sudo", "yes"]);
  for (const inSudo of [true, false]) {
    const no = zerops(inSudo, "cancelled");
    const prompts = { sudoAhead: no.prompt, sudo: no.prompt };
    expect(await letComputerIn(no.door, prompts, "P1", "KEY=", yes(no.asked))).toBe("left");
    expect([no.keys, no.asked]).toEqual([[], ["sudo"]]);
  }
  const mateNo = zerops(true, "confirmed");
  const prompts = { sudoAhead: mateNo.prompt, sudo: mateNo.prompt };
  const said = letComputerIn(mateNo.door, prompts, "P1", "KEY=", yes([], "It no longer asks."));
  expect(await said).toEqual({ refused: "It no longer asks." });
  expect(mateNo.keys).toEqual([]);
});
