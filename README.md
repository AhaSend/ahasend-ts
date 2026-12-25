# AhaSend TypeScript SDK

The official TypeScript SDK for the [AhaSend](https://ahasend.com) transactional email API.

> **v0.x** — the public API may change before 1.0. Pin an exact version in
> production and read the
> [CHANGELOG](https://github.com/AhaSend/ahasend-ts/blob/main/CHANGELOG.md) before upgrading.

> ⚠️ **This is a server-side SDK.** The AhaSend API key must not be embedded in a browser
> bundle — anyone with the key can send mail on your account's behalf. `AhaSendClient` refuses to
> construct in a browser-like environment (`window`, `document`, or a browser Service Worker scope)
> by default.

## Supported runtimes

The maintained, blocking CI gates define the supported runtime inventory exactly:

- Node.js 22, 24, and 26.
- Deno latest 2.x.
- Bun latest.
- Cloudflare workerd without `nodejs_compat`.
- Vercel Edge through `@edge-runtime/vm`.

Newer runtime versions may be exercised experimentally before they join this maintained inventory.
Browser and browser Service Worker use is refused by default. The unchanged
`dangerouslyAllowBrowser: true` escape hatch exists for browser-shaped server test environments such
as JSDOM; it disables the construction check, not the risk of exposing a bearer key. Never use it to
put an API key in client-side code.

## Requirements

- An [AhaSend account](https://dash.ahasend.com), an API key
  (`aha-sk-…`), and an account ID.

## Installation

```bash
npm install @ahasend/sdk
```

The package exposes the same runtime API to JavaScript and TypeScript. TypeScript declarations are
included; there is no separate typings package.

ES modules:

```js
import { AhaSendClient } from "@ahasend/sdk";
```

CommonJS:

```js
const { AhaSendClient } = require("@ahasend/sdk");
```

The export map supports TypeScript's `Bundler`, `Node16`, and `NodeNext` module-resolution modes
for both the package root and `@ahasend/sdk/webhooks`. Use these public entry points rather than
deep-importing `dist` files. Legacy `moduleResolution: "node"` and runtimes that ignore package
export maps are not supported.

### What the declarations need from your tsconfig

The published declarations do **not** require `@types/node`, and the package declares no dependency
on it. They name no `Buffer`, no `NodeJS.*` namespace, and import no `node:` module, so they compile
under `"types": []` and with `skipLibCheck: false`.

They do name four WHATWG globals a fetch client cannot avoid exposing — `fetch`, `Request`,
`Response`, and `AbortSignal` — which reach your project through either `"lib": ["DOM"]` or
`@types/node`. One of those two is the requirement. (`Headers` is not among them: webhook headers
are accepted structurally as `WebhookHeadersLike`, so a `Headers` from any realm works without the
type being named.)

Raw webhook bodies are typed `Uint8Array` rather than `Buffer` for the same reason. A `Buffer` is a
`Uint8Array`, so supplying one still works everywhere. The one place this is visible in the other
direction is inside an adapter handler, where `req.rawBody` now arrives as `Uint8Array` and no
longer passes straight into a parameter declared `Buffer` — narrow it with
`Buffer.isBuffer(req.rawBody)`, or wrap it without copying:
`Buffer.from(b.buffer, b.byteOffset, b.byteLength)`.

## Quick start

```ts
import { AhaSendClient } from "@ahasend/sdk";

const client = new AhaSendClient({
  apiKey: process.env.AHASEND_API_KEY!,
  accountId: process.env.AHASEND_ACCOUNT_ID!,
});

const res = await client.messages.send({
  from: { email: "sender@yourdomain.com", name: "Your App" },
  recipients: [{ email: "to@example.com" }],
  subject: "Hello",
  html_content: "<h1>Hi there</h1>",
  text_content: "Hi there",
});

// A 202 is multi-status: one result per recipient. Inspect every entry —
// an individual recipient can come back `status: "error"` with a null `id`
// (a suppressed address, for example) while the promise still resolves.
const queued = res.data.filter((r) => r.status !== "error");
const rejected = res.data.filter((r) => r.status === "error");
console.log({ queued: queued.length, rejected: rejected.length });
```

### Configuration

Every option, with its default:

```ts
const client = new AhaSendClient({
  apiKey: "aha-sk-…", // required
  accountId: "uuid", // required, must be a UUID — one client per account
  baseUrl: "https://api.ahasend.com", // HTTPS enforced (localhost exempt)
  dangerouslyAllowInsecureBaseUrl: false, // dangerous: permits bearer keys over HTTP
  dangerouslyAllowBrowser: false, // dangerous: bypasses browser-like environment refusal
  timeoutMs: 30_000, // default per-attempt timeout in MILLISECONDS
  userAgent: "ahasend-node/x.y.z",
  debug: false, // built-in diagnostics; may include error messages
  fetch: globalThis.fetch, // inject your own fetch if needed
  defaultHeaders: {},
  idempotency: { autoGenerate: true, prefix: "" },
  retry: {
    enabled: true,
    maxRetries: 3, // 3 retries = up to 4 total attempts
    baseDelayMs: 1000,
    maxDelayMs: 30_000,
    strategy: "exponential", // "exponential" | "linear" | "constant"
    jitter: true,
  },
  rateLimit: {
    enabled: false, // opt in to local request pacing
    standard: { requestsPerSecond: 100, burst: 200, maxQueue: 1000 },
    statistics: { requestsPerSecond: 1, burst: 1, maxQueue: 1000 },
  },
  hooks: {}, // telemetry — see below
});
```

### Environment variables

`AhaSendClient.fromEnv()` builds a client from the same variables the
official Go SDK reads:

| Variable                                                           | Meaning                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `AHASEND_API_KEY` / `AHASEND_TOKEN`                                | API key (either name works)                                                                      |
| `AHASEND_ACCOUNT_ID`                                               | Account UUID                                                                                     |
| `AHASEND_BASE_URL` (or `AHASEND_SCHEME` + `AHASEND_HOST`)          | API endpoint                                                                                     |
| `AHASEND_DANGEROUSLY_ALLOW_INSECURE_BASE_URL`                      | Explicit opt-in for an HTTP environment endpoint                                                 |
| `AHASEND_TIMEOUT`                                                  | Request timeout in **seconds** (note: the constructor option `timeoutMs` is in **milliseconds**) |
| `AHASEND_MAX_RETRIES`                                              | Retry attempts                                                                                   |
| `AHASEND_ENABLE_RATE_LIMIT`                                        | Master rate-limit switch                                                                         |
| `AHASEND_IDEMPOTENCY_AUTO_GENERATE` / `AHASEND_IDEMPOTENCY_PREFIX` | Idempotency behaviour                                                                            |
| `AHASEND_DEBUG`                                                    | Console diagnostics                                                                              |
| `AHASEND_USER_AGENT`                                               | Override the User-Agent header                                                                   |

```ts
const client = AhaSendClient.fromEnv();
```

Cloudflare Workers expose environment bindings as the handler's `env` argument instead of
`process.env`. Pass that object explicitly; no `nodejs_compat` flag is needed:

```ts
interface Env {
  readonly [name: string]: string | undefined;
  AHASEND_API_KEY: string;
  AHASEND_ACCOUNT_ID: string;
}

export default {
  async fetch(_request: Request, env: Env): Promise<Response> {
    const client = AhaSendClient.fromEnv(env);
    const result = await client.ping();
    return Response.json(result);
  },
};
```

`AHASEND_BASE_URL` takes precedence when it is set; `AHASEND_SCHEME` and
`AHASEND_HOST` are used only when it is absent. Environment-derived HTTP
endpoints are rejected unless `AHASEND_DANGEROUSLY_ALLOW_INSECURE_BASE_URL`
parses as true. Leave this opt-in unset or false in production: it permits the
SDK to send the bearer API key over plaintext HTTP. All supported runtimes provide a built-in
`fetch`; inject another compatible implementation only when your deployment requires it.

`optionsFromEnv()` is also exported if you want the env-derived options
to compose with your own overrides (see `examples/telemetry.mjs`).

## Resources

| Resource                         | Methods                                                                                                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.messages`                | `send`, `sendTemplate`, `sendConversation`, `list`, `iterate`, `get`, `cancel`                                                                                                           |
| `client.templates`               | `list`, `iterate`, `create`, `get`, `update`, `delete`, `getPublished`, `discardDraft`, `publish`, `listVersions`, `getVersion`, `restoreVersion`                                        |
| `client.campaignTemplates`       | `list`, `iterate`, `create`, `get`, `update`, `delete`                                                                                                                                   |
| `client.campaigns`               | `list`, `iterate`, `create`, `get`, `update`, `delete`, `duplicate`, `send`, `unschedule`, `test`, `getStats`, plus nested `recipients`                                                  |
| `client.campaigns.recipients`    | `list`, `iterate` (a campaign's recipients in one status or bounce classification)                                                                                                       |
| `client.domains`                 | `list`, `iterate`, `create`, `get`, `update`, `delete`, `checkDns`                                                                                                                       |
| `client.apiKeys`                 | `list`, `iterate`, `create`, `get`, `update`, `delete`                                                                                                                                   |
| `client.webhooks`                | `list`, `iterate`, `create`, `get`, `update`, `delete` (account-scoped; limit to domains via `scope: "scoped"`)                                                                          |
| `client.statistics`              | `deliverability`, `bounces`, `deliveryTimes`, `emails`, `emailsPages` (email counts of any period, also per domain)                                                                      |
| `client.contacts`                | `list`, `iterate`, `create`, `batchUpsert`, `get`, `update`, `delete`, plus nested `lists`, `segments` and `automationRuns`                                                              |
| `client.contacts.lists`          | `list`, `iterate` (the lists one contact is on)                                                                                                                                          |
| `client.contacts.segments`       | `list`, `iterate` (the segments one contact is a member of)                                                                                                                              |
| `client.contacts.automationRuns` | `list`, `iterate` (one contact's automation runs)                                                                                                                                        |
| `client.contactFields`           | `list`, `create`, `get`, `update`, `delete` (the keys and types of contact attributes)                                                                                                   |
| `client.lists`                   | `list`, `iterate`, `create`, `get`, `update`, `delete`, plus nested `contacts`                                                                                                           |
| `client.lists.contacts`          | `list`, `iterate`, `upsert`, `delete`, `batchAdd` (a list's members)                                                                                                                     |
| `client.forms`                   | `list`, `iterate`, `create`, `get`, `update`, `delete`, `publish`, `turnOn`, `turnOff` (sign-up forms), plus nested `signups`                                                            |
| `client.forms.signups`           | `list`, `iterate` (the sign-ups of one form, with the state of each)                                                                                                                     |
| `client.consentRecords`          | `list`, `iterate`, `get` (the proof that people agreed to get email)                                                                                                                     |
| `client.segments`                | `list`, `iterate`, `create`, `preview`, `get`, `update`, `delete`, plus nested `contacts`                                                                                                |
| `client.segments.contacts`       | `list`, `iterate` (a segment's members)                                                                                                                                                  |
| `client.events`                  | `list`, `iterate`, `send`, `sendBatch`, plus nested `names`                                                                                                                              |
| `client.events.names`            | `list`, `get`, `save`, `delete` (event names and the types of their fields)                                                                                                              |
| `client.automations`             | `list`, `iterate`, `create`, `preview`, `simulate`, `get`, `update`, `delete`, `publish`, `pause`, `resume`, `stop`, `cancelRuns`, `getStats`, `test`, plus nested `versions` and `runs` |
| `client.automations.versions`    | `list`, `iterate` (an automation's draft, published and retired versions)                                                                                                                |
| `client.automations.runs`        | `list`, `iterate`, `get`, `cancel`, `skipWait`, `sendEvent` (an automation's runs)                                                                                                       |
| `client.suppressions`            | `list`, `iterate`, `create`, `delete`, `wipe`                                                                                                                                            |
| `client.routes`                  | `list`, `iterate`, `create`, `get`, `update`, `delete` (inbound routing)                                                                                                                 |
| `client.accounts`                | `get`, `update`, `listMembers`, `addMember`, `removeMember`                                                                                                                              |
| `client.smtpCredentials`         | `list`, `iterate`, `create`, `get`, `delete`                                                                                                                                             |
| `client.subAccounts`             | `list`, `iterate`, `create`, `usage`, `get`, `update`, `delete`, `suspend`, `unsuspend`, `unpauseDomain`, plus nested `apiKeys`                                                          |
| `client.ping()`                  | Health check (`GET /v2/ping`)                                                                                                                                                            |

Every method carries JSDoc — hover in your editor for parameter
constraints, required scopes, and behavioural notes.
The generated
[API reference](https://github.com/AhaSend/ahasend-ts/blob/main/docs/api-reference.md) lists every
signature, scope, pagination contract, and resource-aware authorization rule.

## Request options

Every method accepts a trailing options object:

```ts
await client.messages.send(body, {
  signal: AbortSignal.timeout(5_000), // cancel/abort the request
  timeoutMs: 2_000, // override the timeout for each attempt in this call
  retry: { maxRetries: 1 }, // restrict this call's retry policy (or use false)
  headers: { "x-trace-id": traceId }, // extra headers for this call
  idempotencyKey: `receipt-${orderId}`, // keyed operations only (see below)
});
```

| Field            | Applies to               | Effect                                                        |
| ---------------- | ------------------------ | ------------------------------------------------------------- |
| `signal`         | all methods              | `AbortSignal` — cancels the request (and any retry sleep)     |
| `timeoutMs`      | all methods              | Per-attempt timeout override for fetch and response-body read |
| `retry`          | all methods              | Disable or restrict the client retry policy for this call     |
| `headers`        | all methods              | Additional request headers                                    |
| `idempotencyKey` | keyed operations (below) | Explicit idempotency key; otherwise one is auto-generated     |

## Cross-cutting behaviour

### Automatic idempotency

The SDK attaches a UUID `Idempotency-Key` to every
**create, batch, message, campaign and event send, template publish and restore** operation, the
contact field, automation and form creates among them, to template, campaign template, campaign
and form updates, to the automation test, and to the form publish, turn on and turn off
(all 39 endpoints whose generated operation profile marks them idempotent,
including message and event sends, resource creations, the contact and list batches, the campaign
duplicate, send, unschedule and test, the automation test, and the form writes). The key is
generated once per call and reused across the SDK's internal retries. Stored outcomes — 2xx and
deterministic 4xx — are replayed for 24 hours, so a retry cannot duplicate them.
`campaigns.test()`, `segments.create()`, `contactFields.create()`, `automations.create()`,
`automations.test()` and the form writes are the exceptions: they store only a 2xx, and a 4xx
refusal releases the key, so a retry with the same key is answered afresh.
Server errors (5xx) are **not** stored, and a retry of one with the same key is safe: the API does
the operation of a key at most one time while the key lives, so a retry after a 5xx, a timeout or
a lost answer does not send a second message or create a second resource. An automation publish,
pause, resume or stop, and `automations.runs.cancel()`, `skipWait()` and `sendEvent()`, take no
key, so the SDK sends them once. See the
[retries and idempotency guide](https://github.com/AhaSend/ahasend-ts/blob/main/docs/retries-and-idempotency.md)
for the details. Pass `options.idempotencyKey` to drive the key from your own
stable identifier — see `examples/idempotency.mjs`.

`generateIdempotencyKey(prefix?)` and `IdempotencyKeyBuilder` are exported for advanced key
management. `generateIdempotencyKey()` prepends its prefix literally, so include your own separator
(`"myapp-"`, not `"myapp"`). `IdempotencyKeyBuilder` instead inserts a hyphen between its base key
and each generated remainder or explicit suffix. See
[Retries and idempotency](https://github.com/AhaSend/ahasend-ts/blob/main/docs/retries-and-idempotency.md)
for retention windows, replay classification, and retries after a timeout or an abort.

### Retries

When an operation's generated retry profile permits another attempt, the SDK
retries `408`, `429`, `5xx`, network failures, timeouts, and eligible keyed
`409` responses while an idempotent operation is still in progress — never
other 4xx. Key-protected operations require an idempotency key to be
retryable; the SDK supplies one unless automatic key generation is disabled.
A valid server `Retry-After` on 408, 429 or 5xx (seconds or HTTP-date) or an eligible keyed
409 (positive integer seconds) is authoritative and capped at the configured
`maxDelayMs` (30 seconds by default). Configure via the `retry` option;
`maxRetries: 3` means up to 4 total attempts for an eligible operation.
Per-call `options.retry` may be `false`, set `enabled: false`, or lower the configured numeric
limits. It cannot enable client-disabled retries, increase a numeric setting, or change the
configured strategy or jitter. Generated operation safety remains the final retry gate.

Caller aborts are terminal. Read
[Cancellation and timeouts](https://github.com/AhaSend/ahasend-ts/blob/main/docs/cancellation.md)
before combining local pacing, retries, and end-to-end deadlines.

### Rate limiting

An opt-in two-bucket token limiter (standard / statistics) paces requests to the API's
documented limits. Transactional statistics calls are paced to 1 req/s, so fan-out dashboards
queue rather than 429; `statistics.emails()` uses the standard bucket. Waiting for a local token
is cancellable but happens before the per-network-attempt `timeoutMs` budget;
use a caller signal to impose an end-to-end deadline. Each configured burst
must be at least one token. Local bucket state does not rely on undocumented
remaining headers returned by the server. See
[Local rate pacing](https://github.com/AhaSend/ahasend-ts/blob/main/docs/rate-pacing.md).

### Telemetry

```ts
import { AhaSendClient, isAhaSendError } from "@ahasend/sdk";

const client = new AhaSendClient({
  apiKey,
  accountId,
  hooks: {
    onRequest: () => metrics.increment("ahasend.request.started"),
    // onResponse fires only for 2xx; non-2xx attempts fire onError instead,
    // so a total completion count has to come from both hooks.
    onResponse: (e) => metrics.increment("ahasend.request.completed", { status: e.status }),
    onRetry: () => metrics.increment("ahasend.request.retried"),
    onError: (e) => {
      metrics.increment("ahasend.request.completed", { status: e.status ?? 0 });
      log.error("AhaSend request failed", {
        status: e.status,
        requestId: e.requestId,
        errorCode: isAhaSendError(e.error) ? e.error.code : "unknown",
      });
    },
  },
});
```

Events carry the generated `operationId` when known, method, unexpanded
`routeTemplate`, attempt number, duration, status, and the server's
`x-request-id` where applicable. They omit request URLs and expanded path
parameters, so query strings and caller identifiers are not exposed by default.
Hooks run asynchronously without delaying the request; synchronous throws and
returned-promise rejections are swallowed. `debug: true` adds a console hookset
on top of yours, but its error diagnostics can include error messages and do not
meet the strict output allowlist below.

Keep logs and diagnostics to aggregate counts, appropriate opaque object IDs,
HTTP status, SDK error code, request ID, and a webhook delivery attempt's
status codes, `classification`, and `command`. Never output message content,
subjects, recipients or other addresses, attachments, secrets, any whole objects
(including client, request, response, event, and error objects), or `err.message`.
Telemetry does not include expanded URLs, headers, or request bodies, but error
objects can contain server bodies and headers. Follow
[Safe logging and diagnostics](https://github.com/AhaSend/ahasend-ts/blob/main/docs/safe-logging.md)
instead of serializing errors wholesale.

### Pagination

```ts
// One page at a time
const page = await client.messages.list({ status: "Delivered", limit: 50 });
console.log({ deliveredPageCount: page.data.length });

// Or process everything — pages are fetched lazily
for await (const _message of client.messages.iterate({ status: "Delivered" })) {
  // Process each message without logging content, addresses, or whole objects.
}
```

## Webhook verification

`@ahasend/sdk/webhooks` is a separate import path bundling the
Standard-Webhooks compliant HMAC-SHA256 verifier, typed event parsers for all
23 AhaSend event types (message, suppression, domain, contact, and route), and
adapters for Express, Fastify, and Next.js. It does not pull in the API client.

> **Secret format:** AhaSend webhook secrets are raw strings. Pass the
> secret **exactly as the dashboard shows it** — including any
> `aha-whsec-` prefix. The SDK uses the literal UTF-8 bytes as the HMAC
> key; nothing is base64-decoded or stripped.

The verifier needs the **raw request body** — the exact bytes AhaSend
sent. If a JSON body parser runs first, signature verification is
impossible. The adapters treat an already-parsed body as a setup error:
Express passes it to `next`, Fastify returns an opaque 400 response, and
Next.js rejects it.

```ts
// Express 5.x — mount directly so the adapter reads and bounds the raw stream
import express from "express";
import { WebhookVerifier, expressWebhookHandler, isKnownWebhookEvent } from "@ahasend/sdk/webhooks";

const app = express();
const verifier = new WebhookVerifier(process.env.AHASEND_WEBHOOK_SECRET!);

app.post(
  "/webhooks/ahasend",
  expressWebhookHandler(verifier, async (event) => {
    if (!isKnownWebhookEvent(event)) return; // future event type — acknowledge & ignore
    switch (event.type) {
      case "message.delivered":
        metrics.increment("ahasend.webhook.delivered");
        break;
      case "message.bounced": {
        // Optional and often absent — see the replay-safety rule below before
        // performing side effects from a redeliverable event.
        const attempt = event.data.delivery_attempt;
        await suppress(event.data.recipient, attempt?.classification);
        break;
      }
    }
  }),
);
```

```ts
// Fastify (route must have rawBody enabled, e.g. fastify-raw-body)
import { fastifyWebhookHandler } from "@ahasend/sdk/webhooks";
fastify.post(
  "/webhooks/ahasend",
  fastifyWebhookHandler(verifier, async (event) => {}),
);

// Web-standard Request adapter (including Next.js app router and Vercel Edge)
import { nextRouteHandler } from "@ahasend/sdk/webhooks";
export const POST = nextRouteHandler(verifier, async (event) => {
  return new Response(null, { status: 200 });
});
```

Using the verifier directly (any framework):

```ts
await verifier.verify(headersRecordOrHeaders, rawBodyStringOrBuffer);
// Resolves only after the signature and timestamp have been verified.
```

To verify and parse the event in one awaited call:

```ts
const event = await verifier.parse(headersRecordOrHeaders, rawBodyStringOrBuffer);
// rejects with AhaSendWebhookVerificationError on bad signature / stale timestamp / malformed payload
```

Use one of these direct forms for a request; `parse()` already performs verification. The existing
`nextRouteHandler` export is the web-standard `Request` adapter for Request/Response runtimes; it is
not a Node-only adapter.

Headers may be a plain record (`req.headers`) or anything with a case-insensitive
`Headers`-style `get`, matched structurally rather than by class — so a `Headers`
from a separately installed `undici`/`node-fetch`, an edge runtime, or another
realm works, as do express's `req` and Koa's `ctx.request`.

`parse()` returns a `Promise` that resolves to `AnyWebhookEvent`: the strict `WebhookEvent` union for
known types, plus an `UnknownWebhookEvent` branch so a new event type
added by the server doesn't crash your exhaustive `switch`. Narrow with
`isKnownWebhookEvent(event)`.

Timestamp checking does not deduplicate a valid delivery replayed inside the
accepted window. Your application must atomically commit each `webhook-id`
with durable processing work, then perform side effects idempotently from that
work. The
[security and webhooks guide](https://github.com/AhaSend/ahasend-ts/blob/main/docs/security-and-webhooks.md)
includes an Express 5.x integration pattern, body limits, adapter failure behavior, safe replay
handling, delivery diagnostics on a bounce, and campaign, suppression, contact, and domain events.

Direct verification and every adapter enforce a fixed 30,000,000-byte webhook body ceiling.
Adapter option `maxBodyBytes` is only a lower deployment cap; it cannot raise that fixed ceiling.

## Operational guides

- [Retries and idempotency](https://github.com/AhaSend/ahasend-ts/blob/main/docs/retries-and-idempotency.md)
- [Cancellation and timeouts](https://github.com/AhaSend/ahasend-ts/blob/main/docs/cancellation.md)
- [Local rate pacing](https://github.com/AhaSend/ahasend-ts/blob/main/docs/rate-pacing.md)
- [Safe logging and diagnostics](https://github.com/AhaSend/ahasend-ts/blob/main/docs/safe-logging.md)
- [Security and webhooks](https://github.com/AhaSend/ahasend-ts/blob/main/docs/security-and-webhooks.md)
- [Subaccounts and child API keys](https://github.com/AhaSend/ahasend-ts/blob/main/docs/subaccounts.md)

## Error handling

Every non-2xx response throws a typed error:

```ts
import {
  AhaSendNotFoundError,
  AhaSendRateLimitError,
  AhaSendConnectionError,
  AhaSendAPIError,
} from "@ahasend/sdk";

try {
  await client.messages.get(messageId);
} catch (err) {
  if (err instanceof AhaSendNotFoundError) {
    // 404 — resource missing
  } else if (err instanceof AhaSendRateLimitError) {
    // 429 after retries exhausted; err.retryAfterSeconds has the server hint
  } else if (err instanceof AhaSendConnectionError) {
    // network failure / timeout (AhaSendTimeoutError subclass)
  } else if (err instanceof AhaSendAPIError) {
    // any other API error; err.status, err.body, err.requestId
  } else {
    throw err;
  }
}
```

Hierarchy:

```
AhaSendError
├── AhaSendAPIError                      (any non-2xx; .status .body .requestId .headers .errors)
│   ├── AhaSendBadRequestError           400
│   ├── AhaSendAuthenticationError       401
│   ├── AhaSendPermissionError           403 (missing scope)
│   ├── AhaSendNotFoundError             404
│   ├── AhaSendConflictError             409
│   │   └── AhaSendIdempotencyConflictError    (replay in progress)
│   ├── AhaSendUnprocessableEntityError  422 (not a BadRequest subclass)
│   │   └── AhaSendIdempotencyMismatchError    (key reused with different body)
│   ├── AhaSendRateLimitError            429 (.retryAfterSeconds)
│   └── AhaSendServerError               5xx
├── AhaSendConnectionError               network failures
│   └── AhaSendTimeoutError              configured timeout elapsed
├── AhaSendAbortError                    caller aborted the operation
├── AhaSendConfigurationError            invalid options, environment, or body
├── AhaSendRateLimitQueueFullError       local pacing refused it (.category .maxQueue)
└── AhaSendResponseParseError            2xx with a non-JSON body
```

`AhaSendRateLimitQueueFullError` is local backpressure, not a server 429 — it is
raised only when `rateLimit.enabled` is set and the bucket already holds
`maxQueue` waiters. It is deliberately not retryable; see `docs/rate-pacing.md`.

`error.message` is derived, not verbatim. When it comes from a response body it
is whitespace-collapsed and capped at 200 characters, because a non-JSON body is
whatever sat in front of the API — an HTML error page would otherwise become the
whole message, repeated on every retry. The untruncated text stays on
`error.body`; match on `error.code` or `error.status` rather than on message
text. A response body larger than 30,000,000 bytes is abandoned mid-read with
`AhaSendResponseTooLargeError`, which is also not retryable — the bytes are
counted after decompression, so this bounds a compressed body that inflates.

`408/429/5xx/network/timeout` are retryable failures only when the operation's
generated profile permits retries. Operations classified as never retryable,
and key-protected operations called without a key, make one attempt even for
those failures. Other errors throw immediately.

Every message of `messages.send()`, `sendTemplate()` and `sendConversation()`, and every
`campaigns.test()`, is checked before it is sent. The request is refused with `400`
(`AhaSendBadRequestError`), and nothing of it is sent, when content cannot be rendered with a
recipient's values, calls `random`, `randrange`, `lipsum` or `now`, uses `namespace` or passes a
work, output, memory or time limit, or when the check cannot read a recipient address. The message reads
`<email>: the message could not be rendered: <reason>`, without `<email>: ` when no recipient had
started rendering. When the check cannot run right now, or when a message send has an idempotency key
and its result is not known yet, the API answers `503` with `Retry-After`. The SDK sends the request
again with the same key after that delay, so you see the `AhaSendServerError` only when the retries run out.

## Examples

Example scripts and framework modules live in the
[`examples/` directory](https://github.com/AhaSend/ahasend-ts/tree/main/examples) — see its
[README](https://github.com/AhaSend/ahasend-ts/blob/main/examples/README.md) for setup and the
complete packed-verification inventory. Highlights: `send-sandbox.mjs` (send without delivering),
`iterate.mjs` (async pagination), `idempotency.mjs` (explicit keys),
`telemetry.mjs` (hooks), `error-handling.mjs` (typed errors),
`webhook-express.mjs` and `next-webhook-route.mjs` (framework endpoints with
application-owned webhook-id deduplication), `update-api-key-ip-list.mjs` and
`bootstrap-subaccount.mjs` (explicitly guarded mutations), and
`verify-webhook.mjs` (offline HMAC round-trip, no credentials needed).

## Verifying the SDK locally

```bash
git clone https://github.com/AhaSend/ahasend-ts.git
cd ahasend-ts
npm ci

npm run typecheck         # strict TS over src + tests
npm test                  # unit tests, fully offline
npm run test:coverage     # coverage with enforced thresholds
npm run test:integration:preflight  # builds, packs, and tests a disposable tarball with Prism
npm run build             # ESM + CJS + .d.ts/.d.cts
```

The spec-conformance suite (`tests/spec-conformance.test.ts`) parses the
repository's `openapi.yaml` and asserts every SDK method's HTTP verb and
path template exists in the spec — endpoint drift fails CI.

The integration preflight computes and verifies the disposable tarball's
SHA-256 checksum before installing it in a clean consumer. To test an existing
tarball directly, set `SDK_TARBALL` and `SDK_TARBALL_SHA256` and run
`npm run test:integration:tarball`. The default `npm run test:integration`
command runs the complete disposable-tarball preflight.

To exercise the examples without credentials, run a Prism mock from the
local spec:

```bash
npx --yes @stoplight/prism-cli@5.16.0 mock openapi.yaml -p 4010 --errors
# in another terminal:
export AHASEND_API_KEY="anything"
export AHASEND_ACCOUNT_ID="00000000-0000-0000-0000-000000000000"
export AHASEND_BASE_URL="http://127.0.0.1:4010"
export AHASEND_DANGEROUSLY_ALLOW_INSECURE_BASE_URL="true"
node examples/ping.mjs
```

## Development

```bash
npm run dev               # tsup in watch mode
npm run test:watch        # vitest watch
npm run lint              # eslint over src
npm run format            # prettier
```

### Changing a code sample

The Node samples embedded in `openapi.yaml` come from `scripts/node-code-samples.mjs`. After editing
one, run `npm run contracts:generate` to write it into `openapi.yaml`, then `npm run sdk:generate`
and `npm run docs:generate` to refresh `src/generated` and `docs/api-reference.md`, which both carry
the result.

## Support and security

Runtime support is defined by the maintained blocking inventory above. Browser-like environments
remain refused by default to keep bearer keys out of client-side bundles.

Use [GitHub issues](https://github.com/AhaSend/ahasend-ts/issues) for reproducible
SDK bugs and questions that do not contain secrets. Report vulnerabilities
privately according to the
[security policy](https://github.com/AhaSend/ahasend-ts/blob/main/SECURITY.md); do not include
credentials, message content, or webhook payloads in a public issue.

## Contact management contract

Contact operations require `contacts:read`, `contacts:write`, or `contacts:delete` as documented
for each operation. The account's contact fields, which `client.contactFields` manages (see
"Contact fields"), set the writable attribute keys and their canonical types. A
contact created through the API is account-global and joins no list on its own, so a campaign to
lists cannot reach it until it is added to a list (see below); a campaign to a segment can (see
"Manage segments").

Pass a UUID or a raw email such as `User+Tag@Example.COM` to contact lookup, update, and delete
operations. The SDK percent-encodes that value exactly once as a URL path segment; do not pre-encode
it. Prefer setting `unsubscribed: true` over deleting a contact when the goal is to stop marketing
mail: unsubscribe is reversible and preserves history, while hard delete permanently removes the
contact, its unsubscribe record, memberships, campaign-recipient records, opens, clicks, and
automation runs, and a background job removes its stored events shortly after. Suppressions remain
independent in either case.

A contact's `external_id` is your own ID for it, at most 255 characters and unique in the account,
or `null` when it has none. In `contacts.update()` and `batchUpsert()`, an empty string removes it,
and `null` or leaving it out keeps it. An ID that another contact has answers `409`
(`AhaSendConflictError`) to `create()` and `update()`; in a batch upsert it fails only that input,
as does an ID that another input of the batch has. `contacts.list({ external_id })` finds the
contact with exactly that ID, and events, simulations and test runs can name a contact by it.

A contact's `language` holds its language as a base language code, such as `de`. Write it as a
language code such as `de` or `de-AT`, or as a language name such as `German` or `Deutsch`. The
pages that a recipient opens from an email, such as the unsubscribe page, use it, and a segment can
filter on it.

Batch upsert accepts at most 1,000 contacts, but that cap is not a throughput target. Measure
end-to-end latency with representative data, wait for each synchronous batch response before
submitting the next, reduce batch size or pace requests when latency grows, and honor `429`
responses. The API makes no fixed throughput guarantee.

## List management contract

A list is a static container of contacts, and a campaign can send to it or exclude it.
List operations require `lists:read`, `lists:write`, or `lists:delete`. Adding,
changing, and removing a list's members all use `lists:write`, and reading members with
`include_contacts: true` also needs `contacts:read`; without it the call answers `403`.

```ts
const list = await client.lists.create({ name: "Product updates", tags: ["product"] });

const batch = await client.lists.contacts.batchAdd(list.id, {
  data: [{ email: "one@example.com" }, { id: "00000000-0000-4000-8000-000000000011" }],
});
// A 200 still carries per-entry failures: `batch.data` holds one result per entry, in order.
const failures = batch.data.filter(
  ({ outcome }) => outcome === "not_found" || outcome === "invalid",
);
console.log("List batch completed.", { failed: failures.length });

await client.lists.contacts.upsert(list.id, "User+Tag@Example.COM", {
  subscription_status: "unsubscribed",
});
```

- `contact_count` is the list's subscribers: the members a campaign to it would reach. A member
  counts when its membership is `confirmed` and the contact is enabled, not unsubscribed
  account-wide, and not found invalid by validation. The list embedded in a membership carries no
  `contact_count`.
- `batchAdd` takes 1–1,000 existing contacts, each named by exactly one of `email` or `id`, and
  answers `200` with one result per entry in input order: `added`, `already_member`, `not_found`,
  or `invalid` (the last two with a `reason`). It never creates a contact and never changes an
  existing membership, so it cannot undo an unsubscribe.
- Each membership carries its own `subscription_status` (`unconfirmed`, `confirmed`,
  `unsubscribed`, or `complained`), independent of the contact's account-wide `unsubscribed` flag.
  `upsert` with no body sends `{}`: a new membership is `confirmed` on a `single` list and
  `unconfirmed`, with a confirmation email, on a `double` list (see Sign-up forms and double
  opt-in below), and an existing one keeps the status it holds.
- To stop marketing mail on one list, upsert `subscription_status: "unsubscribed"`, which is
  reversible and keeps the record. `lists.contacts.delete` removes the membership and discards
  that record, so re-adding the contact later is silent. To stop mail everywhere, update the
  contact with `unsubscribed: true`.
- `complained` is the mailbox provider's verdict. It cannot be written, and a membership holding it
  is frozen: both `upsert` and `delete` on it answer `409` (`AhaSendConflictError`).
- Deleting a list keeps its memberships, so an unsubscribe survives it; a list that an unfinished
  campaign still needs, or that a sign-up form uses, answers `409`.
- Pass a UUID or a raw email wherever a contact is named; the SDK percent-encodes it exactly once.
  `client.contacts.lists.list(idOrEmail)` answers which lists one contact is on; it needs
  `lists:read`, not `contacts:read`.

## Send with a template

`client.messages.sendTemplate()` sends a transactional template. The template supplies the
subject, the preview text and both bodies, and its default sender and reply-to when it has them; a
`subject`, `from` or `reply_to` in the request replaces the template's. Values for the template's
variables come only from each recipient's `substitutions`.

```ts
const template = await client.templates.getPublished("00000000-0000-4000-8000-000000000009");
const required = template.variables.filter((variable) => variable.required);
console.log("Template loaded.", { requiredCount: required.length });

const res = await client.messages.sendTemplate({
  template_id: template.id,
  from: { email: "sender@yourdomain.com", name: "Your App" },
  recipients: [
    { email: "ada@example.com", substitutions: { first_name: "Ada", product: "Example" } },
    { email: "grace@example.com", substitutions: { first_name: "Grace", product: "Example" } },
  ],
});
console.log("Template send accepted.", { count: res.data.length });
```

Each variable's `kind` says what shape of value to send: `value` for text or a number shown in
the email, `condition` for a value that only decides whether a part of the email is shown, and
`list` for an array whose elements each repeat a section of the email. A `list` variable's
`item_fields` names the fields each element needs:

```ts
const template = await client.templates.getPublished("00000000-0000-4000-8000-000000000009");
const listVariable = template.variables.find((variable) => variable.kind === "list");
console.log("List variable found.", { fieldCount: listVariable?.item_fields?.length ?? 0 });

const res = await client.messages.sendTemplate({
  template_id: template.id,
  recipients: [
    {
      email: "ada@example.com",
      substitutions: {
        first_name: "Ada",
        items: [
          { name: "Linen shirt", price: "€49" },
          { name: "Canvas tote", price: "€19" },
        ],
      },
    },
  ],
});
console.log("Template send accepted.", { count: res.data.length });
```

A template with a default sender can be sent without `from`:

```ts
const res = await client.messages.sendTemplate({
  template_id: "00000000-0000-4000-8000-000000000009",
  recipients: [{ email: "ada@example.com", substitutions: { first_name: "Ada" } }],
});
console.log("Template send accepted.", { count: res.data.length });
```

- `client.templates.list()` and `iterate()` page through the account's transactional templates,
  newest first; `get()` returns one with the `variables` its design uses, its default sender in
  `from` and its default `reply_to`, each an `Address` or `null` when it has none. To create and
  change templates, see "Manage templates".
- `from` is required unless the template has a default sender. The template's sender is checked
  exactly like a `from` in the request: a domain that is not the account's, has invalid DNS records
  or is paused fails the send with the same error. A request without a sender from an API key that
  cannot send from any domain answers `403`.
- `subject` is required unless the template has a subject.
- Every variable marked `required` must have a value in every recipient's `substitutions`. A
  request that misses one is refused as a whole, and nothing is sent.
- A `condition` variable is set by any value that is not empty, such as `true` or `"yes"`; leave
  it out or send `""`, `false`, `0`, `null`, `[]` or `{}` to leave it not set. The strings
  `"false"` and `"0"` are not empty, so they set it.
- In a `list` element, a field the element does not have is taken from the variable of the same
  name in `substitutions`, if there is one. When `item_fields` is `["value"]`, the elements can be
  plain values, such as `["new", "sale"]`. When it is empty, send one element of any kind for each
  time the section repeats.
- `templates.getVersion()` shows a variable as it was when the version was published. A version
  published before kinds were recorded shows every variable as `value`, with no `item_fields`.
- The request takes no body and no request-level `substitutions`: the API answers `400` to
  `text_content`, `html_content`, `amp_content` or `substitutions`.
- `email` is supplied by AhaSend for each recipient and cannot be overridden: it is that
  recipient's address.
- In the HTML body each value is HTML-escaped. Write `{{ name|safe }}` in the design to insert a
  value as HTML. The subject and the text body get values as they are.
- `unsubscribe_url` is supplied the same way, replacing a value of your own, only on a design that
  uses it; such a message also carries one-click `List-Unsubscribe` headers, and a
  `List-Unsubscribe` or `List-Unsubscribe-Post` in `headers` is dropped. On a design that does not
  use it, nothing is minted and your value passes through like any other name the template does
  not use.
- A `template_id` that does not name one of the account's transactional templates answers `404`
  (`AhaSendNotFoundError`). Reading templates needs `templates:read`; sending one needs only the
  usual send scope.

## Manage templates

`client.templates` creates and changes transactional templates. A template has a published copy,
which is what a send uses, and a draft, the same draft the dashboard edits. A write changes the
draft; pass `publish: true`, or call `publish()`, to make sends use it. `get()` and every write but
`delete()` return the working copy: the draft while one exists, and the published copy otherwise.
`has_draft` says which. `getPublished()` returns the published copy, which is what a send uses.

```ts
// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const template = await client.templates.create({
  name: "Welcome email",
  subject: "Welcome, {{ first_name }}",
  from: { email: "hello@yourdomain.com", name: "Your App" },
  content: { html: "<p>Hello {{ first_name }}, welcome aboard.</p>" },
  publish: true,
});

// A field left out is not changed; null clears it. This change waits in the draft.
const updated = await client.templates.update(template.id, {
  subject: "Welcome to Your App, {{ first_name }}",
  preheader: null,
});
console.log("Template drafted.", { id: updated.id });

const working = await client.templates.get(template.id);
console.log("Working copy read.", { id: working.id });
await client.templates.publish(template.id);
```

- `content.markup` makes a `simple` template, `content.mjml` an `advanced` template and
  `content.html` an `html` template; a template with none of them must name its `editor`. The
  editor never changes after create.
- A `simple` design is read and written as AhaSend Markup (AhaML), which the AhaSend docs
  describe. A read of one template or version, and the answer to a write, give it in
  `content.markup`; when AhaML cannot be made, `markup` is `null` and `content.markup_error` says
  why. A write that carries `content.markup` answers with `markup_warnings`, and refused AhaML
  answers `400` (`AhaSendBadRequestError`) whose `errors` lists each problem with its `code`,
  `message` and, when it has a place, `line`, `column` and `path`.
- MJML is compiled in strict mode. Images and stylesheets must use `https://` URLs, such as
  `https://example.com/logo.png`, as the API cannot upload files; any other absolute URL, such as
  `http:`, `//`, `data:` or `cid:`, answers `400`. A URL that starts with a `{{ variable }}` is
  accepted.
- `content.text` is the plain text version. `null` makes it from the HTML. Left out beside a new
  `markup`, `mjml` or `html`, it keeps a custom text, which must still render; otherwise the text
  is made from the new HTML.
  A non-null `content` of `get()` can be sent back as it is, so a template read, changed and sent
  back to `update()` builds on what was read. While a draft exists, a design equal to the
  published copy's takes the published copy's stored design, and a draft that then equals the
  published copy is dropped. A `content` sent back is still checked, so a stored `simple` design
  that breaks a rule of AhaML, such as an image that is not an `https://` URL, is refused.
- The draft is shared with the dashboard, so `publish()` publishes changes made there too.
  `discardDraft()` drops the draft.
- `listVersions()` lists the published versions, newest first, without paging; a template keeps
  its 50 most recent versions. `getVersion()` returns one with its content, and `restoreVersion()` copies it
  into the draft, publishing it too with `{ publish: true }`.
- A write answers `503` with `Retry-After`, and writes nothing, when it keeps meeting other changes
  to the same template, or when the AhaML in `content.markup` cannot be read now because the
  service that reads it is down or busy. The SDK retries `discardDraft()`, and retries `create()`,
  `update()`, `publish()` and `restoreVersion()`, and `create()` and `update()` of
  `client.campaignTemplates` and `client.campaigns`, when they carry an idempotency key, which
  they do unless you turn `autoGenerate` off and pass none. You see the `503` only when the
  retries run out.
- Creating and changing templates needs `templates:write`, and `delete()` needs `templates:delete`.

## Manage campaigns

`client.campaignTemplates` holds the designs a campaign copies, and `client.campaigns` builds,
tests and sends marketing campaigns to lists and segments (see "Manage segments" for segment
audiences and exclusions). A campaign changes only while it is a `draft`;
`issues` says what it still needs, and `ready` is `true` once it has none.

```ts
// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const design = await client.campaignTemplates.create({
  name: "Monthly newsletter",
  content: {
    html: '<p>Hello {{ first_name }}.</p><p><a href="{{ unsubscribe_url }}">Unsubscribe</a></p>',
  },
});

const campaign = await client.campaigns.create({
  name: "October newsletter",
  subject: "What is new in October",
  preheader: "Three things we shipped this month",
  from: { email: "news@yourdomain.com", name: "Your App" },
  list_ids: ["00000000-0000-4000-8000-000000000010"],
  template_id: design.id,
});
console.log("Campaign drafted.", { id: campaign.id, issueCount: campaign.issues?.length ?? 0 });

await client.campaigns.test(campaign.id, { to: ["reviewer@yourdomain.com"] });
const accepted = await client.campaigns.send(campaign.id, { send_at: "2030-01-01T09:00:00Z" });
console.log("Campaign send accepted.", {
  status: accepted.status,
  warningCount: accepted.warnings.length,
});
```

- A campaign made from a campaign template copies its design; later changes to the template do not
  reach the campaign. The design can also come from `content` or an empty design of an `editor`,
  by the rules of "Manage templates". A `simple` design is written with `content.markup`, and a
  design saved later in the dashboard, also from an editor opened before the write, replaces it.
- `send()` moves the campaign to `validating`, and the same list validation and review as a send
  from the dashboard move it on; read `status` and `status_reason` with `get()`. A campaign with
  issues, or one the send's checks stop, answers `400` (`AhaSendBadRequestError`) whose `body` is
  a `CampaignNotReady` with the blocking `issues` when it has any. To change the send time,
  `unschedule()` the campaign, which works while it is `validating` or `scheduled` and has queued
  no mail, and send it again.
- `test()` sends the design to 1–5 addresses. The subject starts with `[TEST] `. An address that
  is one of your contacts gets that contact's fields; any other address gets placeholders. With
  `result_unknown: true` the test may have gone out: the mail server's answer was lost, or an
  earlier request with the same idempotency key did not finish, and this one sent nothing.
- The account can send 50 test emails a day (UTC), counted per address and shared with the
  dashboard. A test whose addresses would take the day's total over 50 is refused with `429`
  (`AhaSendRateLimitError`) and counts nothing, so a test to fewer addresses can still fit; its
  message currently reads `daily test send limit reached`. The SDK retries that `429` like any
  other, with the same addresses, and the count starts again when the UTC day changes.
- A change, delete, send or test of a campaign that is not a draft answers `409`
  (`AhaSendConflictError`), and so does an unschedule of a campaign in any other status than
  `validating` or `scheduled`, or of a scheduled campaign that has already queued mail.
- `getStats()` returns the live counters and the stored report, which is recounted from time to
  time, so read again later for new numbers. `recipients.list()` and `iterate()` take exactly one
  of `status` (a key of the report's `by_status`) or `bounce_classification`.
- Campaign templates need `templates:read`, `templates:write` or `templates:delete`. Campaigns need
  `campaigns:read`, `campaigns:write` or `campaigns:delete`, and `send()`, `unschedule()` and
  `test()` need `campaigns:send`.

## Manage segments

`client.segments` saves rules over the account's contacts: their fields, their list memberships,
and the campaigns they received, opened or clicked. AhaSend keeps a segment's members up to date as
that data changes, and a campaign can send to a segment or exclude it. A definition holds
conditions and groups of conditions, and a group holds conditions only. A condition on
`attributes.<key>` needs a contact field with that key. `preview()` tries a definition without
saving it, and `create()` saves it:

```ts
import type { SegmentDefinition } from "@ahasend/sdk";

const definition: SegmentDefinition = {
  schema_version: 1,
  match: "all",
  conditions: [
    { field: "list", op: "in", value: "00000000-0000-4000-8000-000000000010" },
    {
      match: "any",
      conditions: [
        { field: "attributes.country", op: "equal", value: "DE" },
        {
          field: "campaign_count",
          op: "opened_at_least",
          value: { count: 3, since: "90 days ago" },
        },
      ],
    },
  ],
};

const preview = await client.segments.preview({ definition, timezone: "Europe/Berlin" });
console.log("Definition previewed.", { count: preview.count, shown: preview.contacts.length });

// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const segment = await client.segments.create({
  name: "Engaged customers",
  definition,
  timezone: "Europe/Berlin",
});

// Later, when the segment is ready:
const detail = await client.segments.get(segment.id);
console.log("Segment read.", { marketableCount: detail.marketable_count });

// iterate() walks every page; list() reads one.
const members = await client.segments.contacts.list(segment.id, { limit: 100 });
console.log("Segment members read.", { count: members.data.length });

const segmentsOfContact = await client.contacts.segments.list("User+Tag@Example.COM");
console.log("Contact's segments read.", { count: segmentsOfContact.data.length });
```

A campaign sends to the lists in `list_ids` and the segments in `segment_ids`, less the contacts
of the lists in `exclude_list_ids` and the members of the segments in `exclude_segment_ids`:

```ts
const campaign = await client.campaigns.create({
  name: "November offer",
  list_ids: [],
  segment_ids: ["00000000-0000-4000-8000-000000000015"],
  exclude_list_ids: ["00000000-0000-4000-8000-000000000012"],
  exclude_segment_ids: ["00000000-0000-4000-8000-000000000016"],
});

// A field that is left out keeps its set; [] empties it.
const updated = await client.campaigns.update(campaign.id, { exclude_segment_ids: [] });
console.log("Campaign audience changed.", { excludedSegments: updated.exclude_segment_ids.length });

// Recipients of a sent campaign. list_name is null when the contact was sent to from a segment,
// and segment_id and segment_name then name the segment.
const recipients = await client.campaigns.recipients.list("00000000-0000-4000-8000-000000000014", {
  status: "Delivered",
});
const fromSegments = recipients.data.filter((recipient) => recipient.list_name === null);
console.log("Recipients read.", { segmentCount: fromSegments.length });
```

- `state` is `building` while the members are found: after `create()`, and after an `update()`
  that changes `definition` or `timezone`. A large account can take some minutes. A campaign that
  uses a segment cannot be sent until the segment is `ready`. While a segment is `building`,
  `segments.contacts` and `contacts.segments` may still answer by its previous rules. A `failed`
  segment has a `failure_reason`; any `update()`, `{}` included, builds it again.
- `member_count` and `segments.contacts` include every contact that matches the rules, whatever
  its consent. `marketable_count`, which only `get()` returns, counts the members a campaign to the
  segment alone would reach: enabled, not unsubscribed, not found invalid, and either confirmed on
  at least one list or on no list at all. It is `null` while the segment is not `ready`, and when
  they cannot be counted within 10 seconds. `preview()` returns `count`, the number of contacts
  the definition matches, and up to 10 of them; `count` is `null` when they cannot be counted
  within 10 seconds.
- `create()` and `preview()` refuse an empty `conditions`, at the root or in a group, with
  `AhaSendConfigurationError` before they send anything, and so does `update()` for a `definition`
  it is given. The API checks the rest and answers `400` (`AhaSendBadRequestError`) with a message
  that names each problem by its path, such as `conditions[3].value`.
- An audience needs at least one list or segment to send to, so `list_ids` can be `[]` with
  `segment_ids`. A campaign uses at most 50 lists and 10 segments, included and excluded together.
  A contact reached through a list and a segment gets one message, recorded under the list. An
  exclusion wins: a contact with any membership of an excluded list, whatever its status, gets no
  message, and neither does a member of an excluded segment. A list or segment cannot be both
  included and excluded.
- On `campaigns.update()`, each of `list_ids`, `segment_ids`, `exclude_list_ids` and
  `exclude_segment_ids` is left as it is when it is left out, and replaced when it is present, so
  `[]` empties it: `exclude_segment_ids: []` removes every segment exclusion. The result needs at
  least one list or segment to send to.
- `CampaignRecipient.list_name` is `string | null`. It is `null` when the contact was sent to from
  a segment, and then `segment_id` and `segment_name` name the segment, with its name as it was at
  the send.
- Scopes: `segments:read` to list and read segments, preview a definition, and list a segment's
  members or a contact's segments; `segments:write` to create and update segments; and
  `segments:delete` to delete them. `preview()`, `segments.contacts` and `contacts.segments` also
  need `contacts:read`.
- `create()` answers `409` (`AhaSendConflictError`) when the account already has 100 segments, or
  when a list or campaign that the definition names is being changed. Unlike most creates, that
  refusal is not stored for the idempotency key, so a retry with the same key runs again, for
  example after you delete a segment. A `409` for an earlier request with the same key that is
  still running is retried by the SDK with the same key, and surfaces as
  `AhaSendIdempotencyConflictError` only when the retries run out.
- `update()` answers `409` while the segment is being changed, and `delete()` while the segment is
  being changed or an unfinished campaign still needs it, as an included or an excluded segment.
  These refusals change nothing, and the SDK does not retry them; call again later, or after the
  campaign no longer needs the segment.
- `campaigns.create()`, `duplicate()` and an `update()` that changes the audience answer `409`
  while a segment of the audience is being rebuilt. The API does not store that refusal for the
  idempotency key, so a retry with the same key runs again: call again in a minute.
  `campaigns.delete()` of a campaign that a segment names in a `campaign` condition, and
  `lists.delete()` of a list that a segment names in a `list` condition, answer `409` with a
  message that names those segments.

## Sign-up forms and double opt-in

`client.forms` manages sign-up forms. A form has a draft and, after its first publish, a published
version, which its page and its embed show to visitors. `create()` and `update()` change the draft;
`publish()` puts it online:

```ts
// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const form = await client.forms.create({
  name: "Newsletter sign-up",
  language: "en",
  list_ids: ["00000000-0000-4000-8000-000000000010"],
  from: { email: "news@example.com", name: "Example News" },
  content: { heading: "Get our newsletter", privacy_url: "https://example.com/privacy" },
});

// An update changes only the fields that it names; null empties a text, a number, an array or a
// picture.
await client.forms.update(form.id, { design: { button: "#0b5fff", logo: null } });

// Add German, and turn on the unsubscribe page of the form's lists. An empty note hides its line.
await client.forms.update(form.id, {
  translations: { de: { content: { heading: "Abonniere unseren Newsletter" } } },
  unsubscribe_page: { enabled: true, texts: { heading: "Leave the newsletter?", note: "" } },
});

await client.forms.publish(form.id);
// While a content check reads the form, publish.status is "publishing"; read the form again.
const current = await client.forms.get(form.id);
console.log("Form read.", { id: current.id, publishStatus: current.publish?.status });

// The people who signed up with the form and have not confirmed yet.
for await (const _signup of client.forms.signups.iterate(form.id, { status: "waiting" })) {
  // Read last_confirmation_email to see whether the email went out. Do not log the address.
}
```

A list with `opt_in: "double"` names a live form in `form_id`. An add through the API to that list
sends the form's confirmation email, and the person joins when they confirm. Consent that your own
form or app collected goes with the add as `consent`, on any list, and becomes a consent record:

```ts
const list = await client.lists.create({
  name: "Newsletter",
  opt_in: "double",
  form_id: "00000000-0000-4000-8000-000000000021",
});

// A new member without a status is unconfirmed and gets the confirmation email.
const pending = await client.lists.contacts.upsert(list.id, "User+Tag@Example.COM");
if (pending.confirmation_email) {
  console.log("Confirmation email sent.", { contactId: pending.contact_id });
}

// A confirmed member with your own proof gets no email, and the proof is kept as a record.
const confirmed = await client.lists.contacts.upsert(list.id, "other@example.com", {
  subscription_status: "confirmed",
  consent: {
    given_at: "2026-12-01T09:30:00Z",
    text: "Yes, send me the monthly newsletter.",
    page_url: "https://example.com/join",
    ip: "203.0.113.7",
  },
});
if (confirmed.consent_record_id !== null) {
  const record = await client.consentRecords.get(confirmed.consent_record_id);
  console.log("Consent record read.", { id: record.id, listCount: record.lists.length });
}

for await (const _record of client.consentRecords.iterate({ email: "other@example.com" })) {
  // Keep each record as proof without logging its email, text, or IP address.
}
```

- `create()` needs `name`, `list_ids` and `from`, whose address is on a verified domain of the
  account. The fields that it leaves out come from the account's default unsubscribe page and from
  AhaSend's texts in the form's language. Without `language`, the form is in the default language
  that the default unsubscribe page has online, or in English. A new form is `off` and not
  published. An account has at most 100 forms.
- `update()` changes only the fields that it names. Each field of an object changes on its own and
  an array is replaced as a whole; `null` empties a text, a number, an array or a picture, and is
  refused for an object and a boolean. Visitors see a change after the next publish. A form that
  the checks refuse answers `400` (`AhaSendBadRequestError`) with a message that names every
  problem by its path, such as `content.privacy_url`.
- A form has at most 10 languages. `language` is its default, whose texts are in `content`, `texts`
  and `unsubscribe_page.texts`; `translations` holds the texts of the others, by language. A
  language that a request adds starts with AhaSend's texts in that language, and the texts that the
  request names take their place. `overline` and `notes` start empty, and the texts of a contact
  field start as those of the default language, so name these texts when your form has them. In an
  update, `null` for a language removes it; a create refuses
  it, as both refuse the default language in `translations`.
- A new `language` in an update makes a language of the form its default. A language that the form
  lacks is first added with AhaSend's texts. The texts of the old default language move to
  `translations`. This comes before the other fields of the request, so `content`, `texts` and
  `unsubscribe_page.texts` then change the texts of the new default language.
- `unsubscribe_page.enabled` gives the unsubscribe page of the form's lists the form's design and
  texts after a publish. A list uses the page of one form, the one that put it online first. A new
  form has it off. `texts` holds only the texts that the form changes; the others are those of the
  default unsubscribe page. In an update, `null` takes a text back to the default unsubscribe page,
  and an empty `overline` or `note` hides its line.
- A picture of the design, `design.image` and `design.logo`, is named by its address in the
  account's media library, in a request and in the answer. Upload pictures in the dashboard.
- `publish()` goes online at once when the form needs no content check, such as after a change of
  a color only. Otherwise `publish.status` is `publishing` until the check ends, and no webhook
  marks its end. After it, `publish` is `null` when the form went online, or shows `failed`,
  `not_run` or `changed` with the text that the editor shows. `blocked` marks a form that an admin
  blocked, which can't be published or turned on. A publish needs `content.privacy_url`.
- `urls`, `embed_code` and `html_code` are those of the published version, and of the draft before
  the first publish. `html_code` is in the form's default language.
- `forms.signups` reads the sign-ups of a form, newest first: `waiting` for a confirmation,
  `joined`, or `ended` once the consent ended for each list of the sign-up. Filter them by `email`,
  `status`, `from_time` and `to_time`, which are compared with the time of the sign-up. A `waiting`
  sign-up is deleted 21 days after the sign-up, at `expires_at`; the others stay for as long as
  their consent record, which has the same `id`, is kept. `last_confirmation_email` says whether
  the last confirmation email went out. Sign-ups hold people's addresses; do not log them.
- `opt_in: "single"` on a create or an update turns single opt-in on for a paid plan: people who
  send the form join at once, and the form keeps the label of the API key in
  `single_accepted_by`. Without a paid plan it answers `403` (`AhaSendPermissionError`) and saves
  nothing.
- `turnOff()` and `delete()` of a form that a `double` list uses answer `409`
  (`AhaSendConflictError`) until the list changes, and `turnOn()` of a form that was never
  published answers `409`. `turnOn()` of a form whose published version the checks of a publish
  refuse answers `400` (`AhaSendBadRequestError`) with a message that names its problems; fix
  them in the draft and publish again. A write to a form while it is being changed answers `409`
  too; try again in a moment. The form writes take an idempotency key, and the API stores only a
  2xx for it, so a retry with the same key after a `4xx` runs again.
- A list's `opt_in` is for adds through the API only: imports, automations and the dashboard add
  contacts as `confirmed` on any list. An add to a `double` list may send the confirmation email,
  as the table below shows, and `confirmation_email` in the answer says for each contact whether
  it goes out. `batchAdd()` takes `subscription_status` and `consent` per entry, and never
  changes a member who is on the list already.
- `lists.create()` and `lists.update()` answer `409` for a form that is not live; the message
  says to turn the form on or publish it first. For a form that AhaSend blocked, the message says
  that it breaks the Terms of Use: contact support about it. An add that would send the email
  while the form is off, or while the domain of its sender is gone or not verified, answers `409`,
  and `batchAdd()` then refuses the whole request. These `409`s of `lists.create()` and
  `batchAdd()` are not stored for the idempotency key, so the same request with the same key runs
  again once the form can be used. No email goes out to a contact that you blocked, that reported
  spam, or that said a sign-up was not theirs, nor more than a few a day to one address. A key
  whose sending mode is sandbox sends the confirmation emails to the sandbox.
- `consent` goes only with `subscription_status: "confirmed"`. The same contact, list, time and
  text make one record, and a repeat answers with its ID in `consent_record_id`. `consent` for a
  contact who unsubscribed from everything answers `409` on `upsert()`; subscribe them again
  first.
- A consent record never changes; only the end of each list's consent is added, in `lists`. It is
  kept until the end of the third year after the year in which the consent ended for its last
  list, also when the contact is deleted, and it is deleted only on the consent records page of
  the dashboard.
- `consentRecords.list()` and `iterate()` filter by `email`, `contact_id`, `list_id`, `form_id`,
  `from_time` and `to_time`; a record has all that the filters name. An ID that is
  `undefined`, or `null` in JavaScript, filters nothing, so check an ID that can be missing, such as
  `contact_id` of a `waiting` sign-up, before you pass it on: otherwise you read the records of the
  whole account. An ID that is an empty string answers `400`. `from_time` and `to_time` are compared
  with `created_at`, when the sign-up was stored. A confirmation does not change it, and a person can
  confirm for 21 days, so go back 21 days to read only the new records.
- Scopes: `forms:read` to list and read forms, `forms:write` to create, change, publish and turn
  them on and off, and `forms:delete` to delete them. The sign-ups of a form need `forms:read` and
  `contacts:read`, and consent records need `contacts:read`. An add to a `double` list needs only
  `lists:write`, and sends the confirmation emails.

An add through the API to a `double` list:

| `subscription_status` of the add | New on the list                       | Already on the list                                                            |
| -------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| Left out                         | `unconfirmed`, and the email goes out | Stays as it is, no email                                                       |
| `unconfirmed`                    | `unconfirmed`, and the email goes out | Changes to `unconfirmed`, and the email goes out; no email when it already was |
| `confirmed`                      | `confirmed`, no email                 | Changes to `confirmed`, no email                                               |

`unsubscribed` sends no email.

## Contact fields

`client.contactFields` manages the account's contact fields. A contact field is a key of a
contact's `attributes`, with a label and a type: `string`, `number`, `boolean`, `date` or
`timestamp`. The type sets how the values are stored, and segment and automation conditions compare
the field by it.

```ts
// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
await client.contactFields.create({ key: "plan_tier", label: "Plan tier", type: "string" });

// Contacts hold the field's values in `attributes`, under its key.
await client.contacts.update("User+Tag@Example.COM", { attributes: { plan_tier: "pro" } });

// Only the label changes; the key and the type never do.
const field = await client.contactFields.update("plan_tier", { label: "Subscription plan" });
const fields = await client.contactFields.list();
console.log("Contact fields read.", { count: fields.data.length });

await client.contactFields.delete(field.key);
```

- A key is 1–50 lower-case letters, numbers and underscores, and starts with a letter or an
  underscore, so an email can print it. It cannot be another field's key, another field's label in
  lower case with spaces as underscores, the key of a deleted field whose values are still being
  removed, or a reserved key, which names built-in contact data or data that emails use: `and`,
  `created_at`, `else`, `email`, `events`, `external_id`, `false`, `first_name`, `if`, `in`, `is`,
  `language`, `last_name`, `maily_item`, `none`, `not`, `one_click_unsubscribe_url`, `or`,
  `status`, `steps`, `subscriber_id`, `trigger`, `true`, `unsubscribe_link`, `unsubscribe_url`,
  `view_browser_link` and `view_browser_url`.
- A label is 1–50 letters, numbers, underscores and spaces. A field created without one takes its
  key as its label.
- A field's key and type never change: `update()` changes only the label. To change the type,
  delete the field and create it again.
- `delete()` removes the field at once, and its values from every contact in the background. Until
  that is done, its key cannot be used for a new field. Emails that print the field print an empty
  value.
- `delete()` of a field that a segment or an automation uses answers `409`
  (`AhaSendConflictError`), with a message that names them.
- An account has at most 100 contact fields. `create()` answers `409` when it has them all, or when
  the key or the label clashes, and `update()` answers `409` when the new label clashes. Unlike most
  creates, the `409` of `create()` is not stored for the idempotency key, so a retry with the same
  key runs again, for example after you delete a field.
- Scopes: `contact-fields:read` to list and read fields, `contact-fields:write` to create them and
  change their labels, and `contact-fields:delete` to delete them.

## Send events

`client.events` stores custom events of contacts, such as `order.created`, each with an optional
`data` object. An automation's run starts, waits for or ends on an event (see "Manage
automations"). `client.events.names` saves the types of the fields of an event's `data`.

```ts
// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const receipt = await client.events.send({
  event: "order.created",
  email: "person@example.com",
  data: { order_id: "A-1001", total: 49.9 },
});
console.log("Event stored.", { id: receipt.id, contactId: receipt.contact_id });

const batch = await client.events.sendBatch({
  data: [
    { event: "order.created", email: "ada@example.com", data: { order_id: "A-1002" } },
    {
      event: "order.created",
      external_id: "user_1042",
      email: "grace@example.com",
      data: { order_id: "A-1003" },
    },
  ],
});
// A 202 still carries per-event failures: `batch.data` holds one result per event, in order.
const failures = batch.data.filter(({ outcome }) => outcome === "failed");
console.log("Event batch stored.", { failedCount: failures.length });

// Save the types of the event's fields, before or after its first event.
await client.events.names.save("order.created", {
  fields: { order_id: "string", total: "number" },
});

// list() reads one page, iterate() walks them all; name a contact, an event name, or both.
const events = await client.events.list({ email: "User+Tag@Example.COM", event: "order.created" });
console.log("Events read.", { count: events.data.length });
```

- Name the contact with `contact_id` alone, or with `email`, `external_id` or both. An `email` that
  the account does not have makes the contact, enabled and on no list, with the event's
  `external_id` when it has one; an `external_id` that the account does not have needs an `email`
  too. An event never changes a contact that exists.
- An event name is 1–100 letters, digits, dots, underscores, colons and hyphens, starts with a
  letter or a digit, and cannot start with `contact.`, `segment.`, `message.`, `domain.` or
  `suppression.`. A value that changes from event to event, such as an order ID, belongs in `data`,
  not in the name.
- `data` is a JSON object of at most 32,768 bytes as stored, nested at most 10 levels deep. A
  request body over 64,000 bytes for `send()`, or over 500,000 bytes for `sendBatch()`, answers
  `413` (`AhaSendAPIError` with `status` 413).
- `occurred_at` says when the event happened, at most 5 minutes ahead of the server's time; left
  out, it is the time the event was received. An event that happened more than 72 hours ago is
  stored without dispatch: it starts, wakes and ends no run, `dispatched` is `false`, and its batch
  outcome is `stored_not_dispatched`.
- A refused event answers `400` with the reason, and nothing of it is stored. `sendBatch()` takes
  1–100 events and checks each one alone, so a refused event does not stop the others: the answer
  gives each event's `outcome` and `id`, or the `reason` it failed, in the order of the request. An
  empty `data` is refused with `AhaSendConfigurationError` before anything is sent.
- The idempotency key stores the events at most once, and stores and replays the `202` and the
  `400`. A batch over the account's batch request rate answers `429` (`AhaSendRateLimitError`) with
  `Retry-After`, and the SDK retries it after that delay with the same key. Send an event that
  failed because of an error in AhaSend again in a new request, with a new key.
- `list()` and `iterate()` need a contact, named by one of `contact_id`, `email` and `external_id`,
  an event name, or both, and give the latest received first. A contact that the account does not
  have answers `404`. A read that takes more than 15 seconds answers `503` (`AhaSendServerError`),
  which the SDK retries; narrow the window with `from_time` and `to_time`. Events are kept 180 days.
- `names.save()` gives each field of an event's `data` a type: `string`, `number`, `boolean` or
  `date`. Each later event of the name stores those fields as their types, and an event with a
  value that does not fit is refused; events stored before stay as they are. The types replace all
  the types that the name had. No event needs a saved name.
- `names.list()` returns the account's event names, the ones it has events of and the ones it
  saved, each with its field types and, in `last_event_on`, the day of its last event. An account
  has at most 500 names, the saved ones included, and an event with a new name is refused when it
  has them all.
- `names.delete()` deletes a name without a `last_event_on`: a saved name that has had no event, or
  whose last event was removed after the 180 days. A name with a last event answers `409`
  (`AhaSendConflictError`), with a message that says when it can be deleted; deleting the contact
  does not clear the day of the last event.
- Scopes: `events:send` to send events; `events:read` and `contacts:read` to list them;
  `events:read` to read event names, `events:write` to save them and `events:delete` to delete them.

## Manage automations

`client.automations` runs a series of steps for one contact at a time: it sends email, waits,
checks conditions, waits for events and writes the contact. A custom event, a change of a list
membership, a segment's entry or exit, or a new contact starts a run. `create()` and `update()`
write the draft, and `publish()` makes it the version that new runs start on:

```ts
import type { AutomationDefinition } from "@ahasend/sdk";

const definition: AutomationDefinition = {
  schema_version: 1,
  triggers: [{ type: "event", event: "order.created" }],
  entry: { mode: "every_time", key: "trigger.data.order_id" },
  start: "confirm",
  steps: [
    {
      id: "confirm",
      type: "send_email",
      config: {
        template_id: "00000000-0000-4000-8000-000000000009",
        domain_id: "00000000-0000-4000-8000-000000000020",
        from: "orders",
        from_name: "Example Shop",
      },
      next: { default: "wait" },
    },
    { id: "wait", type: "delay", config: { duration: "3d" }, next: { default: "delivered" } },
    {
      id: "delivered",
      type: "wait_for_event",
      config: { event: "order.delivered", timeout: "7d" },
      next: { timeout: "late" },
    },
    {
      id: "late",
      type: "add_to_list",
      config: { list_id: "00000000-0000-4000-8000-000000000010" },
    },
  ],
};

// The SDK sends a fresh Idempotency-Key automatically and reuses it on its own retries.
const automation = await client.automations.create({
  name: "Order follow-up",
  type: "transactional",
  timezone: "Europe/Berlin",
  definition,
});
// A draft can be unfinished: `problems` names what a publish refuses, each by its path.
console.log("Automation drafted.", {
  id: automation.id,
  problemCount: automation.problems?.length ?? 0,
});

// With ifRevision, a save that came after this read makes the publish answer 412.
const published = await client.automations.publish(automation.id, {
  ifRevision: automation.revision,
});
// A publish that waits for the content checks of its emails leaves the draft `validating`.
console.log("Automation published.", { id: published.id, status: published.draft?.status });

// An event of the trigger now starts a run for its contact.
await client.events.send({
  event: "order.created",
  email: "person@example.com",
  data: { order_id: "A-1001" },
});

// A test run acts for real on its contact; with sandbox, its emails are not delivered.
const run = await client.automations.test(automation.id, {
  version: "published",
  email: "User+Tag@Example.COM",
  data: { order_id: "A-1002" },
  sandbox: true,
});

// Run this later, once the test run has moved on to the delay step and waits on its clock there.
const current = await client.automations.runs.get(automation.id, run.id);
if (current.step_id === "wait" && current.clock_wake_at !== null) {
  await client.automations.runs.skipWait(automation.id, run.id, { step_id: "wait" });
}
```

- `type` is `marketing` or `transactional`, and cannot change after the first publish. A
  `marketing` automation sends campaign templates on the marketing path, with an unsubscribe link,
  to contacts who may get marketing email; a `transactional` one sends transactional templates, as
  a template message is sent. Either can send an email that was made in the dashboard for the
  automation.
- The API checks a definition, and the SDK checks none of it. A definition with a fault of
  structure, such as a `next` that names no step, answers `400` with a message that names each
  fault by its path. Any other definition is saved as a draft, an unfinished one too, and
  `problems` names what it lacks and what a publish refuses, up to 1,000, with `problems_total`
  counting them all. `create()`, `update()` and `get()` give `problems`; every other method gives
  `null`.
- `publish()` makes the draft the version that new runs start on; the version it replaces is
  `retired`, and its live runs finish on it. A draft with any problem answers `400`, and an
  automation without a draft answers `409`. `versions.list()` and `iterate()` page through the
  draft, the published version and the retired versions, newest first, at most 20 to a page.
- A marketing automation with an email step waits for the content checks of its emails:
  `publish()` answers `202` and returns the automation with `draft.status` `validating` until they
  pass, and `withResponse()` gives the status. When a check fails, the version is a `draft` again,
  and its `check_note` names the email step and what to do.
- `revision` is 1 for a new automation, and each `update()` raises it by one. Pass it as
  `ifRevision` to `update()` and `publish()`, which the SDK sends as the `If-Match` header: when a
  save came after your read, the API answers `412` (`AhaSendAPIError` with `status` 412) and
  changes nothing, so read the automation again. The SDK retries an `update()` after a 5xx or a lost
  answer, so a retry whose first attempt went through also answers `412`. `defaultHeaders` and
  `options.headers` cannot set `If-Match`.
- `state` is `draft` until the first publish makes it `active`. `pause()` makes it `paused`: no run
  starts, and each live run holds in its step until `resume()` makes it `active` again. `stop()`
  makes it `stopped`: no run starts, and the live runs go on to their end. An event while the
  automation is `paused` or `stopped` starts no run, also after a resume. `cancelRuns()` ends every
  live run as `cancelled`, test runs included, and leaves the state as it is.
- `delete()` of an automation with live runs, test runs included, answers `409`: cancel them, or
  wait for them to end, first.
- `test()` starts a test run of the draft or the published version for one contact, named by one
  of `contact_id`, `email` and `external_id`, also when the automation is not `active`. A test run
  acts for real on that contact, and counts in no entry rule and no usage. With `sandbox: true`, its
  emails are sandbox messages, which are not delivered. Its clock moves only with
  `runs.skipWait()`, which ends the wait that the run waits in, and `runs.sendEvent()` gives a run
  at a `wait_for_event` step the event that it waits for. Both name the step that the run is at, so
  a request sent again after the run moved on answers `409` and changes nothing. A test run that
  stays in one step for 7 days ends as `cancelled`.
- A test of a marketing draft counts its emails against the account's daily test emails, which
  campaign tests count too, unless it is a sandbox test. A test that would go over them answers
  `429` (`AhaSendRateLimitError`), which the SDK retries with the same key.
- `preview()` counts, per trigger of a definition, the stored events of a window of at most 30 days
  that the trigger matches, and the runs that the entry rule would have started from them.
  `simulate()` runs a definition for one contact without acting: it stores no run, sends no email,
  changes no contact or list, and jumps over each wait. Neither saves anything, and neither takes an
  idempotency key, so the SDK sends each once; `simulate()` answers `503` (`AhaSendServerError`)
  when it cannot read the contact's events within 15 seconds.
- `getStats()` gives the numbers of each step, of the runs that are not test runs: the visits by
  exit, outcome and cause, the runs in the step now, the runs that entered it, and the email counts
  of a `send_email` step. `from_time` and `to_time` bound every number but the runs in the step now.
- `runs.list()` and `iterate()` page through an automation's runs, newest first, test runs
  included, and take a `status` filter; `runs.get()` returns one run with its step visits, and
  `runs.cancel()` ends a live run as `cancelled`. `client.contacts.automationRuns.list()` pages
  through one contact's runs in every automation, by UUID or raw email. A run is kept 30 days after
  it ends.
- A write while the automation is being changed answers `409` (`AhaSendConflictError`) and changes
  nothing; call again in a moment. A `pause()`, `resume()` or `stop()` that the automation's state
  does not take, and a `runs.cancel()` of a run that has ended, answer `409` too. The SDK does not
  retry these refusals.
- An account has at most 100 automations, deleted ones not counted. `create()` answers `409` when
  it has them all, and `test()` answers `409` when the version is missing or the run cannot start
  for the contact. Like every 4xx of these two methods, the refusal is not stored for the
  idempotency key, so a retry with the same key runs again.
- A domain, template, campaign template, campaign, list, segment or contact field that a draft or a
  published version uses cannot be deleted: its `delete()` answers `409` with a message that names
  the automations.
- Scopes: `automations:read` to list and read automations, their versions and their statistics;
  `automations:write` to create, change, publish, control and test them and to cancel and move
  runs; and `automations:delete` to delete them. Reading runs, `preview()` and `simulate()` need
  `automations:read` and also `contacts:read`, and `test()` needs `automations:write` and also
  `contacts:read`.

## Domain sending type and pauses

Every domain has a `sending_type`, `transactional` or `marketing`, which affects its
deliverability: marketing email sent from a transactional domain can get the account paused.
`domains.create()` makes a transactional domain unless you pass `sending_type`, and
`domains.update()` leaves the type unchanged unless you pass it; a change applies to new messages
within five minutes. `domains.list()` and `iterate()` filter on it:

```ts
const created = await client.domains.create({
  domain: "news.example.com",
  sending_type: "marketing",
});
console.log("Marketing domain created.", { id: created.id });

const page = await client.domains.list({ sending_type: "marketing" });
// pause_reason is an open set: bounce_rate today, possibly more later.
const paused = page.data.filter((domain) => domain.paused);
console.log("Marketing domains listed.", { pausedCount: paused.length });
```

- AhaSend can pause sending from one domain while the account's other domains keep sending.
  `paused` is then `true`, `paused_at` says when, and `pause_reason` says why. `bounce_rate` means
  too many recent emails from the domain bounced; treat any other value as a reason added after
  this release. While a domain is paused, a send from it answers `403` (`AhaSendPermissionError`;
  a sandbox send is still accepted), and so does deleting it.
- A parent account lifts the pause on a sub-account's domain with
  `client.subAccounts.unpauseDomain(subAccountId, domain)`, which needs `sub-accounts:suspend` and
  returns the domain. It is idempotent: a domain that is not paused is returned unchanged. The
  change can take some minutes to apply to new email, and the call is not retried automatically.
- `subAccounts.suspend()` and `unsuspend()` pause and resume a whole sub-account. A paused
  sub-account has `status: "suspended"`.

## Email statistics

`client.statistics.emails()` returns the email counts of the account, or of each of its domains,
in hourly, daily, weekly or monthly UTC periods, for any time in the account's history. The counts
cover transactional, campaign, automation and inbound mail. `totals` covers the whole request, and
`data` has one row for each period:

```ts
const report = await client.statistics.emails({
  from_time: "2026-08-01T00:00:00Z",
  to_time: "2026-11-01T00:00:00Z",
  group_by: "month",
});
console.log("Email statistics loaded.", {
  periods: report.data.length,
  delivered: report.totals.delivered_count,
});
```

With `breakdown: "domain"`, `data` has the rows of each domain, and a response is one page of up to
`limit` domains (default 25, at most 50). `client.statistics.emailsPages()` reads every page and
yields each whole response, `totals` included. It throws when a page has another range than the
first page, so pass a `to_time` that is not in the future for a walk of many pages:

```ts
for await (const _page of client.statistics.emailsPages({
  group_by: "month",
  breakdown: "domain",
})) {
  // Each page has the rows of up to 25 domains, and the totals of the whole request.
}
```

- `deferred_count`, `opened_count` and `clicked_count` count events, and one message can add more
  than one, so they differ from the same fields of `statistics.deliverability()`, which counts
  messages. Opens and clicks are not fully accurate; AhaSend makes a reasonable effort to filter
  out bots and scanners.
- A range can be at most 31 days for `group_by: "hour"`, 366 days for `day` and `week`, and 5
  calendar years for `month`; a longer range answers `400` (`AhaSendBadRequestError`).
- The key needs `statistics:read:all` or at least one `statistics:read:{domain}` scope, and must be
  able to read every domain in `sender_domain`. Without `sender_domain`, a key with domain scopes
  reads the domains named in its scopes.

## License

[MIT](https://github.com/AhaSend/ahasend-ts/blob/main/LICENSE)
