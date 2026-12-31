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

/** What a call changed where it stands of the design `shop`, its shell command run in it. */
const changedBy = (command: string) =>
  designLooksIn(
    { shell: command, cwd: D, read: [], edited: [], written: [] },
    undefined,
    undefined,
  ).looks.get("shop")?.changed ?? [];

const py = (body: string) => `python3 - <<'E'\n${body}\nE`;
const HOME = ["home.html"];

// witness: apps/server/src/zerops/design/designLooks.ts |         changed: [...one.changed].filter((file) => !one.wholly.has(file)), →         changed: [...one.changed],
it("DG-WHOLERULES: A call changes a page in place where it writes the page with what it read of it, in the forms agents write (a name carrying the read through others, `with open … as f`, an encoding, readlines, pathlib, a loop over pages, `python3 -c`, perl -0pi, Node's fs), and nowhere that anything of it also writes the page whole: `cat >` with `sed -i`, a script's own text, a name given anew, a script that writes its own body between `<body` and `</body>`, `cp` onto it, `sed > tmp && mv`; breaks: a whole write in the same call as a change in place is judged on the page as it stood and a person's words it never read go, or an agent's everyday edit waits for its call's end and its deletion of her thing is dropped", () => {
  const write = `cat > home.html <<'W'\n<p>x</p>\nW`;
  const table: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    // In place.
    [py(`p='home.html'\ns=open(p).read()\ns=s.replace('a','b')\nopen(p,'w').write(s)`), HOME],
    [
      py(
        `import re\np='home.html'\ns=open(p).read()\nnew=re.sub('a','b',s)\nopen(p,'w').write(new)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\ns=open(p).read()\na=s.replace('a','b')\nb=a.replace('c','d')\nopen(p,'w').write(b)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\nwith open(p) as f:\n    s=f.read()\ns=s.replace('a','b')\nwith open(p,'w') as f:\n    f.write(s)`,
      ),
      HOME,
    ],
    [
      py(
        `with open('home.html','r',encoding='utf-8') as f:\n    s = f.read()\ns = s.replace('a','b')\nwith open('home.html','w',encoding='utf-8') as f:\n    f.write(s)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\ns=open(p,encoding='utf-8').read()\ns=s.replace('a','b')\nopen(p,'w',encoding='utf-8').write(s)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\nL=open(p).readlines()\nL=[l for l in L if 'Text' not in l]\nopen(p,'w').writelines(L)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\nL=open(p).read().split('\\n')\ndel L[3]\nopen(p,'w').write('\\n'.join(L))`,
      ),
      HOME,
    ],
    [
      py(
        `from pathlib import Path\np=Path('home.html')\ns=p.read_text()\ns=s.replace('a','b')\np.write_text(s)`,
      ),
      HOME,
    ],
    [
      py(
        `from pathlib import Path\np=Path('home.html')\np.write_text(p.read_text().replace('a','b'))`,
      ),
      HOME,
    ],
    [
      py(
        `from pathlib import Path\np=Path('home.html')\ns=p.read_text()\nt=s.replace('a','b')\np.write_text(t)`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\ns=open(p).read()\nassert s.count('a')==1\ns=s.replace('a','b',1)\nopen(p,'w').write(s)\nprint('ok')`,
      ),
      HOME,
    ],
    [
      py(
        `for p in ['home.html','plants.html']:\n    s=open(p).read()\n    s=s.replace('a','b')\n    open(p,'w').write(s)`,
      ),
      ["home.html", "plants.html"],
    ],
    [`python3 -c "p='home.html'; s=open(p).read(); open(p,'w').write(s.replace('a','b'))"`, HOME],
    [`sed -i 's/a/b/' home.html`, HOME],
    [`perl -0pi -e 's/a/b/' home.html`, HOME],
    [
      `node -e "const fs=require('fs');let s=fs.readFileSync('home.html','utf8');s=s.replace('a','b');fs.writeFileSync('home.html',s)"`,
      HOME,
    ],
    [`sed -i 's/a/b/' home.html | tee home.log`, HOME],
    [
      py(
        `p='home.html'\ns=open(p).read()\nopen(p,'w').write(s.replace('</body>','<p>x</p></body>'))`,
      ),
      HOME,
    ],
    [
      py(
        `p='home.html'\ns=open(p).read()\ni=s.index('</main>')\nopen(p,'w').write(s[:i]+'<p>x</p>'+s[i:])`,
      ),
      HOME,
    ],
    [`sed -i 's/a/b/' home.html 2>/dev/null`, HOME],
    // Whole.
    [py(`p='home.html'\nprint(len(open(p).read()))\nopen(p,'w').write('<p>x</p>')`), []],
    [
      py(
        `p='home.html'\nwith open(p) as f:\n    print(len(f.read()))\nwith open(p,'w') as f:\n    f.write('<p>x</p>')`,
      ),
      [],
    ],
    [py(`p='home.html'\ns=open(p).read()\ns='<p>x</p>'\nopen(p,'w').write(s)`), []],
    [
      py(`p='home.html'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))`) + `\n${write}`,
      [],
    ],
    [`${write}\nsed -i 's/x/y/' home.html`, []],
    [`sed -i 's/a/b/' home.html; ${write}`, []],
    [`sed -i 's/a/b/' home.html && cp home.bak home.html`, []],
    [
      py(
        `p='home.html'\ns=open(p).read()\nhead=s.split('<body>')[0]\nbody='<body><p>x</p></body>'\nopen(p,'w').write(head+body)`,
      ),
      [],
    ],
    [
      py(
        `import re\np='home.html'\ns=open(p).read()\nnew='<body><p>x</p></body>'\nopen(p,'w').write(re.sub(r'<body.*</body>', new, s, flags=re.S))`,
      ),
      [],
    ],
    [`sed 's/a/b/' home.html > /tmp/h && mv /tmp/h home.html`, []],
    [py(`s=open('/tmp/other.html').read()\nopen('home.html','w').write(s)`), []],
    [write, []],
  ];
  assert.deepStrictEqual(
    table.map(([command]) => [...changedBy(command)].toSorted()),
    table.map(([, changed]) => changed),
  );
});

/** What the last of a turn's calls changed in place, each earlier one's script words kept as a turn keeps them. */
const later = (...calls: ReadonlyArray<string | { readonly edited: ReadonlyArray<string> }>) => {
  const kept = new Map<string, string>();
  let changed: ReadonlyArray<string> = [];
  for (const call of calls) {
    const use =
      typeof call === "string"
        ? { shell: call, cwd: D, read: [], edited: [], written: [] }
        : { cwd: D, read: [], edited: call.edited, written: [] };
    const out = designLooksIn(use, undefined, undefined, kept);
    for (const [name, words] of out.scripts)
      if (words === null) kept.delete(name);
      else kept.set(name, words);
    changed = out.looks.get("shop")?.changed ?? [];
  }
  return changed;
};
const script = `cat > /tmp/e.py <<'P'\np='home.html'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nP`;

// witness: apps/server/src/zerops/design/designLooks.ts |             : known(file) === undefined →             : true
it("DG-SCRIPTFILE: A script file written by heredoc is read by its words when it runs, in the same call or a later one of its turn (`earlier`): its writes in place or whole as a heredoc's, the run's arguments given (`sys.argv`), a helper it runs (`exec(open(…).read())`) put in; a script whose words were never written in the turn says nothing, so its write is whole; breaks: the scripts agents write into /tmp and run read as no change, and an edit of a line a person typed is refused though the agent read the page as it stood", () => {
  const table: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    // A script file written by heredoc and run in the same call, its words followed as a heredoc's.
    [
      `cat > /tmp/e.py <<'P'\np='home.html'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nP\npython3 -I /tmp/e.py`,
      HOME,
    ],
    [
      `d=$(mktemp -d)\ncat > $d/c.py <<'P'\np='${D}/home.html'\ns=open(p).read()\nopen(p,'w').write(s)\nP\npython3 -I $d/c.py; rm -r $d`,
      HOME,
    ],
    [
      `cat > /tmp/e.py <<'P'\nimport sys\np=sys.argv[1]\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))\nP\npython3 /tmp/e.py plans.html`,
      ["plans.html"],
    ],
    [
      `cat > /tmp/put.py <<'P'\np='home.html'\ns=open(p).read()\nP\ncat > /tmp/e.py <<'P'\nexec(open('/tmp/put.py').read())\nopen(p,'w').write(s.replace('a','b'))\nP\npython3 /tmp/e.py`,
      HOME,
    ],
    [
      `cat > /tmp/e.py <<'P'\np='home.html'\nprint(len(open(p).read()))\nopen(p,'w').write('<p>x</p>')\nP\npython3 /tmp/e.py`,
      [],
    ],
    [`python3 /tmp/never-written.py`, []],
  ];
  assert.deepStrictEqual(
    [
      ...table.map(([command]) => [...changedBy(command)].toSorted()),
      later(script, "python3 -I /tmp/e.py"),
      later("echo nothing", "python3 -I /tmp/e.py"),
    ],
    [...table.map(([, changed]) => changed), HOME, []],
  );
});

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

// witness: apps/server/src/zerops/design/designLooks.ts |     if (SCRIPT_FILE.test(unquote(word))) scripts.set(scriptKey(cwd, word), null); →     if (false) scripts.set(scriptKey(cwd, word), null);
it("DG-SCRIPTFORGOTTEN: A script file written any other way after its heredoc (`sed -i` on it, `cp` onto it, an edit tool, in the same call or between two of the turn's) is one whose words are not known: its run says nothing, so its write is whole; one changed only after its run is read by its words; breaks: an agent turns its in-place script into one that writes the page whole and runs it, and the write is taken as a change on the page as it stood, a person's words it never read gone", () => {
  assert.deepStrictEqual(
    [
      changedBy(`${script}\nsed -i 's/b/c/' /tmp/e.py\npython3 -I /tmp/e.py`),
      changedBy(`${script}\ncp /tmp/other.py /tmp/e.py\npython3 -I /tmp/e.py`),
      changedBy(`${script}\npython3 -I /tmp/e.py\nsed -i 's/b/c/' /tmp/e.py`),
      later(script, { edited: ["/tmp/e.py"] }, "python3 -I /tmp/e.py"),
      later(script, "sed -i 's/b/c/' /tmp/e.py", "python3 -I /tmp/e.py"),
    ],
    [[], [], HOME, [], []],
  );
});

// witness: apps/server/src/zerops/design/designLooks.ts |     const [verb, ...args] = commandOf(words); →     const [verb, ...args] = words;
it("DG-PREFIXED: A command run under flock, env, timeout, nice, nohup, time or stdbuf, or after the shell's own NAME=value, reads and writes as it would alone, their options and values passed by: a script under flock that reads the page and writes it back changes it where it stands, a sed -i under timeout too, a cat under nice shows it whole; breaks: an agent's flock'd edit of a line a person typed is refused though it was made on the page as it stood", () => {
  const script = py(
    `p = "${D}/home.html"\ns = open(p, encoding="utf-8").read()\nopen(p, "w").write(s.replace("Hi", "Hello"))`,
  );
  assert.deepStrictEqual(
    [
      changedBy(`flock /tmp/pages.lock ${script}`),
      changedBy(`flock -w 5 /tmp/l ${script}`),
      changedBy(`env PYTHONIOENCODING=utf-8 ${script}`),
      changedBy(`LANG=C.UTF-8 nohup ${script}`),
      changedBy(`timeout -k 2 30 sed -i 's/Hi/Hello/' ${D}/home.html`),
      changedBy(`nice -n 10 stdbuf -oL time sed -i 's/Hi/Hello/' ${D}/home.html`),
    ],
    [HOME, HOME, HOME, HOME, HOME, HOME],
  );
  assert.deepStrictEqual(shown("Bash", { command: `cd ${D} && nice cat home.html` }), {
    whole: HOME,
    part: HOME,
  });
});
