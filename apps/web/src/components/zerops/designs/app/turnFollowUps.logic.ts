/**
 * What a reply that drew screens offers next, on its design's line: three more versions of what it
 * drew, the same for a phone where none of it is a phone's, and Build this where it drew one
 * screen. Each is the design's chip of those screens and a finished ask the person reads and sends.
 */
import type { DesignText } from "@t3tools/shared/design/model";
import { readScreen } from "@t3tools/shared/design/tree";

import { buildAsk, moreVersionsAsk, phoneTooAsk, type PreparedAsk } from "../asks";
import type { PointedDesign } from "../pointed";
import { screenTitleOf, type TurnDesign } from "./turnDesigns.logic";

export interface FollowUp {
  /** What it asks for: its sign on the press. */
  readonly kind: "versions" | "phone" | "build";
  readonly label: string;
  /** The chip of the screens it is about. */
  readonly pointed: PointedDesign;
  readonly ask: PreparedAsk;
}

/** Below this width a screen is a phone's. */
const PHONE_WIDTH = 900;

export function followUpsOf(input: {
  readonly design: TurnDesign;
  readonly files: ReadonlyMap<string, DesignText>;
  /** The app's part a built page goes in, where the conversation shows one. */
  readonly service: string | null;
}): ReadonlyArray<FollowUp> {
  const { design, files } = input;
  const drawn = design.screens.flatMap((file) => {
    const text = files.get(file)?.text;
    return text === undefined
      ? []
      : [{ file, title: screenTitleOf(files, file), width: readScreen(text).head.width }];
  });
  if (drawn.length === 0) return [];
  const pointed: PointedDesign = {
    design: design.path,
    at: drawn.map(({ file, title }) => ({ kind: "screen", file, title })),
  };
  const phones = drawn.some((screen) => screen.width < PHONE_WIDTH);
  const only = drawn.length === 1 ? drawn[0] : undefined;
  return [
    {
      kind: "versions",
      label: "Three more versions",
      pointed,
      ask: moreVersionsAsk({ screens: drawn.length }),
    },
    ...(phones
      ? []
      : [
          {
            kind: "phone" as const,
            label: "On a phone too",
            pointed,
            ask: phoneTooAsk({ screens: drawn.length }),
          },
        ]),
    ...(only === undefined
      ? []
      : [
          {
            kind: "build" as const,
            label: "Build this",
            pointed,
            ask: buildAsk({
              design: design.path,
              screen: only,
              part: false,
              service: input.service,
            }),
          },
        ]),
  ];
}
