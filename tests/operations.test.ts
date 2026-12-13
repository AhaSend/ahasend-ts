import { describe, expect, it, vi } from "vitest";
import { AhaSendClient } from "../src/client.js";
import { resolveConfig } from "../src/config.js";
import { HttpClient } from "../src/http.js";
import { OperationExecutor } from "../src/operations.js";
import { ACCOUNT_ID, HOSTNAME } from "./helpers/resource-call.js";

type FetchImpl = typeof fetch;

function mockFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
): FetchImpl {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    return handler(url, init ?? {});
  }) as unknown as FetchImpl;
}

function makeHttp(fetchImpl: FetchImpl): HttpClient {
  return new HttpClient(
    resolveConfig({
      apiKey: "aha-sk-test",
      baseUrl: "https://api.test",
      fetch: fetchImpl,
      retry: { enabled: false },
    }),
  );
}

describe("OperationExecutor", () => {
  it("resolves generated paths with schema-valid path values", async () => {
    let seenUrl = "";
    const http = makeHttp(
      mockFetch((url) => {
        seenUrl = url;
        return new Response("{}", { status: 200 });
      }),
    );
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    await executor.execute(
      "getDomain",
      {
        path: {
          account_id: ACCOUNT_ID,
          domain: HOSTNAME,
        },
      },
      { timeoutMs: 2_000, retry: false },
    );

    expect(new URL(seenUrl).pathname).toBe(`/v2/accounts/${ACCOUNT_ID}/domains/${HOSTNAME}`);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        timeoutMs: 2_000,
        retry: false,
        execution: {
          operationId: "getDomain",
          retryMode: "safe",
          idempotency: null,
        },
      }),
    );
  });

  it.each([
    ["empty", ""],
    ["dot", "."],
    ["dot-dot", ".."],
  ])("rejects an %s opaque path segment before dispatch", (_label, messageId) => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    expect(() =>
      executor.execute("getMessage", {
        path: { account_id: ACCOUNT_ID, message_id: messageId },
      }),
    ).toThrow(/path segments must not be empty/);
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("rejects a generated UUID path format before dispatch", () => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    expect(() =>
      executor.execute("getDomain", {
        path: { account_id: "not-a-uuid", domain: HOSTNAME },
      }),
    ).toThrow('Invalid path parameter "account_id" for getDomain: expected uuid');
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("rejects a generated hostname path format before dispatch", () => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    expect(() =>
      executor.execute("getDomain", {
        path: { account_id: ACCOUNT_ID, domain: "invalid_hostname.example" },
      }),
    ).toThrow('Invalid path parameter "domain" for getDomain: expected hostname');
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("places a descriptor-declared request body", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;
    const http = makeHttp(
      mockFetch((url, init) => {
        seenUrl = url;
        seenInit = init;
        return new Response("{}", { status: 201 });
      }),
    );
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);
    const body = { domain: "example.com" };

    await executor.execute("createDomain", {
      path: { account_id: ACCOUNT_ID },
      body,
    });

    expect(new URL(seenUrl).search).toBe("");
    expect(seenInit?.body).toBe(JSON.stringify(body));
    expect(request).toHaveBeenCalledWith({
      method: "POST",
      path: `/v2/accounts/${ACCOUNT_ID}/domains`,
      body,
      execution: {
        operationId: "createDomain",
        retryMode: "idempotency_key",
        idempotency: { completion: "automatic" },
      },
    });
  });

  it("passes deeply frozen automatic and manual-secret execution records", async () => {
    const http = makeHttp(mockFetch(() => new Response("{}", { status: 201 })));
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    await executor.execute("createDomain", {
      path: { account_id: ACCOUNT_ID },
      body: { domain: "example.com" },
    });
    await executor.execute("createAPIKey", {
      path: { account_id: ACCOUNT_ID },
      body: { label: "key", scopes: ["messages:send:all"] },
    });

    const automatic = request.mock.calls[0]![0].execution!;
    const manual = request.mock.calls[1]![0].execution!;
    expect(Object.isFrozen(automatic)).toBe(true);
    expect(Object.isFrozen(automatic.idempotency)).toBe(true);
    expect(Object.isFrozen(manual)).toBe(true);
    expect(Object.isFrozen(manual.idempotency)).toBe(true);
    expect(automatic.idempotency?.completion).toBe("automatic");
    expect(manual.idempotency?.completion).toBe("manual_secret");
  });

  it("serializes descriptor-declared query values for a bodyless operation", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;
    const executor = new OperationExecutor(
      makeHttp(
        mockFetch((url, init) => {
          seenUrl = url;
          seenInit = init;
          return new Response("{}", { status: 200 });
        }),
      ),
    );

    await executor.execute("deleteSuppression", {
      path: { account_id: ACCOUNT_ID },
      query: {
        email: "person+tag@example.com",
        domain: "example.com",
      },
    });

    const url = new URL(seenUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      email: "person+tag@example.com",
      domain: "example.com",
    });
    expect(seenInit?.body).toBeUndefined();
  });

  it("rejects undeclared destructive query keys before dispatch", () => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    expect(() =>
      executor.execute("deleteAllSuppressions", {
        path: { account_id: ACCOUNT_ID },
        // @ts-expect-error Exercise the runtime boundary used by JavaScript consumers.
        query: { domian: "example.com" },
      }),
    ).toThrow('Unknown query parameter "domian" for deleteAllSuppressions');
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    ["missing query", undefined],
    ["missing value", {}],
    ["undefined value", { email: undefined }],
    ["null value", { email: null }],
  ])("rejects a required query with %s before dispatch", (_label, query) => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);

    expect(() =>
      executor.execute("deleteSuppression", {
        path: { account_id: ACCOUNT_ID },
        ...(query === undefined ? {} : { query }),
        // The table deliberately exercises inputs that JavaScript can supply.
      } as never),
    ).toThrow('Missing required query parameter "email" for deleteSuppression');
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("passes a declared header parameter to the transport apart from caller headers", async () => {
    let seenInit: RequestInit | undefined;
    const http = makeHttp(
      mockFetch((_url, init) => {
        seenInit = init;
        return new Response("{}", { status: 200 });
      }),
    );
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);
    const automationId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const body = { name: "Renamed" };

    await executor.execute(
      "updateAutomation",
      {
        path: { account_id: ACCOUNT_ID, automation_id: automationId },
        header: { "If-Match": '"7"' },
        body,
      },
      { headers: { "x-trace-id": "trace-1" } },
    );

    expect(request).toHaveBeenCalledWith({
      method: "PUT",
      path: `/v2/accounts/${ACCOUNT_ID}/automations/${automationId}`,
      body,
      headers: { "x-trace-id": "trace-1" },
      parameterHeaders: { "If-Match": '"7"' },
      execution: {
        operationId: "updateAutomation",
        retryMode: "idempotent",
        idempotency: null,
      },
    });
    const headers = seenInit?.headers as Record<string, string>;
    expect(headers["if-match"]).toBe('"7"');
    expect(headers["x-trace-id"]).toBe("trace-1");
  });

  it.each([
    ["an empty header object", {}],
    ["an undefined header value", { "If-Match": undefined }],
  ])("sends no header parameter for %s", async (_label, header) => {
    let seenInit: RequestInit | undefined;
    const http = makeHttp(
      mockFetch((_url, init) => {
        seenInit = init;
        return new Response("{}", { status: 200 });
      }),
    );
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);
    const automationId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

    await executor.execute("updateAutomation", {
      path: { account_id: ACCOUNT_ID, automation_id: automationId },
      header,
      body: {},
    });

    expect(request.mock.calls[0]![0]).not.toHaveProperty("parameterHeaders");
    expect(seenInit?.headers as Record<string, string>).not.toHaveProperty("if-match");
  });

  it("rejects an undeclared header parameter and a value that is not a string before dispatch", () => {
    const transport = mockFetch(() => new Response("{}", { status: 200 }));
    const http = makeHttp(transport);
    const request = vi.spyOn(http, "request");
    const executor = new OperationExecutor(http);
    const automationId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

    expect(() =>
      executor.execute("updateAutomation", {
        path: { account_id: ACCOUNT_ID, automation_id: automationId },
        // @ts-expect-error Exercise the runtime boundary used by JavaScript consumers.
        header: { "If-None-Match": '"7"' },
        body: {},
      }),
    ).toThrow(new TypeError('Unknown header parameter "If-None-Match" for updateAutomation'));
    expect(() =>
      executor.execute("publishAutomation", {
        path: { account_id: ACCOUNT_ID, automation_id: automationId },
        // @ts-expect-error Exercise the runtime boundary used by JavaScript consumers.
        header: { "If-Match": 7 },
      }),
    ).toThrow(
      new TypeError('Invalid header parameter "If-Match" for publishAutomation: expected a string'),
    );
    expect(request).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("prevents retries for operations generated as unsafe", async () => {
    const transport = mockFetch(() => new Response("server error", { status: 500 }));
    const http = new HttpClient(
      resolveConfig({
        apiKey: "aha-sk-test",
        baseUrl: "https://api.test",
        fetch: transport,
        retry: { enabled: true, maxRetries: 2, baseDelayMs: 1, maxDelayMs: 1, jitter: false },
      }),
    );
    const executor = new OperationExecutor(http);

    await expect(
      executor.execute(
        "checkDomainDNS",
        {
          path: { account_id: ACCOUNT_ID, domain: HOSTNAME },
        },
        { retry: { enabled: true, maxRetries: 2 } },
      ),
    ).rejects.toMatchObject({ status: 500 });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("prevents conditional retries when no idempotency key is available", async () => {
    const transport = mockFetch(() => new Response("server error", { status: 500 }));
    const http = new HttpClient(
      resolveConfig({
        apiKey: "aha-sk-test",
        baseUrl: "https://api.test",
        fetch: transport,
        idempotency: { autoGenerate: false },
        retry: { enabled: true, maxRetries: 2, baseDelayMs: 1, maxDelayMs: 1, jitter: false },
      }),
    );
    const executor = new OperationExecutor(http);

    await expect(
      executor.execute(
        "createDomain",
        {
          path: { account_id: ACCOUNT_ID },
          body: { domain: "example.com" },
        },
        { retry: { enabled: true, maxRetries: 2 } },
      ),
    ).rejects.toMatchObject({ status: 500 });
    expect(transport).toHaveBeenCalledTimes(1);
  });
});

describe("client-bound operation execution", () => {
  it("keeps two clients' ping dispatches isolated to their own transports", async () => {
    const firstTransport = mockFetch(() =>
      Response.json({ message: "first-pong" }, { headers: { "x-request-id": "first" } }),
    );
    const secondTransport = mockFetch(() =>
      Response.json({ message: "second-pong" }, { headers: { "x-request-id": "second" } }),
    );
    const first = new AhaSendClient({
      apiKey: "aha-sk-first",
      accountId: "66666666-6666-4666-8666-666666666666",
      baseUrl: "https://first.test",
      fetch: firstTransport,
    });
    const second = new AhaSendClient({
      apiKey: "aha-sk-second",
      accountId: "44444444-4444-4444-8444-444444444444",
      baseUrl: "https://second.test",
      fetch: secondTransport,
    });

    const [firstResult, secondResult] = await Promise.all([first.ping(), second.ping()]);

    expect(firstResult).toEqual({ message: "first-pong" });
    expect(secondResult).toEqual({ message: "second-pong" });
    expect(firstTransport).toHaveBeenCalledTimes(1);
    expect(secondTransport).toHaveBeenCalledTimes(1);
    expect(firstTransport).toHaveBeenCalledWith(
      "https://first.test/v2/ping",
      expect.objectContaining({ method: "GET" }),
    );
    expect(secondTransport).toHaveBeenCalledWith(
      "https://second.test/v2/ping",
      expect.objectContaining({ method: "GET" }),
    );
  });
});
