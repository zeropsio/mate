import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";

const ENVIRONMENT_VARIABLE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export type EnvironmentDraftRow = {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
  /** Its hidden value stays with the stored name only: renamed or made plain, it is typed again. */
  readonly valueAsked?: boolean;
};

/**
 * A row with one edit. A stored secret's value is never in the editor, so a new name, or a value
 * made plain, takes no value from it: the row asks for its value and holds back saving until it
 * is typed, and the stored secret stays as it was meanwhile.
 */
export function editedRow(
  row: EnvironmentDraftRow,
  patch: Partial<Omit<EnvironmentDraftRow, "id">>,
): EnvironmentDraftRow {
  const next = {
    ...row,
    ...patch,
    ...(patch.value !== undefined ? { valueRedacted: false } : {}),
  };
  const losesHiddenValue =
    row.valueRedacted === true &&
    patch.value === undefined &&
    ((patch.name !== undefined && patch.name !== row.name) || patch.sensitive === false);
  return losesHiddenValue ? { ...next, value: "", valueRedacted: false, valueAsked: true } : next;
}

const asksValue = (row: EnvironmentDraftRow) => row.valueAsked === true && row.value === "";

// A blank row is skipped; any other row with a bad name, or a stored secret with no name, holds
// back every edit.
export function environmentRowBlocksPublish(row: EnvironmentDraftRow): boolean {
  if (asksValue(row)) return true;
  const name = row.name.trim();
  if (ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) return false;
  return name.length > 0 || row.value !== "" || !row.sensitive || row.valueRedacted === true;
}

/**
 * The first name two rows share, or a row shares with a variable set `elsewhere` on the page. A
 * value is stored by its name, so saving either row would take the other's.
 */
export function sharedEnvironmentName(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  elsewhere: ReadonlyArray<string> = [],
): { readonly name: string; readonly elsewhere: boolean } | null {
  const seen = new Set<string>();
  for (const row of rows) {
    const name = row.name.trim();
    if (name === "") continue;
    if (elsewhere.includes(name)) return { name, elsewhere: true };
    if (seen.has(name)) return { name, elsewhere: false };
    seen.add(name);
  }
  return null;
}

/** Why two of the names hold back saving, or `null`. */
export function sharedNameWords(shared: ReturnType<typeof sharedEnvironmentName>): string | null {
  if (shared === null) return null;
  return shared.elsewhere
    ? `${shared.name} is already set for this coding agent. Use another name to save.`
    : `${shared.name} is listed twice. Rename or remove one to save.`;
}

/** The variables to save from the editor's rows, or null while a row holds every edit back. */
export function environmentToPublish(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  elsewhere: ReadonlyArray<string> = [],
): ReadonlyArray<Omit<EnvironmentDraftRow, "id">> | null {
  if (sharedEnvironmentName(rows, elsewhere) !== null) return null;
  const published: Array<Omit<EnvironmentDraftRow, "id">> = [];
  for (const row of rows) {
    if (environmentRowBlocksPublish(row)) return null;
    const name = row.name.trim();
    if (!ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) continue;
    const { id: _id, valueAsked: _asked, ...rest } = row;
    published.push({ ...rest, name });
  }
  return published;
}

type Variable = ProviderInstanceEnvironmentVariable;

let rowId = 0;
export const nextRowId = () => `provider-env-${rowId++}`;

const rowOf = (variable: Variable, id: string): EnvironmentDraftRow => ({
  id,
  name: variable.name,
  value: variable.value,
  sensitive: variable.sensitive,
  ...(variable.valueRedacted !== undefined ? { valueRedacted: variable.valueRedacted } : {}),
});

/**
 * The rows of the stored variables. Each keeps the id of the first unclaimed row with its name, so
 * another tab's edit does not remount the row someone is typing in.
 */
