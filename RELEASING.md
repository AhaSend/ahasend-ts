# Releasing `@ahasend/sdk`

This is the runbook for cutting a release. Everything here is derived from
`.github/workflows/release.yml` and `scripts/run-live-acceptance.mjs` — if those
change, change this file with them.

A release is triggered **only** by pushing a `v*` tag. There is no manual
dispatch and no "publish from my laptop" path: `prepublishOnly` runs the full
gate chain, and the workflow publishes bytes it packed and verified itself.

Releases are serialised by a `release` concurrency group with
`cancel-in-progress: false` — a second tag pushed while one is running will
queue, not cancel.

---

## One-time setup

You need three GitHub Actions **secrets**, three **environments**, and two npm
**trusted-publisher entries**. Without them the workflow fails partway through,
after it has already published to the `next` dist-tag or mutated the release
account.

### Environments

| Environment    | Used by                                                      | Why it exists                                                      |
| -------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| `live-release` | `live-gates`                                                 | Holds real account credentials and mutates the account. See below. |
| `npm-next`     | `next-publish`                                               | First publication, to the `next` tag only.                         |
| `npm-latest`   | `latest-promotion`, `github-release`, `release-compensation` | Moves `latest` and cuts the GitHub release. Gate this one hardest. |

Put a required-reviewer protection rule on `npm-latest` at minimum. `live-gates`
mutates a real account, so `live-release` deserves one too.

**What live-gates actually does.** The live report needs a passed result for all
154 operations, and live acceptance exercises every one of them against a real
account. It does **not** deliver mail: every send sets `sandbox: true`, and
`requireSandboxMessageRequest` in `scripts/live-acceptance.mjs` refuses to run a
request without it. No campaign is ever sent or test-sent: the campaign send and
test are checked only through their refusals (see below). Routes and webhooks
are created `enabled: false`. What it _does_ do to the real account: creates and
deletes domains, routes, webhooks, SMTP credentials, API keys, contacts, contact
fields, lists, sign-up forms, segments, automations with their test runs, saved
event names, templates, campaign templates, campaigns, suppressions and
sub-accounts; sends custom events of a disposable contact; adds one consent
record, which stays on the account; updates the account settings (only the
`about` text, which is restored afterwards — the
`createAccountScenarioRegistry` call in `scripts/run-live-acceptance.mjs`);
wipes all suppressions for `suppressionDomain` (`methods.wipe({ domain })`); and
adds then removes a real account member. Treat it as destructive to the account,
not as a mail event.

