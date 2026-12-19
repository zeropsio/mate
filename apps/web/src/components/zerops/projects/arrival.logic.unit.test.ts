import { expect, it } from "vite-plus/test";
import { signInSettled } from "./arrival.logic";

// witness: apps/web/src/components/zerops/projects/arrival.logic.ts | || input.hq.unreachable; → ;
it("ARR-HQ-UNREACHABLE: The welcome's wait on HQ's record of the first sign-in ends once HQ failing its first answer is unreachable past its grace, as the menu says it; breaks: the overview waits on the welcome until HQ's retries cap, half a minute behind the menu.", () => {
  const hq = { refusal: null, capped: false, unreachable: false };
  expect(signInSettled({ recordRead: false, hq })).toBe(false);
  expect(signInSettled({ recordRead: false, hq: { ...hq, unreachable: true } })).toBe(true);
  expect(signInSettled({ recordRead: false, hq: { ...hq, capped: true } })).toBe(true);
  expect(signInSettled({ recordRead: false, hq: { ...hq, refusal: "forbidden" } })).toBe(true);
  expect(signInSettled({ recordRead: true, hq })).toBe(true);
});
