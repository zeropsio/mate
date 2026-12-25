import { expect, it } from "vite-plus/test";
import {
  bareHostAddresses,
  isProseAddress,
  plainAddresses,
  schemedAddresses,
  standsAsWord,
} from "./proseWord.ts";

/** Prose, the span a link would take (its first occurrence), and whether it links. */
type Row = readonly [prose: string, span: string, links: boolean];

const read = (rule: typeof standsAsWord, rows: ReadonlyArray<Row>) =>
  rows.map(([prose, span]) => {
    const start = prose.indexOf(span);
    return [prose, span, rule(prose, start, start + span.length)] as const;
  });

// The address as markdown finds it bare in prose.
const ADDRESSES: ReadonlyArray<Row> = [
  ["The site root is /var/www.", "www", false],
  ["Then restart www.", "www", false],
  ["The old copy is in ~/www.old", "www.old", false],
  ["It reads /srv/www.example.com/index.html", "www.example.com/index.html", false],
  ["It answers on a.www.example.com", "www.example.com", false],
  ["It answers on x-www.example.com", "www.example.com", false],
  ["It goes through proxy/https://example.com", "https://example.com", false],
  ["Open www.example.com.", "www.example.com", true],
  ["It is live (https://www.example.com).", "https://www.example.com", true],
  ["Write to ops@example.com, please.", "ops@example.com", true],
];

// A service named `www`, a change's number and a Mate's name.
const WORDS: ReadonlyArray<Row> = [
  ["cd /var/www", "www", false],
  ["cd ~/www", "www", false],
  ["see www/index.html", "www", false],
  ["see https://www.example.com", "www", false],
  ["see www.example.com", "www", false],
  ["owned by www-data", "www", false],
  ["set www_root", "www", false],
  ["a mywww folder", "www", false],
  ["moved to www2", "www", false],
  ["at webdev-1a2b-3000.prg1.zerops.app", "webdev", false],
  ["the www service", "www", true],
  ["the site (www) answers", "www", true],
  ["Then restart www.", "www", true],
  ["www, api and db", "www", true],
  ["fixed in issue#17", "#17", false],
  ["see https://example.com/page#17", "#17", false],
  ["see docs/page#17", "#17", false],
  ["see page.html#17", "#17", false],
  ["see ##17", "#17", false],
  ["version #17.5", "#17", false],
  ["open #17/files", "#17", false],
  ["It is in #17.", "#17", true],
  ["It is in (#17), merged", "#17", true],
  ["write to me@Fia.dev", "@Fia", false],
  ["ask @Fia.dev", "@Fia", false],
  ["in /home/@Fia/notes", "@Fia", false],
  ["ask @Fia-two", "@Fia", false],
  ["ask @Fia.", "@Fia", true],
  ["ask @Fia, then Otto", "@Fia", true],
];

// witness: packages/shared/src/proseWord.ts | const JOINS_BEFORE = /[\p{L}\p{N}_\-/\\.@~#]/u; → const JOINS_BEFORE = /[\p{L}\p{N}_\-\\.@~#]/u;
it("SH30: A pasted address, a change's number or a Mate's name links in prose only where it stands as a word of its own, never inside a path, an address, a host or a longer word, and `www` alone names no address; breaks: `/var/www.` draws a link to `http://www` on `www`", () => {
  expect(read(isProseAddress, ADDRESSES)).toEqual(ADDRESSES);
  expect(read(standsAsWord, WORDS)).toEqual(WORDS);
});

// A container's own host names, which only the container resolves.
const HOSTS: ReadonlyArray<Row> = [
  ["The api answers at http://apistage:8080 now", "http://apistage:8080", false],
  ["It runs on http://localhost:3000/health", "http://localhost:3000/health", false],
  ["Ask http://user@db:5432 for it", "http://user@db:5432", false],
  ["It is live at https://app.example.com:8443/x", "https://app.example.com:8443/x", true],
  ["It is live at http://10.0.0.4:8080", "http://10.0.0.4:8080", true],
];

