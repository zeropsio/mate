import { expect, it } from "vite-plus/test";

import { crewDeliverAsk } from "./phrases.ts";

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | `${host}, branch ${branch} at ${head}`, → `${host}, branch main at ${head}`,
it("CA8: A confirmed delivery names the exact accepted commits on the branch that holds them and asks for that branch's Draft. An answer with only local edits cannot start a delivery", () => {
  const first = "1".repeat(40);
  const head = "2".repeat(40);
  const delivery = crewDeliverAsk({
    _tag: "deliverDraft",
    dirtyPaths: ["/app/src/approved.ts"],
    targets: [
      {
        host: "appdev",
        branch: "ui/settings",
        head,
        pieces: [
          { title: "Save settings", commit: first },
          { title: "Read settings", commit: head },
        ],
      },
    ],
  });
  expect(delivery?.count).toBe(2);
  expect(delivery?.ask).toContain(`appdev, branch ui/settings at ${head}`);
  expect(delivery?.ask).toContain(`${first} "Save settings"`);
  expect(delivery?.ask).toContain(`${head} "Read settings"`);
  expect(delivery?.ask).toContain("/app/src/approved.ts");
  expect(delivery?.ask).toContain(
    'action="open-change" and then action="describe-change" handover=true',
  );
  expect(crewDeliverAsk({ _tag: "deliverDraft", dirtyPaths: ["/app/src/approved.ts"] })).toBeNull();
});
