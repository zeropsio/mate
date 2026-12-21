# Pipeline rules

Part of the [engineering rules](engineering-rules.md) (§5) for `zeropsio/mate`, `zeropsio/zcp`,
`zeropsio/mate-loader` and `zeropsio/mate-hq`. Read this file before changing CI, a Zerops build (`zerops.yml`) or its
settings, a gate, a landing or a release.

Several people build Mate, each with their own workflow, and a Mate develops Mate inside Mate. A
repository's CI on GitHub, its Zerops build, its landing and its release run the same for every
contributor: a person, an agent on a laptop, or a Mate in its container.

- **A check runs in one place.** CI holds every check. The gate before a landing repeats one only
  when it is cheap and its reds, counted, earn its time; a check new to CI joins no gate by
  default, since many landings share one machine. A red on `main` is fixed forward by whoever
  landed it.
- **No step assumes its runner.** No step needs a particular machine, path, secret store, tool,
  or branch name. A host's extra (a queue, a build pool, a RAM disk) is optional: without
  it the step runs the same.
- **CI may get faster, never thinner.** An optimisation of CI is proven by a comparison run before
  it lands: identical artifacts, and still red on a broken commit.
- **What a contributor provides is written down.** Every environment variable, checkout, tool,
  repository secret or variable a step needs is named in the repository's docs at that step, and
  a new requirement lands with its line.
- **A build change is proven on every builder.** A change to a build or its settings passes in CI,
  on a laptop and on the hosted Zerops builder (a `zcli push` of an affected setup to a service of
  your own) before it lands.
