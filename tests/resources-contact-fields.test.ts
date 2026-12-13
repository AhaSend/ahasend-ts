import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendClient } from "../src/client.js";
import { AhaSendConflictError, AhaSendIdempotencyConflictError } from "../src/errors.js";
import type {
  ContactField,
  ContactFieldsResponse,
  CreateContactFieldRequest,
} from "../src/resources/contact-fields.js";
import { ACCOUNT_ID, captureFetch, makeClient } from "./helpers/resource-call.js";

const FIELD_PATH = `/v2/accounts/${ACCOUNT_ID}/contact-fields`;

const FIELD = {
  object: "contact_field",
  key: "plan_tier",
  label: "Plan tier",
  type: "string",
} as const satisfies ContactField;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return await promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

function retryingClient(fetch: typeof globalThis.fetch): AhaSendClient {
  return new AhaSendClient({
    apiKey: "aha-sk-test",
    accountId: ACCOUNT_ID,
    baseUrl: "https://api.test",
    fetch,
    retry: { maxRetries: 1, baseDelayMs: 1, maxDelayMs: 1, jitter: false },
  });
}

describe("ContactFieldsClient", () => {
  it("list() reads every field without a query or a key", async () => {
    const { fetch, calls } = captureFetch(() => json({ object: "list", data: [FIELD] }));

    const result = await makeClient(fetch).contactFields.list({
      headers: { "x-trace-id": "fields-1" },
    });

    expect(calls[0]!.operationId).toBe("getContactFields");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`https://api.test${FIELD_PATH}`);
    expect(calls[0]!.headers["x-trace-id"]).toBe("fields-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(result.data).toEqual([FIELD]);
    expectTypeOf(result).toEqualTypeOf<ContactFieldsResponse>();
  });

  it("create() sends the field with the caller's idempotency key", async () => {
    const { fetch, calls } = captureFetch(() => json(FIELD, 201));
    const body: CreateContactFieldRequest = { key: "plan_tier", label: null, type: "string" };

    const field = await makeClient(fetch).contactFields.create(body, {
      idempotencyKey: "field-create-1",
    });

    expect(calls[0]!.operationId).toBe("createContactField");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${FIELD_PATH}`);
    expect(calls[0]!.headers["idempotency-key"]).toBe("field-create-1");
    expect(calls[0]!.body).toBe('{"key":"plan_tier","label":null,"type":"string"}');
    expect(field).toEqual(FIELD);
  });

  it("create() retries a 5xx with the key it generated", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(FIELD, 201),
    );

    await expect(
      retryingClient(fetch).contactFields.create({ key: "plan_tier", type: "string" }),
    ).resolves.toEqual(FIELD);

    expect(calls).toHaveLength(2);
    const generated = calls[0]!.headers["idempotency-key"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1]!.headers["idempotency-key"]).toBe(generated);
  });

  it("create() maps a refusal and an in-progress key to different 409 errors", async () => {
    const responses = [
      json({ message: "An account can have at most 100 contact fields." }, 409),
      json({ message: "request in progress" }, 409, {
        "idempotent-replayed": "false",
        "retry-after": "4",
      }),
    ];
    const { fetch } = captureFetch((_call, index) => responses[index]!);
    const client = makeClient(fetch);
    const body = { key: "plan_tier", type: "string" } as const;

    const refused = await rejectionOf(client.contactFields.create(body));
    // The client retries an in-progress key, so this call turns retries off.
    const inProgress = await rejectionOf(client.contactFields.create(body, { retry: false }));

    expect(refused).toBeInstanceOf(AhaSendConflictError);
    expect(refused).not.toBeInstanceOf(AhaSendIdempotencyConflictError);
    expect(inProgress).toBeInstanceOf(AhaSendIdempotencyConflictError);
    expect((inProgress as AhaSendIdempotencyConflictError).retryAfterSeconds).toBe(4);
  });

  it("get(), update() and delete() encode a field key once", async () => {
    const { fetch, calls } = captureFetch((call) =>
      call.method === "DELETE" ? json({ message: "deleted" }) : json(FIELD),
    );
    const client = makeClient(fetch);
    const key = "Plan Tier/Ü";
    const encoded = "Plan%20Tier%2F%C3%9C";

    await client.contactFields.get(key);
    await client.contactFields.update(key, { label: "Subscription plan" });
    await client.contactFields.delete(key);

    expect(calls.map(({ method, operationId }) => `${method} ${operationId}`)).toEqual([
      "GET getContactField",
      "PUT updateContactField",
      "DELETE deleteContactField",
    ]);
    for (const call of calls) {
      expect(new URL(call.url).pathname).toBe(`${FIELD_PATH}/${encoded}`);
      expect(call.headers).not.toHaveProperty("idempotency-key");
    }
    expect(calls[1]!.body).toBe('{"label":"Subscription plan"}');
    expect(calls[2]!.body).toBeUndefined();
  });

  it("update() and delete() retry a 5xx, and return a 409 without retrying it", async () => {
    const responses = [
      json({ message: "bad gateway" }, 502),
      json(FIELD),
      json({ message: "bad gateway" }, 502),
      json({ message: "deleted" }),
      json({ message: "Used by automations: Welcome. Change those automations first." }, 409),
    ];
    const { fetch, calls } = captureFetch((_call, index) => responses[index]!);
    const client = retryingClient(fetch);

    await expect(client.contactFields.update("plan_tier", { label: "Plan" })).resolves.toEqual(
      FIELD,
    );
    await expect(client.contactFields.delete("plan_tier")).resolves.toEqual({
      message: "deleted",
    });
    const used = await rejectionOf(client.contactFields.delete("plan_tier"));

    expect(calls.map(({ method }) => method)).toEqual(["PUT", "PUT", "DELETE", "DELETE", "DELETE"]);
    expect(used).toBeInstanceOf(AhaSendConflictError);
  });
});
