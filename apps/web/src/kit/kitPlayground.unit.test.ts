import { expect, it } from "vite-plus/test";

import { kitSearchQuery, validateKitSearch } from "./kitAppearance.ts";
import { decodeKitArgs, encodeKitArgs } from "./kitPlayground.ts";
import playground from "./playground/switch.tsx";

// witness: apps/web/src/kit/kitPlayground.ts | encodeURIComponent(value).replaceAll("!", "%21") → encodeURIComponent(value)
it("DH-PLAYGROUND: A playground link keeps a switch label of !false or !true as text alongside its boolean settings", () => {
  for (const label of ["!false", "!true"]) {
    const values = { label, checked: false, disabled: true };
    const args = encodeKitArgs(values, playground.initial);
    const query = kitSearchQuery(args === undefined ? {} : { args });
    const search = validateKitSearch(Object.fromEntries(new URLSearchParams(query)));
    expect(decodeKitArgs(search.args)).toEqual(values);
  }
});
