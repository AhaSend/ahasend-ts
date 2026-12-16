# Retries and idempotency

The SDK retries only operations that its generated operation profile classifies as safe,
idempotent, or protected by an idempotency key. It does not infer safety from an HTTP method at
runtime.

## Retry policy

Retry handling is enabled by default, but `maxRetries` never overrides the operation-level gate
described above. For an eligible operation, `maxRetries: 3` means one initial attempt and at most
three retry attempts. The default backoff is exponential with a 1,000-millisecond base delay and
jitter, so the first retry waits from 500 to 1,000 milliseconds. Delays are capped at 30 seconds.
Linear and constant strategies are also available.

The SDK retries:

- HTTP 408, 429, and 5xx responses;
- network failures and per-attempt timeouts; and
- an idempotency-in-progress HTTP 409 only when the request was made to an idempotent operation
  with a key and the response has `Idempotent-Replayed: false` plus a positive integer
  `Retry-After`.

Caller cancellation is never retried. Ordinary 4xx responses, including an API-key self-lockout
409, are terminal. Duplicate-resource 409s — `domains.create()` for an existing domain,
`accounts.addMember()` for an existing member, `suppressions.create()` for an existing
suppression — surface as terminal `AhaSendConflictError` (`error.code === "conflict_error"`):
they carry neither `Idempotent-Replayed` nor `Retry-After`, which is what distinguishes them
from the retryable in-progress state on the same status code. A campaign whose status refuses the
request — a change, delete, send or test of a campaign that is not a draft, or an unschedule of one
that is not `validating` or `scheduled`, or that has already queued mail — answers a terminal
`AhaSendConflictError` too. The status conflict of a campaign update, send or unschedule is stored,
so a retry with the same key replays it with `Idempotent-Replayed: true`; a test's status conflict
is never stored or replayed. `domains.checkDns()`, `subAccounts.suspend()`,
`subAccounts.unsuspend()`, and `subAccounts.unpauseDomain()` are also never retried because the API
does not declare them retry-safe.

Campaign audiences and segments have their own terminal `AhaSendConflictError` cases:

- `campaigns.create()`, `campaigns.duplicate()` and a `campaigns.update()` that changes the
  audience answer `409` while a segment of the audience is being rebuilt. The API does not store
  that refusal for the key, so a retry with the same key runs again: call again in a minute.
- `segments.create()` answers `409` when the account already has 100 segments, or when a list or
  campaign that the definition names is being changed. That refusal, like every 4xx of a segment
  create, is not stored, so a retry with the same key runs again.
- `segments.update()` and `segments.delete()` answer `409` while the segment is being changed,
  and `segments.delete()` also while an unfinished campaign still needs the segment. They take no
  key, and the refusal changes nothing, so call again later, or after the campaign no longer needs
  the segment.

Contact fields, event names, automations and their runs have their own terminal
`AhaSendConflictError` cases. None of these refusals changes anything:

- `contactFields.create()` answers `409` when the account has 100 contact fields, when the key or
  the label clashes, or when a field with that key is still being removed;
  `contactFields.update()` when the new label clashes; and `contactFields.delete()` when a segment
  or an automation uses the field.
- `events.names.delete()` answers `409` for a name with a `last_event_on`, until its last event is
  removed after the 180 days that events are kept.
- `automations.create()` answers `409` when the account has 100 automations, and
  `automations.test()` when the version is missing or the run cannot start for the contact. Like
  every 4xx of these two operations, the refusal is not stored, so a retry with the same key runs
  again.
- A write to an automation while it is being changed answers `409`; so do `publish()` of an
  automation without a draft, `pause()`, `resume()` and `stop()` of an automation in a state that
  they do not take, and `delete()` of an automation with live runs.
- `automations.runs.cancel()` answers `409` for a run that has ended, and `runs.skipWait()` and
  `runs.sendEvent()` for a run that is not a test run waiting at the named step.
- The `delete()` of a domain, template, campaign template, campaign, list or segment that an
  automation uses answers `409` with a message that names the automations.

Sign-up forms and double opt-in lists have their own terminal `AhaSendConflictError` cases. None of
these refusals changes anything:

- `forms.create()` answers `409` when the account has 100 forms; `forms.publish()` and
  `forms.turnOn()` for a form that an admin blocked, and with
  `Forms need the key of the unsubscribe links.`; `turnOn()` for a form that was never published;
  and `forms.turnOff()` and `forms.delete()` for a form that a `double` list uses. Any form write
  answers `409` while the form is being changed. The form writes store only a 2xx for the key,
  so a retry with the same key after a 4xx runs again.
- `lists.create()` and `lists.update()` answer `409` for a form that is not live, and
  `lists.contacts.upsert()` and `lists.contacts.batchAdd()` for an add to a `double` list that
  would send the confirmation email while the form is off or the domain of its sender is gone or
  not verified. `upsert()` also answers `409` for `consent` of a contact who unsubscribed from
  everything. These `409`s of `lists.create()` and `batchAdd()` are not stored for the key, so the
  same request with the same key runs again once the form can be used.

`automations.update()` and `publish()` with `ifRevision` answer `412` (`AhaSendAPIError` with
`status` 412) when a save came after the read of that revision, and change nothing; read the
automation again. `update()` is a PUT, so the SDK retries it after a 5xx or a lost answer, and a
retry whose first attempt went through answers `412` too.

