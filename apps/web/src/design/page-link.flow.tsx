import type { ComponentProps } from "react";

import { PageLinkPanel } from "~/components/chat/PageLink";
import type { PageLinkView } from "~/zerops/useAppLinks";

import { defineFlow } from "./mount";
import states from "./page-link.states";

type PageLinkProps = ComponentProps<typeof PageLinkPanel>;

const ignore = () => {};
const presses = { onMake: ignore, onUpdate: ignore, onTurnOff: ignore, onAgain: ignore };
const at = (view: PageLinkView): PageLinkProps => ({ view, ...presses });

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
    view: PageLinkPanel,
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
      failed: at({
        kind: "failed",
        words: "Couldn't read the project's links. HQ is not answering right now.",
      }),
    },
  },
);
