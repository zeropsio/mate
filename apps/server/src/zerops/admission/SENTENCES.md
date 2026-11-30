next: TA18

- TA1 — A turn on a login its person signed in here, or on an agent a project token authorizes, is admitted
- TA2 — A turn on a login that is not signed in, whose sign-in nobody recorded, or that another member signed in is refused and names that login: an agent's own login by its agent id, a login beyond the defaults by its own id
- TA3 — A login whose sign-in must be renewed or reconnected is refused as expired; any other login that is not signed in, as missing its sign-in
- TA4 — While HQ's map of signers is unheard, a turn on a login with no signer on record is undetermined, never refused, and names no login
- TA5 — A crew turn on a login its starter signed runs only while HQ says the starter may run turns here: lost access refuses, and HQ's silence is undetermined
- TA6 — HQ's standing is asked only for a crew turn on a login its starter signed: a stand-up, a person's own session and a crew turn on a project token run whatever HQ says
- TA7 — Where only the organization's key may run, a subscription sign-in or login is refused even for its own signer; an API key login and an instance with no agent run
- TA8 — A turn refused for more than one reason is refused for the first of: its starter's standing, the organization's key, its login
- TA10 — A turn whose instance resolves to no agent, or to an agent the auth feed does not list, passes unjudged
- TA11 — While HQ cannot say a starter's standing, the last standing heard for them decides for at most 15 minutes and nothing decides after; a later answer replaces an earlier one, and a verdict the server does not know never clears one heard
- TA12 — A message to a Mate with no conversation, or whose main conversation has no agent, gives it the first admitted owner login with its model, driver and new-conversation effort, and waits while the stand-up or its provider snapshot is pending or no owner login admits it; breaks: a new Mate never works another Mate's message, runs it on the wrong model or opens a second conversation beside its stand-up's
- TA15 — A taken conflict notice for a merged, closed or superseded change opens no run and appears once as settled after replay; only known conflict at the notice's Accepted version admits a run, and merging or sending at it waits; breaks: an obsolete conflict spends a turn and appears as open in chat, or one HQ is still merging settles as obsolete
- TA16 — A conflict notice queued behind a run is judged again before its run starts; one whose change merged, closed or was superseded is stopped and appears once as settled; breaks: a settled conflict spends a repair turn
- TA+1 — Another Mate's message runs only on a login its owner signed in here; on a project token, OpenCode, another member's login, one not signed in or one nobody can answer for yet it waits, for a sign-in to move or for a conversation's missing instance to appear; breaks: a peer spends a sign-in its owner never gave it
- TA+2 — HQ's conflict notice runs on a login its owner signed in here, on a project token and on OpenCode, and waits on any other; breaks: the Mate takes the Ask and waits for a personal sign-in its agent does not use
- TA+3 — HQ's notice of a failed Preview build or failed checks runs on a login its owner signed in here, ends no-agent on a project token, OpenCode, another member's login or one not signed in, and waits only while its owner is signing in or nobody can answer yet; breaks: a taken failure notice on OpenCode never runs and never ends
- TA+4 — A message to a conversation with no agent runs where one login may run it, waits while one may yet, and ends only where every login ends it; breaks: a failure is handed to a person while a sign-in that could repair it is in progress
- TA+5 — A check notice held at a usage limit ends usage-limit at once, a wake or not, on any login admission can speak for; every other message waits for the wake that resumes its run and fails with none; breaks: a failed check waits out a limit in silence
