/**
 * What the coding agent behind the composer can do, as the canvas offers it: the picture asks it
 * can answer, and the models it can start a version's subagent on. Read from its driver.
 */
import {
  pictureActsOf,
  type PictureAct,
  type PictureDrawer,
  type PictureSignIn,
} from "./pictures/pictures.logic";
import { subagentModelsOf, type SubagentModel } from "./versions/versionModels";

import type { MadeAct, MadeKind, MadeOffer } from "~/zerops/made/madeStanding";
import type { MadeDraft, MadePresses } from "./pictures/MadeCard";

export interface DesignAgent {
  readonly pictures: ReadonlySet<PictureAct>;
  /** This Mate's other signed-in agents that make pictures, for one ask. */
  readonly drawers: ReadonlyArray<PictureDrawer>;
  /** The composer sends the next ask on `drawer`, then takes the person's own agent back. */
  readonly drawWith?: ((drawer: PictureDrawer) => void) | undefined;
  /** Opens the one sign-in for an agent that makes pictures. */
  readonly signIn?: ((agent: PictureSignIn) => void) | undefined;
  /** null: it cannot pick a subagent's model. */
  readonly subagentModels: ReadonlyArray<SubagentModel> | null;
  /**
   * The Mate's own maker on a key, with no agent turn: HQ's offer to this person and the presses
   * the card sends. Absent where the Mate does not answer `designs.make`.
   */
  readonly made?: DesignMaker | undefined;
}

export interface DesignMaker {
  readonly offer: MadeOffer;
  readonly presses: MadePresses;
  /** A design state's card, open as it shows it. */
  readonly shown?: {
    readonly kind: MadeKind;
    readonly act: MadeAct;
    readonly draft?: MadeDraft;
  };
}

export const designAgentOf = (input: {
  readonly driver: string | null;
  readonly models: ReadonlyArray<{
    readonly slug: string;
    readonly name: string;
    readonly isLegacy?: boolean | undefined;
  }>;
  readonly drawers: ReadonlyArray<PictureDrawer>;
  readonly drawWith?: DesignAgent["drawWith"];
  readonly signIn?: DesignAgent["signIn"];
  /**
   * The person has more than one signed-in agent here: they know agents and their models apart, so
   * a version's model is theirs to pick. With one, the choice would be a word they do not know.
   */
  readonly severalAgents: boolean;
}): DesignAgent => ({
  pictures: pictureActsOf(input.driver),
  subagentModels: input.severalAgents ? subagentModelsOf(input.driver, input.models) : null,
  drawers: input.drawers,
  ...(input.drawWith === undefined ? {} : { drawWith: input.drawWith }),
  ...(input.signIn === undefined ? {} : { signIn: input.signIn }),
});
