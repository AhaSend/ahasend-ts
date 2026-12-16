import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendClient } from "../src/client.js";
import {
  AhaSendBadRequestError,
  AhaSendConflictError,
  AhaSendIdempotencyConflictError,
  AhaSendPermissionError,
} from "../src/errors.js";
import type { CreateFormRequest, Form, UpdateFormRequest } from "../src/resources/forms.js";
import type { PaginatedResponse } from "../src/types/common.js";
import { ACCOUNT_ID, FORM_ID, LIST_ID, captureFetch, makeClient } from "./helpers/resource-call.js";

const FORMS_PATH = `/v2/accounts/${ACCOUNT_ID}/forms`;
const FORM_PATH = `${FORMS_PATH}/${FORM_ID}`;

const FORM = {
  object: "form",
  id: FORM_ID,
  page_name: "newsletter",
  name: "Newsletter sign-up",
  language: "en",
  state: "off",
  list_ids: [LIST_ID],
  let_choose: false,
  from: { email: "news@example.com", name: "Example News" },
  content: {
    show_logo: true,
    overline: "",
    heading: "Get our newsletter",
    text: "",
    fields: [
      {
        source: "email",
        label: "Email",
        placeholder: "you@example.com",
        type: "text",
        required: true,
        options: [],
      },
      {
        source: "contact_field",
        key: "plan_tier",
        label: "Plan",
        placeholder: "",
        type: "select",
        required: false,
        options: ["free", "paid"],
      },
    ],
    button: "Subscribe",
    consent: "Yes, send me the newsletter.",
    consent_box: false,
    privacy_url: "https://example.com/privacy",
    notes: "",
    footer: [{ label: "Imprint", url: "https://example.com/imprint" }],
  },
  design: {
    background: "#ffffff",
    image: null,
    image_place: "behind",
    image_shade: 0,
    logo: null,
    card: true,
    card_color: "#ffffff",
    text: "#111111",
    accent: "#0b5fff",
    button: "#0b5fff",
    button_text: "#ffffff",
    field_background: "#ffffff",
    field_border: "#cccccc",
    heading_font: "Inter",
    body_font: "Inter",
    heading_size: "m",
    logo_size: "m",
    align: "center",
    corners: 8,
    button_place: "below",
    embed_layout: "full",
    embed_clear: false,
  },
  opt_in: "double",
  single_accepted_by: "",
  single_accepted_at: null,
  texts: {
    inbox_heading: "Check your inbox",
    inbox_text: "We sent you an email.",
    email_subject: "Please confirm",
    email_text: "Confirm your sign-up.",
    email_button: "Confirm",
    thanks_heading: "Thank you",
    thanks_text: "You are on the list.",
  },
  after: "message",
  redirect_url: "",
  urls: {
    page: "https://forms.example.test/f/newsletter",
    embed_script: "https://forms.example.test/embed.js",
  },
  embed_code: '<script src="https://forms.example.test/embed.js"></script>',
  html_code: "<form></form>",
  unpublished_changes: true,
  published_at: null,
  publish: null,
  signups: 0,
  confirmations: 0,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
} as const satisfies Form;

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

function retryingClient(fetch: typeof globalThis.fetch): AhaSendClient {
  return new AhaSendClient({
    apiKey: "aha-sk-test",
    accountId: ACCOUNT_ID,
    baseUrl: "https://api.test",
    fetch,
    retry: { maxRetries: 1, baseDelayMs: 1, maxDelayMs: 1, jitter: false },
  });
}

