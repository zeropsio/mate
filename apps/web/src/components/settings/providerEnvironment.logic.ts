const ENVIRONMENT_VARIABLE_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export type EnvironmentDraftRow = {
  readonly id: string;
  readonly name: string;
  readonly value: string;
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
};

// A blank row is skipped; any other row with a bad name, or a stored secret with no name, holds
// back every edit.
export function environmentRowBlocksPublish(row: EnvironmentDraftRow): boolean {
  const name = row.name.trim();
  if (ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) return false;
  return name.length > 0 || row.value !== "" || !row.sensitive || row.valueRedacted === true;
}

/** The variables to save from the editor's rows, or null while a row holds every edit back. */
export function environmentToPublish(
  rows: ReadonlyArray<EnvironmentDraftRow>,
): ReadonlyArray<Omit<EnvironmentDraftRow, "id">> | null {
  const published: Array<Omit<EnvironmentDraftRow, "id">> = [];
  for (const row of rows) {
    if (environmentRowBlocksPublish(row)) return null;
    const name = row.name.trim();
    if (!ENVIRONMENT_VARIABLE_NAME_PATTERN.test(name)) continue;
    const { id: _id, ...rest } = row;
    published.push({ ...rest, name });
  }
  return published;
}
