import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import {
  matePartsFamily,
  matePartsScope,
  placementFamily,
  placementsScope,
} from "../families/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { hqProjectPerson } from "./hqProjectPeople.ts";
import { mateRow } from "./mate/index.ts";
import { mateAttention } from "./mateAttention.ts";

// witness: packages/client-runtime/src/data/projections/mate/index.ts | const act = parts.kind === "known" ? parts.value.act : undefined; → const act = undefined;
it("PJ-MATESOWN: What a Mate is going through, whether it waits on the reader and its unseen count are read from HQ's own value of the Mate alone, and a project value reads the same with those three or without them; breaks: once HQ takes them off the project, a Mate that asks or finishes leaves the menu, the badge and Needs you as they were", () => {
  const key = { orgId: ORG, projectId: "m" };
  const read = (
    mate: Readonly<Record<string, unknown>> | null,
    project: { readonly state?: string; readonly person?: Readonly<Record<string, unknown>> },
  ) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    seedHqNavigation(store, ORG, {
      structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
    });
    const revision = { kind: "hq", incarnation: "seed", revision: 2 } as const;
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [placementsScope(ORG), matePartsScope(ORG)].map((scope) => ({
        scope,
        generation: store.state().streams.get(scope)?.generation ?? 0,
      })),
      reset: false,
      rows: [
        {
          family: "placement",
          id: "m",
          revision,
          value: placementFamily.hq!.decode(
            {
              projectId: "m",
              appId: null,
              kind: "mate",
              mate: {
                face: "",
                madeBy: null,
                standupRequestedBy: null,
                bornAt: "2026-12-22T10:00:00.000Z",
                ...(project.state === undefined ? {} : { state: project.state }),
              },
              person: { mine: true, ownerUserId: "ada", entry: "operates", ...project.person },
            },
            "project:m",
          )!,
        },
        ...(mate === null
          ? []
          : [
              {
                family: "mateParts" as const,
                id: "m",
                revision,
                value: matePartsFamily.hq!.decode(mate, "mate:m")!,
              },
            ]),
      ],
      removals: mate === null ? [{ family: "mateParts", id: "m" }] : [],
    });
    const row = registry.get(store.data.project(mateRow, key));
    const answer = {
      mine: row.mine,
      noContainer: row.noContainer,
      actsForViewer: row.actsForViewer,
      waitsOnViewer: registry.get(store.data.project(hqProjectPerson, key))?.waitsOnViewer,
      unseen: registry.get(store.data.project(mateAttention, key)).unseen,
    };
    registry.dispose();
    return answer;
  };
  const facts = { waitsOnViewer: true, unseen: 2 };
  const quiet = { waitsOnViewer: false, unseen: 0 };
  const asks = { mine: true, noContainer: true, actsForViewer: true, ...facts };
  const gone = { act: "no_computer", link: "down", ...facts };
  expect(read(gone, {})).toEqual(asks);
  expect(read(gone, { state: "online", person: quiet })).toEqual(asks);
  // No count yet is the Mate's own word; a reader who may not observe it is told no state.
  expect(read({ waitsOnViewer: false, unseen: null }, { person: facts })).toEqual({
    mine: true,
    noContainer: false,
    actsForViewer: false,
    waitsOnViewer: false,
    unseen: null,
  });
  // A project HQ sends no value of a Mate for.
  expect(read(null, { state: "no_container", person: facts })).toEqual({
    mine: true,
    noContainer: false,
    actsForViewer: false,
    waitsOnViewer: undefined,
    unseen: null,
  });
});
