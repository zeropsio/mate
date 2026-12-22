export interface Sample {
  readonly id: string;
  readonly name: string;
  readonly mark?: string;
  readonly how: string;
  readonly url: string;
}

const urls: Record<string, string> = import.meta.glob("./voice-samples/*.m4a", {
  eager: true,
  query: "?url",
  import: "default",
});
const url = (id: string) => urls[`./voice-samples/${id}.m4a`]!;

/** The same three sentences of a call, each time by another voice or told to speak another way. */
export const SAMPLES: ReadonlyArray<Sample> = [
  {
    id: "vesper",
    name: "Hluboký, s nadhledem",
    mark: "doporučuji, mluví tak teď Dino",
    how: "Nejhlubší z nich. Má mluvit zblízka, v klidu a trochu suše, jako někdo, kdo nemusí nic dokazovat.",
    url: url("vesper"),
  },
  {
    id: "cedar",
    name: "Uvolněný kamarád",
    how: "Taky mužský a se stejným pokynem, ale o něco vyšší a svižnější.",
    url: url("cedar"),
  },
  {
    id: "marin-lively",
    name: "Živá parťačka",
    how: "Dosavadní ženský hlas, má ale mluvit hravě, s úsměvem a s větší melodií.",
    url: url("marin-lively"),
  },
  {
    id: "marin-loose",
    name: "Kamarádka u vedlejšího stolu",
    how: "Zase dosavadní hlas, má mluvit níž, tišeji a uvolněně.",
    url: url("marin-loose"),
  },
  {
    id: "willow",
    name: "Pomalejší a měkčí",
    how: "Jiný ženský hlas, stejný pokyn jako předchozí. Ze všech mluví nejpomaleji.",
    url: url("willow"),
  },
  {
    id: "today",
    name: "Jak mluvil dosud",
    how: "Hlas z tvých dosavadních hovorů, bez pokynu, jak mluvit.",
    url: url("today"),
  },
];
