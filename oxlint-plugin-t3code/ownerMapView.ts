import {
  inputKey,
  OBJECTS,
  OWNER_MAP,
  type ObjectRow,
  type OwnerInputs,
  type OwnerRow,
} from "./ownerMap.ts";

export type { ObjectRow, OwnerRow } from "./ownerMap.ts";

// The contracts define the records, the server and the relay write them and each family module
// decodes its wire into them: inputs are guarded where the client reads them, past those sources.
const INPUT_SOURCES =
  /^(?:packages\/contracts|packages\/client-runtime\/src\/data\/families|apps\/server|infra)\//u;

// The client sources whose copy an owned phrase may not repeat.
const COPY_SOURCES = /^(?:apps\/(?:web|desktop)|packages\/client-runtime)\/src\//u;
/** Test and design sources, which the rule leaves alone. */
export const FIXTURE =
  /(?:^|\/)(?:design|__tests__|__fixtures__|testing)\/|\.(?:test|spec|bench|scenario)\.[cm]?[jt]sx?$/u;
const COPY_FIXTURE = /\.fixtures\./u;

type Named<A> = ReadonlyMap<string, A>;
interface InputRead {
  readonly row: OwnerRow;
  readonly input: string;
}
/** What only an object's directory reads: a family, or one record kind of it (`family/record`). */
interface ObjectRead {
  readonly row: ObjectRow;
  readonly entry: string;
  readonly family: string;
  readonly record: string | undefined;
}
interface CopyRead {
  readonly row: OwnerRow;
  readonly phrase: RegExp;
}

const lastName = (name: string) => name.slice(name.lastIndexOf(".") + 1);
const rowsBy = (names: (row: OwnerRow) => ReadonlyArray<string>): Named<OwnerRow> =>
  new Map(OWNER_MAP.flatMap((row) => names(row).map((name) => [name, row] as const)));
const inputsBy = (
  names: (inputs: OwnerInputs) => ReadonlyArray<string> | undefined,
): Named<InputRead> =>
  new Map(
    OWNER_MAP.flatMap((row) =>
      (row.inputs === undefined ? [] : (names(row.inputs) ?? [])).map(
        (input) => [inputKey(input), { row, input }] as const,
      ),
    ),
  );
const derivations = rowsBy((row) => [...row.derive, ...(row.restricted ?? [])]);
const definitions: Named<OwnerRow> = new Map([
  ...rowsBy((row) => row.answer.map(lastName)),
  ...derivations,
]);
const fields = inputsBy((inputs) => inputs.fields);
const families = inputsBy((inputs) => inputs.families);
const wireTypes = rowsBy((row) => row.wireTypes ?? []);
const objectReads: ReadonlyArray<ObjectRead> = OBJECTS.flatMap((row) =>
  row.families.map((entry) => {
    const [family = entry, record] = entry.split("/");
    return { row, entry, family, record };
  }),
);
const copyReads: ReadonlyArray<CopyRead> = OWNER_MAP.flatMap((row) =>
  (row.copy?.phrases ?? []).map((phrase) => ({ row, phrase })),
);
const presenters = OWNER_MAP.flatMap((row) =>
  row.copy?.presenters === undefined ? [] : [{ row, pattern: row.copy.presenters }],
);

/**
 * The owner map's lines one file can be refused for: their word stands in it and the file is
 * neither their owner nor their reader.
 */
export interface OwnerMapView {
  /** Names the file may not define. */
  readonly definitions: Named<OwnerRow>;
  /** Derivations the file may not import or call. */
  readonly derivations: Named<OwnerRow>;
  readonly wireTypes: Named<OwnerRow>;
  readonly fields: Named<InputRead>;
  readonly families: Named<InputRead>;
  readonly objectReads: ReadonlyArray<ObjectRead>;
  readonly copy: ReadonlyArray<CopyRead>;
  /** The rows whose sentence this presenter renders. */
  readonly presenters: ReadonlyArray<OwnerRow>;
}

/** The only way to the map for the `owner-map` rule and for the guard cache's key of a file. */
export function ownerMapFor(path: string, source: string): OwnerMapView {
  // A name written as joined literals (`"hq" + "Mate"`) stands in the source as the rule reads it.
  const joined = source.replace(/["'`]\s*\+\s*["'`]/gu, "");
  const words = new Set(source.match(/[\w$]+/gu));
  if (joined !== source) for (const word of joined.match(/[\w$]+/gu) ?? []) words.add(word);
  const pick = <A>(names: Named<A>, refused: (value: A) => boolean): Named<A> => {
    const picked = new Map<string, A>();
    for (const [name, value] of names)
      if (words.has(name) && refused(value)) picked.set(name, value);
    return picked;
  };
  const foreign = (row: OwnerRow) => !row.owner.includes(path);
  const guarded = !INPUT_SOURCES.test(path);
  const unread = ({ row }: InputRead) => guarded && row.inputs?.reader !== path;
  const copied = COPY_SOURCES.test(path) && !COPY_FIXTURE.test(path);
  return {
    definitions: pick(definitions, foreign),
    derivations: pick(derivations, foreign),
    wireTypes: pick(wireTypes, (row) => path.startsWith("apps/") && foreign(row)),
    fields: new Map([...fields].filter(([key, read]) => words.has(lastName(key)) && unread(read))),
    families: pick(families, unread),
    objectReads: objectReads.filter(
      ({ row, family }) => guarded && words.has(family) && !path.startsWith(`${row.directory}/`),
    ),
    copy: copied ? copyReads.filter(({ row, phrase }) => foreign(row) && phrase.test(source)) : [],
    presenters: copied
      ? presenters.flatMap(({ row, pattern }) =>
          foreign(row) && pattern.test(`/${path}`) ? [row] : [],
        )
      : [],
  };
}

/** What the view decides, without the words of its messages: two equal answers find the same. */
export function ownerMapAnswer(path: string, source: string): string {
  if (FIXTURE.test(path)) return "";
  const view = ownerMapFor(path, source);
  const inputs = (reads: Named<InputRead>) => [...reads.values()].map(({ input }) => input).sort();
  return JSON.stringify([
    [...view.definitions.keys()].sort(),
    [...view.derivations.keys()].sort(),
    [...view.wireTypes.keys()].sort(),
    inputs(view.fields),
    inputs(view.families),
    view.objectReads.map(({ entry }) => entry).sort(),
    view.copy.map(({ phrase }) => String(phrase)).sort(),
    view.presenters.length,
  ]);
}
