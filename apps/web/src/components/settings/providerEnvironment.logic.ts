import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";
import { isStoredSecret } from "@t3tools/shared/serverSettingsEdits";

const ENVIRONMENT_VARIABLE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export type EnvironmentDraftRow = {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
  /** Its hidden value stays with the stored name only: renamed or made plain, it is typed again. */
  readonly valueAsked?: boolean;
  /** The stored secret this row was before the person edited it, by name, until that is saved. */
  readonly secret?: string;
  /** Why the person's edit of that secret is not saved. It goes again only from this row. */
  readonly refused?: string;
};

/**
 * A row with one edit. A stored secret's value is never in the editor, so a new name, or a value
 * made plain, takes no value from it: the row asks for its value, and until that is typed the stored
 * secret stays as it was.
 */
export function editedRow(
  row: EnvironmentDraftRow,
  patch: Partial<Omit<EnvironmentDraftRow, "id">>,
): EnvironmentDraftRow {
  const { refused: _refused, ...standing } = row;
  const next = { ...standing, ...patch };
  if (row.valueRedacted !== true) return next;
  if (patch.value !== undefined) return { ...next, valueRedacted: false, secret: row.name };
  return next.name !== row.name || !next.sensitive
    ? { ...next, value: "", valueRedacted: false, valueAsked: true, secret: row.name }
    : next;
}

export const asksValue = (row: EnvironmentDraftRow) => row.valueAsked === true && row.value === "";

/** Whether a row is a plain variable or a new name, and no longer asked for its value. */
export const isPlainOrNew = (row: EnvironmentDraftRow) =>
  row.valueRedacted !== true && row.secret === undefined && !asksValue(row);

// A blank row is skipped; any other new row with a bad name holds back the plain variables.
export function environmentRowBlocksPublish(row: EnvironmentDraftRow): boolean {
  if (asksValue(row)) return true;
  const name = row.name.trim();
  if (ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) return false;
  return name.length > 0 || row.value !== "" || !row.sensitive || row.valueRedacted === true;
}

/**
 * The first name two rows share, or a row shares with a variable set `elsewhere` on the page or
 * with a stored secret whose new name is not saved. A value is stored by its name, so saving
 * either row would take the other's.
 */
export function sharedEnvironmentName(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  elsewhere: ReadonlyArray<string> = [],
): { readonly name: string; readonly elsewhere: boolean } | null {
  const seen = new Set<string>();
  const reserved = new Set(rows.map((row) => (row.name.trim() === row.secret ? "" : row.secret)));
  for (const row of rows) {
    const name = row.name.trim();
    if (name === "") continue;
    if (reserved.has(name)) return { name, elsewhere: true };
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

type Variable = ProviderInstanceEnvironmentVariable;

/**
 * The plain variables and new names the rows say, or null while one holds them back. A row of a
 * stored secret is not among them: only a press on it replaces or removes the secret.
 */
export function environmentToPublish(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  elsewhere: ReadonlyArray<string> = [],
): ReadonlyArray<Variable> | null {
  if (sharedEnvironmentName(rows, elsewhere) !== null) return null;
  const open = rows.filter(isPlainOrNew);
  if (open.some(environmentRowBlocksPublish)) return null;
  return open
    .map(({ name, value, sensitive }) => ({ name: name.trim(), value, sensitive }))
    .filter(({ name }) => name !== "");
}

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
export const asStored = (variable: Variable): Variable => {
  const { name, value, sensitive } = variable;
  return isStoredSecret(variable)
    ? { name, value: "", sensitive, valueRedacted: true }
    : { name, value, sensitive };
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

const isSecretOf = (variable: Variable, name: string | undefined) =>
  variable.name === name && isStoredSecret(variable);

/**
 * The rows once the stored variables moved from `previous` to `stored`. A row the person edited
 * stays as typed and only the others follow the settings. A variable whose row they edited,
 * renamed or removed stays away, unless it changed meanwhile: then it has a row of its own again.
 * An edited secret that is stored no more leaves its row a new variable's.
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
    if (row.secret !== undefined && !stored.some((one) => isSecretOf(one, row.secret))) {
      const { secret: _gone, ...asNew } = row;
      return [asNew];
    }
    // An edited secret's row is the person's, whatever is stored under its new name.
    const edited = row.secret !== undefined || asksValue(row);
    if (edited || !held.some((variable) => sameVariable(variable, row))) return [row];
    const match = unclaimed.findIndex((variable) => variable.name === row.name);
    return unclaimed.splice(match, match < 0 ? 0 : 1).map((variable) => rowOf(variable, row.id));
  });
  const arrived = unclaimed.filter(
    (variable) => !previous.some((before) => sameVariable(before, variable)),
  );
  return [...standing, ...storedRows(arrived)];
}

/** The rows with the stored `secret` in place of what was typed over it, or `null` if it is gone. */
export function withStoredSecret(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  secret: string,
  stored: ReadonlyArray<Variable>,
): ReadonlyArray<EnvironmentDraftRow> | null {
  const place = stored.findIndex((variable) => isSecretOf(variable, secret));
  if (place < 0) return null;
  const variable = stored[place]!;
  const typed = rows.findIndex((row) => row.secret === secret);
  const others = rows.filter((row) => row.secret !== secret);
  if (others.some((row) => sameVariable(variable, row))) return others;
  const at = typed < 0 ? place : typed;
  return [
    ...others.slice(0, at),
    rowOf(variable, rows[typed]?.id ?? nextRowId()),
    ...others.slice(at),
  ];
}

/**
 * The rows once the rows `sent` are stored. A secret's row lets go of its value: kept, it would be
 * sent again and undo what another person stored since. One edited since is an edit of that secret.
 */
export function rowsAfterSave(
  rows: ReadonlyArray<EnvironmentDraftRow>,
  sent: ReadonlyArray<EnvironmentDraftRow>,
): ReadonlyArray<EnvironmentDraftRow> {
  return rows.map((row) => {
    const saved = sent.find(({ id }) => id === row.id);
    if (saved === undefined) return row;
    const variable = asStored({ ...saved, name: saved.name.trim() });
    if (row === saved || row.valueRedacted === true) return rowOf(variable, row.id);
    return isStoredSecret(variable) ? { ...row, secret: variable.name } : row;
  });
}
