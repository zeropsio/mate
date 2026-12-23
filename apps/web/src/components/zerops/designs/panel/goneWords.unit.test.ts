import { expect, it } from "vite-plus/test";

import type { DesignSource } from "../source";
import { goneWords } from "./goneWords";

const ANA = { kind: "person", id: "ana", name: "Ana", picture: null } as const;
const gone = (by: NonNullable<DesignSource["gone"]>["by"]) => ({
  called: "Saturday invite",
  by,
  back: "a".repeat(40),
});

// witness: apps/web/src/components/zerops/designs/panel/goneWords.ts | const own = by.every(({ id }) => id === viewer); → const own = false;
it("DP-GONEBY: A design deleted while it is open says who deleted it by name, and You to the one who did; breaks: somebody drawing in it is not told whose decision it was, or reads their own name as a stranger's", () => {
  expect(goneWords(gone([ANA]), "ben").title).toBe("Ana deleted Saturday invite");
  expect(goneWords(gone([ANA]), "ana").title).toBe("You deleted Saturday invite");
  expect(goneWords(gone([]), "ben").title).toBe("Saturday invite is gone");
});
