import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { legacyStateElement } from "~/design/mount";
import { addMateFixtures } from "~/design/add-mate.fixtures";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import { useCompactProjectFlows } from "./projectFlows";
import { useZeropsGroupRecipe } from "./useZeropsGroupRecipe";
import { expect, it } from "vite-plus/test";

import { groupRecipeAnswer } from "./useZeropsGroupRecipe";

// witness: apps/web/src/zerops/useZeropsGroupRecipe.ts | return unread === "pending" || read.read → return read.read
it("CDS-RECIPE-WHY-UNREAD: A recipe just merged is being read, not unreadable; one HQ cannot read or finds too large says which, and only a tier HQ said nothing of in a finished read is unreadable; breaks: New Mate says the setup files can't be read for seconds after every merge", () => {
  const answer = (unread?: "pending" | "unreadable" | "too_large") =>
    groupRecipeAnswer(
      {
        live: true,
        recipesLive: true,
        reconnecting: false,
        failure: null,
        read: "read",
        recipes: {},
        recipesUnread: unread === undefined ? {} : { stage: unread },
      },
      "stage",
    ).state;
  expect([answer("pending"), answer("unreadable"), answer("too_large"), answer()]).toEqual([
    "loading",
    "unreadable",
    "too_large",
    "unreadable",
  ]);
});

// witness: apps/web/src/zerops/useZeropsGroupRecipe.ts | if (!read.live || read.reconnecting || !read.recipesLive) return LOADING; → if (read.reconnecting || !read.recipesLive) return LOADING;
it("CDS-PJ-READ: New Mate waits for live facts and uses their names even when the file text disagrees", () => {
  const service = {
    hostname: "cache",
    type: "valkey@7.2",
    role: "managed",
    available: false,
    copies: 1,
  } as const;
  const mate = {
    state: "present",
    mainHead: "a".repeat(40),
    importYaml: "services:\n  - hostname: wrong",
  } as const;
  const tierFacts = { services: [service], corePackage: "LIGHT" } as const;
  const read = {
    failure: null,
    read: "read",
    live: true,
    recipesLive: true,
    reconnecting: false,
    recipes: { mate: { ...mate, tierFacts } },
  } as const;
  expect(groupRecipeAnswer(read, "mate").services).toEqual(["cache"]);
  expect(groupRecipeAnswer({ ...read, recipesLive: false }, "mate").state).toBe("loading");
  expect(groupRecipeAnswer({ ...read, live: false }, "mate").state).toBe("loading");
  expect(groupRecipeAnswer({ ...read, recipes: { mate } }, "mate").state).toBe("loading");
  for (const facts of [
    { servicesUnread: "invalid" },
    { ...tierFacts, services: [] },
    { ...tierFacts, services: [{ ...service, hostname: "" }] },
  ] as const)
    expect(
      groupRecipeAnswer({ ...read, recipes: { mate: { ...mate, tierFacts: facts } } }, "mate")
        .state,
    ).toBe("unreadable");
});

// witness: apps/web/src/design/add-mate.fixtures.ts | recipe("shop") → recipe("other")
it("CDS-DRAWN-MATE: Add Mate previews the services of the selected project", () => {
  const { evidence } = addMateFixtures.drawn;
  function Preview() {
    return useZeropsGroupRecipe({
      appId: evidence.addMateTo,
      tier: "mate",
      enabled: true,
    }).services.join(",");
  }
  expect(renderToStaticMarkup(legacyStateElement(createElement(Preview), evidence))).toBe("app,db");
});

// witness: apps/web/src/design/project-home.fixtures.ts | setupRepo(sha) → setupRepo("other")
it("CDS-KETTLE-RELEASE: The project page lists the web service at the merged commit in its release candidate", () => {
  const {
    props: { groupId },
    evidence,
  } = projectHomeFixtures["overview-kettle"];
  function Candidate() {
    const release = useCompactProjectFlows([groupId]).flows.get(groupId)?.release;
    return release?.entries.map(({ service, commit }) => service + "@" + commit).join(",");
  }
  expect(renderToStaticMarkup(legacyStateElement(createElement(Candidate), evidence))).toBe(
    "web@d1f460480b2566d9038b5aaf28bae96581f44567",
  );
});
