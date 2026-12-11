/** "Petr", "Petr and Jana", "Petr, Jana and Ota". */
export function namesWords(names: ReadonlyArray<string>): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
