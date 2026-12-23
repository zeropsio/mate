/**
 * What the coding agent behind the composer can do, as the canvas offers it: the picture asks it
 * can answer, and the models it can start a version's subagent on. Read from its driver.
 */
import { pictureActsOf, type PictureAct } from "./pictures/pictures.logic";
import { subagentModelsOf, type SubagentModel } from "./versions/versionModels";

export interface DesignAgent {
  readonly pictures: ReadonlySet<PictureAct>;
  /** null: it cannot pick a subagent's model. */
  readonly subagentModels: ReadonlyArray<SubagentModel> | null;
}

export const designAgentOf = (
  driver: string | null,
  models: ReadonlyArray<{
    readonly slug: string;
    readonly name: string;
    readonly isLegacy?: boolean | undefined;
  }>,
): DesignAgent => ({
  pictures: pictureActsOf(driver),
  subagentModels: subagentModelsOf(driver, models),
});