`automations.preview()`, `simulate()`, `publish()`, `pause()`, `resume()`, `stop()` and
`cancelRuns()`, and `automations.runs.cancel()`, `skipWait()` and `sendEvent()`, are POSTs without
an idempotency key, so the SDK sends each of them once, also after a 5xx, a timeout or a lost
answer.

For HTTP 408, 429 and 5xx, a valid `Retry-After` in seconds or HTTP-date form is authoritative
and capped at `maxDelayMs`. An eligible idempotency-in-progress 409 accepts only the positive
integer seconds form. Other retryable responses, and these without a valid `Retry-After`, use the
configured backoff.

```ts
const client = new AhaSendClient({
  apiKey,
  accountId,
  retry: {
    enabled: true,
    maxRetries: 3,
    baseDelayMs: 1_000,
    maxDelayMs: 30_000,
    strategy: "exponential",
    jitter: true,
  },
});
```

Every resource method also accepts a restricted per-call override. Use `retry: false` (or
`retry: { enabled: false }`) to make one attempt. An object is merged field by field with the
client policy: `maxRetries`, `baseDelayMs`, and `maxDelayMs` may stay the same or decrease, while
`strategy` and `jitter` may only repeat their configured values. `enabled: true` is accepted only
when client retries are enabled. Invalid increases or changes are rejected before any request is
sent.

```ts
await client.messages.send(message, {
  retry: { maxRetries: 1, maxDelayMs: 5_000 },
});
```

These overrides can only restrict client policy. They never override the generated operation
profile: an operation marked never retryable still gets one attempt, and a key-protected operation
still requires an idempotency key.

See [Cancellation and timeouts](cancellation.md) for the boundaries of attempt timeouts and abort
signals.

## Idempotency keys

Every operation that the API documents as idempotent receives an automatically generated UUID
`Idempotency-Key` by default: every create, batch, message, campaign and event send, template
publish and restore operation, the contact field, automation and form creates among them; every
template, campaign template, campaign and form update; the campaign duplicate, unschedule and test;
the automation test; and the form publish, turn on and turn off. The SDK generates it once for the
logical call and reuses the
same value across all internal retry attempts.

For a business operation that your application may retry later, supply a stable key:

```ts
await client.messages.send(message, {
  idempotencyKey: `order-email-${orderId}`,
});
```

Use the same key only for the same operation and exact request payload. Reusing it with different
content produces `AhaSendIdempotencyMismatchError`. A completed replay can be identified through
the response envelope:

```ts
import type { AhaSendPromise, SendMessageResponse } from "@ahasend/sdk";

const request = client.messages.send(message, {
  idempotencyKey: `order-email-${orderId}`,
}) as AhaSendPromise<SendMessageResponse>;
const result = await request.withResponse();

if (result.idempotentReplayed) {
  // The server returned the stored result of an earlier identical request.
}
```

The API stores a 2xx or a deterministic 4xx for the key and replays it; `events.send()` and
`events.sendBatch()`, for example, store and replay the 202 and the 400. `campaigns.test()`,
`segments.create()`, `contactFields.create()`, `automations.create()`, `automations.test()`,
`forms.create()`, `forms.update()`, `forms.publish()`, `forms.turnOn()` and `forms.turnOff()`
store only a 2xx: a 4xx releases the key, so a retry with the same key runs again. Server errors
(5xx) are never stored. A retry of one with the same key and the same request is safe: the API does
the operation of a key at most one time while the key lives, so the retry does not send a second
message or create a second resource.

Non-secret idempotency results expire after 24 hours. API-key creation responses contain a
one-time secret and have a 5-minute replay window; an exact replay during that window returns the
same secret. Persist that secret immediately. Do not assume a key prevents a second operation
after its server retention window expires.

`idempotency.autoGenerate: false` disables automatic keys. Key-protected operations without a key
are then attempted only once because they are no longer retry-safe. `IdempotencyKeyBuilder` is useful
for related but distinct operations. Its first `next()` call returns the base key unchanged.
`IdempotencyKeyBuilder` inserts a hyphen between its prefix and the generated key remainder on each
later `next()` call; `withSuffix()` inserts the same separator before an explicit suffix. By contrast,
`generateIdempotencyKey(prefix)` prepends its prefix literally, so include any desired separator in
that function's prefix yourself.

An abort or timeout does not prove that the server did no work. Send the same request again with
the same stable idempotency key instead of starting a new business operation with a new key: the
retry gets the result of the operation, which the API does at most one time for the key. If an
idempotency-in-progress conflict remains after automatic retries, the terminal
`AhaSendIdempotencyConflictError.idempotencyKey` contains the same stable key used for every
attempt:

```ts
import { AhaSendIdempotencyConflictError } from "@ahasend/sdk";

try {
  await client.messages.send(message);
} catch (error) {
  if (error instanceof AhaSendIdempotencyConflictError && error.idempotencyKey) {
    const recoveryKey = error.idempotencyKey;
    // Wait error.retryAfterSeconds, then send the same request again with recoveryKey.
  }
}
```

Read the property directly to retry with the key. The SDK deliberately omits it from property
enumeration, JSON serialization, inspection, and telemetry errors so routine diagnostics do not
disclose the key.
