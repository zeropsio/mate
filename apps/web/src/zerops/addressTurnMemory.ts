import { ForwardCompatibleArray, ForwardCompatibleRecord } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { storedValue } from "../lib/storedState";

/** The conversations remembered, newest last. Older ones are told afresh from what they show. */
const KEPT_CONVERSATIONS = 200;
const storedTold = storedValue(
  "mate:told-addresses",
  ForwardCompatibleRecord(ForwardCompatibleRecord(ForwardCompatibleArray(Schema.String))),
  {},
);

/** The digests of the addresses a conversation saw, by place. */
export function readToldAddressKeys(
  threadKey: string,
): Readonly<Record<string, readonly string[]>> {
  return storedTold.read()[threadKey] ?? {};
}

export function rememberToldAddressKeys(
  threadKey: string,
  keys: Readonly<Record<string, readonly string[]>>,
): void {
  const { [threadKey]: _previous, ...others } = storedTold.read();
  const kept = Object.entries(others).slice(-(KEPT_CONVERSATIONS - 1));
  storedTold.write({ ...Object.fromEntries(kept), [threadKey]: keys });
}