The domain scenarios list the account's domains with the `sending_type:
"transactional"` filter and require every one returned to be transactional.
They create `lifecycleDomain` without a `sending_type` and require it to come
back `transactional` and not paused, with null `paused_at` and `pause_reason`,
then update it to `marketing` and require that back. The sub-account scenarios, after resuming the
disposable child, unpause `neverRegisteredDomain` on it: the child owns no
domain, so the API must answer 404 with its own `domain not found` message.
That message, not the bare status, shows the server has the route; an API
without it answers 404 too, with a different body. No domain of the child is
paused or unpaused, so the run changes nothing there.

The run therefore needs a server that has the domain sending type and pause fields,
the unpause route, the template send route, the template write routes, the
template default sender, the message `template_id`, the campaign routes, the
segment routes, the email statistics route, the contact field, event and
automation routes, and the form, form sign-up, consent record and list opt-in
routes, with the languages and the unsubscribe page of a form: deploy the API
before tagging a release that includes them, or live-gates fails on
`getDomains`, `createDomain`, `unpauseSubAccountDomain`, `listTemplates`,
`getTemplate`, `createTemplateMessage`, `createTemplate`, `getMessages`,
`getMessage`, `createCampaignTemplate`, `createSegment`, `getEmailStatistics`,
`createContactField`, `sendEvent`, `createAutomation` and `createForm`.
The account also needs automations switched on: without them the event and
automation routes answer 404 even when the API is deployed and the key holds
every scope, and live-gates fails on `sendEvent` and `createAutomation`.

The statistics scenarios call each statistics method with the authorized sender
domain, with the unauthorized one, and with both, and require the last two to
answer 400. The email statistics scenario then reads a domain breakdown with
one domain per page and walks `statistics.emailsPages()` over at most two
pages; it changes nothing on the account.

The template scenarios create their own templates, so the account needs none.
The read and send scenarios first create and publish a disposable `html`
template with a unique name, a plain ASCII subject, a body that uses one
variable (`{{ first_name }}`) and has no unsubscribe or view-in-browser link,
and a default sender and reply-to on `verifiedDomain`. They walk the template
listing through the iterator until it reaches that template, read it and check
the fields the spec gives, including the default sender (`from`) and
`reply_to` it was created with, and that it marks at least one variable
`required`. They then send it twice with `messages.sendTemplate()` and
`sandbox: true` to `disposableMailbox`: once from `verifiedDomain`, and once
without `from`, so the API sends from the template's default sender. Each
required variable gets the placeholder value `AhaSend SDK live acceptance` in
the recipient's `substitutions`. Cleanup deletes the template, and finds it by
name among the newest templates when the create response was lost.

The template write scenarios never touch that template. They create a second
disposable `html` template with a unique name and publish it as version 1,
update its subject into the draft and read the draft, publish it as version 2,
list both versions (each must name the API key as its publisher) and read
version 1, restore version 1 into the draft, discard that draft, and delete the
template. Cleanup deletes it again, and finds it by name among the newest
templates when the create response was lost.

The campaign scenarios create one empty list, which never gains a contact, and
one disposable `html` campaign template whose design has an unsubscribe link.
They find the template through the iterator, read it, and rename it, which must
keep its content. They make a campaign from it, with a sender
`sdk-live-campaign@` on `verifiedDomain`, a subject, a preview text and the
empty list, which must come back as a ready draft; list it through the iterator
with the `draft` filter, read it, change its subject, and duplicate it. The
test, the send and the unschedule are checked by their refusals: a test the API
accepted would deliver real mail, and a send it accepted would move the campaign
into list validation and, within minutes, possibly into a review hold that can
be neither unscheduled nor deleted. The test and the send go to a third campaign
that has only a name, so no sender, no list and no design; the send names a
`send_at` a week ahead. The API must refuse both with `400` and exactly those
issues, and the campaign must stay a draft. The unschedule goes to the ready
draft, which the API must refuse with a `409` status conflict. They read the
draft's stats, which count nothing, and its `Delivered` recipients, which are
none, then delete the campaign and the template. Cleanup deletes every campaign
the run made, unscheduling first any that left draft: the known ones first, then
any whose create or duplicate response was lost, found by its unique name. A
campaign that cannot be deleted, such as one held for review, or a failed search
does not stop the rest; cleanup still tries every campaign and then fails, so
the run reports what it left behind. It then deletes the list and the template,
finding the template by name when its create response was lost.

The message scenarios check that every message they read carries
`template_id`, and that the inline message they sent reads back with
`template_id: null`.

The contact scenarios create two unique plus-addressed contacts under
`suppressionDomain`, update the first through both the single and batch APIs,
hard-delete it, and verify both contacts are absent during cleanup. They do not
add either contact to a list.

The list scenarios create two uniquely named lists and two plus-addressed
contacts under `suppressionDomain`. The second list, and the first contact's
membership of it, exist so the list listing, the member listing and the
contact's lists each span two pages at `limit: 1`, which makes every list
iterator follow a cursor. They add the first contact with a single
upsert and unsubscribe it, then batch-add it again beside the second contact and
an address no contact holds, which must report `already_member` (with the
unsubscribe kept), `added`, and `not_found`. They read the members with
`include_contacts: true`, read the first contact's lists, remove the second
contact from the list twice (the repeat must answer 404), and delete the first
list. Cleanup deletes both contacts and finds both lists by name, so a list
whose create response was lost is still removed. A `complained` membership cannot be produced
on demand, so its 409 is not exercised live.

The segment scenarios create one plus-addressed contact under
`suppressionDomain` and one uniquely named segment whose only rule is that
contact's address, so the segment can match no other contact and no campaign
uses it. They preview the same definition, read the segment and list it,
through the iterator too, read its members and the contact's segments, rename
it, and delete it and the contact. They do not wait for the segment to be
ready, so a member page may still be empty; they check its shape, not its
contents. A segment can answer an update or a delete with 409 while a member
build holds it, so those two scenarios try again a few times, ten seconds apart.
Cleanup deletes the contact and finds the segment by either name, so a segment
whose create response was lost is still removed.

The form scenarios create one uniquely named `single` opt-in list and one
uniquely named sign-up form that signs people up to it, with
`sdk-live-form@verifiedDomain` as its sender and a privacy link on
`verifiedDomain`. They rename the form, add German to its default language
English, turn on its unsubscribe page, and publish it. A publish of a new form
waits for a content check, so they read the form every five seconds, for at
most three minutes, until the publish ends; the form must then be live, or the
run fails with the status of the publish. They turn the form off and on again,
list it, through the iterator too, read its sign-ups the same way, and delete
it. Nobody signs up, so there must be no sign-up, and no list uses the form for
double opt-in, so it sends no mail. For the consent records, they create one
plus-addressed contact under `suppressionDomain` and add it to the `single` list
as `confirmed` with `consent`, which sends no confirmation email and makes one
consent record; they list the contact's records, through the iterator too, and
read the record. Cleanup deletes the contact, the form, which it finds by either
name when its create response was lost, and then the list. The consent record
stays on the account: the API keeps it after the contact and the list are
deleted, and only the consent records page of the dashboard deletes it.

The contact field scenarios create one field with a unique `sdk_live_` key and
the `string` type, read it, list it, change its label, which must keep its key
and type, and delete it. Cleanup deletes the field by its key, so a field whose
create response was lost is still removed.

The event scenarios send one custom event that names a plus-addressed contact
under `suppressionDomain` by its address, which makes the contact, then a batch
of two events of that contact, one by its ID and one by its address; the API
must store both. A new event can take a few seconds to show in the event
list, so they read the contact's events until all three are there, a few
times, five seconds apart, and then list them through the iterator too. They
list the event names, save a run-unique name with one field type, read it and
delete it. Every run sends its events under the one name `sdk-live.event`, and
the run keeps that name on the account by design: a name with events cannot be
deleted, it leaves the account by itself 180 days after its last event, and
deleting the contact does not clear it. A run-unique name for the sends would
leave a new name behind on every run, and an account holds at most 500 event
names. Cleanup deletes the contact, whose events the API then removes in the
background, and the saved name.

The automation scenarios create one plus-addressed contact under
`suppressionDomain` and one uniquely named transactional automation. Its
trigger and wait events have run-unique names that no one sends, so no real run
starts. Its definition waits a day, waits up to a day for an event, waits again
and exits; it has no email step, so a publish answers at once and nothing is
delivered. They read the automation and list it, through the iterator too,
update it with `ifRevision: 1`, list its versions, preview and simulate the
definition, publish it with `ifRevision: 2`, pause and resume it, and start a
sandbox test run of the published version for the contact. They list the runs
of the automation and of the contact, move the test run through its steps with
`runs.skipWait()` and `runs.sendEvent()`, cancel it, cancel all runs of the
automation, read its statistics, stop it and delete it. A test run moves on by
itself, shortly after its wait ends or is skipped, so the run reads each test
run until it reaches its next step, a few times, five seconds apart. An
automation can answer a write with 409 while it is being changed, so the
update, the publish, the pause, the resume, the stop, the cancel of all runs
and the delete try again a few times, ten seconds apart; the create, the test
and the run controls are sent once. Cleanup cancels the automation's runs and
deletes it, finding it by either name when its create response was lost, and
deletes the contact.

One caveat the repo cannot verify: adding an account member is a platform
action, so AhaSend itself may email an invitation to `disposableMailbox`. "Sends
no real mail" covers the messages and campaign APIs, which this repo controls — not that.

### Secrets

| Secret                     | Consumed by  | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AHASEND_API_KEY`          | `live-gates` | Needs **every** scope — live acceptance exercises every operation that has a scenario, and a missing scope fails mid-run as a 403. The ones habitually left off a broad key: `contacts:read`, `contacts:write`, `contacts:delete`, `lists:read`, `lists:write`, `lists:delete`, `templates:read`, `templates:write`, `templates:delete`, `campaigns:read`, `campaigns:write`, `campaigns:delete`, `campaigns:send`, `segments:read`, `segments:write`, `segments:delete`, `contact-fields:read`, `contact-fields:write`, `contact-fields:delete`, `forms:read`, `forms:write`, `forms:delete`, `events:send`, `events:read`, `events:write`, `events:delete`, `automations:read`, `automations:write`, `automations:delete`, `suppressions:wipe` (deliberately separate from `suppressions:delete`), the `sub-accounts:*` family (read/write/delete/suspend/usage), and `sub-account-api-keys:*` (read/write/delete). |
| `AHASEND_ACCOUNT_ID`       | `live-gates` | The account the live scenarios run against.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `AHASEND_LIVE_CONFIG_JSON` | `live-gates` | Schema below. Validated with **exact** key matching.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### npm trusted publishing

