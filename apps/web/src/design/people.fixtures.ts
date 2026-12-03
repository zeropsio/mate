import type { ProjectAccessTable } from "~/components/zerops/projects/ProjectAccessTable";

import type states from "./people.states";

type TableProps = Parameters<typeof ProjectAccessTable>[0];
type Table = Extract<TableProps["view"], { kind: "table" }>;
type Column = Table["columns"][number];
type Row = Table["rows"][number];
type Face = NonNullable<Column["owner"]> & { readonly userId: string };
type Cell = Row["cells"][number];
type Level = Omit<Cell, "projectId">;
type Choice = Row["everywhere"][number];
type Fixtures = {
  [State in (typeof states.states)[number] as State["id"]]: TableProps & {
    readonly view: Extract<TableProps["view"], { kind: State["shows"] }>;
  };
};

const face = (
  userId: string,
  name: string,
  short: string,
  initials: string,
  role: string,
): Face => ({
  userId,
  name,
  short,
  initials,
  role,
  avatarUrl: null,
  email: null,
});

const ada = face("ada", "Ada Lovelace", "Ada L.", "AL", "Owner");
const karel = face("karel", "Karel Novák", "Karel N.", "KN", "Admin");
const eva = face("eva", "Eva Dvořáková", "Eva D.", "ED", "Guest");
const hana = face("hana", "Hana Veselá", "Hana V.", "HV", "Guest");
const jan = face("jan", "Jan Svoboda", "Jan S.", "JS", "Guest");
const milan = face("milan", "Milan Černý", "Milan Č.", "MČ", "Works on every project");
const tomas = face("me", "Tomáš Beneš", "Tomáš B.", "TB", "Works on every project");
const lucie = face("lucie", "Lucie Horáková", "Lucie H.", "LH", "Sees every project");
const filip = face("filip", "Filip Marek", "Filip M.", "FM", "Guest");
const iva = face("iva", "Iva Malá", "Iva M.", "IM", "Guest");

const production = {
  projectId: "prod",
  kind: "production",
  label: "Production",
  owner: null,
  unread: false,
} as const;
const stage = {
  projectId: "stage",
  kind: "stage",
  label: "Stage",
  owner: null,
  unread: false,
} as const;
const mate = (projectId: string, label: string, owner: Face | null): Column => ({
  projectId,
  kind: "mate",
  label,
  owner,
  unread: false,
});
const rhea = mate("rhea", "Rhea", tomas);
const otto = mate("otto", "Otto", karel);
const columns = [production, stage, rhea, otto] as const;
const moreMates = [
  mate("nova", "Nova", milan),
  mate("pike", "Pike", eva),
  mate("wren", "Wren", milan),
  mate("sol", "Sol", eva),
  mate("ivo", "Ivo", milan),
  mate("mira", "Mira", eva),
] as const;

const candidates = [
  {
    ...face("ondrej", "Ondřej Procházka-Dvořák", "Ondřej P.", "OP", "Guest"),
    clientUserId: "cu-ondrej",
    pending: false,
  },
  {
    ...face("petra", "Petra Králová", "Petra K.", "PK", "Guest"),
    clientUserId: "cu-petra",
    pending: false,
  },
] as const;

const full = { choice: "full", label: "Full" } as const;
const read = { choice: "read", label: "Read" } as const;
const none = { choice: "none", label: "None" } as const;
const defaultFull = { choice: "default", label: "Organization default (Full)" } as const;
const defaultEdit = { choice: "default", label: "Organization default (Edit)" } as const;
const defaultRead = { choice: "default", label: "Organization default (Read)" } as const;
const defaultNone = { choice: "default", label: "Organization default (None)" } as const;
const option = (choice: Choice, checked = false) => ({ ...choice, checked });

const defaultLevel = (level: Cell["level"]): Level => ({
  level,
  byDefault: true,
  choices: [],
  fixed: null,
});
const placeLevel = (level: Cell["level"], fixed: string | null = null): Level => ({
  level,
  byDefault: false,
  choices: [],
  fixed,
});

