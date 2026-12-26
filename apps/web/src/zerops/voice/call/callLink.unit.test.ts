import { expect, it } from "vite-plus/test";

import { callLink } from "./callLink";

// witness: apps/web/src/zerops/voice/call/callLink.ts | last!.back = ports.now(); → last!.back = null;
it("VCH-LINK: A call tells when its link to the Mate was last lost, whether its person was looking and for how long it was gone, and nothing of a link that held", () => {
  let now = 1_000;
  let hidden = false;
  const link = callLink({ since: 1_000, now: () => now, hidden: () => hidden });
  link.sees(true);
  expect(link.told()).toEqual({ losses: 0, hiddenAtEnd: false });
  now = 9_000;
  hidden = true;
  link.sees(false);
  link.sees(false);
  expect(link.told()).toMatchObject({ losses: 1, lostAtMs: 8_000, lostHidden: true, goneMs: null });
  now = 12_000;
  hidden = false;
  link.sees(true);
  expect(link.told()).toEqual({
    losses: 1,
    hiddenAtEnd: false,
    lostAtMs: 8_000,
    lostHidden: true,
    goneMs: 3_000,
  });
});
