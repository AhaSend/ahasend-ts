import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendClient } from "../src/client.js";
import {
  AhaSendAPIError,
  AhaSendConfigurationError,
  AhaSendConflictError,
  AhaSendIdempotencyConflictError,
  AhaSendRateLimitError,
  AhaSendServerError,
} from "../src/errors.js";
import type { AutomationDefinition } from "../src/resources/automation-definition.js";
import type { AutomationRun, AutomationRunDetail } from "../src/resources/automation-runs.js";
import type { AutomationVersion } from "../src/resources/automation-versions.js";
import type {
  Automation,
  AutomationSimulation,
  AutomationStatistics,
  CreateAutomationRequest,
} from "../src/resources/automations.js";
import type { RetryEvent } from "../src/telemetry.js";
import {
  ACCOUNT_ID,
  AUTOMATION_ID,
  AUTOMATION_RUN_ID,
  captureFetch,
  makeClient,
} from "./helpers/resource-call.js";

const AUTOMATION_PATH = `/v2/accounts/${ACCOUNT_ID}/automations`;
const CONTACT_ID = "16161616-1616-4616-8616-161616161616";
const VERSION_ID = "19191919-1919-4919-8919-191919191919";
const RAW_EMAIL = "User+Tag/Segment%50@Example.COM";
const ENCODED_EMAIL = "User%2BTag%2FSegment%2550%40Example.COM";

const DEFINITION = {
  schema_version: 1,
  triggers: [
    {
      type: "event",
      event: "order.created",
      filter: {
        match: "all",
        conditions: [{ field: "event.data.total", op: "greater", value: 50 }],
      },
    },
  ],
  entry: { mode: "every_time", key: "trigger.data.order_id" },
  start: "wait",
  steps: [
    { id: "wait", type: "delay", config: { duration: "1d" }, next: { default: "await" } },
    {
      id: "await",
      type: "wait_for_event",
      config: {
        event: "order.delivered",
        timeout: "1d",
        filter: {
          match: "all",
          conditions: [
            { field: "event.data.order_id", op: "equal", value: { path: "trigger.data.order_id" } },
          ],
        },
      },
      next: { received: "done", timeout: "done" },
    },
    { id: "done", type: "exit", config: { reason: "Followed up" } },
  ],
} as const satisfies AutomationDefinition;

const VERSION = {
  object: "automation_version",
  id: VERSION_ID,
  number: 1,
  status: "draft",
  definition: DEFINITION,
  check_note: null,
  created_at: "2026-12-01T10:00:00Z",
  published_at: null,
} as const satisfies AutomationVersion;

const AUTOMATION = {
  object: "automation",
  id: AUTOMATION_ID,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  name: "Order follow-up",
  type: "transactional",
  state: "draft",
  timezone: "UTC",
  revision: 1,
  active_since: null,
  published: null,
  draft: VERSION,
  problems: [],
  problems_total: 0,
} as const satisfies Automation;