No npm token is stored anywhere. Every npm registry write authenticates through
**npm trusted publishing**: the job asks GitHub for a short-lived identity token
(`id-token: write`), and npm exchanges it for a short-lived npm credential.
`@ahasend/sdk` needs two trusted-publisher entries on npmjs.com (package
**Settings** → **Trusted publishing**), both for this repository and `release.yml`:

| Environment  | Setting                | Authorizes                                                                                  |
| ------------ | ---------------------- | ------------------------------------------------------------------------------------------- |
| `npm-next`   | publish                | `npm publish --provenance` in `next-publish`                                                |
| `npm-latest` | **Allow npm dist-tag** | `npm dist-tag add`/`rm` in `latest-promotion`, `github-release`, and `release-compensation` |

Dist-tag access needs npm 11.21.0 or later; the workflow pins 11.21.1. `npm view`
reads of the public package need no credential.

npm does not check an entry when it is saved, `npm whoami` does not test trusted
publishing, and a failed exchange falls back silently to no usable credential. A
missing or mistyped entry therefore shows up only as an authentication error from
the publish or dist-tag step itself. Entry fields are case-sensitive and must
match exactly.

Set the package's **Publishing access** to **Require two-factor authentication
and disallow tokens**, so no npm token can publish or move a tag. Trusted
publishing keeps working under that setting, and a maintainer can still move a
tag by hand from a 2FA-authenticated `npm login`.

