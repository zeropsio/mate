/** "Dana's services", "Acme Notes' page": a name's own thing, as English writes it. */
export function possessive(name: string, thing: string): string {
  return `${name}${/s$/iu.test(name) ? "'" : "'s"} ${thing}`;
}