// witness: packages/shared/src/proseWord.ts |   if (host !== undefined && !/[^.]\.[^.]/u.test(host)) return false; →   if (host === "") return false;
it("SH-REACH: A pasted address links in prose only where its host has a dot, so a container's own host name stays words; breaks: `http://apistage:8080` in a sent message draws a web link no browser opens", () => {
  expect(read(isProseAddress, HOSTS)).toEqual(HOSTS);
});

// Prose and the addresses written without a scheme it links, each as its link opens it.
const BARE_HOSTS: ReadonlyArray<readonly [prose: string, hrefs: ReadonlyArray<string>]> = [
  ["my app is github.com/acme/widgets, build it", ["https://github.com/acme/widgets"]],
  ["It is live on zerops.io.", ["https://zerops.io"]],
  ["The repo (github.com/acme/widgets) is public", ["https://github.com/acme/widgets"]],
  ["Read en.wikipedia.org/wiki/Prague_(city).", ["https://en.wikipedia.org/wiki/Prague_(city)"]],
  [
    "See github.com/a/b; and app.example.cz/x!",
    ["https://github.com/a/b", "https://app.example.cz/x"],
  ],
  ["Edit README.md, package.json and setup.py", []],
  ["It runs on Node.js/Bun", []],
  ["It reads /srv/example.com/index.html", []],
  ["Push to git@github.com:acme/widgets.git", []],
  ["It listens on example.com:8080", []],
];

// witness: packages/shared/src/proseWord.ts |     if (!BARE_HOST_DOMAINS.has(match[1]!.toLowerCase())) continue; →     if (match[1] === undefined) continue;
it("SH-BAREHOST: An address written without its scheme (`github.com/acme/app, build it`) links in prose over https under a domain people write bare, without the sentence's comma, full stop or closing bracket, and a file name, a path or a Git remote stays words; breaks: a person's `github.com/acme/app, postav ji` reads as plain text", () => {
  expect(
    BARE_HOSTS.map(([prose]) => [prose, bareHostAddresses(prose).map(({ href }) => href)] as const),
  ).toEqual(BARE_HOSTS);
});

// A plain line and the addresses it links.
const SCHEMED: ReadonlyArray<readonly [prose: string, hrefs: ReadonlyArray<string>]> = [
  [
    "Pay or renew at https://claude.ai/settings/billing (if you just paid, try again shortly)",
    ["https://claude.ai/settings/billing"],
  ],
  [
    "Manage credits at https://claude.ai/settings/usage?from=cli, to continue.",
    ["https://claude.ai/settings/usage?from=cli"],
  ],
  ["It is live (https://app.example.com/x).", ["https://app.example.com/x"]],
  ["connect refused http://apistage:8080/health", []],
  ["Edit README.md in github.com/acme/widgets", []],
];

// witness: packages/shared/src/proseWord.ts |     const href = trimmedAddress(match[0]); →     const href = match[0];
it("SH-SCHEMED: An address written with its scheme in a plain line links without the sentence's comma, full stop or closing bracket, and a container's own host stays words; breaks: a failure that says where to pay names an address nobody can press", () => {
  expect(
    SCHEMED.map(([prose]) => [prose, schemedAddresses(prose).map(({ href }) => href)] as const),
  ).toEqual(SCHEMED);
});

// witness: packages/shared/src/proseWord.ts | return [...schemed, ...bare].sort( → return [...schemed].sort(
it("SH-PLAINADDRESS: A plain line links each address once, written with its scheme or without, and a bare server name stays words; breaks: a card that asks for a key names the page that makes it, and nobody can press it", () => {
  expect(
    plainAddresses(
      "The password for smtp.gmail.com: create one at myaccount.google.com/apppasswords, see https://github.com/acme/app.",
    ).map(({ href }) => href),
  ).toEqual(["https://myaccount.google.com/apppasswords", "https://github.com/acme/app"]);
});
