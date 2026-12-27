import { previewHosts } from "@t3tools/client-runtime/zerops/changeSites";
import type { HqRun } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import type { BandServiceRow } from "../places/places.logic";
import { mateServiceLines } from "./mateServices.logic";

const row = (name: string, mark: BandServiceRow["mark"], stopped = false): BandServiceRow => ({
  serviceId: `id-${name}`,
  name,
  mark,
  kind: `${name} · type`,
  stopped,
  scaling: stopped ? undefined : "1 container",
  usage: undefined,
  cents: 100,
});

const OTHER: BandServiceRow = {
  serviceId: "other-spend",
  name: "Other",
  mark: "storage",
  kind: undefined,
  stopped: false,
  scaling: undefined,
  usage: undefined,
  cents: 5,
};

// witness: apps/web/src/components/settingsNext/mates/mateServices.logic.ts | ? { mark: "asleep" as const, words: CHANGE_SITES_WORDS.asleep } → ? { mark: "stopped" as const, words: CHANGE_SITES_WORDS.stopped }
it("SNM-ROLES: A Mate's services say first what each is for the Mate, its computer with the Mate's version, its Draft pool and its main preview, the technical name second, and how each stands in the tiles' words, a stopped pool asleep; breaks: the list reads weatherpool, weatherstage, zcp, or a sleeping pool reads Stopped", () => {
  const lines = mateServiceLines(
    [
      row("weatherpool", "runtime", true),
      row("weatherstage", "runtime"),
      row("zcp", "runtime"),
      OTHER,
    ],
    {
      mate: "Theo",
      version: "v0.9.1",
      previews: [{ host: "weatherstage", change: undefined, mark: "running", words: "Running" }],
      roles: [
        { serviceId: "id-weatherpool", mark: "pool", status: "STOPPED" },
        { serviceId: "id-zcp", mark: "computer", status: "ACTIVE" },
      ],
    },
  );
  expect(
    lines.map(({ name, mark, detail, standing }) => [name, mark, detail, standing?.words]),
  ).toEqual([
    ["Theo's computer", "computer", "zcp · Mate v0.9.1", "Running"],
    ["Draft pool", "pool", "weatherpool", "Asleep"],
    ["Merged app", "runtime", "weatherstage", "Running"],
    ["Other", "storage", undefined, undefined],
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mateServices.logic.ts | : { mark: "stopped" as const, words: CHANGE_SITES_WORDS.stopped }; → : { mark: "asleep" as const, words: CHANGE_SITES_WORDS.asleep };
it("SNM-UNREAD: Before its runs report is read a Mate's other services keep their hostname, and one stopped that is no pool reads Stopped; breaks: an unread report names a service Main preview, or a stopped database reads Asleep", () => {
  const lines = mateServiceLines([row("db", "data", true), row("zcp", "runtime")], {
    mate: "Theo",
    version: undefined,
    previews: undefined,
    roles: [{ serviceId: "id-zcp", mark: "computer", status: "ACTIVE" }],
  });
  expect(lines.map(({ name, detail, standing }) => [name, detail, standing?.words])).toEqual([
    ["Theo's computer", "zcp", "Running"],
    ["db", undefined, "Stopped"],
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mateServices.logic.ts |     return proven ? { mark: "running", words: CHANGE_SITES_WORDS.running } : undefined; →     return { mark: "running", words: CHANGE_SITES_WORDS.running };
it("SNM-STANDING: A Mate's service says Running only where Zerops says it runs, scaling included, else the platform's own word; a preview whose run nobody can tell, and a service with a word this build does not know, say nothing; breaks: a database that starts, or a preview that never had a version, reads Running", () => {
  const statuses = ["SCALING", "STARTING", "FAILED", { unknown: "PAUSED" }, "ACTIVE"] as const;
  const lines = mateServiceLines(
    statuses.map((_, index) => row(`s${index}`, "runtime")),
    {
      mate: "Theo",
      version: undefined,
      previews: [{ host: "s4", change: undefined, mark: "unknown", words: undefined }],
      roles: statuses.map((status, index) => ({
        serviceId: `id-s${index}`,
        mark: "runtime",
        status,
      })),
    },
  );
  expect(
    lines.map(({ serviceId, standing }) => [serviceId, standing?.mark, standing?.words]),
  ).toEqual([
    ["id-s4", undefined, undefined],
    ["id-s0", "running", "Running"],
    ["id-s1", "busy", "Starting"],
    ["id-s2", "failed", "Failed"],
    ["id-s3", undefined, undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeSites.ts | const change = run.slot === "preview" ? run.change : undefined; → const change = undefined;
it("SNM-PREVIEWS: A Mate's services name the one a change's Preview runs in by that change, after the merged app and before the rest, its technical name second; breaks: a pull request's Preview stands in the list as appc5", () => {
  const run = (slot: HqRun["slot"], host: string, change?: number): HqRun => ({
    slot,
    repo: "app",
    part: "appstage",
    host,
    ...(change === undefined ? {} : { change }),
    commit: "a1",
    state: "running",
  });
  const lines = mateServiceLines(
    [
      row("db", "data"),
      row("appc5", "runtime"),
      row("appstage", "runtime"),
      row("apppool", "runtime"),
    ],
    {
      mate: "Theo",
      version: undefined,
      previews: previewHosts([
        run("preview", "appc5", 5),
        run("main", "appstage"),
        run("dev", "apppool", 6),
      ]),
      roles: [{ serviceId: "id-apppool", mark: "pool", status: "STOPPED" }],
    },
  );
  expect(lines.map(({ name, detail }) => [name, detail])).toEqual([
    ["Draft pool", "apppool"],
    ["Merged app", "appstage"],
    ["Preview of #5", "appc5"],
    ["db", undefined],
  ]);
});

// witness: apps/web/src/components/settingsNext/mates/mateServices.logic.ts | const told = preview?.mark === "running" && row.stopped ? undefined : preview; → const told = preview;
it("SNM-STOPPEDRUN: A preview Zerops says is stopped reads Stopped though the Mate's last report says it runs, and one reported asleep stays Asleep; breaks: a stopped Mate's merged app reads Running", () => {
  const standing = (mark: "running" | "asleep", words: string) =>
    mateServiceLines([row("appstage", "runtime", true)], {
      mate: "Theo",
      version: undefined,
      previews: [{ host: "appstage", change: undefined, mark, words }],
      roles: [],
    }).map((line) => line.standing);
  expect(standing("running", "Running")).toEqual([{ mark: "stopped", words: "Stopped" }]);
  expect(standing("asleep", "Asleep")).toEqual([{ mark: "asleep", words: "Asleep" }]);
});
