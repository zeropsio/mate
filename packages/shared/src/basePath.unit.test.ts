import { expect, it } from "vite-plus/test";

import { withBasePath } from "./basePath.ts";

// witness: packages/shared/src/basePath.ts | url.search = query === -1 ? "" : route.slice(query); → url.search = "";
it("SH-ROUTEQUERY: A picture's address with its revision (`…/hero.png?v=3`) loads from a Mate served under a path of its origin: the path is joined, a `?` in the file's name stays escaped, the query stays the query; breaks: no picture of any design loads", () => {
  const at = (route: string) => withBasePath("https://mate.example/mate/?old=1#x", route);
  expect(at("/api/assets/key/assets/hero.png?v=3-ab")).toBe(
    "https://mate.example/mate/api/assets/key/assets/hero.png?v=3-ab",
  );
  expect(at("/api/assets/key/what%3F.png")).toBe(
    "https://mate.example/mate/api/assets/key/what%3F.png",
  );
});
