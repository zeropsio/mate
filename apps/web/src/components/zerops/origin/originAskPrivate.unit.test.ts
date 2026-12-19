import { describe, expect, it } from "vitest";

import { githubVisibilityOf, githubVisibilityUrl, originAskDetails } from "./originAsk.logic";

describe("origin ask, a private repository", () => {
  // witness: apps/web/src/components/zerops/origin/originAsk.logic.ts | if (input.visibility === "hidden") → if (false)
  it("RH-ORIGINPRIVATE: A GitHub repository GitHub hides from a reader with no sign-in reads as private on the waiting origin card, whose words lead to keeping it on GitHub for access, while a public or unread one keeps both ways' words; breaks: a person importing a private repository waits at the card with no word that Mate can't read it", () => {
    const url = "https://github.com/acme/shop";
    expect([200, 404, 403, null].map(githubVisibilityOf)).toEqual([
      "public",
      "hidden",
      "unknown",
      "unknown",
    ]);
    expect(githubVisibilityUrl(url)).toBe("https://api.github.com/repos/acme/shop");
    expect(githubVisibilityUrl("https://gitlab.com/acme/shop")).toBeNull();
    const hidden = originAskDetails({ url, mateName: "Amos", visibility: "hidden" });
    expect(hidden).toContain("acme/shop is private");
    expect(hidden).toContain("Keep the code on GitHub to give it access");
    for (const visibility of ["public", "unknown"] as const) {
      expect(originAskDetails({ url, mateName: "Amos", visibility })).toContain("In Mate,");
    }
  });
});