const orgFull = defaultLevel("full");
const orgEdit = defaultLevel("basic");
const orgRead = defaultLevel("read");
const orgNone = defaultLevel("none");
const givenFull = placeLevel("full");
const givenRead = placeLevel("read");
const givenNone = placeLevel("none");
const mateOwner = placeLevel("owner");
const editableFull = { ...orgFull, choices: [option(read), option(defaultFull, true)] };
const adminRead = { ...givenRead, choices: [option(read, true), option(defaultFull)] };
const editableEdit = {
  ...orgEdit,
  choices: [option(full), option(read), option(none), option(defaultEdit, true)],
};
const editableRead = {
  ...orgRead,
  choices: [option(full), option(none), option(defaultRead, true)],
};
const readerNone = {
  ...givenNone,
  choices: [option(full), option(none, true), option(defaultRead)],
};
const editableNone = {
  ...orgNone,
  choices: [option(full), option(read), option(defaultNone, true)],
};
const guestFull = {
  ...givenFull,
  choices: [option(full, true), option(read), option(defaultNone)],
};
const guestRead = {
  ...givenRead,
  choices: [option(full), option(read, true), option(defaultNone)],
};
const fixedOwner = {
  ...orgFull,
  fixed: "Only an organization owner can change an owner’s or admin’s access.",
};

function cells<Places extends ReadonlyArray<Column>>(
  places: Places,
  levels: { readonly [Index in keyof Places]: Level },
): ReadonlyArray<Cell> {
  return places.map(({ projectId }, index) => ({ ...levels[index]!, projectId }));
}

function row(
  person: Face,
  roleCode: Row["roleCode"],
  levels: readonly [Level, Level, Level, Level],
  access: Partial<Pick<Row, "you" | "self" | "pending" | "everywhere" | "withdraw">> = {},
): Row {
  return {
    ...person,
    key: `cu-${person.userId}`,
    roleCode,
    you: false,
    self: false,
    pending: false,
    everywhere: [],
    withdraw: false,
    ...access,
    cells: cells(columns, levels),
  };
}

const ownerRow = row(ada, "OWNER", [editableFull, editableFull, editableFull, editableFull], {
  you: true,
  self: true,
  everywhere: [read],
});
const adminRow = row(
  karel,
  "ADMIN",
  [adminRead, editableFull, editableFull, placeLevel("owner", "Otto is Karel Novák’s Mate.")],
  { everywhere: [read, defaultFull] },
);
const evaRow = row(eva, "NO_ACCESS", [editableNone, guestFull, guestRead, editableNone], {
  everywhere: [full, read, defaultNone],
});
const hanaRow = row(hana, "NO_ACCESS", [guestRead, guestFull, editableNone, editableNone], {
  everywhere: [full, read, defaultNone],
});
const janRow = row(jan, "NO_ACCESS", [guestRead, guestFull, editableNone, guestFull], {
  everywhere: [full, read, defaultNone],
});
const milanRow = row(
  milan,
  "BASIC_USER",
  [editableEdit, editableEdit, editableEdit, editableEdit],
  {
    everywhere: [full, read, none],
  },
);
const tomasRow = row(
  tomas,
  "BASIC_USER",
  [editableEdit, editableEdit, placeLevel("owner", "Rhea is Tomáš Beneš’s Mate."), editableEdit],
  { everywhere: [full, read, none] },
);
const lucieRow = row(lucie, "READ_ONLY", [readerNone, editableRead, editableRead, editableRead], {
  everywhere: [full, none, defaultRead],
});
const filipRow = row(filip, "NO_ACCESS", [editableNone, editableNone, guestFull, guestRead], {
  everywhere: [full, read, defaultNone],
});
const ivaRow = row(iva, "NO_ACCESS", [editableNone, guestRead, editableNone, editableNone], {
  everywhere: [full, read, defaultNone],
  pending: true,
  withdraw: true,
});
const otherRows = [evaRow, hanaRow, janRow, milanRow, tomasRow, lucieRow, filipRow, ivaRow];

const ownerTable: Table = {
  kind: "table",
  columns,
  rows: [ownerRow, adminRow, ...otherRows],
  candidates,
  editable: true,
  invite: true,
};

const readerTable: Table = {
  kind: "table",
  columns,
  rows: [
    row(tomas, "BASIC_USER", [orgEdit, orgEdit, mateOwner, orgEdit], { you: true, self: true }),
    row(ada, "OWNER", [orgFull, orgFull, orgFull, orgFull]),
    row(karel, "ADMIN", [givenRead, orgFull, orgFull, mateOwner]),
    row(eva, "NO_ACCESS", [orgNone, givenFull, givenRead, orgNone]),
    row(hana, "NO_ACCESS", [givenRead, givenFull, orgNone, orgNone]),
    row(jan, "NO_ACCESS", [givenRead, givenFull, orgNone, givenFull]),
    row(milan, "BASIC_USER", [givenRead, orgEdit, orgEdit, orgEdit]),
    row(lucie, "READ_ONLY", [givenNone, orgRead, orgRead, orgRead]),
    row(filip, "NO_ACCESS", [orgNone, orgNone, givenFull, givenRead]),
    row(iva, "NO_ACCESS", [orgNone, givenRead, orgNone, orgNone], { pending: true }),
  ],
  candidates,
  editable: false,
  invite: false,
};

