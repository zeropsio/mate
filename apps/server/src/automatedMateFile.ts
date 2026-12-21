/**
 * HQ's last word on whether this Mate is automated and on its organization's model, as the server's
 * state directory keeps it (`automated-mate.json`). `ZeropsAutomation` writes it; a provider's
 * driver, which runs below the Zerops services, reads from it whose key it runs on.
 *
 * @module automatedMateFile
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { readHqKept } from "./zerops/keptFile.ts";

const AutomatedMateFile = Schema.fromJsonString(
  Schema.Struct({ automated: Schema.Boolean, model: Schema.optionalKey(Schema.String) }),
);
const decodeAutomatedMateFile = Schema.decodeUnknownOption(AutomatedMateFile);

export const encodeAutomatedMateFile = Schema.encodeSync(AutomatedMateFile);

export const automatedMateFileOf = (stateDir: string): string => `${stateDir}/automated-mate.json`;

/** HQ's kept word; none on a Mate HQ never spoke of. */
export const readAutomatedMateFile = (stateDir: string) =>
  Effect.map(
    readHqKept(automatedMateFileOf(stateDir), decodeAutomatedMateFile),
    Option.getOrUndefined,
  );
