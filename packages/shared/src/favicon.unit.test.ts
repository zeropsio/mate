import { expect, it } from "vite-plus/test";

import { faviconUrlForOrigin } from "./favicon.ts";

// witness: packages/shared/src/favicon.ts | encodeURIComponent(`http://${url.hostname}`) → encodeURIComponent(`http://${url.host}`)
it("SH-FAVICON-HOSTNAME: A link's site mark is looked up by the site's hostname alone, never its port, path or query; breaks: a link with a port shows no mark of its site", () => {
  const lookup = new URL(
    faviconUrlForOrigin("https://github.com:8443/owner/repo?private=query", 64) ?? "",
  );
  expect(lookup.searchParams.get("url")).toBe("http://github.com");
  expect(lookup.searchParams.get("size")).toBe("64");
});
