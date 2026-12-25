import { describe, expect, expectTypeOf, it } from "vitest";
import { AhaSendClient } from "../src/client.js";
import {
  AhaSendBadRequestError,
  AhaSendConflictError,
  AhaSendIdempotencyConflictError,
  AhaSendNotFoundError,
  AhaSendPermissionError,
} from "../src/errors.js";
import type {
  CreateFormRequest,
  Form,
  FormSignup,
  UpdateFormRequest,
} from "../src/resources/forms.js";
import type { PaginatedResponse } from "../src/types/common.js";
import { ACCOUNT_ID, FORM_ID, LIST_ID, captureFetch, makeClient } from "./helpers/resource-call.js";

const FORMS_PATH = `/v2/accounts/${ACCOUNT_ID}/forms`;
const FORM_PATH = `${FORMS_PATH}/${FORM_ID}`;
const SIGNUPS_PATH = `${FORM_PATH}/signups`;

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
  translations: {
    de: {
      content: {
        overline: "",
        heading: "Abonniere unseren Newsletter",
        text: "",
        button: "Abonnieren",
        consent: "Ja, schickt mir den Newsletter.",
        notes: "",
        fields: {
          email: { label: "E-Mail", placeholder: "du@example.com" },
          field_plan_tier: { label: "Tarif", placeholder: "" },
        },
      },
      texts: {
        inbox_heading: "Schau in dein Postfach",
        inbox_text: "Wir haben dir eine E-Mail geschickt.",
        email_subject: "Bitte bestätigen",
        email_text: "Bestätige deine Anmeldung.",
        email_button: "Bestätigen",
        thanks_heading: "Danke",
        thanks_text: "Du stehst auf der Liste.",
      },
      unsubscribe_page: { texts: { heading: "Newsletter abbestellen?" } },
    },
  },
  unsubscribe_page: { enabled: true, texts: { heading: "Leave the newsletter?", note: "" } },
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

/** A sign-up with the form that nobody confirmed yet, whose confirmation email went out. */
const WAITING_SIGNUP = {
  object: "form_signup",
  id: "23232323-2323-4323-8323-232323232323",
  form_id: FORM_ID,
  source: "form",
  status: "waiting",
  email: "person@example.com",
  contact_id: null,
  page_url: "https://example.com/join",
  signed_up_at: "2026-12-01T09:30:00Z",
  confirmed_at: null,
  expires_at: "2026-12-22T09:30:00Z",
  sandbox: false,
  last_confirmation_email: {
    status: "sent",
    reason: null,
    message_id: "34343434-3434-4434-8434-343434343434",
    sent_at: "2026-12-01T09:30:02Z",
  },
} as const satisfies FormSignup;

/** The same sign-up once it is confirmed. */
const JOINED_SIGNUP = {
  ...WAITING_SIGNUP,
  status: "joined",
  contact_id: "12121212-1212-4212-8212-121212121212",
  confirmed_at: "2026-12-01T09:35:00Z",
  expires_at: null,
} as const satisfies FormSignup;

