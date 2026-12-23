import type { ComponentProps } from "react";

import { LinksView } from "~/components/settingsNext/links/LinksView";
import type { LinkRowView, LinksPageView } from "~/zerops/useAppLinks";

import { defineFlow } from "./mount";
import states from "./project-links.states";

type LinksProps = ComponentProps<typeof LinksView>;

const ignore = () => {};
const at = (view: LinksPageView): LinksProps => ({
  view,
  onExtend: ignore,
  onTurnOff: ignore,
  onAgain: ignore,
});

const forecast: LinkRowView = {
  id: "link-forecast",
  subject: "page:conv-weather:Forecast accuracy, November",
  title: "Forecast accuracy, November",
  url: "https://links.example.test/a1b2c3d4",
  until: "Opens until Mar 20, 2027",
  maker: { kind: "mate", name: "Amos", tint: "amber", shape: undefined },
  busy: null,
  alert: null,
};
const units: LinkRowView = {
  id: "link-units",
  subject: "page:conv-units:Metric and imperial units",
  title: "Metric and imperial units",
  url: "https://links.example.test/e5f6a7b8",
  until: "Opens until Mar 2, 2027",
  maker: { kind: "person", name: "Kim Novak", picture: null },
  busy: null,
  alert: null,
};
const known = (rows: ReadonlyArray<LinkRowView>, may = true, stale = false): LinksPageView => ({
  kind: "known",
  rows,
  may,
  stale,
});

export default defineFlow<(typeof states.states)[number], LinksProps, LinksPageView["kind"]>(
  states,
  {
    view: LinksView,
    frame: "page",
    states: {
      links: at(known([forecast, units])),
      empty: at(known([])),
      extending: at(known([{ ...forecast, busy: "extend" }, units])),
      "turning-off": at(known([forecast, { ...units, busy: "withdraw" }])),
      refused: at(known([forecast, { ...units, alert: "This link is off already." }])),
      reader: at(known([forecast, units], false)),
      stale: at(known([forecast, units], true, true)),
      reading: at({ kind: "reading" }),
      failed: at({
        kind: "failed",
        words: "Couldn't read the project's links. HQ is not answering right now.",
      }),
    },
  },
);
