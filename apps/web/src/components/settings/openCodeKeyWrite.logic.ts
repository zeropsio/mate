/**
 * A provider key's save or removal, held on its row until it is done: the server took it and the
 * settings say what it asked. A Replace asks for a key where one is already set, so the settings
 * say "set" before and after: only the server's answer ends it.
 *
 * @module components/settings/openCodeKeyWrite.logic
 */

/** What the person asked for (`set`: a key there), and whether the server took it. */
export interface KeyWrite {
  readonly set: boolean;
  readonly answered: boolean;
}

/** The write still held over `keySet`, the settings' word; `null` once it is done. */
export function keyWriteHeld(write: KeyWrite | null, keySet: boolean): KeyWrite | null {
  return write !== null && write.answered && keySet === write.set ? null : write;
}
