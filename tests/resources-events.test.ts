import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendClient } from "../src/client.js";
import { AhaSendAPIError, AhaSendConfigurationError, AhaSendServerError } from "../src/errors.js";
import type { EventName } from "../src/resources/event-names.js";
import type { EventReceipt, SendEventBatchResponse, StoredEvent } from "../src/resources/events.js";
import type { RetryEvent } from "../src/telemetry.js";
import { ACCOUNT_ID, captureFetch, makeClient } from "./helpers/resource-call.js";

const EVENT_PATH = `/v2/accounts/${ACCOUNT_ID}/events`;
const CONTACT_ID = "16161616-1616-4616-8616-161616161616";
const EVENT_ID = "17171717-1717-4717-8717-171717171717";

const RECEIPT = {
  object: "event_receipt",
  id: EVENT_ID,
  contact_id: CONTACT_ID,
  dispatched: true,
} as const satisfies EventReceipt;

const BATCH_RESPONSE = {
  object: "list",
  stored: 1,
  failed: 1,
  data: [
    { position: 0, outcome: "stored", id: EVENT_ID },
    { position: 1, outcome: "failed", reason: "external_id names another contact" },
  ],
} as const satisfies SendEventBatchResponse;

const STORED_EVENT = {
  object: "event",
  id: EVENT_ID,
  event: "order.created",
  contact_id: CONTACT_ID,
  source: "api",
  occurred_at: "2026-12-01T10:00:00Z",
  received_at: "2026-12-01T10:00:01Z",
  data: { order_id: "A-1001", total: 49.9 },
} as const satisfies StoredEvent;

const EVENT_NAME = {
  object: "event_name",
  name: "order.created",
  fields: { total: "number" },
  last_event_on: null,
} as const satisfies EventName;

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

