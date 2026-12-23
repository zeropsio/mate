/**
 * Kiwi, the schema-based binary format Figma's files and clipboard are written in: a schema that
 * travels with the data, then a message decoded by it. Only reading. Ported from Evan Wallace's
 * kiwi (github.com/evanw/kiwi, MIT): the byte reader's variable-length numbers and floats, and
 * the binary schema's layout, follow its JavaScript runtime.
 */

const NATIVE_TYPES = ["bool", "byte", "int", "uint", "float", "string", "int64", "uint64"] as const;
const KINDS = ["ENUM", "STRUCT", "MESSAGE"] as const;

export interface KiwiField {
  readonly name: string;
  /** A native type's name, or a definition's. */
  readonly type: string;
  readonly isArray: boolean;
  /** A message field's tag, an enum value's number. */
  readonly value: number;
}

export interface KiwiDefinition {
  readonly name: string;
  readonly kind: (typeof KINDS)[number];
  readonly fields: ReadonlyArray<KiwiField>;
}

export type KiwiValue =
  | boolean
  | number
  | bigint
  | string
  | Uint8Array
  | ReadonlyArray<KiwiValue>
  | { readonly [field: string]: KiwiValue };

const floats = new Float32Array(1);
const ints = new Int32Array(floats.buffer);
const text = new TextDecoder();

class Reader {
  private at = 0;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array) {
    this.data = data;
  }

  byte(): number {
    if (this.at >= this.data.length) throw new Error("The Figma data ends too early.");
    return this.data[this.at++]!;
  }

  uint(): number {
    let value = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = this.byte();
      value |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128 && shift < 35);
    return value >>> 0;
  }

  int(): number {
    const value = this.uint() | 0;
    return value & 1 ? ~(value >>> 1) : value >>> 1;
  }

  uint64(): bigint {
    let value = 0n;
    let shift = 0n;
    let byte = this.byte();
    while (byte & 128 && shift < 56n) {
      value |= BigInt(byte & 127) << shift;
      shift += 7n;
      byte = this.byte();
    }
    return value | (BigInt(byte) << shift);
  }

  int64(): bigint {
    const value = this.uint64();
    return value & 1n ? ~(value >> 1n) : value >> 1n;
  }

  float(): number {
    const first = this.byte();
    if (first === 0) return 0;
    if (this.at + 3 > this.data.length) throw new Error("The Figma data ends too early.");
    let bits = first | (this.byte() << 8) | (this.byte() << 16) | (this.byte() << 24);
    // The exponent is stored first, so small numbers take few bytes; put it back in place.
    bits = (bits << 23) | (bits >>> 9);
    ints[0] = bits;
    return floats[0]!;
  }

  string(): string {
    const start = this.at;
    while (this.at < this.data.length && this.data[this.at] !== 0) this.at++;
    if (this.at >= this.data.length) throw new Error("The Figma data ends too early.");
    const value = text.decode(this.data.subarray(start, this.at));
    this.at++;
    return value;
  }

  bytes(): Uint8Array {
    const length = this.uint();
    if (this.at + length > this.data.length) throw new Error("The Figma data ends too early.");
    const value = this.data.slice(this.at, this.at + length);
    this.at += length;
    return value;
  }
}

/** A schema as the file carries it. */
export function readKiwiSchema(bytes: Uint8Array): ReadonlyArray<KiwiDefinition> {
  const reader = new Reader(bytes);
  const raw: Array<{
    name: string;
    kind: number;
    fields: Array<{ name: string; type: number; isArray: boolean; value: number }>;
  }> = [];
  const count = reader.uint();
  for (let index = 0; index < count; index++) {
    const name = reader.string();
    const kind = reader.byte();
    const fields = [];
    const fieldCount = reader.uint();
    for (let field = 0; field < fieldCount; field++) {
      fields.push({
        name: reader.string(),
        type: reader.int(),
        isArray: (reader.byte() & 1) === 1,
        value: reader.uint(),
      });
    }
    raw.push({ name, kind, fields });
  }
  return raw.map((definition) => {
    const kind = KINDS[definition.kind];
    if (kind === undefined) throw new Error("The Figma schema is not one this reads.");
    return {
      name: definition.name,
      kind,
      fields: definition.fields.map((field) => {
        const type = field.type < 0 ? NATIVE_TYPES[~field.type] : raw[field.type]?.name;
        if (type === undefined) throw new Error("The Figma schema is not one this reads.");
        return { name: field.name, type, isArray: field.isArray, value: field.value };
      }),
    };
  });
}

/** A message of the schema's `root` definition (Figma's is `Message`). */
export function readKiwiMessage(
  schema: ReadonlyArray<KiwiDefinition>,
  root: string,
  bytes: Uint8Array,
): { readonly [field: string]: KiwiValue } {
  const definitions = new Map(schema.map((definition) => [definition.name, definition]));
  const tags = new Map(
    schema.map((definition) => [
      definition,
      new Map(definition.fields.map((entry) => [entry.value, entry])),
    ]),
  );
  const reader = new Reader(bytes);

  const one = (type: string): KiwiValue => {
    switch (type) {
      case "bool":
        return reader.byte() !== 0;
      case "byte":
        return reader.byte();
      case "int":
        return reader.int();
      case "uint":
        return reader.uint();
      case "float":
        return reader.float();
      case "string":
        return reader.string();
      case "int64":
        return reader.int64();
      case "uint64":
        return reader.uint64();
    }
    const definition = definitions.get(type);
    if (!definition) throw new Error(`The Figma schema has no ${type}.`);
    return record(definition);
  };

  const field = (entry: KiwiField): KiwiValue => {
    if (!entry.isArray) return one(entry.type);
    if (entry.type === "byte") return reader.bytes();
    const length = reader.uint();
    const values: KiwiValue[] = [];
    for (let index = 0; index < length; index++) values.push(one(entry.type));
    return values;
  };

  const record = (definition: KiwiDefinition): KiwiValue => {
    if (definition.kind === "ENUM") {
      const value = reader.uint();
      return definition.fields.find((entry) => entry.value === value)?.name ?? String(value);
    }
    const out: Record<string, KiwiValue> = {};
    if (definition.kind === "STRUCT") {
      for (const entry of definition.fields) out[entry.name] = field(entry);
      return out;
    }
    for (;;) {
      const tag = reader.uint();
      if (tag === 0) return out;
      const entry = tags.get(definition)!.get(tag);
      if (!entry) throw new Error("The Figma data holds a field its schema does not name.");
      out[entry.name] = field(entry);
    }
  };

  const definition = definitions.get(root);
  if (!definition) throw new Error(`The Figma schema has no ${root}.`);
  return record(definition) as { readonly [field: string]: KiwiValue };
}