### `AHASEND_LIVE_CONFIG_JSON`

Exactly these eight keys — no more, no fewer
(`configKeys` in `scripts/run-live-acceptance.mjs`):

```json
{
  "verifiedDomain": "mail.example.com",
  "replacementVerifiedDomain": "mail2.example.com",
  "neverRegisteredDomain": "never-registered.example.com",
  "dnslessDomain": "no-dns.example.com",
  "lifecycleDomain": "lifecycle.example.com",
  "suppressionDomain": "suppression.example.com",
  "disposableMailbox": "sdk-live@example.com",
  "webhookUrl": "https://webhook.example.com/ahasend"
}
```

Validation rules the script enforces:

- The **six domains** must be six _distinct_, non-empty domain names. No `@`,
  no commas. They are lowercased before use.
- `disposableMailbox` must contain `@`. It is **added as a `Developer`-role
  member of the release account** (the `createAccountScenarioRegistry` call in
  `scripts/run-live-acceptance.mjs`) and
  removed in cleanup — so it must be an address you are willing to grant account
  access to, not a shared alias.
- `webhookUrl` must be **HTTPS**.
- Any other key is refused.

Account preconditions:

- `verifiedDomain` and `replacementVerifiedDomain` are real, DNS-verified
  sending domains on the account. `verifiedDomain` must not be paused: the
  template scenarios give their send template a default sender on it, and the
  campaign scenarios give their campaign a sender on it.
- `dnslessDomain` must **not** exist on the account. The run creates it
  (`createMessageScenarioRegistry` in `scripts/live-acceptance.mjs`), asserts it
  is DNS-invalid, checks that a
  send to it is rejected, and deletes it in cleanup. A copy left behind by a
  failed run must be removed before re-tagging.
- `neverRegisteredDomain` must not exist on the account at all, and must never
  have been added to it: the statistics scenarios use it as the unauthorized
  sender domain, and the email statistics endpoint also reads deleted domains,
  so a deleted copy makes that probe succeed. The run also names it as the
  domain to unpause on the disposable sub-account, which owns no domains.
- `lifecycleDomain` must **not** exist on the account either — the run creates
  it (the `createDomainScenarioRegistry` call in
  `scripts/run-live-acceptance.mjs`), drives it through the full
  create/update/delete lifecycle, and uses it (as a bare domain, which the API
  stores as given and reads back unchanged) as the `website` of the
  disposable sub-account the sub-account scenarios create and delete
  (the `createSubAccountScenarioRegistry` call in
  `scripts/run-live-acceptance.mjs`).
  Like `dnslessDomain`, a copy left behind by a cancelled run must be removed
  before re-tagging.
- `suppressionDomain` must **exist as a domain on the account** — the API
  refuses to create a suppression scoped to a domain it does not know
  (`invalid domain`, HTTP 400). DNS verification is not required: register the
  name on the account and leave it unverified. The run then has **every
  suppression deleted** for it (`deleteAllSuppressions` scoped to that
  domain), so keep it a dedicated throwaway — never a real sending domain
  whose suppression list matters.
