import { expect, it } from "vite-plus/test";
import { hqRequest } from "./request.ts";
import { openingBySession, openingByTicket } from "./structureSocket.ts";

// witness: packages/client-runtime/src/zerops/hq/structureSocket.ts | wire: String(HQ_WIRE_NUMBER) → wire: "16"
it("HQE-WIRE-ONE: The socket names the same wire number as the requests beside it; breaks: HQ raises its lowest served number by what the requests say, closes every socket of the very web it serves, and each page reloads for ever", () => {
  const ofRequests = new Headers(hqRequest({}).headers).get("X-HQ-Wire");
  for (const { url } of [
    openingBySession("https://hq.invalid", "session"),
    openingByTicket("https://hq.invalid", "ticket"),
  ])
    expect(new URL(url).searchParams.get("wire")).toBe(ofRequests);
});

// witness: packages/client-runtime/src/zerops/hq/structureSocket.ts | if (page.navigator?.webdriver) → if (!page.navigator?.webdriver)
it("HQE-DRIVEN: Only a browser a script drives says so to HQ, which leaves it out of the person's open browsers; breaks: every check of ours lights the icon for the person whose account it uses", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const asked = (webdriver: boolean) => {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { webdriver } });
    return new URL(openingBySession("https://hq.invalid", "session").url).searchParams.get(
      "driven",
    );
  };
  try {
    expect(asked(true)).toBe("1");
    expect(asked(false)).toBeNull();
  } finally {
    if (before) Object.defineProperty(globalThis, "navigator", before);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