export function storedRows(
  environment: ReadonlyArray<Variable>,
  previousRows: ReadonlyArray<EnvironmentDraftRow> = [],
): ReadonlyArray<EnvironmentDraftRow> {
  const unclaimed = [...previousRows];
  return environment.map((variable) => {
    const match = unclaimed.findIndex((row) => row.name === variable.name);
    const [previous] = match < 0 ? [] : unclaimed.splice(match, 1);
    return rowOf(variable, previous?.id ?? nextRowId());
  });
}

const sameVariable = (left: Variable, right: Omit<EnvironmentDraftRow, "id">) =>
  left.name === right.name &&
  left.value === right.value &&
  left.sensitive === right.sensitive &&
  (left.valueRedacted === true) === (right.valueRedacted === true);

/** A variable as the settings give it back: a secret's value stays on the server. */
export const asStored = ({ name, value, sensitive, valueRedacted }: Variable): Variable => {
  const secret = sensitive && (valueRedacted === true || value !== "");
  return { name, value: secret ? "" : value, sensitive, ...(secret && { valueRedacted: true }) };
};

export const sameVariables = (
  left: ReadonlyArray<Variable>,
  right: ReadonlyArray<Variable>,
): boolean =>
  left.length === right.length &&
  left.every((variable, index) => sameVariable(variable, right[index]!));

/** Whether the rows say something the stored variables do not. A row added and left blank says nothing. */
export const rowsDiffer = (
  rows: ReadonlyArray<EnvironmentDraftRow>,
  stored: ReadonlyArray<Variable>,
): boolean =>
  !sameVariables(
    rows.filter((row) => row.name.trim() !== "" || environmentRowBlocksPublish(row)),
    stored,
  );

/**
 * The rows once the stored variables moved from `previous` to `stored`. A row the person edited
 * stays as typed and only the others follow the settings. A variable whose row they edited,
 * renamed or removed stays away, unless it changed meanwhile: then it has a row of its own again.
 */
export function rowsAfterSettings(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  previous: ReadonlyArray<Variable>,
  stored: ReadonlyArray<Variable>,
): ReadonlyArray<EnvironmentDraftRow> {
  if (sameVariables(rows, previous)) return storedRows(stored, rows);
  const held = [...previous, ...stored];
  const unclaimed = [...stored];
  const standing = rows.flatMap((row) => {
    // A row still asked for its value is the person's, whatever is stored under its new name.
    if (asksValue(row) || !held.some((variable) => sameVariable(variable, row))) return [row];
    const match = unclaimed.findIndex((variable) => variable.name === row.name);
    return unclaimed.splice(match, match < 0 ? 0 : 1).map((variable) => rowOf(variable, row.id));
  });
  const arrived = unclaimed.filter(
    (variable) => !previous.some((before) => sameVariable(before, variable)),
  );
  return [...standing, ...storedRows(arrived)];
}

/** The rows with `variable` as it is stored, in place of what was typed over it. */
export function withStoredRow(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  variable: Variable,
  place: number,
): ReadonlyArray<EnvironmentDraftRow> {
  const typed = rows.findIndex((row) => row.name.trim() === variable.name);
  const others = rows.filter((row) => row.name.trim() !== variable.name);
  const stored = rowOf(variable, rows[typed]?.id ?? nextRowId());
  const at = typed < 0 ? place : typed;
  return [...others.slice(0, at), stored, ...others.slice(at)];
}

/**
 * What a confirmed save of the rows `sent` leaves: those variables stored, and each row nobody
 * edited since as its stored one. A secret's row lets go of its value: kept, it would be sent
 * again with a later edit and undo what another person stored since.
 */
export function afterSave(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  sent: ReadonlyArray<EnvironmentDraftRow>,
): {
  readonly rows: ReadonlyArray<EnvironmentDraftRow>;
  readonly stored: ReadonlyArray<Variable>;
} {
  const saved = new Map(
    sent
      .filter((row) => row.name.trim() !== "")
      .map((row) => [row, asStored({ ...row, name: row.name.trim() })]),
  );
  return {
    rows: rows.map((row) => {
      const variable = saved.get(row);
      return variable === undefined ? row : rowOf(variable, row.id);
    }),
    stored: [...saved.values()],
  };
}
