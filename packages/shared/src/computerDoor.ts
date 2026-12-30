import type { ZeropsComputerDoorAsked } from "@t3tools/contracts";

const fixed = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );

/** What a browser signs to open a computer that closed: that Mate, that computer and exactly what was asked. */
export const computerDoorYesText = (
  projectId: string,
  computerId: string,
  { random, numbers, reasons, stopped, rights, end }: ZeropsComputerDoorAsked,
): string =>
  [
    "mate-door-yes-v1",
    projectId,
    computerId,
    random,
    fixed(numbers),
    fixed(reasons),
    fixed(stopped),
    fixed(rights),
    fixed(end),
  ].join("|");