/** A sandbox sign-up of the API without a confirmation email, whose consent ended. */
const ENDED_SIGNUP = {
  ...JOINED_SIGNUP,
  source: "api",
  status: "ended",
  page_url: null,
  sandbox: true,
  last_confirmation_email: null,
} as const satisfies FormSignup;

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

  it("create() sends a language and the unsubscribe page", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM, 201));

    const form = await makeClient(fetch).forms.create({
      name: "Newsletter sign-up",
      language: "en",
      list_ids: [LIST_ID],
      from: { email: "news@example.com" },
      translations: {
        de: {
          content: { heading: "Abonniere", fields: { field_plan_tier: { label: "Tarif" } } },
          texts: { email_subject: "Bitte bestätigen" },
          unsubscribe_page: { texts: { heading: "Abbestellen?" } },
        },
      },
      unsubscribe_page: { enabled: true, texts: { heading: "Leave?", note: "" } },
    });

    expect(calls[0]!.body).toBe(
      '{"name":"Newsletter sign-up","language":"en",' +
        `"list_ids":["${LIST_ID}"],"from":{"email":"news@example.com"},` +
        '"translations":{"de":{"content":{"heading":"Abonniere",' +
        '"fields":{"field_plan_tier":{"label":"Tarif"}}},' +
        '"texts":{"email_subject":"Bitte bestätigen"},' +
        '"unsubscribe_page":{"texts":{"heading":"Abbestellen?"}}}},' +
        '"unsubscribe_page":{"enabled":true,"texts":{"heading":"Leave?","note":""}}}',
    );
    expect(form.translations.de?.content.fields["field_plan_tier"]?.label).toBe("Tarif");
    expect(form.unsubscribe_page).toEqual(FORM.unsubscribe_page);
  });

  it("create() has no language to remove, so its type refuses null for one", () => {
    const body: CreateFormRequest = {
      name: "Newsletter sign-up",
      list_ids: [LIST_ID],
      from: {},
      // @ts-expect-error Only an update removes a language with null.
      translations: { de: null },
    };

    expect(body.translations).toEqual({ de: null });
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

  it("update() changes one text of a language and sends nothing else of it", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM));

    await makeClient(fetch).forms.update(FORM_ID, {
      translations: { de: { content: { heading: "Abonniere unseren Newsletter" } } },
    });

    expect(calls[0]!.body).toBe(
      '{"translations":{"de":{"content":{"heading":"Abonniere unseren Newsletter"}}}}',
    );
  });

  it("update() sends null for a language that it removes", async () => {
    const { fetch, calls } = captureFetch(() => json({ ...FORM, translations: {} }));

    const form = await makeClient(fetch).forms.update(FORM_ID, { translations: { de: null } });

    expect(calls[0]!.body).toBe('{"translations":{"de":null}}');
    expect(form.translations).toEqual({});
  });

  it("update() keeps null and an empty text of the unsubscribe page apart", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM));

    await makeClient(fetch).forms.update(FORM_ID, {
      translations: { de: { unsubscribe_page: { texts: { heading: null, note: "" } } } },
      unsubscribe_page: { texts: { heading: null, note: "" } },
    });

    expect(calls[0]!.body).toBe(
      '{"translations":{"de":{"unsubscribe_page":{"texts":{"heading":null,"note":""}}}},' +
        '"unsubscribe_page":{"texts":{"heading":null,"note":""}}}',
    );
  });

  it("update() turns the unsubscribe page off with false", async () => {
    const { fetch, calls } = captureFetch(() => json(FORM));

    await makeClient(fetch).forms.update(FORM_ID, { unsubscribe_page: { enabled: false } });

    expect(calls[0]!.body).toBe('{"unsubscribe_page":{"enabled":false}}');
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

describe("FormSignupsClient", () => {
  it("list() sends every filter and the page query without a key", async () => {
    const pagination = { has_more: false, next_cursor: null, previous_cursor: null };
    const { fetch, calls } = captureFetch(() => page([WAITING_SIGNUP], pagination));

    const result = await makeClient(fetch).forms.signups.list(
      FORM_ID,
      {
        email: "Person+Tag@Example.com",
        status: "waiting",
        from_time: "2026-12-01T00:00:00+01:00",
        to_time: "2026-12-24T00:00:00Z",
        limit: 5,
        after: "cursor-1",
      },
      { headers: { "x-trace-id": "signups-1" } },
    );

    expect(calls[0]!.operationId).toBe("getFormSignups");
    expect(calls[0]!.method).toBe("GET");
    expect(new URL(calls[0]!.url).pathname).toBe(SIGNUPS_PATH);
    expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({
      email: "Person+Tag@Example.com",
      status: "waiting",
      from_time: "2026-12-01T00:00:00+01:00",
      to_time: "2026-12-24T00:00:00Z",
      limit: "5",
      after: "cursor-1",
    });
    expect(calls[0]!.headers["x-trace-id"]).toBe("signups-1");
    expect(calls[0]!.headers).not.toHaveProperty("idempotency-key");
    expect(calls[0]!.body).toBeUndefined();
    expect(result).toEqual({ object: "list", data: [WAITING_SIGNUP], pagination });
    expectTypeOf(result).toEqualTypeOf<PaginatedResponse<FormSignup>>();
  });

  it.each([
    ["email", "person@example.com"],
    ["status", "ended"],
    ["from_time", "2026-12-01T00:00:00Z"],
    ["to_time", "2026-12-24T00:00:00Z"],
  ])("list() sends %s alone", async (name, value) => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));

    await makeClient(fetch).forms.signups.list(FORM_ID, { [name]: value });

    expect([...new URL(calls[0]!.url).searchParams]).toEqual([[name, value]]);
  });

  it("list() without params sends no query", async () => {
    const { fetch, calls } = captureFetch(() => page([], { has_more: false }));

    await makeClient(fetch).forms.signups.list(FORM_ID);

    expect(calls[0]!.url).toBe(`https://api.test${SIGNUPS_PATH}`);
  });

  it("list() returns a sign-up of each state", async () => {
    const signups = [WAITING_SIGNUP, JOINED_SIGNUP, ENDED_SIGNUP];
    const { fetch } = captureFetch(() => page(signups, { has_more: false }));

    const { data } = await makeClient(fetch).forms.signups.list(FORM_ID);

    expect(data).toEqual(signups);
    expect(data.map(({ status }) => status)).toEqual(["waiting", "joined", "ended"]);
    expect(data.map(({ last_confirmation_email: email }) => email?.status)).toEqual([
      "sent",
      "sent",
      undefined,
    ]);
  });

  it("iterate() follows next_cursor and keeps the filters on every page", async () => {
    const { fetch, calls } = captureFetch((_call, index) =>
      page(
        [index === 0 ? WAITING_SIGNUP : JOINED_SIGNUP],
        index === 0 ? { has_more: true, next_cursor: "second-page" } : { has_more: false },
      ),
    );
    const statuses: string[] = [];

    for await (const signup of makeClient(fetch).forms.signups.iterate(FORM_ID, {
      email: "person@example.com",
      limit: 1,
    })) {
      statuses.push(signup.status);
    }

    expect(statuses).toEqual(["waiting", "joined"]);
    expect(calls.map(({ url }) => new URL(url).pathname)).toEqual([SIGNUPS_PATH, SIGNUPS_PATH]);
    expect(calls.map(({ url }) => new URL(url).search)).toEqual([
      "?email=person%40example.com&limit=1",
      "?email=person%40example.com&limit=1&after=second-page",
    ]);
  });

  it("list() maps the 403 of a key without contacts:read to AhaSendPermissionError", async () => {
    const { fetch } = captureFetch(() => json({ message: "insufficient permissions" }, 403));

    await expect(makeClient(fetch).forms.signups.list(FORM_ID)).rejects.toBeInstanceOf(
      AhaSendPermissionError,
    );
  });

  it("list() of an unknown form maps the 404 to AhaSendNotFoundError", async () => {
    const { fetch } = captureFetch(() => json({ message: "form not found" }, 404));

    await expect(makeClient(fetch).forms.signups.list(FORM_ID)).rejects.toBeInstanceOf(
      AhaSendNotFoundError,
    );
  });
});
