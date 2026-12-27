/**
 * The public half of the key a computer's connector enters the project's network with, and the short
 * word made of it. The computer's own terminal shows that word and so does the page where the person
 * lets the computer in: only the two being the same says that it is their computer that asks.
 */

/** A WireGuard key, base64. */
const KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/u;
export const isComputerKey = (text: string): boolean => KEY.test(text);

/** No I, L, O or U: nobody takes one letter for another. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const WORD_BYTES = 5;

/** The key's first forty bits, as a person compares them ("7K3Q-M2XP"). */
export const computerKeyWord = (key: string): string => {
  const bytes = Array.from(atob(key).slice(0, WORD_BYTES), (one) => one.charCodeAt(0));
  let bits = 0n;
  for (const byte of bytes) bits = (bits << 8n) | BigInt(byte);
  const word = Array.from(
    { length: 8 },
    (_, at) => LETTERS[Number((bits >> BigInt(35 - at * 5)) & 31n)],
  ).join("");
  return `${word.slice(0, 4)}-${word.slice(4)}`;
};