const RUN = {
  object: "automation_run",
  id: AUTOMATION_RUN_ID,
  automation_id: AUTOMATION_ID,
  version_id: VERSION_ID,
  contact_id: CONTACT_ID,
  status: "active",
  reason: null,
  step_id: "wait",
  test: true,
  sandbox: true,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  entered_step_at: "2026-12-01T10:00:00Z",
  wake_at: null,
  clock_at: "2026-12-01T10:00:00Z",
  clock_wake_at: "2026-12-02T10:00:00Z",
  ended_at: null,
  trigger: {
    type: "event",
    event: "order.created",
    event_id: null,
    occurred_at: "2026-12-01T10:00:00Z",
    data: { order_id: "A-1001" },
  },
} as const satisfies AutomationRun;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function page(data: unknown[], pagination: Record<string, unknown>): Response {
  return json({ object: "list", data, pagination });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

function retryingClient(fetch: typeof globalThis.fetch, retries: RetryEvent[] = []): AhaSendClient {
  return new AhaSendClient({
    apiKey: "aha-sk-test",
    accountId: ACCOUNT_ID,
    baseUrl: "https://api.test",
    fetch,
    retry: { maxRetries: 1, baseDelayMs: 3, maxDelayMs: 20, jitter: false },
    hooks: { onRetry: (event) => void retries.push(event) },
  });
}

describe("AutomationsClient", () => {
  it("list() sends one cursor and the limit, and returns automations", async () => {
    const { fetch, calls } = captureFetch(() =>
      page([AUTOMATION], { has_more: true, next_cursor: "next", previous_cursor: null }),
    );

    const result = await makeClient(fetch).automations.list(
      { limit: 25, before: "previous-page" },
      { headers: { "x-trace-id": "automations-1" } },
    );

    expect(calls[0]!.operationId).toBe("getAutomations");
    expect(calls[0]!.method).toBe("GET");
    expect(new URL(calls[0]!.url).pathname).toBe(AUTOMATION_PATH);
    expect(new URL(calls[0]!.url).search).toBe("?limit=25&before=previous-page");
    expect(calls[0]!.headers["x-trace-id"]).toBe("automations-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(result.data[0]).toEqual(AUTOMATION);
    expectTypeOf(result.data[0]!).toEqualTypeOf<Automation>();
  });

  it("list() and getStats() send no query at all when the caller passes none", async () => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));
    const client = makeClient(fetch);

    await client.automations.list();
    await client.automations.getStats(AUTOMATION_ID);

    expect(calls.map(({ url }) => new URL(url).search)).toEqual(["", ""]);
    expect(new URL(calls[1]!.url).pathname).toBe(`${AUTOMATION_PATH}/${AUTOMATION_ID}/statistics`);
  });

  it("iterate() follows next_cursor and keeps the limit on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page(
        [{ ...AUTOMATION, name: `automation-${index}` }],
        index === 0 ? { has_more: true, next_cursor: "second-page" } : { has_more: false },
      ),
    );
    const names: string[] = [];

    for await (const automation of makeClient(fetch).automations.iterate({ limit: 1 })) {
      names.push(automation.name);
    }

    expect(names).toEqual(["automation-0", "automation-1"]);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?limit=1",
      "?limit=1&after=second-page",
    ]);
  });

  it("create() sends the definition with the caller's idempotency key", async () => {
    const { fetch, calls } = captureFetch(() => json(AUTOMATION, 201));
    const body: CreateAutomationRequest = {
      name: "Order follow-up",
      type: "transactional",
      timezone: null,
      definition: DEFINITION,
    };

    const automation = await makeClient(fetch).automations.create(body, {
      idempotencyKey: "automation-create-1",
    });

    expect(calls[0]!.operationId).toBe("createAutomation");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}`);
    expect(calls[0]!.headers["idempotency-key"]).toBe("automation-create-1");
    expect(JSON.parse(calls[0]!.body!)).toEqual(body);
    expect(automation.problems).toEqual([]);
  });

  it("create() and test() retry a 5xx with the key they generated", async () => {
    const responses = [
      json({ message: "bad gateway" }, 502),
      json(AUTOMATION, 201),
      json({ message: "bad gateway" }, 502),
      json(RUN, 201),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const client = retryingClient(fetch);

    await client.automations.create({ name: "Retried", type: "marketing" });
    await client.automations.test(AUTOMATION_ID, { version: "draft", email: "a@example.com" });

    expect(calls.map(({ operationId }) => operationId)).toEqual([
      "createAutomation",
      "createAutomation",
      "testAutomation",
      "testAutomation",
    ]);
    for (const [first, second] of [
      [calls[0]!, calls[1]!],
      [calls[2]!, calls[3]!],
    ] as const) {
      expect(first.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
      expect(second.headers["idempotency-key"]).toBe(first.headers["idempotency-key"]);
    }
  });

  it.each([
    [
      "create()",
      (client: AhaSendClient, options: { retry?: false }) =>
        client.automations.create({ name: "One too many", type: "marketing" }, options),
    ],
    [
      "test()",
      (client: AhaSendClient, options: { retry?: false }) =>
        client.automations.test(AUTOMATION_ID, { version: "published" }, options),
    ],
  ])("%s maps a refusal and an in-progress key to different 409 errors", async (_label, call) => {
    const responses = [
      json({ message: "The automation has no published version." }, 409),
      json({ message: "request in progress" }, 409, {
        "idempotent-replayed": "false",
        "retry-after": "2",
      }),
    ];
    const { fetch } = captureFetch((_call, index) => responses[index]!);
    const client = makeClient(fetch);

    const refused = await rejectionOf(call(client, {}));
    // The client retries an in-progress key, so this call turns retries off.
    const inProgress = await rejectionOf(call(client, { retry: false }));

    expect(refused).toBeInstanceOf(AhaSendConflictError);
    expect(refused).not.toBeInstanceOf(AhaSendIdempotencyConflictError);
    expect(inProgress).toBeInstanceOf(AhaSendIdempotencyConflictError);
    expect((inProgress as AhaSendIdempotencyConflictError).retryAfterSeconds).toBe(2);
  });

  it("preview() and simulate() post without a key and are not retried", async () => {
    const simulation = {
      object: "automation_simulation",
      status: "exited",
      reason: "Followed up",
      steps: [
        {
          step_id: "done",
          step_type: "exit",
          entered_at: "2026-12-02T10:00:00Z",
          left_at: "2026-12-02T10:00:00Z",
          exit: null,
          outcome: "exited",
          cause: "exit_step",
          event: null,
          detail: null,
        },
      ],
      data: {},
    } as const satisfies AutomationSimulation;
    const responses = [
      json({ object: "automation_preview", from_time: "a", to_time: "b", triggers: [] }),
      json(simulation),
      json({ message: "bad gateway" }, 502),
      json({ message: "The contact's events could not be read within 15 seconds" }, 503),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const client = retryingClient(fetch);
    const preview = { type: "transactional", definition: DEFINITION } as const;
    const simulate = { ...preview, email: "a@example.com", data: { order_id: "A-1" } };

    await client.automations.preview(preview);
    const simulated = await client.automations.simulate(simulate);
    const previewFailure = await rejectionOf(client.automations.preview(preview));
    const simulateFailure = await rejectionOf(client.automations.simulate(simulate));

    expect(calls.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
      `POST ${AUTOMATION_PATH}/preview`,
      `POST ${AUTOMATION_PATH}/simulate`,
      `POST ${AUTOMATION_PATH}/preview`,
      `POST ${AUTOMATION_PATH}/simulate`,
    ]);
    expect(calls.every(({ headers }) => !("idempotency-key" in headers))).toBe(true);
    expect(JSON.parse(calls[1]!.body!)).toEqual(simulate);
    expect(simulated.status).toBe("exited");
    expect(simulated.steps[0]).toMatchObject({
      outcome: "exited",
      cause: "exit_step",
      event: null,
    });
    expect(previewFailure).toMatchObject({ status: 502 });
    expect(simulateFailure).toBeInstanceOf(AhaSendServerError);
  });

  it("get() addresses the automation UUID and refuses another value before dispatch", async () => {
    const { fetch, calls } = captureFetch(() => json(AUTOMATION));
    const client = makeClient(fetch);

    const automation = await client.automations.get(AUTOMATION_ID);

    expect(calls[0]!.operationId).toBe("getAutomation");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}`);
    expect(automation.draft?.definition).toEqual(DEFINITION);
    expect(() => client.automations.get("../events")).toThrow(/expected uuid/);
    expect(calls).toHaveLength(1);
  });

  it("update() sends ifRevision as a quoted If-Match and the body as given", async () => {
    const { fetch, calls } = captureFetch(() => json({ ...AUTOMATION, revision: 8 }));

    const automation = await makeClient(fetch).automations.update(
      AUTOMATION_ID,
      { name: "Renamed", definition: null },
      { ifRevision: 7, headers: { "x-trace-id": "update-1" } },
    );

    expect(calls[0]!.operationId).toBe("updateAutomation");
    expect(calls[0]!.method).toBe("PUT");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}`);
    expect(calls[0]!.headers["if-match"]).toBe('"7"');
    expect(calls[0]!.headers["x-trace-id"]).toBe("update-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBe('{"name":"Renamed","definition":null}');
    expect(automation.revision).toBe(8);
  });

  it("update() and publish() send no If-Match without ifRevision", async () => {
    const { fetch, calls } = captureFetch(() => json(AUTOMATION));
    const client = makeClient(fetch);

    await client.automations.update(AUTOMATION_ID, {});
    await client.automations.update(AUTOMATION_ID, {}, { ifRevision: undefined });
    await client.automations.publish(AUTOMATION_ID);
    await client.automations.publish(AUTOMATION_ID, { ifRevision: undefined });

    expect(calls).toHaveLength(4);
    for (const call of calls) expect(call.headers).not.toHaveProperty("if-match");
  });

  it("update() maps a stale revision to a 412 API error", async () => {
    const { fetch } = captureFetch(() => json({ message: "precondition failed" }, 412));

    const error = await rejectionOf(
      makeClient(fetch).automations.update(AUTOMATION_ID, { name: "Stale" }, { ifRevision: 2 }),
    );

    expect(error).toBeInstanceOf(AhaSendAPIError);
    expect((error as AhaSendAPIError).status).toBe(412);
  });

  it.each<[string, unknown]>([
    ["zero", 0],
    ["a negative number", -1],
    ["a fraction", 1.5],
    ["a string", "3"],
    ["an unsafe integer", Number.MAX_SAFE_INTEGER + 1],
  ])("update() and publish() refuse an ifRevision that is %s before dispatch", (_label, value) => {
    const { fetch, calls } = captureFetch();
    const client = makeClient(fetch);
    const options = { ifRevision: value } as never;

    expect(() => client.automations.update(AUTOMATION_ID, {}, options)).toThrow(
      AhaSendConfigurationError,
    );
    expect(() => client.automations.publish(AUTOMATION_ID, options)).toThrow(
      "`request options.ifRevision` must be a positive whole number",
    );
    expect(calls).toHaveLength(0);
  });

  it("update() and publish() refuse options that are not a plain object before dispatch", () => {
    const { fetch, calls } = captureFetch();
    const client = makeClient(fetch);

    for (const options of [null, [], new Map(), "options"]) {
      expect(() => client.automations.update(AUTOMATION_ID, {}, options as never)).toThrow(
        AhaSendConfigurationError,
      );
      expect(() => client.automations.publish(AUTOMATION_ID, options as never)).toThrow(
        AhaSendConfigurationError,
      );
    }
    expect(() =>
      client.automations.update(AUTOMATION_ID, {}, { ifRevision: 1, idempotencyKey: "k" } as never),
    ).toThrow(/unknown `request options.idempotencyKey`/);
    expect(calls).toHaveLength(0);
  });

  it("update() retries a 5xx as a PUT, keeping the If-Match", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(AUTOMATION),
    );

    await retryingClient(fetch).automations.update(AUTOMATION_ID, {}, { ifRevision: 4 });

    expect(calls.map(({ headers }) => headers["if-match"])).toEqual(['"4"', '"4"']);
  });

  it("publish() posts no body, sends If-Match, and returns the automation for a 202", async () => {
    const validating = {
      ...AUTOMATION,
      draft: { ...VERSION, status: "validating" },
    } as const satisfies Automation;
    const { fetch, calls } = captureFetch(() => json(validating, 202));

    const response = await makeClient(fetch)
      .automations.publish(AUTOMATION_ID, { ifRevision: 3 })
      .withResponse();

    expect(calls[0]!.operationId).toBe("publishAutomation");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}/publish`);
    expect(calls[0]!.headers["if-match"]).toBe('"3"');
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(response.response.status).toBe(202);
    expect(response.data.draft?.status).toBe("validating");
    expectTypeOf(response.data).toEqualTypeOf<Automation>();
  });

  it("publish(), pause(), resume(), stop() and cancelRuns() post no key and are not retried", async () => {
    const { fetch, calls } = captureFetch(() => json({ message: "bad gateway" }, 502));
    const client = retryingClient(fetch);

    for (const call of [
      () => client.automations.publish(AUTOMATION_ID),
      () => client.automations.pause(AUTOMATION_ID),
      () => client.automations.resume(AUTOMATION_ID),
      () => client.automations.stop(AUTOMATION_ID),
      () => client.automations.cancelRuns(AUTOMATION_ID),
    ]) {
      expect(await rejectionOf(call())).toMatchObject({ status: 502 });
    }

    expect(calls.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
      `POST ${AUTOMATION_PATH}/${AUTOMATION_ID}/publish`,
      `POST ${AUTOMATION_PATH}/${AUTOMATION_ID}/pause`,
      `POST ${AUTOMATION_PATH}/${AUTOMATION_ID}/resume`,
      `POST ${AUTOMATION_PATH}/${AUTOMATION_ID}/stop`,
      `POST ${AUTOMATION_PATH}/${AUTOMATION_ID}/cancel-runs`,
    ]);
    expect(calls.every(({ headers, body }) => !("idempotency-key" in headers) && !body)).toBe(true);
  });

  it("delete() retries a 5xx and returns a 409 for live runs without retrying it", async () => {
    const responses = [
      json({ message: "bad gateway" }, 502),
      json({ message: "deleted" }),
      json({ message: "An automation with live runs cannot be deleted." }, 409),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const client = retryingClient(fetch);

    await expect(client.automations.delete(AUTOMATION_ID)).resolves.toEqual({
      message: "deleted",
    });
    const busy = await rejectionOf(client.automations.delete(AUTOMATION_ID));

    expect(calls.map(({ method, operationId }) => `${method} ${operationId}`)).toEqual([
      "DELETE deleteAutomation",
      "DELETE deleteAutomation",
      "DELETE deleteAutomation",
    ]);
    expect(busy).toBeInstanceOf(AhaSendConflictError);
  });

  it("getStats() sends the window and returns the step numbers", async () => {
    const statistics = {
      object: "automation_statistics",
      automation_id: AUTOMATION_ID,
      steps: [
        {
          step_id: "wait",
          step_type: "delay",
          entered: null,
          in_step: 1,
          exits: null,
          messages: null,
        },
        {
          step_id: "welcome",
          step_type: "send_email",
          entered: 12,
          in_step: 0,
          exits: [
            { exit: "default", outcome: "done", cause: null, event: null, count: 9 },
            { exit: null, outcome: "exited", cause: "unsubscribed", event: null, count: 2 },
            {
              exit: null,
              outcome: "exited",
              cause: "exit_rule",
              event: "order.cancelled",
              count: 1,
            },
          ],
          messages: {
            reception_count: 9,
            delivered_count: 9,
            bounced_count: 0,
            suppressed_count: 0,
            complained_count: 0,
            unsubscribed_count: 2,
            opened_count: 5,
            clicked_count: 1,
          },
        },
      ],
    } as const satisfies AutomationStatistics;
    const { fetch, calls } = captureFetch(() => json(statistics));

    const result = await makeClient(fetch).automations.getStats(AUTOMATION_ID, {
      from_time: "2026-01-01T00:00:00Z",
      to_time: "2026-02-01T00:00:00Z",
    });

    expect(calls[0]!.operationId).toBe("getAutomationStatistics");
    expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({
      from_time: "2026-01-01T00:00:00Z",
      to_time: "2026-02-01T00:00:00Z",
    });
    expect(result.steps[0]!.entered).toBeNull();
    expect(result.steps[1]!.messages?.unsubscribed_count).toBe(2);
    expect(result.steps[1]!.exits?.slice(1)).toEqual([
      { exit: null, outcome: "exited", cause: "unsubscribed", event: null, count: 2 },
      { exit: null, outcome: "exited", cause: "exit_rule", event: "order.cancelled", count: 1 },
    ]);
  });

  it("test() posts the test run with a key and returns the run", async () => {
    const { fetch, calls } = captureFetch(() => json(RUN, 201));
    const body = {
      version: "draft",
      email: "User+Tag@Example.COM",
      data: { order_id: "A-1001" },
      sandbox: true,
    } as const;

    const run = await makeClient(fetch).automations.test(AUTOMATION_ID, body);

    expect(calls[0]!.operationId).toBe("testAutomation");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}/test`);
    expect(calls[0]!.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(calls[0]!.body!)).toEqual(body);
    expect(run.test).toBe(true);
    expectTypeOf(run).toEqualTypeOf<AutomationRun>();
  });

  it("test() retries a 429 without Retry-After after the backoff, with the same key", async () => {
    const retries: RetryEvent[] = [];
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "Try again tomorrow." }, 429) : json(RUN, 201),
    );

    await retryingClient(fetch, retries).automations.test(AUTOMATION_ID, { version: "draft" });

    expect(calls).toHaveLength(2);
    expect(calls[1]!.headers["idempotency-key"]).toBe(calls[0]!.headers["idempotency-key"]);
    expect(retries).toHaveLength(1);
    expect(retries[0]!.error).toBeInstanceOf(AhaSendRateLimitError);
    expect(retries[0]!.delayMs).toBe(3);
  });

  it("exposes frozen, stable versions and runs facades", () => {
    const client = makeClient(captureFetch().fetch);

    expect(client.automations.versions).toBe(client.automations.versions);
    expect(client.automations.runs).toBe(client.automations.runs);
    expect(Object.isFrozen(client.automations.versions)).toBe(true);
    expect(Object.isFrozen(client.automations.runs)).toBe(true);
  });
});

describe("AutomationVersionsClient", () => {
  it("list() addresses the automation and sends no query when the caller passes none", async () => {
    const { fetch, calls } = captureFetch(() => page([VERSION], { has_more: false }));

    const result = await makeClient(fetch).automations.versions.list(AUTOMATION_ID);

    expect(calls[0]!.operationId).toBe("getAutomationVersions");
    expect(calls[0]!.url).toBe(`https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}/versions`);
    expectTypeOf(result.data).toEqualTypeOf<AutomationVersion[]>();
  });

  it("iterate() follows next_cursor and keeps the limit on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page([VERSION], index === 0 ? { has_more: true, next_cursor: "v2" } : { has_more: false }),
    );
    let count = 0;

    for await (const _version of makeClient(fetch).automations.versions.iterate(AUTOMATION_ID, {
      limit: 20,
    })) {
      count += 1;
    }

    expect(count).toBe(2);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?limit=20",
      "?limit=20&after=v2",
    ]);
  });
});

describe("AutomationRunsClient", () => {
  it("list() sends the status filter, and no query when the caller passes none", async () => {
    const { fetch, calls } = captureFetch(() => page([RUN], { has_more: false }));
    const client = makeClient(fetch);

    await client.automations.runs.list(AUTOMATION_ID);
    const result = await client.automations.runs.list(AUTOMATION_ID, {
      status: "active",
      limit: 10,
    });

    expect(calls.map(({ operationId }) => operationId)).toEqual([
      "getAutomationRuns",
      "getAutomationRuns",
    ]);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual(["", "?status=active&limit=10"]);
    expect(new URL(calls[0]!.url).pathname).toBe(`${AUTOMATION_PATH}/${AUTOMATION_ID}/runs`);
    expect(result.data[0]!.clock_wake_at).toBe("2026-12-02T10:00:00Z");
  });

  it("iterate() follows next_cursor and keeps the status on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page([RUN], index === 0 ? { has_more: true, next_cursor: "older" } : { has_more: false }),
    );
    let count = 0;

    for await (const _run of makeClient(fetch).automations.runs.iterate(AUTOMATION_ID, {
      status: "cancelled",
    })) {
      count += 1;
    }

    expect(count).toBe(2);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?status=cancelled",
      "?status=cancelled&after=older",
    ]);
  });

  it("get() returns the run with its visits", async () => {
    const detail = {
      ...RUN,
      status: "exited",
      reason: 'The event "order.cancelled" ended the run by exit_on[0].',
      step_id: "await",
      wake_at: null,
      clock_wake_at: null,
      ended_at: "2026-12-01T11:00:00Z",
      visits: [
        {
          step_id: "wait",
          step_type: "delay",
          seq: 0,
          entered_at: "2026-12-01T10:00:00Z",
          left_at: "2026-12-01T10:05:00Z",
          clock_at: "2026-12-02T10:00:00Z",
          exit: "default",
          outcome: "done",
          cause: null,
          event: null,
          detail: null,
          message_id: null,
        },
        {
          step_id: "await",
          step_type: "wait_for_event",
          seq: 1,
          entered_at: "2026-12-01T10:05:00Z",
          left_at: "2026-12-01T11:00:00Z",
          clock_at: "2026-12-02T11:00:00Z",
          exit: null,
          outcome: "exited",
          cause: "exit_rule",
          event: "order.cancelled",
          detail: null,
          message_id: null,
        },
      ],
    } as const satisfies AutomationRunDetail;
    const { fetch, calls } = captureFetch(() => json(detail));

    const run = await makeClient(fetch).automations.runs.get(AUTOMATION_ID, AUTOMATION_RUN_ID);

    expect(calls[0]!.operationId).toBe("getAutomationRun");
    expect(calls[0]!.url).toBe(
      `https://api.test${AUTOMATION_PATH}/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}`,
    );
    expect(run.visits).toHaveLength(2);
    expect(run.visits[1]).toMatchObject({
      outcome: "exited",
      cause: "exit_rule",
      event: "order.cancelled",
    });
    expectTypeOf(run).toEqualTypeOf<AutomationRunDetail>();
  });

  it("cancel(), skipWait() and sendEvent() post without a key and are not retried", async () => {
    const responses = [
      json({ message: "cancelled" }),
      json({ message: "skipped" }),
      json({ message: "received" }),
      json({ message: "bad gateway" }, 502),
      json({ message: "bad gateway" }, 502),
      json({ message: "bad gateway" }, 502),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const runs = retryingClient(fetch).automations.runs;
    const event = { step_id: "await", data: { order_id: "A-1001" } };

    await runs.cancel(AUTOMATION_ID, AUTOMATION_RUN_ID);
    await runs.skipWait(AUTOMATION_ID, AUTOMATION_RUN_ID, { step_id: "wait" });
    await runs.sendEvent(AUTOMATION_ID, AUTOMATION_RUN_ID, event);
    for (const call of [
      () => runs.cancel(AUTOMATION_ID, AUTOMATION_RUN_ID),
      () => runs.skipWait(AUTOMATION_ID, AUTOMATION_RUN_ID, { step_id: "wait" }),
      () => runs.sendEvent(AUTOMATION_ID, AUTOMATION_RUN_ID, event),
    ]) {
      expect(await rejectionOf(call())).toMatchObject({ status: 502 });
    }

    const runPath = `${AUTOMATION_PATH}/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}`;
    expect(calls.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
      `POST ${runPath}/cancel`,
      `POST ${runPath}/skip-wait`,
      `POST ${runPath}/event`,
      `POST ${runPath}/cancel`,
      `POST ${runPath}/skip-wait`,
      `POST ${runPath}/event`,
    ]);
    expect(calls.map(({ body }) => body).slice(0, 3)).toEqual([
      undefined,
      '{"step_id":"wait"}',
      '{"step_id":"await","data":{"order_id":"A-1001"}}',
    ]);
    expect(calls.every(({ headers }) => !("idempotency-key" in headers))).toBe(true);
  });

  it("maps a run in the wrong state to a 409 conflict", async () => {
    const { fetch } = captureFetch(() => json({ message: "The run has ended" }, 409));

    const error = await rejectionOf(
      makeClient(fetch).automations.runs.cancel(AUTOMATION_ID, AUTOMATION_RUN_ID),
    );

    expect(error).toBeInstanceOf(AhaSendConflictError);
  });
});

