import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import yaml from "js-yaml";
import { describe, expect, it } from "vitest";

type JsonRecord = Record<string, unknown>;

const document = record(
  yaml.load(readFileSync(resolve(process.cwd(), "openapi.yaml"), "utf8")),
  "OpenAPI document",
);

function record(value: unknown, location: string): JsonRecord {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${location} must be an object`);
  }
  return value as JsonRecord;
}

function schema(name: string): JsonRecord {
  const components = record(document.components, "OpenAPI components");
  const schemas = record(components.schemas, "OpenAPI schemas");
  return record(schemas[name], `OpenAPI schema ${name}`);
}

function properties(name: string): JsonRecord {
  return record(schema(name).properties, `${name} properties`);
}

function property(schemaName: string, propertyName: string): JsonRecord {
  return record(properties(schemaName)[propertyName], `${schemaName}.${propertyName}`);
}

function operation(path: string, method: string): JsonRecord {
  const paths = record(document.paths, "OpenAPI paths");
  return record(record(paths[path], `OpenAPI path ${path}`)[method], `${method} ${path}`);
}

function scopes(path: string, method: string): unknown {
  const [requirement] = operation(path, method).security as JsonRecord[];
  return requirement!.BearerAuth;
}

function responseRef(path: string, method: string, status: string): unknown {
  return record(record(operation(path, method).responses, "responses")[status], status).$ref;
}

function hasIdempotencyKey(path: string, method: string): boolean {
  return ((operation(path, method).parameters ?? []) as JsonRecord[]).some(
    ({ $ref }) => $ref === "#/components/parameters/IdempotencyKey",
  );
}

function responseStatuses(path: string, method: string): string[] {
  return Object.keys(record(operation(path, method).responses, "responses"));
}

function componentParameter(name: string): JsonRecord {
  const components = record(document.components, "OpenAPI components");
  return record(record(components.parameters, "OpenAPI parameters")[name], name);
}

function queryParameter(path: string, method: string, name: string): JsonRecord {
  const parameter = ((operation(path, method).parameters ?? []) as JsonRecord[]).find(
    (value) => value.in === "query" && value.name === name,
  );
  return record(parameter, `${method} ${path} query ${name}`);
}

function nullableProperties(schemaName: string): string[] {
  return Object.entries(properties(schemaName))
    .filter(([, value]) => {
      const type = record(value, `${schemaName} property`).type;
      return Array.isArray(type) && type.includes("null");
    })
    .map(([name]) => name);
}

describe("authoritative OpenAPI model contracts", () => {
  it("pins curated response requiredness and nullability", () => {
    expect(schema("Account").required).toEqual([
      "object",
      "id",
      "parent_account_id",
      "created_at",
      "updated_at",
      "name",
      "website",
      "about",
      "track_opens",
      "track_clicks",
      "reject_bad_recipients",
      "reject_mistyped_recipients",
      "message_metadata_retention",
      "message_data_retention",
      "owner_id",
    ]);
    expect(nullableProperties("Account")).toEqual(["parent_account_id"]);

    expect(schema("DNSRecord").required).toEqual([
      "type",
      "host",
      "content",
      "required",
      "propagated",
    ]);
    expect(nullableProperties("DNSRecord")).toEqual([]);

    expect(schema("Domain").required).toEqual([
      "object",
      "id",
      "created_at",
      "updated_at",
      "domain",
      "account_id",
      "dns_records",
      "last_dns_check_at",
      "dns_valid",
      "tracking_subdomain",
      "return_path_subdomain",
      "subscription_subdomain",
      "media_subdomain",
      "dkim_rotation_interval_days",
      "dkim_selector",
      "rotation_ready",
      "dsn_recipient",
      "sending_type",
      "paused",
      "paused_at",
      "pause_reason",
    ]);
    expect(nullableProperties("Domain")).toEqual([
      "last_dns_check_at",
      "tracking_subdomain",
      "return_path_subdomain",
      "subscription_subdomain",
      "media_subdomain",
      "dkim_rotation_interval_days",
      "dkim_selector",
      "dsn_recipient",
      "paused_at",
      "pause_reason",
    ]);

    expect(schema("Route").required).toEqual([
      "object",
      "id",
      "created_at",
      "updated_at",
      "name",
      "url",
      "recipient",
      "attachments",
      "headers",
      "group_by_message_id",
      "strip_replies",
      "enabled",
      "success_count",
      "error_count",
      "errors_since_last_success",
      "last_request_at",
    ]);
    expect(nullableProperties("Route")).toEqual(["last_request_at"]);
  });

  it("pins nullable Route update fields without weakening the response", () => {
    expect(schema("UpdateRouteRequest").required).toBeUndefined();
    expect(nullableProperties("UpdateRouteRequest")).toEqual([
      "name",
      "url",
      "recipient",
      "attachments",
      "headers",
      "group_by_message_id",
      "strip_replies",
      "enabled",
    ]);
  });

  it("distinguishes create and update DKIM selector semantics", () => {
    const createSelector = property("CreateDomainRequest", "dkim_selector");
    const updateSelector = property("UpdateDomainRequest", "dkim_selector");

    expect(schema("CreateDomainRequest").required).toEqual(["domain"]);
    expect(createSelector.type).toEqual(["string", "null"]);
    expect(createSelector.description).toContain(
      "Omit, send null, or send an empty or whitespace-only string to use the default selector (no per-domain override)",
    );
    expect(schema("UpdateDomainRequest").required).toBeUndefined();
    expect(updateSelector.type).toEqual(["string", "null"]);
    expect(updateSelector.description).toContain(
      "Omit or send null to leave the current value unchanged",
    );
    expect(updateSelector.description).toContain(
      "send an empty or whitespace-only string to clear the override",
    );
  });

  it("pins API-key non-empty scope arrays and non-null update alternatives", () => {
    expect(schema("CreateAPIKeyRequest").required).toEqual(["label", "scopes"]);
    expect(property("CreateAPIKeyRequest", "scopes")).toMatchObject({
      type: "array",
      minItems: 1,
    });
    expect(property("UpdateAPIKeyRequest", "scopes")).toMatchObject({
      type: ["array", "null"],
      minItems: 1,
    });
    expect(schema("UpdateAPIKeyRequest").anyOf).toEqual([
      { required: ["label"], properties: { label: { type: "string" } } },
      { required: ["scopes"], properties: { scopes: { type: "array" } } },
      { required: ["ip_allow_list"], properties: { ip_allow_list: { type: "array" } } },
    ]);
  });

  it("pins the transactional template read models", () => {
    expect(schema("TemplateVariable").required).toEqual(["name", "required", "kind"]);
    expect(Object.keys(properties("TemplateVariable"))).toEqual([
      "name",
      "required",
      "kind",
      "item_fields",
    ]);
    expect(property("TemplateVariable", "required").type).toBe("boolean");
    expect(property("TemplateVariable", "kind")).toMatchObject({
      type: "string",
      enum: ["value", "condition", "list"],
    });
    expect(property("TemplateVariable", "item_fields")).toMatchObject({
      type: "array",
      items: { type: "string" },
    });

    expect(schema("Template").required).toEqual([
      "object",
      "id",
      "created_at",
      "updated_at",
      "name",
      "subject",
      "preheader",
      "variables",
      "from",
      "reply_to",
      "editor",
      "has_draft",
    ]);
    // List items leave `content` out, and only the answer to a write that carried
    // `content.markup` has `markup_warnings`, so these two are the optional fields.
    expect(Object.keys(properties("Template"))).toEqual([
      ...(schema("Template").required as string[]),
      "content",
      "markup_warnings",
    ]);
    expect(nullableProperties("Template")).toEqual([]);
    expect(property("Template", "editor").$ref).toBe("#/components/schemas/TemplateEditor");
    expect(schema("TemplateEditor").enum).toEqual(["advanced", "simple", "html"]);
    expect(property("Template", "content").oneOf).toEqual([
      { $ref: "#/components/schemas/TemplateContent" },
      { type: "null" },
    ]);
    expect(schema("TemplateContent").required).toEqual(["text_is_custom"]);
    expect(Object.keys(properties("TemplateContent"))).toEqual([
      "mjml",
      "html",
      "text",
      "text_is_custom",
      "markup",
      "markup_error",
    ]);
    expect(nullableProperties("TemplateContent")).toEqual(["markup"]);
    expect(property("TemplateContent", "markup_error").required).toEqual(["code", "message"]);
    expect(
      record(
        record(property("TemplateContent", "markup_error").properties, "markup_error properties")
          .code,
        "markup_error.code",
      ).enum,
    ).toEqual([
      "no_design",
      "html_block",
      "unmapped_block",
      "bad_stored_value",
      "renderer_unavailable",
      "rate_limited",
    ]);
    expect(property("Template", "object").enum).toEqual(["template"]);
    expect(property("Template", "variables")).toMatchObject({
      type: "array",
      items: { $ref: "#/components/schemas/TemplateVariable" },
    });
    // A template without a default sender reads as a null `from` and a null `reply_to`,
    // and both take the shape of a send's address fields.
    expect(property("Template", "from").oneOf).toEqual([
      { $ref: "#/components/schemas/Address" },
      { type: "null" },
    ]);
    expect(property("Template", "reply_to").oneOf).toEqual([
      { $ref: "#/components/schemas/Address" },
      { type: "null" },
    ]);

    expect(schema("MessageSummary").required).toContain("template_id");
    expect(property("MessageSummary", "template_id")).toMatchObject({
      type: ["string", "null"],
      format: "uuid",
    });

    expect(schema("PaginatedTemplatesResponse").required).toEqual(["object", "data", "pagination"]);
    expect(property("PaginatedTemplatesResponse", "data")).toMatchObject({
      type: "array",
      items: { $ref: "#/components/schemas/Template" },
    });
  });

  it("pins the template version and write models", () => {
    expect(schema("TemplateVersion").required).toEqual([
      "object",
      "id",
      "version",
      "published_at",
      "published_by",
    ]);
    expect(property("TemplateVersion", "published_by").oneOf).toEqual([
      { $ref: "#/components/schemas/TemplatePublisher" },
      { type: "null" },
    ]);
    expect(property("TemplatePublisher", "type").enum).toEqual(["user", "api_key"]);
    expect(schema("TemplateVersionsResponse").required).toEqual(["object", "data"]);
    expect(properties("TemplateVersionsResponse")).not.toHaveProperty("pagination");

    // An update tells a missing field from null: null clears these fields.
    expect(nullableProperties("UpdateTemplateRequest")).toEqual(["subject", "preheader"]);
    for (const field of ["from", "reply_to"]) {
      expect(property("UpdateTemplateRequest", field).oneOf).toEqual([
        { $ref: "#/components/schemas/TemplateAddressInput" },
        { type: "null" },
      ]);
    }
    expect(property("UpdateTemplateRequest", "content").$ref).toBe(
      "#/components/schemas/TemplateContentInput",
    );
    expect(properties("UpdateTemplateRequest")).not.toHaveProperty("editor");
    expect(schema("CreateTemplateRequest").required).toEqual(["name"]);
    expect(nullableProperties("TemplateContentInput")).toEqual(["text", "markup"]);
    // A read `content` can be sent back as it is, so the input takes any `markup_error`.
    expect(property("TemplateContentInput", "markup_error")).not.toHaveProperty("type");
    expect(schema("RestoreTemplateVersionRequest").required).toBeUndefined();
    expect(Object.keys(properties("RestoreTemplateVersionRequest"))).toEqual(["publish"]);
  });

  it("pins the campaign template and campaign read models", () => {
    // List items leave `content` out, and only the answer to a write that carried
    // `content.markup` has `markup_warnings`, so these two are the optional fields.
    expect(Object.keys(properties("CampaignTemplate"))).toEqual([
      ...(schema("CampaignTemplate").required as string[]),
      "content",
      "markup_warnings",
    ]);
    expect(property("CampaignTemplate", "content").oneOf).toEqual([
      { $ref: "#/components/schemas/TemplateContent" },
      { type: "null" },
    ]);

    // Every campaign field is present; the unset ones are null, never absent.
    expect(Object.keys(properties("CampaignListItem"))).toEqual(
      schema("CampaignListItem").required,
    );
    expect(nullableProperties("CampaignListItem")).toEqual([
      "subject",
      "preheader",
      "reply_to",
      "status_reason",
      "send_at",
      "send_resumes_at",
      "finished_at",
    ]);
    expect(property("CampaignListItem", "from").oneOf).toEqual([
      { $ref: "#/components/schemas/Address" },
      { type: "null" },
    ]);
    const campaign = schema("Campaign").allOf as JsonRecord[];
    expect(campaign[0]).toEqual({ $ref: "#/components/schemas/CampaignListItem" });
    expect(campaign[1]!.required).toEqual([
      "list_ids",
      "segment_ids",
      "exclude_list_ids",
      "exclude_segment_ids",
      "editor",
      "content",
      "ready",
      "issues",
    ]);
    // Only the answer to a write that carried `content.markup` has `markup_warnings`, so it is
    // the one optional field.
    expect(Object.keys(record(campaign[1]!.properties, "Campaign properties"))).toEqual([
      ...(campaign[1]!.required as string[]),
      "markup_warnings",
    ]);
    expect(schema("CampaignStatus").enum).toEqual([
      "draft",
      "validating",
      "waiting_for_review",
      "scheduled",
      "sending",
      "paused",
      "sent",
      "canceled",
      "failed",
    ]);
    expect(property("CampaignIssue", "code").enum).toEqual([
      "sender_missing",
      "lists_missing",
      "subject_missing",
      "preheader_missing",
      "design_missing",
      "text_broken",
      "text_unchecked",
      "unsubscribe_link_missing",
    ]);
  });

  it("pins the campaign write, send, test and report models", () => {
    expect(schema("CreateCampaignRequest").required).toEqual(["name"]);
    expect(nullableProperties("UpdateCampaignRequest")).toEqual([
      "subject",
      "preheader",
      "reply_to",
    ]);
    expect(property("UpdateCampaignRequest", "from").oneOf).toEqual([
      { $ref: "#/components/schemas/TemplateAddressInput" },
      { type: "null" },
    ]);
    expect(properties("UpdateCampaignRequest")).not.toHaveProperty("editor");
    expect(properties("UpdateCampaignRequest")).not.toHaveProperty("template_id");
    // `[]` is a valid list_ids next to segment_ids; the API refuses an empty audience itself.
    for (const request of ["CreateCampaignRequest", "UpdateCampaignRequest"]) {
      expect(property(request, "list_ids")).not.toHaveProperty("minItems");
      expect(property(request, "list_ids").maxItems).toBe(50);
      expect(property(request, "segment_ids").maxItems).toBe(10);
      expect(property(request, "exclude_list_ids").maxItems).toBe(50);
      expect(property(request, "exclude_segment_ids").maxItems).toBe(10);
    }
    expect(schema("SendCampaignRequest").required).toBeUndefined();
    expect(property("SendCampaignRequest", "send_at").type).toBe("string");

    // A refusal carries issues only when the campaign has them.
    expect(schema("CampaignNotReady").required).toEqual(["message"]);
    expect(Object.keys(properties("CampaignNotReady"))).toEqual(["message", "issues"]);
    expect(schema("CampaignSend").allOf).toEqual([
      { $ref: "#/components/schemas/Campaign" },
      expect.objectContaining({ required: ["warnings"] }),
    ]);
    expect(schema("CampaignTest").required).toEqual([
      "object",
      "sent_to",
      "failed",
      "result_unknown",
    ]);

    expect(property("CampaignStats", "report").oneOf).toEqual([
      { $ref: "#/components/schemas/CampaignStatsReport" },
      { type: "null" },
    ]);
    expect(nullableProperties("CampaignStatsRates")).toEqual([
      "open_rate",
      "click_rate",
      "bounce_rate",
      "deferral_rate",
    ]);
    expect(nullableProperties("CampaignRecipient")).toEqual([
      "list_name",
      "segment_id",
      "segment_name",
      "bounce_classification",
      "bounce_reason",
      "bounce_message",
    ]);
    expect(property("PaginatedCampaignRecipientsResponse", "pagination").$ref).toBe(
      "#/components/schemas/PaginationInfo",
    );
  });

  it("pins the segment operations and models", () => {
    const segments = "/v2/accounts/{account_id}/segments";
    const segment = `${segments}/{segment_id}`;
    expect(scopes(segments, "get")).toEqual(["segments:read"]);
    expect(scopes(segments, "post")).toEqual(["segments:write"]);
    expect(scopes(`${segments}/preview`, "post")).toEqual(["segments:read", "contacts:read"]);
    expect(scopes(segment, "get")).toEqual(["segments:read"]);
    expect(scopes(segment, "put")).toEqual(["segments:write"]);
    expect(scopes(segment, "delete")).toEqual(["segments:delete"]);
    expect(scopes(`${segment}/contacts`, "get")).toEqual(["segments:read", "contacts:read"]);
    expect(scopes("/v2/accounts/{account_id}/contacts/{id_or_email}/segments", "get")).toEqual([
      "segments:read",
      "contacts:read",
    ]);

    // Only create takes a key; preview, update and delete take none.
    expect(hasIdempotencyKey(segments, "post")).toBe(true);
    expect(hasIdempotencyKey(`${segments}/preview`, "post")).toBe(false);
    expect(hasIdempotencyKey(segment, "put")).toBe(false);
    expect(hasIdempotencyKey(segment, "delete")).toBe(false);
    expect(responseRef(segments, "post", "409")).toBe(
      "#/components/responses/SegmentCreateConflict",
    );

    expect(property("SegmentCondition", "value").oneOf).toEqual([
      { type: ["string", "number", "boolean", "null"] },
      { $ref: "#/components/schemas/SegmentCampaignCount" },
    ]);
    expect(schema("SegmentCondition").required).toEqual(["field", "op"]);
    expect(schema("SegmentCampaignCount").required).toEqual(["count", "since"]);
    // A group holds conditions only, so groups nest one level deep.
    expect(record(property("SegmentDefinition", "conditions").items, "items").oneOf).toEqual([
      { $ref: "#/components/schemas/SegmentCondition" },
      { $ref: "#/components/schemas/SegmentGroup" },
    ]);
    expect(property("SegmentGroup", "conditions").items).toEqual({
      $ref: "#/components/schemas/SegmentCondition",
    });
    expect(property("SegmentDefinition", "schema_version").enum).toEqual([1]);
    expect(property("UpdateSegmentRequest", "definition").oneOf).toEqual([
      { $ref: "#/components/schemas/SegmentDefinition" },
      { type: "null" },
    ]);

    expect(nullableProperties("Segment")).toEqual(["failure_reason", "last_evaluated_at"]);
    const detail = schema("SegmentDetail").allOf as JsonRecord[];
    expect(detail[0]).toEqual({ $ref: "#/components/schemas/Segment" });
    expect(detail[1]!.required).toEqual(["marketable_count"]);
    expect(
      record(record(detail[1]!.properties, "SegmentDetail properties").marketable_count, "count")
        .type,
    ).toEqual(["integer", "null"]);
    expect(property("SegmentPreview", "count").type).toEqual(["integer", "null"]);
    for (const page of ["PaginatedSegmentsResponse", "PaginatedSegmentContactsResponse"]) {
      expect(property(page, "pagination").$ref).toBe("#/components/schemas/ContactPagination");
    }

    // A segment of a campaign's audience being rebuilt is a create or duplicate 409 too.
    const campaigns = "/v2/accounts/{account_id}/campaigns";
    expect(responseRef(campaigns, "post", "409")).toBe(
      "#/components/responses/CampaignCreateConflict",
    );
    expect(responseRef(`${campaigns}/{campaign_id}/duplicate`, "post", "409")).toBe(
      "#/components/responses/CampaignCreateConflict",
    );
  });

  it("pins the form and consent record operations and models", () => {
    const forms = "/v2/accounts/{account_id}/forms";
    const form = `${forms}/{form_id}`;
    const records = "/v2/accounts/{account_id}/consent-records";
    expect(scopes(forms, "get")).toEqual(["forms:read"]);
    expect(scopes(forms, "post")).toEqual(["forms:write"]);
    expect(scopes(form, "get")).toEqual(["forms:read"]);
    expect(scopes(form, "put")).toEqual(["forms:write"]);
    expect(scopes(form, "delete")).toEqual(["forms:delete"]);
    for (const action of ["publish", "turn-on", "turn-off"]) {
      expect(scopes(`${form}/${action}`, "post")).toEqual(["forms:write"]);
      expect(hasIdempotencyKey(`${form}/${action}`, "post")).toBe(true);
      expect(responseRef(`${form}/${action}`, "post", "409")).toBe(
        "#/components/responses/FormWriteConflict",
      );
    }
    expect(scopes(`${form}/signups`, "get")).toEqual(["forms:read", "contacts:read"]);
    expect(scopes(records, "get")).toEqual(["contacts:read"]);
    expect(scopes(`${records}/{record_id}`, "get")).toEqual(["contacts:read"]);

    // Every form write but the delete takes a key; the delete's 409 is its own.
    expect(hasIdempotencyKey(forms, "post")).toBe(true);
    expect(hasIdempotencyKey(form, "put")).toBe(true);
    expect(hasIdempotencyKey(form, "delete")).toBe(false);
    expect(responseRef(forms, "post", "409")).toBe("#/components/responses/FormWriteConflict");
    expect(responseRef(form, "put", "409")).toBe("#/components/responses/FormWriteConflict");
    expect(responseStatuses(form, "delete")).toContain("409");
    expect(responseStatuses(forms, "post")).toContain("403");
    for (const name of ["email", "contact_id", "list_id", "form_id", "from_time", "to_time"]) {
      expect(queryParameter(records, "get", name).required).not.toBe(true);
    }
    for (const name of ["email", "status", "from_time", "to_time"]) {
      expect(queryParameter(`${form}/signups`, "get", name).required).not.toBe(true);
    }

    expect(schema("CreateFormRequest").required).toEqual(["name", "list_ids", "from"]);
    expect(schema("UpdateFormRequest").required).toBeUndefined();
    expect(nullableProperties("Form")).toEqual(["single_accepted_at", "published_at"]);
    expect(property("Form", "publish").oneOf).toEqual([
      { $ref: "#/components/schemas/FormPublish" },
      { type: "null" },
    ]);
    expect(property("Form", "state").enum).toEqual(["off", "live"]);
    expect(property("FormPublish", "status").enum).toEqual([
      "publishing",
      "failed",
      "not_run",
      "changed",
      "blocked",
    ]);
    expect(property("ConsentRecord", "source").enum).toEqual(["form", "api", "preference_page"]);

    // null removes a language in an update only.
    const translation = { $ref: "#/components/schemas/FormTranslationInput" };
    expect(property("CreateFormRequest", "translations").additionalProperties).toEqual(translation);
    expect(property("UpdateFormRequest", "translations").additionalProperties).toEqual({
      oneOf: [translation, { type: "null" }],
    });
    expect(schema("Form").required).toEqual(
      expect.arrayContaining(["translations", "unsubscribe_page"]),
    );
    expect(schema("FormUnsubscribePage").required).toEqual(["enabled", "texts"]);
    expect(schema("FormUnsubscribeTexts").required).toBeUndefined();
    expect(nullableProperties("FormUnsubscribeTextsInput")).toEqual(
      Object.keys(properties("FormUnsubscribeTextsInput")),
    );

    expect(property("FormSignup", "status").enum).toEqual(["waiting", "joined", "ended"]);
    expect(property("FormSignup", "source").enum).toEqual(["form", "api"]);
    expect(nullableProperties("FormSignup")).toEqual([
      "contact_id",
      "page_url",
      "confirmed_at",
      "expires_at",
    ]);
    expect(property("FormSignupEmail", "status").enum).toEqual(["queued", "sent", "failed"]);
    expect(nullableProperties("FormSignupEmail")).toEqual(["reason", "message_id", "sent_at"]);

    // A list's opt-in, and the consent and confirmation email of an add.
    expect(property("ContactList", "opt_in").enum).toEqual(["single", "double"]);
    expect(nullableProperties("ContactList")).toEqual(["form_id"]);
    expect(schema("ListContactConsent").required).toEqual(["given_at", "text"]);
    expect(schema("ListContactAddResult").required).toEqual(
      expect.arrayContaining(["confirmation_email", "consent_record_id"]),
    );
    expect(schema("BatchListContactResult").required).toEqual([
      "position",
      "outcome",
      "confirmation_email",
      "consent_record_id",
    ]);
  });

  it("pins the contact field operations and models", () => {
    const fields = "/v2/accounts/{account_id}/contact-fields";
    const field = `${fields}/{key}`;
    expect(scopes(fields, "get")).toEqual(["contact-fields:read"]);
    expect(scopes(fields, "post")).toEqual(["contact-fields:write"]);
    expect(scopes(field, "get")).toEqual(["contact-fields:read"]);
    expect(scopes(field, "put")).toEqual(["contact-fields:write"]);
    expect(scopes(field, "delete")).toEqual(["contact-fields:delete"]);

    // Only create takes a key, and its 409 refusal releases it.
    expect(hasIdempotencyKey(fields, "post")).toBe(true);
    expect(hasIdempotencyKey(field, "put")).toBe(false);
    expect(hasIdempotencyKey(field, "delete")).toBe(false);
    expect(responseRef(fields, "post", "409")).toBe(
      "#/components/responses/ContactFieldCreateConflict",
    );
    expect(responseStatuses(field, "put")).toContain("409");
    expect(responseStatuses(field, "delete")).toContain("409");

    expect(schema("ContactField").required).toEqual(["object", "key", "label", "type"]);
    expect(property("ContactField", "type").enum).toEqual([
      "string",
      "number",
      "boolean",
      "date",
      "timestamp",
    ]);
    expect(schema("CreateContactFieldRequest").required).toEqual(["key", "type"]);
    expect(nullableProperties("CreateContactFieldRequest")).toEqual(["label"]);
    expect(schema("UpdateContactFieldRequest").required).toEqual(["label"]);
    expect(nullableProperties("ContactField")).toEqual([]);
  });

  it("pins the event operations and models", () => {
    const events = "/v2/accounts/{account_id}/events";
    const names = `${events}/names`;
    const name = `${names}/{name}`;
    expect(scopes(events, "get")).toEqual(["events:read", "contacts:read"]);
    expect(scopes(events, "post")).toEqual(["events:send"]);
    expect(scopes(`${events}/batch`, "post")).toEqual(["events:send"]);
    expect(scopes(names, "get")).toEqual(["events:read"]);
    expect(scopes(name, "get")).toEqual(["events:read"]);
    expect(scopes(name, "put")).toEqual(["events:write"]);
    expect(scopes(name, "delete")).toEqual(["events:delete"]);

    // The sends take a key and store their 202 and 400; the name writes take none.
    expect(hasIdempotencyKey(events, "post")).toBe(true);
    expect(hasIdempotencyKey(`${events}/batch`, "post")).toBe(true);
    expect(hasIdempotencyKey(name, "put")).toBe(false);
    expect(hasIdempotencyKey(name, "delete")).toBe(false);
    expect(responseRef(events, "post", "409")).toBe("#/components/responses/IdempotencyConflict");
    expect(responseStatuses(events, "post")).toEqual(expect.arrayContaining(["202", "413"]));
    expect(responseStatuses(`${events}/batch`, "post")).toEqual(
      expect.arrayContaining(["202", "413", "429"]),
    );
    expect(responseStatuses(events, "get")).toEqual(expect.arrayContaining(["404", "503"]));
    expect(responseStatuses(name, "delete")).toContain("409");
    expect(queryParameter(events, "get", "limit").schema).toMatchObject({ maximum: 100 });

    expect(property("SendEventBatchRequest", "data")).toMatchObject({ minItems: 1, maxItems: 100 });
    expect(schema("SendEventRequest").required).toEqual(["event"]);
    expect(nullableProperties("SendEventRequest")).toEqual([
      "contact_id",
      "email",
      "external_id",
      "data",
      "occurred_at",
    ]);
    expect(nullableProperties("Event")).toEqual(["data"]);
    expect(nullableProperties("EventName")).toEqual(["last_event_on"]);
    expect(property("BatchEventResult", "outcome").enum).toEqual([
      "stored",
      "stored_not_dispatched",
      "failed",
    ]);
  });

  it("pins the automation operations and models", () => {
    const automations = "/v2/accounts/{account_id}/automations";
    const automation = `${automations}/{automation_id}`;
    const run = `${automation}/runs/{run_id}`;
    expect(scopes(automations, "get")).toEqual(["automations:read"]);
    expect(scopes(automations, "post")).toEqual(["automations:write"]);
    expect(scopes(`${automations}/preview`, "post")).toEqual(["automations:read", "contacts:read"]);
    expect(scopes(`${automations}/simulate`, "post")).toEqual([
      "automations:read",
      "contacts:read",
    ]);
    expect(scopes(automation, "get")).toEqual(["automations:read"]);
    expect(scopes(automation, "put")).toEqual(["automations:write"]);
    expect(scopes(automation, "delete")).toEqual(["automations:delete"]);
    for (const action of ["publish", "pause", "resume", "stop", "cancel-runs"]) {
      expect(scopes(`${automation}/${action}`, "post"), action).toEqual(["automations:write"]);
    }
    expect(scopes(`${automation}/versions`, "get")).toEqual(["automations:read"]);
    expect(scopes(`${automation}/statistics`, "get")).toEqual(["automations:read"]);
    expect(scopes(`${automation}/test`, "post")).toEqual(["automations:write", "contacts:read"]);
    expect(scopes(`${automation}/runs`, "get")).toEqual(["automations:read", "contacts:read"]);
    expect(scopes(run, "get")).toEqual(["automations:read", "contacts:read"]);
    for (const action of ["cancel", "skip-wait", "event"]) {
      expect(scopes(`${run}/${action}`, "post"), action).toEqual(["automations:write"]);
    }
    expect(
      scopes("/v2/accounts/{account_id}/contacts/{id_or_email}/automation-runs", "get"),
    ).toEqual(["automations:read", "contacts:read"]);

    // Create and test take a key, and their 409 refusals release it; nothing else does.
    expect(hasIdempotencyKey(automations, "post")).toBe(true);
    expect(hasIdempotencyKey(`${automation}/test`, "post")).toBe(true);
    for (const [path, method] of [
      [`${automations}/preview`, "post"],
      [`${automations}/simulate`, "post"],
      [automation, "put"],
      [automation, "delete"],
      [`${automation}/publish`, "post"],
      [`${run}/event`, "post"],
    ] as const) {
      expect(hasIdempotencyKey(path, method), `${method} ${path}`).toBe(false);
    }
    expect(responseRef(automations, "post", "409")).toBe(
      "#/components/responses/AutomationCreateConflict",
    );
    expect(responseRef(`${automation}/test`, "post", "409")).toBe(
      "#/components/responses/AutomationTestConflict",
    );

    // Update and publish take If-Match and answer 412 for a stale revision.
    for (const [path, method] of [
      [automation, "put"],
      [`${automation}/publish`, "post"],
    ] as const) {
      expect(operation(path, method).parameters).toContainEqual({
        $ref: "#/components/parameters/AutomationIfMatch",
      });
      expect(responseStatuses(path, method)).toContain("412");
    }
    expect(componentParameter("AutomationIfMatch")).toMatchObject({
      name: "If-Match",
      in: "header",
      required: false,
      schema: { type: "string" },
    });
    expect(responseStatuses(`${automation}/publish`, "post")).toEqual(
      expect.arrayContaining(["200", "202"]),
    );
    expect(responseStatuses(`${automation}/cancel-runs`, "post")).toContain("202");
    expect(queryParameter(`${automation}/versions`, "get", "limit").schema).toMatchObject({
      maximum: 20,
      default: 20,
    });
    expect(queryParameter(`${automation}/runs`, "get", "limit").schema).toMatchObject({
      maximum: 100,
    });

    expect(nullableProperties("Automation")).toEqual([
      "active_since",
      "problems",
      "problems_total",
    ]);
    for (const version of ["published", "draft"]) {
      expect(property("Automation", version).oneOf).toEqual([
        { $ref: "#/components/schemas/AutomationVersion" },
        { type: "null" },
      ]);
    }
    expect(schema("AutomationVersion").required).not.toContain("definition");
    expect(nullableProperties("AutomationVersion")).toEqual(["check_note", "published_at"]);
    expect(nullableProperties("UpdateAutomationRequest")).toEqual(["name", "type", "timezone"]);
    expect(property("UpdateAutomationRequest", "definition").oneOf).toEqual([
      { $ref: "#/components/schemas/AutomationDefinition" },
      { type: "null" },
    ]);
    expect(nullableProperties("AutomationRun")).toEqual([
      "reason",
      "wake_at",
      "clock_at",
      "clock_wake_at",
      "ended_at",
    ]);
    expect(nullableProperties("AutomationTriggerPreview")).toEqual(["events", "runs"]);
    expect(nullableProperties("AutomationStepStatistics")).toEqual([
      "step_type",
      "entered",
      "in_step",
      "exits",
    ]);
    expect(property("AutomationDefinition", "schema_version").enum).toEqual([1]);
    expect(schema("AutomationDefinition").required).toEqual(["schema_version"]);
  });

  it("pins external_id on contacts and the automation refusal of resource deletes", () => {
    expect(schema("Contact").required).toContain("external_id");
    expect(property("Contact", "external_id")).toMatchObject({
      type: ["string", "null"],
      maxLength: 255,
    });
    for (const request of [
      "CreateContactRequest",
      "UpdateContactRequest",
      "BatchUpsertContactInput",
    ]) {
      expect(property(request, "external_id"), request).toMatchObject({
        type: ["string", "null"],
        maxLength: 255,
      });
      expect(schema(request).required ?? [], request).not.toContain("external_id");
    }
    const filter = queryParameter("/v2/accounts/{account_id}/contacts", "get", "external_id");
    expect(filter.required).not.toBe(true);
    expect(filter.schema).toEqual({ type: "string", maxLength: 255 });

    for (const path of [
      "/v2/accounts/{account_id}/domains/{domain}",
      "/v2/accounts/{account_id}/templates/{template_id}",
      "/v2/accounts/{account_id}/campaign-templates/{template_id}",
    ]) {
      expect(responseStatuses(path, "delete"), path).toContain("409");
    }
  });

  it("gives template sends a request schema of their own", () => {
    // The inline send requires its sender and subject and names no template;
    // the template send requires only the template and the recipients.
    expect(schema("CreateMessageRequest").required).toEqual(["from", "recipients", "subject"]);
    expect(property("CreateMessageRequest", "from").$ref).toBe("#/components/schemas/Address");
    expect(properties("CreateMessageRequest")).not.toHaveProperty("template_id");

    expect(schema("CreateTemplateMessageRequest").required).toEqual(["template_id", "recipients"]);
    expect(property("CreateTemplateMessageRequest", "template_id")).toMatchObject({
      type: "string",
      format: "uuid",
    });
    expect(property("CreateTemplateMessageRequest", "from").$ref).toBe(
      "#/components/schemas/Address",
    );
    expect(Object.keys(properties("CreateTemplateMessageRequest"))).toEqual([
      "template_id",
      "from",
      "recipients",
      "reply_to",
      "subject",
      "attachments",
      "headers",
      "tags",
      "sandbox",
      "sandbox_result",
      "tracking",
      "retention",
      "schedule",
    ]);

    expect(schema("CreateConversationMessageRequest").required).toEqual(["from", "to", "subject"]);
    expect(properties("CreateConversationMessageRequest")).not.toHaveProperty("template_id");
  });

  it("keeps pagination cursors optional and non-null when present", () => {
    expect(schema("PaginationInfo").required).toEqual(["has_more"]);
    expect(Object.keys(properties("PaginationInfo"))).toEqual([
      "has_more",
      "next_cursor",
      "previous_cursor",
    ]);
    expect(property("PaginationInfo", "next_cursor").type).toBe("string");
    expect(property("PaginationInfo", "previous_cursor").type).toBe("string");
  });

  it("gives the six markup writes a 400 that lists every problem", () => {
    expect(schema("MarkupErrorResponse").required).toEqual(["message"]);
    expect(Object.keys(properties("MarkupErrorResponse"))).toEqual(["message", "errors"]);
    expect(property("MarkupErrorResponse", "errors")).toMatchObject({
      type: "array",
      maxItems: 100,
      items: { $ref: "#/components/schemas/MarkupProblem" },
    });
    expect(schema("MarkupProblem").required).toEqual(["code", "message"]);
    expect(Object.keys(properties("MarkupProblem"))).toEqual([
      "code",
      "message",
      "line",
      "column",
      "path",
      "hint",
    ]);

    const paths = record(document.paths, "OpenAPI paths");
    const markupWrites = [
      "createTemplate",
      "updateTemplate",
      "createCampaignTemplate",
      "updateCampaignTemplate",
      "createCampaign",
      "updateCampaign",
    ];
    const writes = Object.values(paths).flatMap((item) =>
      Object.values(record(item, "OpenAPI path item")).filter(
        (operation): operation is JsonRecord =>
          operation !== null &&
          typeof operation === "object" &&
          markupWrites.includes((operation as JsonRecord).operationId as string),
      ),
    );
    expect(writes).toHaveLength(6);
    for (const operation of writes) {
      const badRequest = record(
        record(operation.responses, "responses")["400"],
        `${String(operation.operationId)} 400`,
      );
      expect(JSON.stringify(badRequest.content)).toContain(
        '"$ref":"#/components/schemas/MarkupErrorResponse"',
      );
    }
  });

  it("keeps ErrorResponse closed to its required message", () => {
    expect(schema("ErrorResponse").additionalProperties).toBe(false);
    expect(schema("ErrorResponse").required).toEqual(["message"]);
    expect(Object.keys(properties("ErrorResponse"))).toEqual(["message"]);
    expect(property("ErrorResponse", "message").type).toBe("string");
  });
});
