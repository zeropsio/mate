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
  readonly apps: boolean;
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

/**
 * The last word on `apps` is the program's that asked the person: a line pasted at the same moment
 * writes the whole file and may have put back what they just switched off.
 */
export const keepAnswer = (root: string, apps: boolean) => {
  if (!NodeFS.existsSync(settingsFile(root))) return;
  const kept = readSettings(root);
  if (kept.apps !== apps) writeSettings(root, { ...kept, apps });
};