describe("FormsClient", () => {
  it("list() sends the page query without a key and returns the page", async () => {
    const pagination = { has_more: false, next_cursor: null, previous_cursor: null };
    const { fetch, calls } = captureFetch(() => page([FORM], pagination));

    const result = await makeClient(fetch).forms.list(
      { limit: 10, after: "cursor-1" },
      { headers: { "x-trace-id": "forms-1" } },
    );

    expect(calls[0]!.operationId).toBe("getForms");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`https://api.test${FORMS_PATH}?limit=10&after=cursor-1`);
    expect(calls[0]!.headers["x-trace-id"]).toBe("forms-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(result).toEqual({ object: "list", data: [FORM], pagination });
    expectTypeOf(result).toEqualTypeOf<PaginatedResponse<Form>>();
  });

  it("iterate() follows next_cursor and keeps the limit on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page(
        [{ ...FORM, name: `form-${index}` }],
        index === 0 ? { has_more: true, next_cursor: "second-page" } : { has_more: false },
      ),
    );
    const names: string[] = [];

    for await (const form of makeClient(fetch).forms.iterate({ limit: 1 })) {
      names.push(form.name);
    }

    expect(names).toEqual(["form-0", "form-1"]);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?limit=1",
      "?limit=1&after=second-page",
    ]);
  });

  it("create() sends the form with the caller's idempotency key and returns it", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM, 201));
    const body: CreateFormRequest = {
      name: "Newsletter sign-up",
      list_ids: [LIST_ID],
      from: { email: "news@example.com", name: "Example News" },
      content: {
        heading: "Get our newsletter",
        privacy_url: "https://example.com/privacy",
        fields: [{ source: "contact_field", key: "plan_tier", options: ["free", "paid"] }],
      },
      design: { image_place: "beside", logo: null },
    };

    const form = await makeClient(fetch).forms.create(body, { idempotencyKey: "form-create-1" });

    expect(calls[0]!.operationId).toBe("createForm");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url).toBe(`https://api.test${FORMS_PATH}`);
    expect(calls[0]!.headers["idempotency-key"]).toBe("form-create-1");
    expect(JSON.parse(calls[0]!.body!)).toEqual(body);
    expect(form).toEqual(FORM);
    expectTypeOf(form).toEqualTypeOf<Form>();
  });

  it("create() retries a 5xx with the key it generated", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(FORM, 201),
    );

    await expect(
      retryingClient(fetch).forms.create({
        name: "Newsletter sign-up",
        list_ids: [LIST_ID],
        from: { email: "news@example.com" },
      }),
    ).resolves.toEqual(FORM);

    expect(calls).toHaveLength(2);
    const generated = calls[0]!.headers["idempotency-key"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1]!.headers["idempotency-key"]).toBe(generated);
  });

  it("create() with single opt-in maps the 403 of a plan without it to AhaSendPermissionError", async () => {
    const { fetch, calls } = captureFetch(() =>
      json({ message: "Single opt-in is for paid plans only." }, 403),
    );

    const error = await rejectionOf(
      makeClient(fetch).forms.create({
        name: "Newsletter sign-up",
        list_ids: [LIST_ID],
        from: { email: "news@example.com" },
        opt_in: "single",
      }),
    );

    expect(error).toBeInstanceOf(AhaSendPermissionError);
    expect((error as AhaSendPermissionError).status).toBe(403);
    expect((error as AhaSendPermissionError).message).toContain(
      "Single opt-in is for paid plans only.",
    );
    expect(JSON.parse(calls[0]!.body!)).toMatchObject({ opt_in: "single" });
    expect(calls).toHaveLength(1);
  });

  it("get() reads one form without a key", async () => {
    const published = { ...FORM, state: "live", publish: { status: "publishing", message: "" } };
    const { fetch, calls } = captureFetch(() => json(published));

    const form = await makeClient(fetch).forms.get(FORM_ID);

    expect(calls[0]!.operationId).toBe("getForm");
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`https://api.test${FORM_PATH}`);
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(form.publish?.status).toBe("publishing");
    expect(form).toEqual(published);
  });

  it("update() sends only the field that it names, with an idempotency key", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM));
    const body: UpdateFormRequest = { design: { button: "#0b5fff" } };

    const form = await makeClient(fetch).forms.update(FORM_ID, body, {
      idempotencyKey: "form-update-1",
    });

    expect(calls[0]!.operationId).toBe("updateForm");
    expect(calls[0]!.method).toBe("PUT");
    expect(calls[0]!.url).toBe(`https://api.test${FORM_PATH}`);
    expect(calls[0]!.headers["idempotency-key"]).toBe("form-update-1");
    expect(calls[0]!.body).toBe('{"design":{"button":"#0b5fff"}}');
    expect(form).toEqual(FORM);
  });

  it("update() keeps a null that empties a value in the body", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM));

    await makeClient(fetch).forms.update(FORM_ID, {
      content: { footer: null, notes: null },
      design: { logo: null },
      redirect_url: null,
    });

    expect(calls[0]!.body).toBe(
      '{"content":{"footer":null,"notes":null},"design":{"logo":null},"redirect_url":null}',
    );
    expect(calls[0]!.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("update() maps a refused form to AhaSendBadRequestError with its message", async () => {
    const { fetch } = captureFetch(() =>
      json(
        { message: "content.privacy_url: Use a link that starts with https:// or http://." },
        400,
      ),
    );

    const error = await rejectionOf(
      makeClient(fetch).forms.update(FORM_ID, { content: { privacy_url: "ftp://x" } }),
    );

    expect(error).toBeInstanceOf(AhaSendBadRequestError);
    expect((error as AhaSendBadRequestError).message).toContain("content.privacy_url");
  });

  it("update() with single opt-in maps the 403 of a plan without it to AhaSendPermissionError", async () => {
    const { fetch } = captureFetch(() =>
      json({ message: "Single opt-in is for paid plans only." }, 403),
    );

    const error = await rejectionOf(makeClient(fetch).forms.update(FORM_ID, { opt_in: "single" }));

    expect(error).toBeInstanceOf(AhaSendPermissionError);
  });

  it("delete() sends no key and no body", async () => {
    const { fetch, calls } = captureFetch(() => json({ message: "Form deleted." }));

    const result = await makeClient(fetch).forms.delete(FORM_ID);

    expect(calls[0]!.operationId).toBe("deleteForm");
    expect(calls[0]!.method).toBe("DELETE");
    expect(calls[0]!.url).toBe(`https://api.test${FORM_PATH}`);
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(result).toEqual({ message: "Form deleted." });
  });

  it("delete() of a form that a double opt-in list uses answers AhaSendConflictError", async () => {
    const { fetch } = captureFetch(() =>
      json({ message: "Used by lists: Newsletter. Change those lists first." }, 409),
    );

    const error = await rejectionOf(makeClient(fetch).forms.delete(FORM_ID));

    expect(error).toBeInstanceOf(AhaSendConflictError);
    expect(error).not.toBeInstanceOf(AhaSendIdempotencyConflictError);
  });

  it.each([
    ["publish", "publishForm", "publish"],
    ["turnOn", "turnOnForm", "turn-on"],
    ["turnOff", "turnOffForm", "turn-off"],
  ] as const)(
    "%s() posts to the form with a key and no body",
    async (method, operationId, action) => {
      const answer = { ...FORM, state: method === "turnOff" ? "off" : "live" };
      const { fetch, calls } = captureFetch(() => json(answer));

      const form = await makeClient(fetch).forms[method](FORM_ID, {
        idempotencyKey: `form-${action}-1`,
      });

      expect(calls[0]!.operationId).toBe(operationId);
      expect(calls[0]!.method).toBe("POST");
      expect(calls[0]!.url).toBe(`https://api.test${FORM_PATH}/${action}`);
      expect(calls[0]!.headers["idempotency-key"]).toBe(`form-${action}-1`);
      expect(calls[0]!.body).toBeUndefined();
      expect(form).toEqual(answer);
    },
  );

  it("publish() retries a 5xx with the key it generated", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      index === 0 ? json({ message: "bad gateway" }, 502) : json(FORM),
    );

    await expect(retryingClient(fetch).forms.publish(FORM_ID)).resolves.toEqual(FORM);

    expect(calls).toHaveLength(2);
    const generated = calls[0]!.headers["idempotency-key"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1]!.headers["idempotency-key"]).toBe(generated);
  });

  it("turnOn() of a form that was never published answers AhaSendConflictError once", async () => {
    const { fetch, calls } = captureFetch(() =>
      json({ message: "Publish the form before you turn it on." }, 409),
    );

    const error = await rejectionOf(retryingClient(fetch).forms.turnOn(FORM_ID));

    expect(error).toBeInstanceOf(AhaSendConflictError);
    expect(error).not.toBeInstanceOf(AhaSendIdempotencyConflictError);
    expect(calls).toHaveLength(1);
  });
});
