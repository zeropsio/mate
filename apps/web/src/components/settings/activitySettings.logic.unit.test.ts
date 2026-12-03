import { expect, it } from "vite-plus/test";

import { productNameActivity } from "../../design/activity.fixtures.ts";
import { activityLines } from "./activitySettings.logic.ts";

// witness: apps/web/src/components/settings/activitySettings.logic.ts | if (seen.has(key)) continue; → if (seen.has(entry.id)) continue;
it("TI3: Activity uses HQ's Mate names, identifies projects no longer listed, and keeps one routine Git credential issuance per Mate and day across pages", () => {
  const { initial, props } = productNameActivity;
  const pages = activityLines(props.pages, props.names);
  const lines = pages.flatMap(({ lines }) => lines);
  const beforeHq = activityLines(initial.pages, initial.names).flatMap(({ lines }) => lines);

  const cases = [
    {
      behavior: "The latest issuance names the Mate from HQ even while Zerops uses a prefix",
      actual: lines.find(({ key }) => key === "latest-refresh")?.who,
      expected: "Wren",
    },
    {
      behavior: "The revoked credential refers to a project HQ no longer lists",
      actual: lines.find(({ key }) => key === "revocation")?.subject,
      expected: { kind: "removed" },
    },
    {
      behavior: "The same reference stays unknown until HQ's placement answer arrives",
      actual: beforeHq.find(({ key }) => key === "revocation")?.subject,
      expected: { kind: "unknown", target: "Mate" },
    },
    {
      behavior: "An older issuance on the same day folds into the latest one even across pages",
      actual: pages.map(({ lines }) => lines.map(({ key }) => key)),
      expected: [
        ["latest-refresh", "revocation", "mira-refresh"],
        ["failed-refresh", "yesterday-refresh"],
      ],
    },
  ];
  for (const { behavior, actual, expected } of cases) expect(actual, behavior).toEqual(expected);
});
