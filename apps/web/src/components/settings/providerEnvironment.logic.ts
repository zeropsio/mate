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

// A blank row is skipped; any other row with a bad name, or a stored secret with no name, holds
// back every edit.
export function environmentRowBlocksPublish(row: EnvironmentDraftRow): boolean {
  if (row.valueAsked === true && row.value === "") return true;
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
