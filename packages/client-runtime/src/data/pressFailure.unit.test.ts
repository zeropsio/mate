import {
  AuthOrchestrationOperateScope,
  CrewFiles,
  EnvironmentAuthorizationError,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { expect, it } from "@effect/vitest";
import { EnvironmentRpcUnavailableError } from "../rpc/client.ts";
import { MateFeedReadFailed } from "./mateFeedReads.ts";
import { pressFailureWords } from "./pressFailure.ts";

const undecodable = Exit.match(Schema.decodeUnknownExit(CrewFiles)({ crewId: "crew5" }), {
  onFailure: (cause) => Cause.squash(cause),
  onSuccess: () => null,
});

// witness: packages/client-runtime/src/data/pressFailure.ts |   if (isMateFeedReadFailed(cause)) return cause.cut ? null : cause.message; →   if (isMateFeedReadFailed(cause)) return cause.cut ? cause.message : null;
it("ST-PRESSWORDS: A failed press says its source's own words (a refusal, a read the Mate refused, an answer the client cannot decode) and says nothing of its own only where nobody answered it; breaks: a crew run's Start whose read of the crew's home the Mate refused says the Mate went away", () => {
  expect([
    pressFailureWords(new MateFeedReadFailed({ message: "Missing required scope.", cut: false })),
    pressFailureWords(
      new EnvironmentAuthorizationError({
        message: "Only this Mate's owner can do this here; you can read along.",
        requiredScope: AuthOrchestrationOperateScope,
      }),
    ),
    pressFailureWords(undecodable) === null,
    pressFailureWords(
      new MateFeedReadFailed({ message: "A current Mate answer is not available.", cut: true }),
    ),
    pressFailureWords(
      new EnvironmentRpcUnavailableError({
        environmentId: "mate",
        message: "This Mate is not connected.",
      }),
    ),
  ]).toEqual([
    "Missing required scope.",
    "Only this Mate's owner can do this here; you can read along.",
    false,
    null,
    null,
  ]);
});
