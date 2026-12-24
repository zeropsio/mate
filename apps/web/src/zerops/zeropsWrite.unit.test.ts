import { expect, it } from "vite-plus/test";

import type { AccountOperations } from "./accountOperations";
import { finishZeropsWrite } from "./zeropsWrite";

// witness: apps/web/src/zerops/zeropsWrite.ts | writeTrouble(end, null); → null;
it("CDS-LATEFAILURE: A write Zerops took and then failed is told as failed where it was pressed; breaks: a press to publish an address lets go at the acceptance and nothing says the address never opened", async () => {
  const refused = "Zerops couldn't open the address.";
  const operations = {
    submit: async () => ({ requestId: "r", progress: { stage: "accepted" }, evidence: null }),
    untilEnd: async () => ({ stage: "done", outcome: "failed", reason: refused }),
  } as unknown as AccountOperations;
  const said = await finishZeropsWrite(operations, "org", {
    kind: "enable-subdomain-access",
    projectId: "p",
    serviceId: "s",
  }).then(
    () => null,
    (failure: Error) => failure.message,
  );
  expect(said).toBe(refused);
});
