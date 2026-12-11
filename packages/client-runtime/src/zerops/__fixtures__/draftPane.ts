/**
 * A Draft's pane as the design flow draws it (`draft-pane`): the change it names and a Draft whose
 * dev copy sleeps. Fixtures only.
 */
import { KIT_LINK } from "../../data/projections/work/__fixtures__/changeSheet.ts";
import type { AppAddress } from "../placeAddresses.ts";
import { changeTokenFace } from "../work/changeToken.ts";

/** The kit's colours change, at work: what the pane's head names. */
export const PANE_CHANGE = changeTokenFace(
  KIT_LINK.number,
  { state: "making", title: "Colours" },
  undefined,
);

/** A Draft whose dev copy's pool sleeps: its pane wakes it where its frame would load. */
export const ASLEEP_DRAFT = {
  key: "webpool-7.wren.example",
  host: "webpool-7.wren.example",
  url: "https://webpool-7.wren.example",
  place: "draft",
  kind: "draft",
  state: "live",
  answers: "stopped",
  open: false,
  sleep: "asleep",
  listed: true,
  mate: { projectId: "wren", name: "Wren" },
  part: "webpool-7",
  change: { number: 7 },
  tab: "In progress #7",
  line: ["In progress", "Colours", "#7", "temporary", "asleep"],
  versionKey: "web:7",
} as const satisfies AppAddress;
