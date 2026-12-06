import { GitHubIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import {
  MateFace,
  PersonAvatar,
  ProcessSteps,
  type ProcessBlockItem,
} from "~/components/zerops/primitives";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";
import {
  PROCESS_BLOCK_AFTER,
  PROCESS_BLOCK_DRAFT,
  PROCESS_BLOCK_ROWS,
} from "../sections/process-steps";

const MOMENTS = ["draft", "asks", "failed", "merged", "offer"] as const;
type Moment = (typeof MOMENTS)[number];

const LARK = <MateFace size={16} state="idle" tint="violet" />;
const THEO = <MateFace size={16} state="working" tint="sky" />;
const EDDA = <MateFace size={16} state="needs" tint="amber" />;
const GITHUB = <GitHubIcon className="size-3.5 text-muted-foreground" />;
const YOU16 = <PersonAvatar name="Dana" size={16} />;
const YOU24 = <PersonAvatar name="Dana" size={24} />;

/** A piece of work's block at one moment, as `processSteps` would describe it. */
const BLOCKS: Record<Moment, ReadonlyArray<ProcessBlockItem>> = {
  draft: PROCESS_BLOCK_DRAFT,
  asks: PROCESS_BLOCK_ROWS,
  failed: [
    {
      kind: "step",
      id: "created",
      mark: "done",
      title: "Crew created",
      actor: { face: YOU16, name: "You" },
      time: "14:01",
    },
    {
      kind: "step",
      id: "setup",
      mark: "failed",
      title: "Set up",
      actor: { face: LARK, name: "Lark" },
      rows: [
        { id: "theo", glyph: "done", face: THEO, title: "Theo", time: "38s" },
        {
          id: "edda",
          glyph: "failed",
          face: EDDA,
          title: "Edda",
          need: "Fix",
          open: true,
          body: {
            tone: "failed",
            items: [
              {
                kind: "said",
                key: "why",
                text: "npm ci stopped: the lock file is missing.",
                muted: true,
              },
              { kind: "presses", key: "p", presses: <Button size="sm">Ask Lark to fix it</Button> },
            ],
          },
        },
      ],
    },
    {
      kind: "step",
      id: "task",
      mark: "waiting",
      title: "Give it a task",
      actor: { face: YOU16, name: "You" },
    },
  ],
  merged: [
    {
      kind: "step",
      id: "main",
      mark: "done",
      title: "In main",
      actor: { face: GITHUB, name: "GitHub" },
      time: "15:26",
    },
    ...PROCESS_BLOCK_AFTER,
  ],
  offer: [
    {
      kind: "person",
      id: "release",
      title: "Release",
      avatar: YOU24,
      tone: "offer",
      presses: <Button size="sm">Release v0.4.2</Button>,
    },
    {
      kind: "step",
      id: "web",
      mark: "waiting",
      title: "Deploy web",
      figure: "v0.4.1 → v0.4.2",
    },
    { kind: "step", id: "live", mark: "waiting", title: "Live at plantshop.example" },
  ],
};

/** Where each moment stands: the item under way or waiting. */
const CURRENT: Record<Moment, number> = { draft: 1, asks: 0, failed: 1, merged: 2, offer: 0 };

export default definePlayground({
  section: "process-steps",
  name: "ProcessSteps · block",
  imports: 'import { ProcessSteps } from "~/components/zerops/primitives";',
  controls: {
    moment: { kind: "enum", options: MOMENTS, note: "where the piece of work stands" },
    folded: { kind: "boolean", note: "the current item alone, as a folded card shows it" },
    named: {
      kind: "boolean",
      note: "the indicator above the composer counts it: what waits wears a stronger ring",
    },
  },
  initial: { moment: "draft", folded: false, named: false },
  render: ({ moment, folded, named }) => (
    <div className="w-xl">
      <ProcessSteps
        current={CURRENT[moment]}
        density="block"
        folded={folded}
        named={named}
        steps={BLOCKS[moment]}
      />
    </div>
  ),
  jsx: ({ moment, folded, named }) =>
    jsxElement(
      "ProcessSteps",
      {
        density: "block",
        current: CURRENT[moment],
        folded,
        named,
        steps: jsxCode("processBlockItems(processSteps(work, reader))"),
      },
      undefined,
      { folded: false, named: false },
    ),
  usage: {
    do: [
      "Draw a piece of work's steps at the stop it stands at, in its card, its sheet and the release sheet alike.",
      "Name who does each step on its second line, unless the surface's head already names them.",
      "Make the person's step the one block on the attention ground, with one filled press.",
      "Open one waiting row at a time, the one the derivation names.",
    ],
    dont: [
      "Decide in the component which step is the person's: `processSteps` says so.",
      "Put a hairline beside the person's step or a title inside an open row.",
      "Use it for a Zerops process's own steps: that is the default density.",
    ],
  },
});
