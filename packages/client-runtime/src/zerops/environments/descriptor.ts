import { ExecutionEnvironmentDescriptor, ExecutionEnvironmentUpdate } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export type DescriptorUpdateRead =
  // An older server may send its update status without declaring that its read answered.
  | { readonly read: "pending"; readonly update?: ExecutionEnvironmentUpdate }
  | { readonly read: "failed" }
  | { readonly read: "answered"; readonly update: ExecutionEnvironmentUpdate | null };

export type ReadMateDescriptor = ExecutionEnvironmentDescriptor & {
  readonly updateEvidence: DescriptorUpdateRead;
};

const decodeUpdate = Schema.decodeUnknownOption(ExecutionEnvironmentUpdate);
const decodeDescriptor = Schema.decodeUnknownOption(
  Schema.Struct({
    ...ExecutionEnvironmentDescriptor.fields,
    update: Schema.optionalKey(Schema.Unknown),
    updateRead: Schema.optionalKey(Schema.Unknown),
  }),
);

/** An optional update field can be unreadable without invalidating the Mate's descriptor. */
export function descriptorUpdateOf(marker: unknown, value: unknown): DescriptorUpdateRead {
  if (marker === "failed") return { read: "failed" };
  const update = value === undefined ? undefined : Option.getOrUndefined(decodeUpdate(value));
  return marker === "answered" && (value === undefined || update !== undefined)
    ? { read: "answered", update: update ?? null }
    : { read: "pending", ...(update === undefined ? {} : { update }) };
}

/** Update status a server reported, including servers that predate the read marker. */
export function descriptorUpdateValueOf(reading: DescriptorUpdateRead) {
  return reading.read === "failed" ? undefined : reading.update;
}

/** Read the door's descriptor and keep its tooling evidence separate from the connection facts. */
export function readMateDescriptor(body: unknown): ReadMateDescriptor | null {
  const wire = Option.getOrUndefined(decodeDescriptor(body));
  if (wire === undefined) return null;
  const { update: value, updateRead, ...descriptor } = wire;
  const updateEvidence = descriptorUpdateOf(updateRead, value);
  const update = descriptorUpdateValueOf(updateEvidence);
  return {
    ...descriptor,
    ...(update == null ? {} : { update }),
    updateEvidence,
  };
}
