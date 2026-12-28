import { expect, it } from "vite-plus/test";

import { FITS, fitted, tokensAtMost } from "./callFits";

/** What OpenAI's own o200k encoding makes of each, counted once outside this test. */
const COUNTED: ReadonlyArray<readonly [number, string]> = [
  [
    53,
    "Příští týden předěláme objednávkový formulář: zákazník uvidí nejbližší volný termín, vyřízené objednávky zmizí ze seznamu a účtenka přijde e-mailem.",
  ],
  [
    55,
    "Budúci týždeň prerobíme objednávkový formulár: zákazník uvidí najbližší voľný termín, vybavené objednávky zmiznú zo zoznamu a účtenka príde e-mailom.",
  ],
  [
    51,
    "W przyszłym tygodniu przerobimy formularz zamówienia: klient zobaczy najbliższy wolny termin, załatwione zamówienia znikną z listy, a paragon przyjdzie e-mailem.",
  ],
  [
    50,
    "Jövő héten átalakítjuk a megrendelőlapot: az ügyfél látja a legközelebbi szabad időpontot, a teljesített rendelések eltűnnek a listáról.",
  ],
  [
    29,
    "Nächste Woche überarbeiten wir das Bestellformular: Kundinnen und Kunden sehen den nächsten freien Termin, erledigte Bestellungen verschwinden.",
  ],
  [
    43,
    "Наступного тижня переробимо форму замовлення: клієнт побачить найближчий вільний час, а виконані замовлення зникнуть зі списку.",
  ],
  [
    29,
    "Next week we rebuild the order form: the customer sees the nearest free slot, finished orders leave the list and the receipt comes by e-mail.",
  ],
  [26, "来週は注文フォームを作り直します。お客様には一番近い空き時間が表示されます。"],
  [50, "commit 3fc26b32f4d7a90be15c8842 sha256-Zk3v9QmT7xLr2pWc8YbN5sHd1fGj4aUe"],
];

// witness: apps/web/src/zerops/voice/call/callFits.ts | \u024f]/u, 0.9] → \u024f]/u, 0.3]
it("VCH-MEASURE: A text is never taken for shorter than OpenAI counts it, in any language of a call; breaks: a long Czech or Hungarian result is refused whole", () => {
  for (const [tokens, text] of COUNTED) {
    // OpenAI's encoding of the voice's texts is not published: a little is left for its difference.
    expect(tokensAtMost(text), text).toBeGreaterThanOrEqual(tokens * 0.95);
    expect(tokensAtMost(text), text).toBeLessThan(tokens * 2);
  }
});

// witness: apps/web/src/zerops/voice/call/callFits.ts | if (quote === undefined || at === -1) return → if (true) return
it("VCH-GIVESWAY: Too long, the quoted result gives way; what to do with it and what its person has to do stay; breaks: the voice reads a result out, or never says that a press is needed", () => {
  const ask = "> [!IMPORTANT]\n> Potvrď platbu na obrazovce.";
  const quote = `${COUNTED[0]![1]} `.repeat(20) + `\n\n${ask}`;
  const told = fitted({ text: `Výsledek: "${quote}" Řekni to krátce.`, quote }, FITS);
  expect(tokensAtMost(told)).toBeLessThanOrEqual(FITS);
  expect(told).toMatch(/^Výsledek: "Příští týden/u);
  expect(told).toContain("Potvrď platbu na obrazovce.");
  expect(told).toMatch(/" Řekni to krátce\.$/u);
  const choices = `${COUNTED[0]![1]} `.repeat(20) + "Kam to mám dát? Může vybrat: nahoru / dolů.";
  const asked = fitted(
    { text: `Ptá se: ${choices} Zeptej se.`, quote: choices, quoteEnd: true },
    FITS,
  );
  expect(asked).toMatch(/Kam to mám dát\? Může vybrat: nahoru \/ dolů\. Zeptej se\.$/u);
  expect(fitted({ text: "Hotovo.", quote: "Hotovo" }, FITS)).toBe("Hotovo.");
});
