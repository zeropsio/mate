import { expect, it } from "@effect/vitest";

import type { ZeropsRepositories } from "../../../ZeropsRepositorySource.ts";
import { sweepHostGone } from "./sweep.ts";

const mounts = (hosts: ReadonlyArray<string>, limitations?: ReadonlyArray<string>) =>
  ({
    _tag: "available",
    repositories: hosts.map((host) => ({
      host,
      mountPath: `/var/www/${host}`,
      remotePath: "/var/www",
    })),
    ...(limitations === undefined ? {} : { limitations }),
  }) satisfies ZeropsRepositories;

// witness: apps/server/src/zerops/crew/engine/effects/sweep.ts |   !mounts.repositories.some((repo) => repo.host === host); →   false;
it("CE-SWEEPGONE: A boot's sweep ends once a whole read of the mounts lacks its host past the first tries; one still mounted, a read that is not whole, and the first tries are asked again; breaks: a service unmounted for good is retried for minutes after every boot and holds the Mate's update and the crewmate's next turn", () => {
  const gone = (read: ZeropsRepositories, attempt = 5) => sweepHostGone(read, "appdev", attempt);
  expect({
    gone: gone(mounts(["apidev"])),
    booting: gone(mounts(["apidev"]), 1),
    mounted: gone(mounts(["appdev"])),
    partial: gone(mounts([], ["Some attachments could not be identified."])),
    unread: gone({ _tag: "unavailable", reason: "no table" }),
  }).toEqual({ gone: true, booting: false, mounted: false, partial: false, unread: false });
});