- `disposableMailbox` must **not already be a member** of the release account.
  The run adds it and removes it again, but a partial run (or a local
  `release:live` during development) can leave the membership behind, and the
  member list exposes no email, so the suite cannot find a leftover on its
  own — the next `addAccountMember` then fails on the duplicate. Remove the
  member in the dashboard before re-running.
- `webhookUrl` must accept POSTs and return 2xx.

---

## Dependency audit policy

`npm run verify:audit` (`scripts/verify-audit.mjs`) runs `npm audit` twice,
without and with development dependencies, and applies
`security/audit-policy.json`:

- A production advisory always fails.
- A development advisory passes only with a matching entry in
  `security/audit-exceptions.json`. Each entry has a `reason`, a `reviewedOn`
  date, and an `expiresOn` date at most `maxExceptionDays` (90) days later. An
  entry fails once it expires, and it also fails when npm no longer reports
  the finding.
- Only the severities in `exceptionSeverities` (info, low, moderate) can have
  an exception. High and critical advisories always fail.
- An advisory on a direct development dependency can have an exception only
  when it is provably unpatched:
  - Every package on its chain with an advisory filed against it must be
    affected in all published versions, so npm reports its range as `*`.
  - npm offers no remedy, or only a rollback of the direct dependency to a
    release older than the installed one. The installed version comes from
    `package-lock.json`. Any upgrade that npm offers, breaking or not, is a
    fix: take the upgrade.

An entry always matches the package name, severity, and via entries that npm
reports. For a transitive finding, or a direct finding that npm can fix, it
also matches the exact vulnerable `range`. For a provably unpatched direct
finding, the entry has no `range`: npm computes that range from the published
versions, so it changes with each upstream release while the advisory stays
the same.

The rule trusts what npm reports, which has two limits:

- npm reports one range per package, for all of its advisories together. The
  `*` range proves an advisory unpatched only when it is the only via entry of
  its package. If a package on the chain has a second advisory, or an
  advisory next to a dependency, the direct finding fails, even when the
  second advisory has no fix either.
- npm also reports `fixAvailable: false` for a dependency that does not come
  from the registry, and it can copy the value from a parent finding. The rule
  accepts that value as it is. All current dependencies come from the
  registry.

The register has one entry per finding on the chain. A single advisory on a
deep dependency can therefore need several entries. Remove the entries when
upstream ships a fix.

---

## Cutting a release

### 1. Before you tag

Install dependencies and run the core Node/package gate locally:

```bash
npm ci
npm run ci
```

