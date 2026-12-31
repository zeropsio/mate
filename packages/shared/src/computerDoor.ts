import type { ZeropsComputerDoorAsked } from "@t3tools/contracts";

const fixed = (value: unknown) =>
  JSON.stringify(value, (_, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );

/**
 * What a browser signs to open a computer that closed: that Mate, that computer and exactly what was asked.
 * With `device` they say it was them, from a computer of theirs with that VPN key, and it asks for it no more.
 */
export const computerDoorYesText = (
  projectId: string,
  computerId: string,
  { random, numbers, reasons, stopped, rights, end }: ZeropsComputerDoorAsked,
  device?: string,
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
    ...(device === undefined ? [] : ["device", device]),
  ].join("|");
