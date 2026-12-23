import type { ComponentProps } from "react";

import { PublicLinkPanel } from "~/components/zerops/PublicLinkPanel";
import type { PageLinkView } from "~/zerops/useAppLinks";

import { defineFlow } from "./mount";
import states from "./page-link.states";

type PageLinkProps = ComponentProps<typeof PublicLinkPanel>;

const ignore = () => {};
/** A design's words before its link is made (`DESIGN_LINK_OPENS`), as the flow takes literals. */
const DESIGN_OPENS =
  "Anyone with the link can open this design and click through its screens, without signing in.";
const presses = { onMake: ignore, onUpdate: ignore, onTurnOff: ignore, onAgain: ignore };
const at = (view: PageLinkView): PageLinkProps => ({
  view,
  opens: "Anyone with the link can open this page, without signing in.",
  ...presses,
});

const none = { kind: "none", may: true, busy: null, alert: null } as const;
const made = {
  kind: "made",
  id: "link-forecast",
  url: "https://links.example.test/a1b2c3d4",
  until: "Opens until Mar 20, 2027",
  changed: false,
  may: true,
  busy: null,
  alert: null,
} as const;

export default defineFlow<(typeof states.states)[number], PageLinkProps, PageLinkView["kind"]>(
  states,
  {
    view: PublicLinkPanel,
    frame: "popover",
    states: {
      none: at(none),
      making: at({ ...none, busy: "publish" }),
      made: at(made),
      changed: at({ ...made, changed: true }),
      updating: at({ ...made, changed: true, busy: "update" }),
      "turning-off": at({ ...made, busy: "withdraw" }),
      refused: at({
        ...none,
        alert: "A project keeps at most 200 public links. Turn one off first.",
      }),
      lost: at({
        ...none,
        alert:
          "The answer was lost, so this may have gone through. The links show what stands once they are read again.",
      }),
      "reader-none": at({ ...none, may: false }),
      "reader-made": at({ ...made, may: false }),
      reading: at({ kind: "reading" }),
      design: {
        ...at(none),
        opens: DESIGN_OPENS,
        leaves: {
          words:
            "brand.ttf stays behind, so the visitor's own font stands in (a link takes woff2 and woff fonts), and 2 things the screens load from other sites will not show.",
          blocks: false,
        },
      },
      "design-changed": {
        ...at({ ...made, changed: true }),
        opens: DESIGN_OPENS,
        leaves: {
          words:
            "brand.ttf stays behind, so the visitor's own font stands in (a link takes woff2 and woff fonts).",
          blocks: false,
        },
      },
      "design-too-large": {
        ...at(none),
        opens: DESIGN_OPENS,
        leaves: {
          words: "Too large for a link. It is 31 MB: a link holds 20 MB at most.",
          blocks: true,
        },
      },
      failed: at({
        kind: "failed",
        words: "Couldn't read the project's links. HQ is not answering right now.",
      }),
    },
  },
);
