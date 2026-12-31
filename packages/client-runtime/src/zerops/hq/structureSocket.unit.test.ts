import { expect, it } from "vite-plus/test";
import { openingBySession } from "./structureSocket.ts";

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
