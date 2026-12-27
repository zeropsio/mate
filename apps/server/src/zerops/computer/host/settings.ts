// @effect-diagnostics nodeBuiltinImport:off
/**
 * What the program keeps between starts.
 *
 * @module computer/host/settings
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** What the program keeps between starts, in `settings.json`. */
export interface Settings {
  readonly project: string;
  readonly host: string;
  readonly id: string;
  /** Pasted and not answered yet: the next link makes this the Mate's computer. */
  readonly claim: boolean;
  readonly workspace: string;
  /** The person's own search path when they pasted the line: a service gets almost none. */
  readonly path: string;
  /** This computer asks its person what the Mate may do (`level.ts`); absent on one from before. */
  readonly levels?: boolean;
  /** The Mate as the person knew it when they pasted the line; absent from before levels. */
  readonly who?: string;
  /** The web the line came from, when that is not the live one; a dev server has the program too. */
  readonly from?: string | undefined;
  /** The Mate's public address, asked when the project's network no longer lets this computer in. */
  readonly mate?: string | undefined;
  /** From before `allowed.ts`, which takes it over. */
  readonly apps?: boolean;
  /** In place of ssh; a try of the program on one machine. */
  readonly through?: ReadonlyArray<string>;
}

export const settingsFile = (root: string) => NodePath.join(root, "settings.json");
export const readSettings = (root: string): Settings =>
  JSON.parse(NodeFS.readFileSync(settingsFile(root), "utf8")) as Settings;

export const writeSettings = (root: string, settings: Settings) => {
  NodeFS.writeFileSync(`${settingsFile(root)}.new`, JSON.stringify(settings, null, 2), {
    mode: 0o600,
  });
  NodeFS.renameSync(`${settingsFile(root)}.new`, settingsFile(root));
};