That chain is `typecheck → lint → docs:check → test → verify:audit →
test:package:preflight`. It does not include the separately maintained workerd,
Deno, or Bun gates; run those with the commands under
[Local verification without a release](#local-verification-without-a-release).
If any required gate is not green locally, do not tag.

Then confirm:

- [ ] `package.json` `version`, `src/version.ts`, and the `CHANGELOG.md` heading
      all agree.
- [ ] `CHANGELOG.md` describes what actually ships.
- [ ] Both npm trusted-publisher entries exist for `@ahasend/sdk` (see
      [npm trusted publishing](#npm-trusted-publishing)).
- [ ] The core Node/package gate and the separate workerd, Deno, and Bun gates
      are green.
- [ ] The `AHASEND_LIVE_CONFIG_JSON` account preconditions still hold — domains
      get deleted and recreated by previous live runs.

### 2. Tag

```bash
git tag v0.9.0
git push origin v0.9.0
```

### 3. What runs, in order

| Job                    | Gate                                                                            |
| ---------------------- | ------------------------------------------------------------------------------- |
| `source-gate`          | 13 source gates incl. `verify:audit` and the repository secret scan.            |
| `candidate`            | Builds and packs the candidate tarball; everything downstream uses those bytes. |
| `artifact-gates`       | Node 22, 24, 26 against the packed tarball. **All three block**, including 26.  |
| `runtime-workerd`      | Both maintained workerd compatibility dates against extracted candidate `dist`. |
| `runtime-deno`         | Deno 2.x smoke after installing the retained candidate tarball.                 |
| `runtime-bun`          | Bun smoke after installing the retained candidate tarball.                      |
| `live-gates`           | Real API acceptance in `live-release`. Mutates the account; sends no real mail. |
| `next-publish`         | `npm publish --tag next --provenance` of the retained bytes.                    |
| `registry-smoke`       | Installs from the registry and verifies provenance.                             |
| `latest-promotion`     | Only if `live-gates` **and** `registry-smoke` succeeded.                        |
| `github-release`       | Cuts the GitHub release.                                                        |
| `release-compensation` | Runs on failure after promotion to unwind `latest`.                             |

Node 22, 24, and 26 are maintained, blocking gates in both `ci.yml` and the
retained-candidate release matrix.

The workerd, Deno, and Bun jobs all download and verify the same retained
candidate and block `live-gates`. Their passed results are included in the
candidate-bound gate report that is validated before both publication and
promotion.

### 4. If it fails

- **Before `next-publish`** — nothing was published. Fix and re-tag (delete the
  tag first: `git tag -d v0.9.0 && git push origin :refs/tags/v0.9.0`).
- **After `next-publish`** — the version exists on npm under `next`. npm does
  not allow republishing a version, so the next attempt needs a new version
  number. Do not try to reuse it.
- **After `latest-promotion`** — `release-compensation` attempts to restore the
  previous `latest`. Verify it actually did: `npm dist-tag ls @ahasend/sdk`.
  Note that restoring `latest` on a _first_ release has nothing to restore to.
- **`live-gates` failure evidence** is uploaded as an artifact with
  `if-no-files-found: error` and retained for 30 days. Read it before re-running
  — the live scenarios mutate the account, so a partial run can leave domains in
  a state the next run's preconditions reject.

---

## Local verification without a release

These three core Node/package and release-policy commands take no arguments and
run to completion locally:

```bash
npm run ci                      # typecheck, lint, docs, tests, audit, packed-package preflight
npm run release:verify          # release-machinery tests
npm run test:package:preflight  # build, pack, then verify the tarball as a consumer would
```

`npm run ci` is the core gate to run before opening a pull request. The other
commands cover release-policy and focused packed-package checks.

Run the maintained workerd conformance gate separately:

```bash
npm run test:conformance:workerd
```

The maintained Deno and Bun gates test installed package bytes. Build and pack
one candidate, then pass that exact tarball to both commands (with Deno 2.x and
Bun installed):

```bash
npm run build
RUNTIME_SMOKE_DIR="$(mktemp -d)"
npm pack --ignore-scripts --pack-destination "$RUNTIME_SMOKE_DIR"
CANDIDATE_TARBALL="$(find "$RUNTIME_SMOKE_DIR" -maxdepth 1 -type f -name '*.tgz' -print -quit)"
test -n "$CANDIDATE_TARBALL"
npm run test:runtime:deno -- "$CANDIDATE_TARBALL"
npm run test:runtime:bun -- "$CANDIDATE_TARBALL"
```

Do not repack between the Deno and Bun commands: using the same candidate keeps
both results bound to the same package bytes, as the blocking CI gates require.

### The `release:*` artifact validators are not local commands

`release:source-gate`, `release:candidate` and `release:live` each **validate or
consume an artifact that the release workflow produced**. None of them runs the
gates its name suggests, and none of them works without arguments — invoking
them bare prints a usage line and exits non-zero:

```bash
node scripts/run-source-gates.mjs   <source-report.json> [source-report.sha256]
node scripts/create-candidate.mjs   <source-report.json> <output-directory> [source-report.sha256]
node scripts/run-live-acceptance.mjs <candidate-manifest.json> <candidate.tgz> <install-directory> <live-report.json> <live-report.sha256> [candidate-manifest.sha256]
```

In particular `release:source-gate` does **not** run the 13 source gates. It
checks that a report already contains a passing result for each of them, bound
to the current commit. The gates themselves run in the `source-gate` job of
`.github/workflows/release.yml`, which imports this script's helpers rather than
calling it as a command. To exercise the same checks locally, run `npm run ci`.

`npm run release:live` additionally needs the live credentials and mutates the
real account (creating and deleting domains, routes, webhooks, credentials and
an account member). Sends are sandboxed, but do not run it casually.

## What `npm publish` runs

`prepublishOnly` is the last gate before the registry, so it runs the full chain
rather than a subset: `clean`, `contracts:check`, `sdk:check`, `docs:check`,
`verify:audit`, `typecheck`, `lint`, `test`, and `test:package:preflight`. The
last of those packs the tarball and verifies it as a consumer would — including
the type-declaration fixtures that compile the published `.d.ts` and `.d.cts`
with no `@types/node` installed. It packs with `--ignore-scripts`, so it does
not re-enter this chain.

`clean` removes `dist/`; `contracts:check` rebuilds it (it invokes
`scripts/build.mjs` directly), so every later step sees a fresh build.
