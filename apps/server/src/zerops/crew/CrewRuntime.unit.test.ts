import { expect, it } from "vite-plus/test";

import { devServerReading } from "./CrewRuntime.ts";

/** One reading of a dev service as the script prints it: its root, zerops.yaml, declaration, status. */
const reading = (servers: Record<string, unknown>) =>
  [
    "root\t/var/www",
    "@@t3-crew:yaml",
    "zerops:",
    "  - setup: appdev",
    "    run:",
    "      ports:",
    "        - port: 3000",
    "          httpSupport: true",
    "@@t3-crew:declaration",
    JSON.stringify({ servers: [{ name: "web", port: 3000, command: "npm run dev" }] }),
    "@@t3-crew:status",
    JSON.stringify({ servers }),
  ].join("\n");

// witness: apps/server/src/zerops/crew/CrewRuntime.ts | const seat = seats.find((each) => laneName(each) === copy); → const seat = seats.find((each) => each.handle === copy);
it("CM-SHOWSERVED: Dev serves a crewmate's copy when its live entry runs in that crewmate's own copy of its crew, and a copy's entry that crashed says why; breaks: every Show on dev of a Mate's crew reads as not started, though dev serves the copy", () => {
  const seats = [{ crew: "crew3", handle: "backend" }];
  const shown = devServerReading(
    reading({
      web: { status: "stopped" },
      "show-crew3-backend": { status: "running", cwd: ".crew/crew3-backend", port: 3000 },
    }),
    "appdev",
    seats,
  );
  const crashed = devServerReading(
    reading({
      web: { status: "running" },
      "show-crew3-backend": {
        status: "crashed",
        cwd: ".crew/crew3-backend",
        port: 3000,
        exit: { code: -1, signal: "port_busy" },
      },
    }),
    "appdev",
    seats,
  );
  expect([shown.served, shown.shows, crashed.served, crashed.shows]).toEqual([
    { by: "crewmate", handle: "backend" },
    { backend: null },
    { by: "tree" },
    { backend: "port 3000 is busy" },
  ]);
});
