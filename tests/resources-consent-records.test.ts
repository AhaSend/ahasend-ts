import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendBadRequestError, AhaSendNotFoundError } from "../src/errors.js";
import type { ConsentRecord } from "../src/resources/consent-records.js";
import type { PaginatedResponse } from "../src/types/common.js";
import {
  ACCOUNT_ID,
  CONSENT_RECORD_ID,
  FORM_ID,
  LIST_ID,
  captureFetch,
  makeClient,
} from "./helpers/resource-call.js";

const RECORDS_PATH = `/v2/accounts/${ACCOUNT_ID}/consent-records`;
const CONTACT_ID = "12121212-1212-4212-8212-121212121212";

const RECORD = {
  object: "consent_record",
  id: CONSENT_RECORD_ID,
  source: "form",
  form_id: FORM_ID,
  form_name: "Newsletter sign-up",
  contact_id: CONTACT_ID,
  contact_exists: true,
  email: "person@example.com",
  language: "en",
  consent_text: "Yes, send me the newsletter.",
  consent_box: false,
  page_url: "https://example.com/join",
  signed_up_at: "2026-12-01T09:30:00Z",
  signup_ip: "203.0.113.7",
  confirmation_email: {
    from_email: "news@example.com",
    from_name: "Example News",
    subject: "Please confirm",
    text: "Confirm your sign-up: [confirm link]",
    sent_at: ["2026-12-01T09:30:02Z"],
  },
  confirmed_at: "2026-12-01T09:35:00Z",
  confirmed_ip: "203.0.113.7",
  lists: [{ list_id: LIST_ID, list_name: "Newsletter", ended_at: null, end_reason: null }],
  kept_until: null,
  created_at: "2026-12-01T09:30:00Z",
} as const satisfies ConsentRecord;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function page(data: unknown[], pagination: Record<string, unknown>): Response {
  return json({ object: "list", data, pagination });
}

describe("ConsentRecordsClient", () => {
  it("list() sends the email filter and the page query without a key", async () => {
    const pagination = { has_more: false, next_cursor: null, previous_cursor: null };
    const { fetch, calls } = captureFetch(() => page([RECORD], pagination));

    const result = await makeClient(fetch).consentRecords.list(
      { email: "Person+Tag@Example.com", limit: 5 },
      { headers: { "x-trace-id": "records-1" } },
    );

    expect(calls[0]!.operationId).toBe("getConsentRecords");
    expect(calls[0]!.method).toBe("GET");
    expect(new URL(calls[0]!.url).pathname).toBe(RECORDS_PATH);
    expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({
      email: "Person+Tag@Example.com",
      limit: "5",
    });
    expect(calls[0]!.headers["x-trace-id"]).toBe("records-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(result).toEqual({ object: "list", data: [RECORD], pagination });
    expectTypeOf(result).toEqualTypeOf<PaginatedResponse<ConsentRecord>>();
  });

  it("list() without params sends no query", async () => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));

    await makeClient(fetch).consentRecords.list();

    expect(calls[0]!.url).toBe(`https://api.test${RECORDS_PATH}`);
  });

  it.each([
    ["email", "person@example.com"],
    ["contact_id", CONTACT_ID],
    ["list_id", LIST_ID],
    ["form_id", FORM_ID],
    ["from_time", "2026-12-01T00:00:00+01:00"],
    ["to_time", "2026-12-24T00:00:00Z"],
  ])("list() sends %s alone", async (name, value) => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));

    await makeClient(fetch).consentRecords.list({ [name]: value });

    expect([...new URL(calls[0]!.url).searchParams]).toEqual([[name, value]]);
  });

  it("list() sends all filters together", async () => {
    const { fetch, calls } = captureFetch(() => page([RECORD], { has_more: false }));
    const filters = {
      email: "person@example.com",
      contact_id: CONTACT_ID,
      list_id: LIST_ID,
      form_id: FORM_ID,
      from_time: "2026-12-01T00:00:00Z",
      to_time: "2026-12-24T00:00:00Z",
    };

    await makeClient(fetch).consentRecords.list(filters);

    expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual(filters);
  });

  // An empty ID must not read the records of the whole account.
  it.each(["contact_id", "list_id", "form_id"])(
    "list() sends an empty %s, which the API refuses",
    async (name) => {
      const { fetch, calls } = captureFetch(() => json({ message: `Invalid ${name}` }, 400));

      await expect(makeClient(fetch).consentRecords.list({ [name]: "" })).rejects.toBeInstanceOf(
        AhaSendBadRequestError,
      );

      expect(new URL(calls[0]!.url).search).toBe(`?${name}=`);
    },
  );

  it("list() leaves out an ID that is undefined", async () => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));

    await makeClient(fetch).consentRecords.list({ contact_id: undefined, form_id: FORM_ID });

    expect(new URL(calls[0]!.url).search).toBe(`?form_id=${FORM_ID}`);
  });

  it("iterate() follows next_cursor and keeps the filters on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page(
        [{ ...RECORD, id: `${CONSENT_RECORD_ID.slice(0, -1)}${index}` }],
        index === 0 ? { has_more: true, next_cursor: "second-page" } : { has_more: false },
      ),
    );
    const ids: string[] = [];

    for await (const record of makeClient(fetch).consentRecords.iterate({
      email: "person@example.com",
      list_id: LIST_ID,
      limit: 1,
    })) {
      ids.push(record.id);
    }

    expect(ids).toHaveLength(2);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      `?email=person%40example.com&list_id=${LIST_ID}&limit=1`,
      `?email=person%40example.com&list_id=${LIST_ID}&limit=1&after=second-page`,
    ]);
  });

  it("get() reads one record without a key", async () => {
    const { fetch, calls } = captureFetch(() => json(RECORD));

    const record = await makeClient(fetch).consentRecords.get(CONSENT_RECORD_ID);

    expect(calls[0]!.operationId).toBe("getConsentRecord");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`https://api.test${RECORDS_PATH}/${CONSENT_RECORD_ID}`);
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(record).toEqual(RECORD);
    expectTypeOf(record).toEqualTypeOf<ConsentRecord>();
  });

  it("get() of an unknown record maps the 404 to AhaSendNotFoundError", async () => {
    const { fetch } = captureFetch(() => json({ message: "Consent record not found." }, 404));

    await expect(makeClient(fetch).consentRecords.get(CONSENT_RECORD_ID)).rejects.toBeInstanceOf(
      AhaSendNotFoundError,
    );
  });
});
