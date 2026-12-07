# Mate and HQ — domain terms

- A **Mate** is a coding environment in a Zerops project: its code, coding agents and durable work.
- A **Zerops project** groups services on the platform. It is distinct from an application.
- A **Platform project** is a Zerops project of the organization that HQ names nowhere (no Mate,
  environment or birth of it); the menu lists it apart from the applications, never as a Mate.
- **HQ** is the shared authority for applications, repositories, changes and deployments, one
  service for every organization (mate-hq).
- **Zerops HQ** is Zerops's own sign-in service, shared by every Zerops app (hq.zerops.io); it is
  not HQ. A build that signs in through it shares its session and never holds the refresh token.
- An **application** groups related repositories and environments in HQ.
- An **environment** is a place an application's code runs. A Mate is for development, **stage**
  follows merged work, and **production** runs a release. A Mate's **Preview** runs the latest
  accepted version. Accept starts the **Preview build**.
- A **dev pool** is the Zerops Swarm service a part's development runs in, beside the part's stage.
  A **dev service** is the older shape, one always-on container all branches share; existing ones
  keep working.
- A **lease** is one container of a dev pool held for one branch of the part's repository, with that
  branch checked out; `main` is never leased.
- A **pooled part** is a part of an application whose development runs in a dev pool: its pool and
  its stage, paired by name. Its first build is zcp's (`zeropsio/zcp:docs/spec-mate.md` §2.8b).
- A **repository** is one codebase's durable history.
- A project's **code standing** is how its code stands in HQ: in use, asked, kept (nothing placed,
  with code or only setup held), or being deleted.
- A **recipe** describes how an application is built and run in its environments.
- A **release** names a fixed selection of application code and configuration for production.
  A **rollback** is a release selecting earlier work.
- A **login** is a coding agent's account access; its **signer** is the person who signed in with it.
  Its sign-in terminal belongs to the login on the Mate, independently of the Mate's conversations.
- A person is named by their **Zerops user id** (`ZeropsUserId`): what HQ sends, what a signer, an
  owner and a stand-up's requester are recorded as, and what every "is this the same person" question
  compares. A browser session's **session subject** (`SessionSubject`) is that id behind the
  `zerops-user:` prefix, or a non-Zerops session's own name; it is turned into a Zerops user id
  before it is compared with one, never compared as text.
- A Mate's **owner** is the person HQ records on it: its maker, then whoever signs its agent in, or
  the person a hand-over names; a registered Chief's is its registered person. Only HQ keeps it. The
  Mate and the web read it from HQ (`ownerUserId`), never from the Zerops `OWNER` override or a
  login's signer; the Mate only reports its sign-ins (`lastSignedInAt`).
- A person's **reach** in a Mate (`mateReach`) opens four **doors** from two answers of HQ's
  ticket: whether they operate its conversation, and their Zerops role on its project. **read** is
  the conversation and what Zerops shows Read only; **work** is what Zerops' Full access gives,
  the container's files, terminal, data and runs; **administer** deploys the Mate; **operate** is
  the conversation's and the Mate's own verbs, for whom HQ lets operate while they act.
- A **persona** is standing instructions for how a coding agent works and talks: a Mate's, in its
  chats outside a crew, or a crewmate's own, in that crewmate's conversation. It starts from a
  **persona template**, Zerops's own or one an organization keeps in HQ, or is written by hand.
- A **crew** is a standing group of a Mate's coding agents; a Mate may have several, and they work one
  at a time: a task given to one while another works waits as its **Up next**. A **crewmate** is one
  of the Mate's coding agents, with a **seat** in each crew it sits in.
- A **writer** builds in its own **copy** of the code; a **reader** reviews without writing;
  a **lead** plans and reviews the crew's work without writing.
- A **goal** is the crew's shared intent. A **job** is a crewmate's continuing purpose. A **piece**
  is a part of the crew's **plan** given to one crewmate. A run's **work** is what its landed
  pieces add up to, in one Draft.
- A **stint** is one session of a crewmate's conversation.

## Task and change vocabulary

| Term        | Meaning                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task        | Something asked of the app, on the Board before any code                                                                                                          |
| Change      | One numbered unit of code (#14), opened by its Mate's push                                                                                                        |
| Backlog     | A task nobody has started (in line, not taken, or held on its Needs). A Board lane and a task's head word only, never a ladder stop                               |
| In progress | Its Mate works on it: a task taken or handed out; a Draft being made or ready to accept                                                                           |
| In review   | Accepted: checking, checked, waiting for the merge, merging                                                                                                       |
| Merged      | In main, waiting for the release                                                                                                                                  |
| Live        | Production runs it                                                                                                                                                |
| Done        | Finished as asked with nothing to merge (✓). Only that                                                                                                            |
| Stopped     | A person ended it: stopped the task, or dropped its change (⊘). "Dropped" stays the outcome word of a change dropped unmerged                                     |
| Failed      | Its Mate could not finish it. Not an end: it stays in the lane where it failed, red "Failed" with its reason and "Let <Mate> try again", until retried or stopped |
| Needs you   | A move that waits on the reader (one word everywhere)                                                                                                             |
| Up next     | Taken into a Mate, waiting behind the turn under way                                                                                                              |

- A change's ladder is **In progress · In review · Merged · Live**. It ends at **Merged** when
  Mate does not release to production. Backlog tasks have an unlit ladder and a head word such
  as “2nd in line”. Done and Stopped task cards show the outcome, reason and time.
- The Board lanes are **Backlog · In progress · In review · Merged · Live · Done · Stopped**.
  The Board, Mate bar popovers and Needs you use a phase heading and a phase mark on each row.
  Failed and reader attention use their own ink. A numbered change keeps its number through
  Merged. Live changes are grouped under their release version.
- Accept and Merge belong to the change's author, and anyone with permission may still merge.
  The author sees **Ready to accept** or **Ready to merge** when that move is theirs. Other
  readers see **Waits on <author>**.

The shared runtime terms — project, thread, turn and provider — live in the
[internal glossary](../glossary.md). User-facing words live in the [design guide](design-system.md).
