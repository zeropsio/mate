import { assert, it } from "@effect/vitest";

import { designLooksIn } from "./designLooks.ts";

const D = "/var/www/app-designs/design/shop";

/** What a call showed of the design `shop`: whole, part and taken and written back, by file. */
const shown = (tool: string | undefined, args: { readonly [key: string]: unknown }) => {
  const file = typeof args.file_path === "string" ? args.file_path : undefined;
  const use =
    typeof args.command === "string"
      ? { shell: args.command, read: [], edited: [], written: [] }
      : file !== undefined
        ? {
            read: tool === "Read" ? [{ path: file, whole: true }] : [],
            edited: [],
            written: tool === "Write" ? [file] : [],
          }
        : undefined;
  const one = designLooksIn(use, undefined, args).looks.get("shop");
  return one === undefined ||
    (one.whole.length + one.part.length === 0 && !one.wholeAny && !one.partAny)
    ? null
    : {
        whole: [...one.whole, ...(one.wholeAny ? ["*"] : [])].toSorted(),
        part: [...one.part, ...(one.partAny ? ["*"] : [])].toSorted(),
      };
};

/** What a call that did `use` with files showed of the design `shop`. */
const shown2 = (use: Parameters<typeof designLooksIn>[0]) => {
  const one = designLooksIn(use, undefined, undefined).looks.get("shop");
  return one === undefined ||
    (one.whole.length + one.part.length === 0 && !one.wholeAny && !one.partAny)
    ? null
    : {
        whole: [...one.whole, ...(one.wholeAny ? ["*"] : [])].toSorted(),
        part: [...one.part, ...(one.partAny ? ["*"] : [])].toSorted(),
      };
};

// witness: apps/server/src/zerops/design/designLooks.ts |           shown(name, /^p$/u.test(unquote(script))); →           shown(name, true);
it("DG-LOOKS: A call shows its agent a page whole by cat, a loop of cat, sed -n p, its picture's address or a read tool, its names read against the command's own cd; a range, head or a grep that prints lines show a part; sed -i, an edit and a script that reads the page and writes it back (by open or pathlib) change it where it stands, a part; grep -c, wc, a script that only writes, a redirect into it or a write tool show nothing; breaks: an agent that cd's into the design and cats Home is taken never to have seen it, and the change she asks it for never goes through, or one that read ten lines is taken to have seen her box", () => {
  const home = { whole: ["home.html"], part: ["home.html"] };
  assert.deepStrictEqual(shown("Bash", { command: `cd ${D} && cat home.html` }), home);
  assert.deepStrictEqual(shown("Bash", { command: `cd ${D}; sed -n p home.html` }), home);
  assert.deepStrictEqual(
    shown("Bash", {
      command: `cd /var/www/app-designs; cat guide.md; cd design/shop; for f in book.html home.html; do echo "== $f"; cat $f; done`,
    }),
    { whole: ["book.html", "home.html"], part: ["book.html", "home.html"] },
  );
  assert.deepStrictEqual(
    shown("Bash", { command: `cd ${D}; for f in parts/* *.html; do cat $f; done` }),
    {
      whole: ["*"],
      part: ["*"],
    },
  );
  assert.deepStrictEqual(
    shown(undefined, {
      url: "http://127.0.0.1:3773/api/mate/design/screen?design=shop&screen=home.html",
    }),
    home,
  );
  assert.deepStrictEqual(shown("Read", { file_path: `${D}/home.html` }), home);
  // A part.
  const part = { whole: [], part: ["home.html"] };
  assert.deepStrictEqual(
    shown("Bash", { command: `cd ${D} && sed -n 1,60p home.html | cut -c1-200` }),
    part,
  );
  assert.deepStrictEqual(shown("Bash", { command: `cd ${D} && sed -n 1,60p home.html` }), part);
  assert.deepStrictEqual(shown("Bash", { command: `head -40 ${D}/home.html` }), part);
  assert.deepStrictEqual(shown("Bash", { command: `cd ${D}; grep -n 'Words' home.html` }), part);
  // Changed where it stands: made on what it held.
  const edited = part;
  assert.deepStrictEqual(
    shown("Bash", { command: `cd ${D} && sed -i 's/a/b/' home.html` }),
    edited,
  );
  assert.deepStrictEqual(
    shown("Bash", {
      command: `cd ${D}\npython3 - <<'E'\np='home.html'; s=open(p).read()\nopen(p,'w').write(s)\nE`,
    }),
    edited,
  );
  assert.deepStrictEqual(
    shown("Bash", {
      command: `python3 - <<'E'\nimport pathlib\np=pathlib.Path('${D}/home.html')\nif p.exists(): p.write_text(p.read_text().replace('a','b'))\nE`,
    }),
    edited,
  );
  assert.deepStrictEqual(shown2({ read: [], edited: [`${D}/home.html`], written: [] }), edited);
  // Nothing.
  assert.strictEqual(
    shown("Bash", { command: `cd ${D}\ngrep -c '<section' home.html; wc -c home.html` }),
    null,
  );
  assert.strictEqual(
    shown("Bash", {
      command: `mkdir -p /tmp/g && cat > /tmp/g/gen.py <<'E'\nD='${D}/'\nopen(D+'home.html','w').write('x')\nE\ncd /tmp/g; python3 gen.py`,
    }),
    null,
  );
  assert.strictEqual(shown("Bash", { command: `cat > ${D}/home.html <<'E'\n<p>x</p>\nE` }), null);
  assert.strictEqual(shown("Write", { file_path: `${D}/home.html`, content: "x" }), null);
});

// witness: apps/server/src/zerops/design/designLooks.ts |         : at < stages.length - 1 →         : at < 0
it("DG-PIPEDPART: Only what reaches the agent uncut is a whole look: a page's lines piped on to head, tail, cut, sed, grep or awk, a loop of cat piped on, or an answer its driver says it cut show a part, and piped into wc, grep -c or a file nothing; breaks: an agent shown ten lines of a page by `cat | head` is taken to have seen her box further down, and its write takes the box away", () => {
  const home = { whole: [], part: ["home.html"] };
  const looked = (shell: string, cut = false) =>
    shown2({ shell, read: [], edited: [], written: [], ...(cut ? { cut: true as const } : {}) });
  assert.deepStrictEqual(looked(`cd ${D} && cat home.html | head -20`), home);
  assert.deepStrictEqual(
    looked(`cd ${D} && cat home.html | cut -c1-1300 | sed -n '1,95p;150,220p'`),
    home,
  );
  assert.deepStrictEqual(looked(`cd ${D}; sed -n p home.html | grep -n 'h1\\|h2'`), home);
  assert.deepStrictEqual(
    looked(`cd ${D}; for f in home.html book.html; do cat $f; done | head -40`),
    { whole: [], part: ["book.html", "home.html"] },
  );
  assert.deepStrictEqual(looked(`cd ${D} && cat home.html`, true), home);
  assert.strictEqual(looked(`cd ${D} && cat home.html | wc -l`), null);
  assert.strictEqual(looked(`cd ${D} && cat home.html | grep -c '<section'`), null);
  assert.strictEqual(looked(`cd ${D} && cat home.html | head -40 > /tmp/top.html`), null);
  // Uncut, still whole: a quoted bar is no pipe.
  assert.deepStrictEqual(looked(`cd ${D}; grep -c 'a|b' book.html; cat home.html`), {
    whole: ["home.html"],
    part: ["home.html"],
  });
});