describe("EventsClient", () => {
  it("send() posts the event with the caller's idempotency key", async () => {
    const { fetch, calls } = captureFetch(() => json(RECEIPT, 202));
    const body = {
      event: "order.created",
      email: "person@example.com",
      data: { order_id: "A-1001", total: 49.9 },
      occurred_at: null,
    };

    const receipt = await makeClient(fetch).events.send(body, {
      idempotencyKey: "event-send-1",
    });

    expect(calls[0]!.operationId).toBe("sendEvent");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${EVENT_PATH}`);
    expect(calls[0]!.headers["idempotency-key"]).toBe("event-send-1");
    expect(JSON.parse(calls[0]!.body!)).toEqual(body);
    expect(receipt).toEqual(RECEIPT);
    expectTypeOf(receipt).toEqualTypeOf<EventReceipt>();
  });

  it("send() retries a 5xx with the key it generated", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(RECEIPT, 202),
    );

    await expect(
      retryingClient(fetch).events.send({ event: "order.created", contact_id: CONTACT_ID }),
    ).resolves.toEqual(RECEIPT);

    expect(calls).toHaveLength(2);
    const generated = calls[0]!.headers["idempotency-key"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1]!.headers["idempotency-key"]).toBe(generated);
  });

  it("send() maps a body over the size limit to a 413 API error", async () => {
    const { fetch } = captureFetch(() => json({ message: "request body too large" }, 413));

    const error = await rejectionOf(makeClient(fetch).events.send({ event: "order.created" }));

    expect(error).toBeInstanceOf(AhaSendAPIError);
    expect((error as AhaSendAPIError).status).toBe(413);
  });

  it("sendBatch() posts the events and returns one outcome per event", async () => {
    const { fetch, calls } = captureFetch(() => json(BATCH_RESPONSE, 202));
    const body = {
      data: [
        { event: "order.created", email: "person@example.com" },
        { event: "order.created", external_id: "crm-1042", email: "other@example.com" },
      ],
    };

    const result = await makeClient(fetch).events.sendBatch(body);

    expect(calls[0]!.operationId).toBe("sendEventBatch");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${EVENT_PATH}/batch`);
    expect(calls[0]!.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(calls[0]!.body!)).toEqual(body);
    expect(result).toEqual(BATCH_RESPONSE);
    expectTypeOf(result).toEqualTypeOf<SendEventBatchResponse>();
  });

  it("sendBatch() refuses an empty batch before anything is sent", () => {
    const { fetch, calls } = captureFetch();

    expect(() => makeClient(fetch).events.sendBatch({ data: [] })).toThrow(
      AhaSendConfigurationError,
    );
    expect(() => makeClient(fetch).events.sendBatch({ data: [] })).toThrow(
      "`data` must contain at least one item",
    );
    expect(calls).toHaveLength(0);
  });

  it("sendBatch() maps a body over the size limit to a 413 API error", async () => {
    const { fetch } = captureFetch(() => json({ message: "request body too large" }, 413));

    const error = await rejectionOf(
      makeClient(fetch).events.sendBatch({ data: [{ event: "order.created" }] }),
    );

    expect(error).toBeInstanceOf(AhaSendAPIError);
    expect((error as AhaSendAPIError).status).toBe(413);
  });

  it("sendBatch() retries a 5xx with the key it generated", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(BATCH_RESPONSE, 202),
    );

    await expect(
      retryingClient(fetch).events.sendBatch({ data: [{ event: "order.created" }] }),
    ).resolves.toEqual(BATCH_RESPONSE);

    expect(calls.map(({ operationId }) => operationId)).toEqual([
      "sendEventBatch",
      "sendEventBatch",
    ]);
    const generated = calls[0]!.headers["idempotency-key"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1]!.headers["idempotency-key"]).toBe(generated);
  });

  it("sendBatch() retries a 429 after its Retry-After with the same key", async () => {
    const retries: RetryEvent[] = [];
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0
        ? json({ message: "Too many requests" }, 429, { "retry-after": "0" })
        : json(BATCH_RESPONSE, 202),
    );

    await expect(
      retryingClient(fetch, retries).events.sendBatch({ data: [{ event: "order.created" }] }),
    ).resolves.toEqual(BATCH_RESPONSE);

    expect(calls).toHaveLength(2);
    expect(calls[1]!.headers["idempotency-key"]).toBe(calls[0]!.headers["idempotency-key"]);
    // The backoff would wait 3 ms; the server's Retry-After of 0 seconds wins.
    expect(retries.map(({ delayMs, status }) => [status, delayMs])).toEqual([[429, 0]]);
  });

  it("list() sends each filter it is given and encodes a + in an email", async () => {
    const { fetch, calls } = captureFetch(() =>
      page([STORED_EVENT], { has_more: false, next_cursor: null, previous_cursor: null }),
    );

    const result = await makeClient(fetch).events.list({
      email: "sdk-live-event+1@example.com",
      event: "order.created",
      from_time: "2026-12-01T00:00:00Z",
      to_time: "2026-12-02T00:00:00Z",
      limit: 20,
      after: "next-event",
    });

    const url = new URL(calls[0]!.url);
    expect(calls[0]!.operationId).toBe("getEvents");
    expect(calls[0]!.method).toBe("GET");
    expect(url.pathname).toBe(EVENT_PATH);
    expect(url.search).toContain("email=sdk-live-event%2B1%40example.com");
    expect(url.search).not.toContain("+");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      email: "sdk-live-event+1@example.com",
      event: "order.created",
      from_time: "2026-12-01T00:00:00Z",
      to_time: "2026-12-02T00:00:00Z",
      limit: "20",
      after: "next-event",
    });
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(result.data).toEqual([STORED_EVENT]);
    expectTypeOf(result.data).toEqualTypeOf<StoredEvent[]>();
  });

  it("list() sends the contact_id and external_id filters", async () => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));
    const client = makeClient(fetch);

    await client.events.list({ contact_id: CONTACT_ID });
    await client.events.list({ external_id: "crm-1042", event: "order.paid" });

    expect(calls.map(({ url }) => Object.fromEntries(new URL(url).searchParams))).toEqual([
      { contact_id: CONTACT_ID },
      { external_id: "crm-1042", event: "order.paid" },
    ]);
  });

  it("list() retries a 503 that a slow read answers", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0
        ? json({ message: "The events could not be read within 15 seconds" }, 503)
        : page([STORED_EVENT], { has_more: false }),
    );

    const result = await retryingClient(fetch).events.list({ event: "order.created" });

    expect(calls).toHaveLength(2);
    expect(result.data).toEqual([STORED_EVENT]);
  });

  it("iterate() follows next_cursor and keeps the filters on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page(
        [{ ...STORED_EVENT, id: `${index}` }],
        index === 0 ? { has_more: true, next_cursor: "second-page" } : { has_more: false },
      ),
    );
    const ids: string[] = [];

    for await (const event of makeClient(fetch).events.iterate({
      event: "order.created",
      limit: 1,
    })) {
      ids.push(event.id);
    }

    expect(ids).toEqual(["0", "1"]);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?event=order.created&limit=1",
      "?event=order.created&limit=1&after=second-page",
    ]);
  });

  it("exposes one frozen, stable names facade", () => {
    const client = makeClient(captureFetch().fetch);

    expect(client.events.names).toBe(client.events.names);
    expect(Object.isFrozen(client.events.names)).toBe(true);
    expect(Object.isFrozen(client.events)).toBe(true);
  });
});

