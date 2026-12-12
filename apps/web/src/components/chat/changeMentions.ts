/**
 * Whether a message's words name change `number` ("Draft #4", "#4") anywhere besides `own`, the
 * words of the link being drawn: a link to that Draft's site then keeps its own words, and the
 * message says the Draft once.
 */
export function namesChangeElsewhere(text: string, number: number, own: string): boolean {
  const mark = new RegExp(`#${String(number)}(?!\\d)`, "gu");
  const count = (value: string) => value.match(mark)?.length ?? 0;
  return count(text) > count(own);
}
