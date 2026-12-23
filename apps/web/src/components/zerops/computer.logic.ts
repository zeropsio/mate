/**
 * What the Your computers tab decides from plain values: which system it offers first, an app's
 * name, which computer it shows, and what a system promises before a computer of it is connected.
 */
import type { ComputerSystem, ComputerView } from "@t3tools/client-runtime/zerops/computers";

/**
 * The system the line starts on: the one the person's browser runs on (`navigator.platform`),
 * a Mac where it says neither Windows nor Linux.
 */
export function browserSystem(platform: string): ComputerSystem {
  if (/^win/iu.test(platform)) return "windows";
  if (/linux|x11|cros/iu.test(platform)) return "linux";
  return "mac";
}

/** A bundle id, reversed like a domain: at least three parts, no spaces ("com.apple.Safari"). */
const BUNDLE_ID = /^[\w-]+(?:\.[\w-]+){2,}$/u;

/**
 * An app as a person names it: its path and its `.app` or `.exe` left out, a bundle id's last
 * part with its first letter capitalised.
 */
export function appPlainName(app: string): string {
  const file = app.split(/[\\/]/u).findLast((part) => part !== "") ?? app;
  const name = file.replace(/\.(?:app|exe)$/iu, "");
  if (!BUNDLE_ID.test(name)) return name;
  const last = name.slice(name.lastIndexOf(".") + 1);
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** The Mate has work on it now: something running there, or an app open. */
const atWork = (one: ComputerView): boolean =>
  one.presence === "here" && (one.runs.length > 0 || one.app !== undefined);

/**
 * The computer whose work the page shows under its list: the one the person picked while it is
 * still listed; else the first at work, then the first that answers, then the first.
 */
export function shownComputer(
  computers: ReadonlyArray<ComputerView>,
  picked: string | undefined,
): ComputerView | undefined {
  return (
    computers.find((one) => one.id === picked) ??
    computers.find(atWork) ??
    computers.find((one) => one.presence === "here") ??
    computers[0]
  );
}

/**
 * Whether a system holds the Mate to its own folder, said before a computer of it is connected:
 * a Mac does, Windows cannot, Linux does where it has the tool for it. A connected computer says
 * so itself (`confined`).
 */
export function systemHoldsFolder(system: ComputerSystem): "always" | "where-it-can" | "never" {
  if (system === "windows") return "never";
  return system === "linux" ? "where-it-can" : "always";
}