const more = (
  person: Row,
  ...levels: readonly [Level, Level, Level, Level, Level, Level]
): Row => ({
  ...person,
  cells: [...person.cells, ...cells(moreMates, levels)],
});
const wideTable: Table = {
  ...ownerTable,
  columns: [...columns, ...moreMates],
  rows: [
    more(
      ownerRow,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
    ),
    more(
      adminRow,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
      editableFull,
    ),
    more(
      evaRow,
      editableNone,
      placeLevel("owner", "Pike is Eva Dvořáková’s Mate."),
      editableNone,
      placeLevel("owner", "Sol is Eva Dvořáková’s Mate."),
      editableNone,
      placeLevel("owner", "Mira is Eva Dvořáková’s Mate."),
    ),
    more(
      hanaRow,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
    ),
    more(janRow, guestFull, guestFull, guestFull, guestFull, guestFull, guestFull),
    more(
      milanRow,
      placeLevel("owner", "Nova is Milan Černý’s Mate."),
      editableEdit,
      placeLevel("owner", "Wren is Milan Černý’s Mate."),
      editableEdit,
      placeLevel("owner", "Ivo is Milan Černý’s Mate."),
      editableEdit,
    ),
    more(
      tomasRow,
      editableEdit,
      editableEdit,
      editableEdit,
      editableEdit,
      editableEdit,
      editableEdit,
    ),
    more(
      lucieRow,
      editableRead,
      editableRead,
      editableRead,
      editableRead,
      editableRead,
      editableRead,
    ),
    more(
      filipRow,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
    ),
    more(
      ivaRow,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
      editableNone,
    ),
  ],
};

const ignore = () => {};
const project = { groupId: "tea-shop" };
const editable = {
  ...project,
  view: ownerTable,
  onAdd: ignore,
  onCell: ignore,
  onEverywhere: ignore,
  onWithdraw: ignore,
};
const ownerWithWrites = {
  ...editable,
  saving: new Set(["cu-milan:stage"]),
  troubles: {
    "cu-karel:prod": "Only an organization owner can change an owner’s or admin’s access.",
  },
};

const unreadProduction: Cell = {
  projectId: "prod",
  ...placeLevel("unknown", "Zerops doesn’t show you who reaches Production."),
};

export const peopleFixtures = {
  default: ownerWithWrites,
  many: { ...ownerWithWrites, view: wideTable },
  focus: { ...ownerWithWrites, focus: "stage" },
  pick: editable,
  person: { ...ownerWithWrites, personId: adminRow.key },
  "person-read-only": { ...project, view: readerTable, personId: evaRow.key },
  "person-unavailable": { ...project, view: readerTable, personId: "former-member" },
  admin: {
    ...editable,
    view: {
      ...ownerTable,
      rows: [
        { ...adminRow, self: true, you: true },
        row(ada, "OWNER", [fixedOwner, fixedOwner, fixedOwner, fixedOwner]),
        ...otherRows,
      ],
    },
  },
  "read-only": { ...project, view: readerTable },
  reading: { ...project, view: { kind: "reading" } },
  refused: {
    ...project,
    view: { kind: "unreadable", line: "Zerops doesn’t show you this organization’s members." },
  },
  failed: {
    ...project,
    view: { kind: "unreadable", line: "Couldn’t read this organization’s members." },
  },
  "unavailable-place": {
    ...project,
    view: {
      ...readerTable,
      columns: [{ ...production, unread: true }, stage, rhea, otto],
      rows: readerTable.rows.map((person) => ({
        ...person,
        cells: [unreadProduction, ...person.cells.slice(1)],
      })),
    },
  },
  empty: {
    ...project,
    view: {
      ...readerTable,
      columns: [production, stage, { ...rhea, owner: null }, { ...otto, owner: null }],
      rows: [],
      candidates: [],
    },
  },
  adding: { ...editable, adding: true, saving: new Set(["add"]) },
} satisfies Fixtures;
