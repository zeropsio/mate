import { CrewCommandError } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewSendFailure } from "./useCrewCommand";

// The table of a message to a crewmate that failed: known not to have gone, or in doubt.
// witness: apps/web/src/zerops/crew/useCrewCommand.ts | NO_ANSWER.has(cause._tag) → false
it("CW-SENDUNSURE: A message to a crewmate whose answer was lost says it may have arrived; breaks: 'Not sent' on a message that went, and the person sends it twice", () => {
  const rows = [
    { failed: "the link went under it", interrupted: true, cause: null, unsure: true },
    { failed: "the socket closed", cause: { _tag: "RpcClientError" }, unsure: true },
    { failed: "the wait ran out", cause: { _tag: "TimeoutError" }, unsure: true },
    {
      failed: "the crew refused it",
      cause: new CrewCommandError({ reason: "unavailable", detail: null }),
      unsure: false,
    },
    {
      failed: "no link, so it never left",
      cause: { _tag: "EnvironmentRpcUnavailableError", message: "Bea is not connected." },
      unsure: false,
    },
  ];
  const row = (failed: string, unsure: boolean) => `${failed}: ${unsure ? "in doubt" : "not sent"}`;
  expect(
    rows.map(({ failed, interrupted = false, cause }) =>
      row(failed, crewSendFailure({ interrupted, cause }).unsure),
    ),
  ).toEqual(rows.map(({ failed, unsure }) => row(failed, unsure)));
});