describe("EventNamesClient", () => {
  it("list() reads every event name without a query", async () => {
    const { fetch, calls } = captureFetch(() => json({ object: "list", data: [EVENT_NAME] }));

    const result = await makeClient(fetch).events.names.list();

    expect(calls[0]!.operationId).toBe("getEventNames");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`https://api.test${EVENT_PATH}/names`);
    expect(result.data).toEqual([EVENT_NAME]);
  });

  it("get(), save() and delete() address an event name once encoded", async () => {
    const { fetch, calls } = captureFetch((call) =>
      call.method === "DELETE" ? json({ message: "deleted" }) : json(EVENT_NAME),
    );
    const client = makeClient(fetch);

    await client.events.names.get("order.created");
    const saved = await client.events.names.save("order.created", { fields: { total: "number" } });
    await client.events.names.delete("order.created");
    await client.events.names.get("checkout:step-1");

    expect(calls.map(({ method, operationId }) => `${method} ${operationId}`)).toEqual([
      "GET getEventName",
      "PUT saveEventName",
      "DELETE deleteEventName",
      "GET getEventName",
    ]);
    expect(calls.slice(0, 3).map(({ url }) => new URL(url).pathname)).toEqual([
      `${EVENT_PATH}/names/order.created`,
      `${EVENT_PATH}/names/order.created`,
      `${EVENT_PATH}/names/order.created`,
    ]);
    expect(new URL(calls[3]!.url).pathname).toBe(`${EVENT_PATH}/names/checkout%3Astep-1`);
    expect(calls[1]!.body).toBe('{"fields":{"total":"number"}}');
    expect(calls.every(({ headers }) => !("idempotency-key" in headers))).toBe(true);
    expect(saved.last_event_on).toBeNull();
  });

  it("save() and delete() retry a 5xx, as a PUT and a DELETE", async () => {
    const responses = [
      json({ message: "bad gateway" }, 502),
      json(EVENT_NAME),
      json({ message: "unavailable" }, 503),
      json({ message: "deleted" }),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const client = retryingClient(fetch);

    await client.events.names.save("order.created", { fields: {} });
    await client.events.names.delete("order.created");

    expect(calls.map(({ method }) => method)).toEqual(["PUT", "PUT", "DELETE", "DELETE"]);
  });

  it("save() maps a body over the size limit to a 413 API error", async () => {
    const { fetch } = captureFetch(() => json({ message: "request body too large" }, 413));

    const error = await rejectionOf(
      makeClient(fetch).events.names.save("order.created", { fields: {} }),
    );

    expect(error).toBeInstanceOf(AhaSendAPIError);
    expect(error).not.toBeInstanceOf(AhaSendServerError);
    expect((error as AhaSendAPIError).status).toBe(413);
  });
});