describe("ContactAutomationRunsClient", () => {
  it("list() encodes a raw email once and sends no query when the caller passes none", async () => {
    const { fetch, calls } = captureFetch(() => page([RUN], { has_more: false }));

    const result = await makeClient(fetch).contacts.automationRuns.list(RAW_EMAIL);

    expect(calls[0]!.operationId).toBe("getContactAutomationRuns");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(
      `https://api.test/v2/accounts/${ACCOUNT_ID}/contacts/${ENCODED_EMAIL}/automation-runs`,
    );
    expectTypeOf(result.data).toEqualTypeOf<AutomationRun[]>();
  });

  it("iterate() pages one contact's runs lazily", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page([RUN], index === 0 ? { has_more: true, next_cursor: "next" } : { has_more: false }),
    );
    const iterator = makeClient(fetch).contacts.automationRuns.iterate(CONTACT_ID, { limit: 5 });

    expect(calls).toHaveLength(0);
    let count = 0;
    for await (const _run of iterator) count += 1;

    expect(count).toBe(2);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?limit=5",
      "?limit=5&after=next",
    ]);
    expect(new URL(calls[0]!.url).pathname).toBe(
      `/v2/accounts/${ACCOUNT_ID}/contacts/${CONTACT_ID}/automation-runs`,
    );
  });

  it("hangs one frozen, stable facade off the contacts client", () => {
    const client = makeClient(captureFetch().fetch);

    expect(client.contacts.automationRuns).toBe(client.contacts.automationRuns);
    expect(Object.isFrozen(client.contacts.automationRuns)).toBe(true);
  });
});
