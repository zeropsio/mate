import { describe, expect, it } from "vite-plus/test";

import { maskSecrets, messagePreviewText } from "./messagePreview.ts";

const SECRET = "Zx81marker";
const M = "••••••";

describe("secrets in a text that leaves the Mate", () => {
  // witness: packages/shared/src/messagePreview.ts | from = start + value.length; → from = start;
  it("SH-NAMED: A credential goes from compact JSON, env lines, connection strings and URLs, and the rest stays", () => {
    for (const [text, masked] of [
      [`{"user":"shop","password":"${SECRET}"}`, `{"user":"shop","password":${M}}`],
      [
        `{"user": "shop", "password": "${SECRET} two", "port": 5432}`,
        `{"user": "shop", "password": ${M}, "port": 5432}`,
      ],
      [
        String.raw`{"body":"{\"token\":\"${SECRET}\",\"user\":\"eva\"}"}`,
        String.raw`{"body":"{\"token\":${M},\"user\":\"eva\"}"}`,
      ],
      [
        `DB_USER=shop\nDB_PASSWORD=${SECRET}\nDB_HOST=db`,
        `DB_USER=shop\nDB_PASSWORD=${M}\nDB_HOST=db`,
      ],
      [`a=1;password=${SECRET}`, `a=1;password=${M}`],
      [`Server=db;Password=${SECRET};Port=5432`, `Server=db;Password=${M};Port=5432`],
      [
        `https://x.test/?user=eva&token=${SECRET}&page=2`,
        `https://x.test/?user=eva&token=${M}&page=2`,
      ],
      [`postgres://shop:${SECRET}@db:5432/shop`, `postgres://shop:${M}@db:5432/shop`],
      [`redis://:${SECRET}@cache:6379`, `redis://:${M}@cache:6379`],
      [`password: ${SECRET}`, `password: ${M}`],
      [`DB_PASSWORD=ab&${SECRET}\nDB_HOST=db`, `DB_PASSWORD=${M}\nDB_HOST=db`],
      [`{password:ab}${SECRET}}`, `{password:${M}}`],
      [`Password=ab;${SECRET};Port=5432`, `Password=${M};Port=5432`],
      [`a TOKEN=ab"${SECRET} here`, `a TOKEN=${M} here`],
      [String.raw`"TOKEN=${SECRET}\nPORT=80"`, String.raw`"TOKEN=${M}\nPORT=80"`],
      [`TOKEN=ab\\${SECRET}`, `TOKEN=${M}`],
    ] as const)
      expect(maskSecrets(text)).toBe(masked);
  });

  // witness: packages/shared/src/messagePreview.ts | maskEmbedded(maskCells(maskLabelled(masked))) → maskEmbedded(masked)
  it("SH-MARKED: A credential after a label in bold, in code, in a list or in a table is masked, and prose about one is not", () => {
    for (const text of [
      `**Password:** ${SECRET}`,
      `**Password**: ${SECRET}`,
      `\`Password\`: \`${SECRET}\``,
      `Log in with **API key:** ${SECRET} now.`,
      `- **Heslo** – ${SECRET}`,
      `- Heslo – ${SECRET}`,
      `1. __Admin password__ = ${SECRET}`,
      `| User | shop |\n| **Password** | \`${SECRET}\` |`,
    ]) {
      expect(maskSecrets(text)).not.toContain(SECRET);
      expect(maskSecrets(maskSecrets(text))).toBe(maskSecrets(text));
    }
    expect(maskSecrets(`**Password:** ${SECRET}`)).toMatch(/^\*\*Password:\*\* /u);
    for (const text of [
      "**Password** – at least 8 characters",
      "| password | string | required |",
      "- Heslo - změněné včera",
      "| Token | Popis |\n| --- | --- |",
    ])
      expect(maskSecrets(text)).toBe(text);
  });

  // witness: packages/shared/src/messagePreview.ts | namesSecret(name) ? `${indent} → false ? `${indent}
  it("SH-LINES: A key over several lines goes whole", () => {
    const key = `-----BEGIN OPENSSH PRIVATE KEY-----\n${SECRET}\n${SECRET}\n-----END OPENSSH PRIVATE KEY-----`;
    for (const text of [
      `Here:\n${key}\nDone.`,
      `PRIVATE_KEY="${key}"\nPORT=80`,
      `private_key: |\n  ${SECRET}\n  ${SECRET}\nport: 80`,
    ])
      expect(maskSecrets(text)).not.toContain(SECRET);
    expect(maskSecrets(`Here:\n${key}\nDone.`)).toMatch(/^Here:\n[^\n]*\nDone\.$/u);
    expect(maskSecrets(`private_key: |\n  ${SECRET}\nport: 80`)).toContain("port: 80");
  });

  // witness: packages/shared/src/messagePreview.ts | !(COUNT.test(value) && /tokens$/iu.test(name)) → true
  it("SH-ORDINARY: Ordinary text, code, references and token counts stay readable", () => {
    for (const text of [
      "Zmenšil jsem nadpis: teď má 32 px, viz src/index.css:14.",
      "Smazal jsem heslo z logu a password reset funguje.",
      '{"user":"shop","port":5432,"url":"https://x.test/a?b=c&d=e"}',
      "Set DB_PASSWORD=${db_password} in zerops.yml.",
      "const a = { b: 1, c: 'two' };",
      "max_tokens: 4096",
    ])
      expect(maskSecrets(text)).toBe(text);
  });
});

// witness: packages/shared/src/messagePreview.ts | return quoteWords(contextWords(cardTitles(markdown))) → return quoteWords(cardTitles(markdown))
it("SH-PREVIEW-CONTEXT: A message's quote in a row leaves out what it carries for its agent and says a pointed-at place as its chip does; breaks: a Mate's row reads \"You: @coffee/home.html:6 Make this…\" or quotes the design's source", () => {
  expect(
    messagePreviewText(
      '@coffee/home.html:6-9 Make it warmer\n\n<design_context>\n- Hero in Home (@coffee/home.html:6-9):\n  Design: app/design/coffee\n  "Hero" in home.html, lines 6-9:\n    <section>\n</design_context>',
    ),
  ).toBe("Hero in Home Make it warmer");
});
