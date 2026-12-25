import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import { digestJsonArtifact } from "../scripts/digest-artifact.mjs";
import {
  collectOperations,
  parseOpenApi,
  parseWebhookContract,
} from "../scripts/generate-contracts.mjs";
import {
  AUTHORIZATION_REGISTRY,
  dereferenceResponse,
  generateSdkArtifacts,
  knownValues,
  payloadEventTypes,
  resolveAllOfPropertySchema,
  schemaType,
  validationSchema,
  validateAuthorizationRegistry,
  validateOperationProfile,
} from "../scripts/generate-sdk.mjs";
import {
  CONTRACT_DIGESTS,
  OPENAPI_SHA256,
  OPERATION_PROFILE_SHA256,
  WEBHOOK_SHA256,
} from "../src/generated/contract-digests.js";
import { OPERATION_DESCRIPTORS, RESOURCE_AUTHORIZATION } from "../src/generated/operations.js";
import type {
  OperationId,
  OperationInputById,
  OperationParametersById,
  OperationRequestBodyById,
  OperationSuccessById,
  RequestInput,
} from "../src/generated/operations.js";
import { OPERATION_PROFILE } from "../src/generated/operation-profile.js";
import type { components, operations } from "../src/generated/rest-types.js";
import type {
  components as WebhookComponents,
  webhookEvents,
} from "../src/generated/webhook-types.js";

type JsonRecord = Record<string, unknown>;
type WireSchemas = components["schemas"];
type WireOperations = operations;

const root = process.cwd();
const openApiSource = readFileSync(resolve(root, "openapi.yaml"), "utf8");
const webhookSource = readFileSync(resolve(root, "webhooks.yaml"), "utf8");
const document = parseOpenApi(openApiSource);
const profilePath = resolve(root, "src/generated/operation-profile.json");
const digestPath = resolve(root, "src/generated/operation-profile.sha256");
const profile = JSON.parse(readFileSync(profilePath, "utf8")) as JsonRecord;

describe("SDK artifact generation", () => {
  it("reproduces every committed artifact byte-for-byte", { timeout: 120_000 }, async () => {
    const artifacts = await generateSdkArtifacts(openApiSource, webhookSource);
    expect(artifacts.size).toBe(8);
    for (const [path, expected] of artifacts) {
      expect(readFileSync(resolve(root, path), "utf8"), path).toBe(expected);
    }

    const check = spawnSync(process.execPath, ["scripts/generate-sdk.mjs", "--check"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(check.stderr).toBe("");
    expect(check.status).toBe(0);
  });

  it("binds the detached digest to canonical profile JSON without a self-digest", () => {
    const detached = readFileSync(digestPath, "utf8");
    const digest = digestJsonArtifact(profile);

    expect(profile).not.toHaveProperty("digest");
    expect(profile).not.toHaveProperty("sha256");
    expect(detached).toBe(`${digest}\n`);
    expect(OPERATION_PROFILE_SHA256).toBe(digest);
    expect(CONTRACT_DIGESTS).toEqual({
      openapi: OPENAPI_SHA256,
      webhooks: WEBHOOK_SHA256,
      operationProfile: digest,
    });
    expect(OPERATION_PROFILE).toEqual(profile);
  });

  it("pins 265 wire schemas and validates complete profile parity", () => {
    const components = document["components"] as JsonRecord;
    const schemas = components["schemas"] as JsonRecord;

    expect(Object.keys(schemas)).toHaveLength(265);
    expect(() => validateOperationProfile(document, profile)).not.toThrow();
    expect(OPERATION_PROFILE.operations).toHaveLength(154);
    expect(OPERATION_PROFILE.iterators).toHaveLength(29);
  });

  it("carries the read-only template scope onto both template descriptors", () => {
    expect(OPERATION_DESCRIPTORS.listTemplates).toMatchObject({
      method: "GET",
      path: "/v2/accounts/{account_id}/templates",
      query: [
        { name: "limit", required: false, format: null },
        { name: "after", required: false, format: null },
        { name: "before", required: false, format: null },
      ],
      body: null,
      success: [{ status: 200, schema: "PaginatedTemplatesResponse" }],
      idempotency: false,
      security: [["templates:read"]],
    });
    expect(OPERATION_DESCRIPTORS.getTemplate).toMatchObject({
      method: "GET",
      path: "/v2/accounts/{account_id}/templates/{template_id}",
      pathParameters: [
        { name: "account_id", required: true, format: "uuid" },
        { name: "template_id", required: true, format: "uuid" },
      ],
      body: null,
      success: [{ status: 200, schema: "Template" }],
      idempotency: false,
      security: [["templates:read"]],
    });
    expect(OPERATION_PROFILE.operations).toEqual(
      expect.arrayContaining([
        { operationId: "listTemplates", facade: "templates", method: "list" },
        { operationId: "getTemplate", facade: "templates", method: "get" },
      ]),
    );
    expect(OPERATION_PROFILE.iterators).toEqual(
      expect.arrayContaining([
        { operationId: "listTemplates", facade: "templates", method: "iterate" },
      ]),
    );
  });

  it("carries the template write scopes, idempotency and optional restore body", () => {
    const templateOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(([, descriptor]) =>
          descriptor.path.startsWith("/v2/accounts/{account_id}/templates"),
        )
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(templateOperations).toEqual({
      listTemplates: [[["templates:read"]], false, "safe"],
      createTemplate: [[["templates:write"]], true, "idempotency_key"],
      getTemplate: [[["templates:read"]], false, "safe"],
      updateTemplate: [[["templates:write"]], true, "idempotency_key"],
      deleteTemplate: [[["templates:delete"]], false, "idempotent"],
      getPublishedTemplate: [[["templates:read"]], false, "safe"],
      discardTemplateDraft: [[["templates:write"]], false, "idempotent"],
      publishTemplate: [[["templates:write"]], true, "idempotency_key"],
      listTemplateVersions: [[["templates:read"]], false, "safe"],
      getTemplateVersion: [[["templates:read"]], false, "safe"],
      restoreTemplateVersion: [[["templates:write"]], true, "idempotency_key"],
    });
    expect(OPERATION_DESCRIPTORS.publishTemplate.body).toBeNull();
    expect(OPERATION_DESCRIPTORS.restoreTemplateVersion.body).toEqual({
      required: false,
      schema: "RestoreTemplateVersionRequest",
    });
    expect(OPERATION_DESCRIPTORS.listTemplateVersions.success).toEqual([
      { status: 200, schema: "TemplateVersionsResponse" },
    ]);
  });

  it("carries the campaign scopes, idempotency, optional bodies and the 202 send", () => {
    const campaignOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(
          ([, descriptor]) =>
            descriptor.path.startsWith("/v2/accounts/{account_id}/campaign-templates") ||
            descriptor.path.startsWith("/v2/accounts/{account_id}/campaigns"),
        )
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(campaignOperations).toEqual({
      listCampaignTemplates: [[["templates:read"]], false, "safe"],
      createCampaignTemplate: [[["templates:write"]], true, "idempotency_key"],
      getCampaignTemplate: [[["templates:read"]], false, "safe"],
      updateCampaignTemplate: [[["templates:write"]], true, "idempotency_key"],
      deleteCampaignTemplate: [[["templates:delete"]], false, "idempotent"],
      listCampaigns: [[["campaigns:read"]], false, "safe"],
      createCampaign: [[["campaigns:write"]], true, "idempotency_key"],
      getCampaign: [[["campaigns:read"]], false, "safe"],
      updateCampaign: [[["campaigns:write"]], true, "idempotency_key"],
      deleteCampaign: [[["campaigns:delete"]], false, "idempotent"],
      duplicateCampaign: [[["campaigns:write"]], true, "idempotency_key"],
      sendCampaign: [[["campaigns:send"]], true, "idempotency_key"],
      unscheduleCampaign: [[["campaigns:send"]], true, "idempotency_key"],
      testCampaign: [[["campaigns:send"]], true, "idempotency_key"],
      getCampaignStats: [[["campaigns:read"]], false, "safe"],
      listCampaignRecipients: [[["campaigns:read"]], false, "safe"],
    });
    expect(OPERATION_DESCRIPTORS.duplicateCampaign.body).toEqual({
      required: false,
      schema: "DuplicateCampaignRequest",
    });
    expect(OPERATION_DESCRIPTORS.sendCampaign.body).toEqual({
      required: false,
      schema: "SendCampaignRequest",
    });
    expect(OPERATION_DESCRIPTORS.unscheduleCampaign.body).toBeNull();
    expect(OPERATION_DESCRIPTORS.sendCampaign.success).toEqual([
      { status: 202, schema: "CampaignSend" },
    ]);
    expect(OPERATION_DESCRIPTORS.listCampaignRecipients.query).toEqual([
      { name: "status", required: false, format: null },
      { name: "bounce_classification", required: false, format: null },
      { name: "limit", required: false, format: null },
      { name: "after", required: false, format: null },
      { name: "before", required: false, format: null },
    ]);
  });

  it("carries the segment scopes, the create key and a preview that is never retried", () => {
    const segmentOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(([, descriptor]) => /\/segments(?:\/|$)/u.test(descriptor.path))
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(segmentOperations).toEqual({
      getSegments: [[["segments:read"]], false, "safe"],
      createSegment: [[["segments:write"]], true, "idempotency_key"],
      previewSegment: [[["segments:read", "contacts:read"]], false, "never"],
      getSegment: [[["segments:read"]], false, "safe"],
      updateSegment: [[["segments:write"]], false, "idempotent"],
      deleteSegment: [[["segments:delete"]], false, "idempotent"],
      getSegmentContacts: [[["segments:read", "contacts:read"]], false, "safe"],
      getContactSegments: [[["segments:read", "contacts:read"]], false, "safe"],
    });
    expect(OPERATION_DESCRIPTORS.previewSegment.body).toEqual({
      required: true,
      schema: "PreviewSegmentRequest",
    });
    expect(OPERATION_DESCRIPTORS.getSegment.success).toEqual([
      { status: 200, schema: "SegmentDetail" },
    ]);
    expect(OPERATION_DESCRIPTORS.createSegment.success).toEqual([
      { status: 201, schema: "Segment" },
    ]);
    expect(OPERATION_DESCRIPTORS.getContactSegments.pathParameters).toEqual([
      { name: "account_id", required: true, format: "uuid" },
      { name: "id_or_email", required: true, format: null },
    ]);
  });

  it("carries the contact field scopes and the create key", () => {
    const contactFieldOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(([, descriptor]) => /\/contact-fields(?:\/|$)/u.test(descriptor.path))
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(contactFieldOperations).toEqual({
      getContactFields: [[["contact-fields:read"]], false, "safe"],
      createContactField: [[["contact-fields:write"]], true, "idempotency_key"],
      getContactField: [[["contact-fields:read"]], false, "safe"],
      updateContactField: [[["contact-fields:write"]], false, "idempotent"],
      deleteContactField: [[["contact-fields:delete"]], false, "idempotent"],
    });
    expect(OPERATION_DESCRIPTORS.createContactField.success).toEqual([
      { status: 201, schema: "ContactField" },
    ]);
  });

  it("carries the event scopes, the send keys and the 202 sends", () => {
    const eventOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(([, descriptor]) => /\/events(?:\/|$)/u.test(descriptor.path))
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(eventOperations).toEqual({
      getEvents: [[["events:read", "contacts:read"]], false, "safe"],
      sendEvent: [[["events:send"]], true, "idempotency_key"],
      sendEventBatch: [[["events:send"]], true, "idempotency_key"],
      getEventNames: [[["events:read"]], false, "safe"],
      getEventName: [[["events:read"]], false, "safe"],
      saveEventName: [[["events:write"]], false, "idempotent"],
      deleteEventName: [[["events:delete"]], false, "idempotent"],
    });
    expect(OPERATION_DESCRIPTORS.sendEvent.success).toEqual([
      { status: 202, schema: "EventReceipt" },
    ]);
    expect(OPERATION_DESCRIPTORS.sendEventBatch.success).toEqual([
      { status: 202, schema: "SendEventBatchResponse" },
    ]);
  });

  it("carries the automation scopes, keys and retry modes, and the 202 answers", () => {
    const automationOperations = Object.fromEntries(
      Object.entries(OPERATION_DESCRIPTORS)
        .filter(([, descriptor]) => /\/automation(?:s|-runs)(?:\/|$)/u.test(descriptor.path))
        .map(([operationId, descriptor]) => [
          operationId,
          [descriptor.security, descriptor.idempotency, descriptor.retry],
        ]),
    );
    expect(automationOperations).toEqual({
      getAutomations: [[["automations:read"]], false, "safe"],
      createAutomation: [[["automations:write"]], true, "idempotency_key"],
      previewAutomation: [[["automations:read", "contacts:read"]], false, "never"],
      simulateAutomation: [[["automations:read", "contacts:read"]], false, "never"],
      getAutomation: [[["automations:read"]], false, "safe"],
      updateAutomation: [[["automations:write"]], false, "idempotent"],
      deleteAutomation: [[["automations:delete"]], false, "idempotent"],
      publishAutomation: [[["automations:write"]], false, "never"],
      pauseAutomation: [[["automations:write"]], false, "never"],
      resumeAutomation: [[["automations:write"]], false, "never"],
      stopAutomation: [[["automations:write"]], false, "never"],
      cancelAutomationRuns: [[["automations:write"]], false, "never"],
      getAutomationVersions: [[["automations:read"]], false, "safe"],
      getAutomationStatistics: [[["automations:read"]], false, "safe"],
      testAutomation: [[["automations:write", "contacts:read"]], true, "idempotency_key"],
      getAutomationRuns: [[["automations:read", "contacts:read"]], false, "safe"],
      getAutomationRun: [[["automations:read", "contacts:read"]], false, "safe"],
      cancelAutomationRun: [[["automations:write"]], false, "never"],
      skipAutomationRunWait: [[["automations:write"]], false, "never"],
      sendAutomationRunEvent: [[["automations:write"]], false, "never"],
      getContactAutomationRuns: [[["automations:read", "contacts:read"]], false, "safe"],
    });
    expect(OPERATION_DESCRIPTORS.publishAutomation.success).toEqual([
      { status: 200, schema: "Automation" },
      { status: 202, schema: "Automation" },
    ]);
    expect(OPERATION_DESCRIPTORS.cancelAutomationRuns.success).toEqual([
      { status: 202, schema: "SuccessResponse" },
    ]);
    expect(OPERATION_DESCRIPTORS.testAutomation.success).toEqual([
      { status: 201, schema: "AutomationRun" },
    ]);
    expect(OPERATION_DESCRIPTORS.getAutomationVersions.query).toEqual([
      { name: "limit", required: false, format: null },
      { name: "after", required: false, format: null },
      { name: "before", required: false, format: null },
    ]);
  });

  it("declares If-Match on the automation update and publish, and no header elsewhere", () => {
    for (const [operationId, descriptor] of Object.entries(OPERATION_DESCRIPTORS)) {
      expect(descriptor.headers, operationId).toEqual(
        operationId === "updateAutomation" || operationId === "publishAutomation"
          ? [{ name: "If-Match", required: false, format: null }]
          : [],
      );
    }
    expectTypeOf<OperationInputById["updateAutomation"]["header"]>().toEqualTypeOf<{
      "If-Match"?: string | undefined;
    }>();
    expectTypeOf<OperationInputById["publishAutomation"]["header"]>().toEqualTypeOf<{
      "If-Match"?: string | undefined;
    }>();
  });

  it("refuses a parameter reference outside the defined component parameters", async () => {
    const ifMatch = "$ref: '#/components/parameters/AutomationIfMatch'";
    expect(openApiSource).toContain(ifMatch);
    for (const reference of [
      "#/components/schemas/AutomationIfMatch",
      "#/components/parameters/MissingParameter",
    ]) {
      await expect(
        generateSdkArtifacts(
          openApiSource.replaceAll(ifMatch, `$ref: '${reference}'`),
          webhookSource,
        ),
      ).rejects.toThrow(`Unsupported parameter reference ${JSON.stringify(reference)}`);
    }
  });

  it("types an optional request body as an optional input", () => {
    type RestoreInput = OperationInputById["restoreTemplateVersion"];
    type CreateInput = OperationInputById["createTemplate"];

    expectTypeOf<RestoreInput["body"]>().toEqualTypeOf<
      OperationRequestBodyById["restoreTemplateVersion"] | undefined
    >();
    expectTypeOf<OperationRequestBodyById["restoreTemplateVersion"]>().toEqualTypeOf<{
      publish?: boolean | undefined;
    }>();
    expectTypeOf<CreateInput["body"]>().toEqualTypeOf<OperationRequestBodyById["createTemplate"]>();
    expectTypeOf<OperationRequestBodyById["publishTemplate"]>().toBeNever();
  });

  it("preserves hostname metadata for every domain path parameter", () => {
    const domainPathDescriptors = Object.entries(OPERATION_DESCRIPTORS)
      .filter(([, descriptor]) => descriptor.path.includes("{domain}"))
      .map(([operationId, descriptor]) => ({
        operationId,
        parameter: descriptor.pathParameters.find(({ name }) => name === "domain"),
      }));

    expect(domainPathDescriptors).toHaveLength(5);
    expect(domainPathDescriptors).toEqual([
      {
        operationId: "getDomain",
        parameter: { name: "domain", required: true, format: "hostname" },
      },
      {
        operationId: "updateDomain",
        parameter: { name: "domain", required: true, format: "hostname" },
      },
      {
        operationId: "deleteDomain",
        parameter: { name: "domain", required: true, format: "hostname" },
      },
      {
        operationId: "checkDomainDNS",
        parameter: { name: "domain", required: true, format: "hostname" },
      },
      {
        operationId: "unpauseSubAccountDomain",
        parameter: { name: "domain", required: true, format: "hostname" },
      },
    ]);
  });

  it("preserves inherited required fields in composed wire schemas", () => {
    const schemas = (document["components"] as JsonRecord)["schemas"] as JsonRecord;
    const inheritedName = resolveAllOfPropertySchema(
      [{ $ref: "#/components/schemas/Recipient" }, { type: "object", required: ["name"] }],
      "name",
      schemas,
    );

    expect(schemaType(inheritedName)).toBe("string");
    expectTypeOf<
      WireSchemas["CreateSingleMessageResponse"]["recipient"]["name"]
    >().toEqualTypeOf<string>();
    expectTypeOf<
      WireSchemas["SubAccountUsageResponse"]["parent"]["account_id"]
    >().toEqualTypeOf<string>();
    expectTypeOf<
      WireSchemas["SubAccountUsageResponse"]["sub_accounts"][number]["account_id"]
    >().toEqualTypeOf<string>();
    expectTypeOf<
      WireSchemas["SubAccountUsageResponse"]["sub_accounts"][number]["name"]
    >().toEqualTypeOf<string>();
  });

  it("generates recursive contact values and distinct attribute mutation contracts", () => {
    type CreateAttribute = NonNullable<WireSchemas["CreateContactRequest"]["attributes"]>[string];
    type UpdateAttribute = NonNullable<WireSchemas["UpdateContactRequest"]["attributes"]>[string];
    type BatchAttribute = NonNullable<WireSchemas["BatchUpsertContactInput"]["attributes"]>[string];

    expectTypeOf<null>().not.toExtend<CreateAttribute>();
    expectTypeOf<null>().toExtend<UpdateAttribute>();
    expectTypeOf<null>().toExtend<BatchAttribute>();
    expectTypeOf<{ nested: Array<{ active: boolean } | null> }>().toExtend<
      WireSchemas["JSONValue"]
    >();
    expectTypeOf<WireSchemas["Contact"]["attributes"][string]>().toEqualTypeOf<
      WireSchemas["JSONValue"]
    >();
  });

  it("narrows a webhook payload schema to the event types it admits", () => {
    const webhookSchemas = (parseWebhookContract(webhookSource).components as JsonRecord)
      .schemas as JsonRecord;

    // A schema shared by two events admits both; an `allOf` child narrows its
    // parent's enum to one.
    expect(payloadEventTypes(webhookSchemas, "SuppressionWebhookPayload")).toEqual([
      "suppression.created",
      "suppression.deleted",
    ]);
    expect(payloadEventTypes(webhookSchemas, "MessageUnsubscribedWebhookPayload")).toEqual([
      "message.unsubscribed",
    ]);
    expect(payloadEventTypes(webhookSchemas, "ContactAddedToListWebhookPayload")).toEqual([
      "contact.added_to_list",
    ]);
    expect(payloadEventTypes(webhookSchemas, "DomainSendingTypeChangedPayload")).toEqual([
      "domain.sending_type_changed",
    ]);
    expect(() =>
      payloadEventTypes(
        { Untyped: { type: "object", properties: { type: { type: "string" } } } },
        "Untyped",
      ),
    ).toThrow(/must declare an enum/);
    expect(() =>
      payloadEventTypes(
        {
          Base: { type: "object", properties: { type: { type: "string", enum: ["a.created"] } } },
          Child: {
            allOf: [
              { $ref: "#/components/schemas/Base" },
              { type: "object", properties: { type: { enum: ["a.deleted"] } } },
            ],
          },
        },
        "Child",
      ),
    ).toThrow(/enums disagree/);

    // The generated event map gives each event its own literal type, so a
    // shared schema still yields a discriminated union.
    expectTypeOf<
      webhookEvents["suppression.deleted"]["type"]
    >().toEqualTypeOf<"suppression.deleted">();
    expectTypeOf<webhookEvents["suppression.deleted"]["data"]>().toEqualTypeOf<
      WebhookComponents["schemas"]["SuppressionWebhookData"]
    >();
    expectTypeOf<
      webhookEvents["contact.complained"]["type"]
    >().toEqualTypeOf<"contact.complained">();
    expectTypeOf<
      webhookEvents["domain.sending_type_changed"]["type"]
    >().toEqualTypeOf<"domain.sending_type_changed">();
    expectTypeOf<webhookEvents["domain.sending_type_changed"]["data"]>().toEqualTypeOf<
      WebhookComponents["schemas"]["DomainSendingTypeChangedData"]
    >();
  });

  it("reads known values off a property, an allOf part, or the schema itself", () => {
    const webhookSchemas = (parseWebhookContract(webhookSource).components as JsonRecord)
      .schemas as JsonRecord;
    expect(knownValues(webhookSchemas, "WebhookComplaint", "reporter", "x-known-values")).toEqual([
      "yahoo",
      "microsoft",
      "comcast",
      "telenet",
      "validity",
    ]);
    expect(
      knownValues(webhookSchemas, "ContactUpdatedWebhookData", "changed_fields", "x-known-values"),
    ).toContain("attributes");
    expect(
      knownValues(webhookSchemas, "DomainSendingTypeChangedData", "source", "x-known-values"),
    ).toEqual(["customer", "admin", "automatic"]);
    // `WebhookOrigin` is a string schema of its own, so its list sits on the
    // schema rather than on a property.
    expect(knownValues(webhookSchemas, "WebhookOrigin", undefined, "x-known-values")).toEqual([
      "recipient",
      "api",
      "dashboard",
      "system",
    ]);
    expect(() =>
      knownValues(
        { Closed: { type: "string", enum: ["a"] } },
        "Closed",
        undefined,
        "x-known-values",
      ),
    ).toThrow(/Closed x-known-values must be a list of strings/);
    expectTypeOf<WebhookComponents["schemas"]["WebhookOrigin"]>().toEqualTypeOf<string>();
  });

  it(
    "emits the recursive webhook JSON value as a top-level alias",
    { timeout: 120_000 },
    async () => {
      const artifacts = await generateSdkArtifacts(openApiSource, webhookSource);
      const webhookTypes = artifacts.get("src/generated/webhook-types.ts") ?? "";
      expect(webhookTypes).toContain("export type WebhookJSONValue =");
      expect(webhookTypes).toContain("JSONValue: WebhookJSONValue;");
      expectTypeOf<{ nested: Array<{ active: boolean } | null>; count: number }>().toExtend<
        WebhookComponents["schemas"]["JSONValue"]
      >();
      expectTypeOf<WebhookComponents["schemas"]["Contact"]["attributes"][string]>().toEqualTypeOf<
        WebhookComponents["schemas"]["JSONValue"]
      >();
    },
  );

  it(
    "reads webhook data composed with allOf as an object, and refuses mixed parts",
    { timeout: 120_000 },
    async () => {
      const changed = parseWebhookContract(webhookSource);
      const schemas = (changed.components as JsonRecord).schemas as JsonRecord;
      const updated = schemas.ContactUpdatedWebhookData as { allOf: JsonRecord[] };
      updated.allOf[1] = { ...updated.allOf[1], type: "string" };
      await expect(generateSdkArtifacts(openApiSource, JSON.stringify(changed))).rejects.toThrow(
        /allOf parts must agree on one type/,
      );
    },
  );

  it("requires domains for scoped webhook and SMTP credential requests", () => {
    expectTypeOf<{
      name: string;
      url: string;
      scope: "scoped";
    }>().not.toExtend<WireSchemas["CreateWebhookRequest"]>();
    expectTypeOf<{
      name: string;
      url: string;
      scope: "scoped";
      domains: [string];
    }>().toExtend<WireSchemas["CreateWebhookRequest"]>();
    expectTypeOf<{
      name: string;
      url: string;
      scope: "global";
    }>().toExtend<WireSchemas["CreateWebhookRequest"]>();

    expectTypeOf<{
      name: string;
      scope: "scoped";
    }>().not.toExtend<WireSchemas["CreateSMTPCredentialRequest"]>();
    expectTypeOf<{
      name: string;
      scope: "scoped";
      domains: [string];
    }>().toExtend<WireSchemas["CreateSMTPCredentialRequest"]>();
    expectTypeOf<{
      name: string;
      scope: "global";
    }>().toExtend<WireSchemas["CreateSMTPCredentialRequest"]>();
  });

  it("emits a plain readonly array for minItems one, not a non-empty tuple", () => {
    // minItems: 1 emits a plain readonly array, not a non-empty tuple: a tuple
    // rejects every runtime-built array. Non-emptiness is enforced at the
    // resource boundary by assertNonEmptyArray instead.
    expect(schemaType({ type: "array", items: { type: "string" }, minItems: 1 })).toBe(
      "ReadonlyArray<string>",
    );
    expect(schemaType({ type: "array", items: { type: "string" } })).toBe("Array<string>");

    // Inbound webhook validation deliberately does not enforce `format: email`:
    // real deliveries carry display-name mailboxes and arbitrary external
    // senders, and rejecting one returns 400, which disables the webhook after
    // 100 consecutive errors. Formats that discriminate the envelope stay on.
    // `minimum` and `x-known-values` never reach the runtime validator for the
    // same reason: `delivery_attempt.smtp_code` documents a range and
    // `classification` documents the buckets the classifier emits today, but
    // enforcing either would turn a benign producer change into a 400. Run the
    // real schema through, not a synthetic stand-in, so this fails if the
    // shipped `DeliveryAttempt` ever starts constraining values.
    const webhookSchemas = (parseWebhookContract(webhookSource).components as JsonRecord)
      .schemas as JsonRecord;
    const deliveryAttempt = webhookSchemas.DeliveryAttempt as JsonRecord;
    const attemptProperties = deliveryAttempt.properties as JsonRecord;
    expect((attemptProperties.smtp_code as JsonRecord).minimum).toBe(0);
    expect((attemptProperties.classification as JsonRecord)["x-known-values"]).toContain(
      "Uncategorized",
    );
    expect(validationSchema(deliveryAttempt)).toEqual({
      type: ["object", "null"],
      required: ["smtp_code"],
      properties: {
        classification: { type: "string" },
        smtp_code: { type: "integer" },
        enhanced_status_code: { type: "string" },
        response: { type: "string" },
        description: { type: "string" },
        command: { type: "string" },
      },
    });

    expect(validationSchema({ type: "string", format: "email" })).toEqual({ type: "string" });
    expect(validationSchema({ type: "string", format: "uuid" })).toEqual({
      type: "string",
      format: "uuid",
    });
    expect(validationSchema({ type: "string", format: "date-time" })).toEqual({
      type: "string",
      format: "date-time",
    });
    expect(
      validationSchema({
        type: "object",
        properties: { from: { type: "string", format: "email" } },
      }),
    ).toEqual({ type: "object", properties: { from: { type: "string" } } });

    expectTypeOf<WireSchemas["CreateAPIKeyRequest"]["scopes"]>().toEqualTypeOf<readonly string[]>();
    expectTypeOf<readonly [{ email: string }]>().toExtend<
      WireSchemas["CreateMessageRequest"]["recipients"]
    >();
    expectTypeOf<readonly []>().toExtend<WireSchemas["CreateMessageRequest"]["recipients"]>();
  });

  it("indexes parameters, request bodies, inputs, and successes for all 154 operations", () => {
    expect(Object.keys(OPERATION_DESCRIPTORS)).toHaveLength(154);
    expectTypeOf<keyof OperationParametersById>().toEqualTypeOf<OperationId>();
    expectTypeOf<keyof OperationRequestBodyById>().toEqualTypeOf<OperationId>();
    expectTypeOf<keyof OperationInputById>().toEqualTypeOf<OperationId>();
    expectTypeOf<keyof OperationSuccessById>().toEqualTypeOf<OperationId>();
  });

  it("normalizes recursive request inputs without changing object modifiers", () => {
    type Normalized = RequestInput<{
      readonly required: Array<{ values: string[] }>;
      optional?: string[];
    }>;
    type Distributed = RequestInput<
      { kind: "items"; values: Array<{ nested: number[] }> } | { kind: "count"; value: number }
    >;

    expectTypeOf<Normalized>().toEqualTypeOf<{
      readonly required: readonly { values: readonly string[] }[];
      optional?: readonly string[];
    }>();
    expectTypeOf<Distributed>().toEqualTypeOf<
      | { kind: "items"; values: readonly { nested: readonly number[] }[] }
      | { kind: "count"; value: number }
    >();
  });

  it("accepts readonly arrays and preserves non-empty request tuple cardinality", () => {
    type MessageBody = OperationRequestBodyById["createMessage"];

    expectTypeOf<readonly [{ data: string; content_type: string; file_name: string }]>().toExtend<
      NonNullable<MessageBody["attachments"]>
    >();
    expectTypeOf<readonly ["transactional", "welcome"]>().toExtend<
      NonNullable<MessageBody["tags"]>
    >();
    expectTypeOf<readonly [{ email: string }]>().toExtend<MessageBody["recipients"]>();
    expectTypeOf<readonly []>().toExtend<MessageBody["recipients"]>();

    expectTypeOf<{
      name: string;
      url: string;
      scope: "scoped";
      domains: readonly [string];
    }>().toExtend<OperationRequestBodyById["createWebhook"]>();
    // An empty scoped domains list is accepted by the type (so runtime-built
    // arrays assign) and rejected by assertNonEmptyArray at the resource boundary.
    expectTypeOf<{
      name: string;
      url: string;
      scope: "scoped";
      domains: readonly [];
    }>().toExtend<OperationRequestBodyById["createWebhook"]>();

    expectTypeOf<{
      name: string;
      scope: "scoped";
      domains: readonly [string];
    }>().toExtend<OperationRequestBodyById["createSMTPCredential"]>();
    expectTypeOf<{
      name: string;
      scope: "scoped";
      domains: readonly [];
    }>().toExtend<OperationRequestBodyById["createSMTPCredential"]>();
  });

  it("requires bodies only for body-bearing operation inputs", () => {
    expectTypeOf<
      OperationParametersById["createMessage"] & {
        body: OperationRequestBodyById["createMessage"];
      }
    >().toExtend<OperationInputById["createMessage"]>();
    expectTypeOf<OperationParametersById["createMessage"]>().not.toExtend<
      OperationInputById["createMessage"]
    >();
    expectTypeOf<OperationParametersById["ping"]>().toExtend<OperationInputById["ping"]>();
    expectTypeOf<OperationParametersById["ping"] & { body: Record<string, never> }>().not.toExtend<
      OperationInputById["ping"]
    >();
  });

  it("leaves success response arrays mutable wire types", () => {
    expectTypeOf<OperationSuccessById["getMessages"]["data"]>().toEqualTypeOf<
      Array<WireSchemas["MessageSummary"]>
    >();
    expectTypeOf<OperationSuccessById["getMessages"]["data"]>().not.toEqualTypeOf<
      readonly WireSchemas["MessageSummary"][]
    >();
  });

  it("generates JSON bodies for referenced 409 and 422 operation responses", () => {
    expectTypeOf<WireOperations["createAPIKey"]["responses"]["409"]["content"]>().toEqualTypeOf<{
      "application/json": WireSchemas["ErrorResponse"];
    }>();
    expectTypeOf<WireOperations["createAPIKey"]["responses"]["422"]["content"]>().toEqualTypeOf<{
      "application/json": WireSchemas["ErrorResponse"];
    }>();
  });

  it("rejects cycles while traversing component response references", () => {
    const cyclicDocument = {
      components: {
        responses: {
          First: { $ref: "#/components/responses/Second" },
          Second: { $ref: "#/components/responses/First" },
        },
      },
    };

    expect(() =>
      dereferenceResponse(cyclicDocument, {
        $ref: "#/components/responses/First",
      }),
    ).toThrow(/Circular response reference "#\/components\/responses\/First"/);
  });

  it("emits the eight closed resource-authorization rule shapes", () => {
    expect(() => validateAuthorizationRegistry(document)).not.toThrow();
    expect(RESOURCE_AUTHORIZATION).toEqual(AUTHORIZATION_REGISTRY);
    expect(new Set(Object.values(RESOURCE_AUTHORIZATION).map(({ kind }) => kind))).toEqual(
      new Set([
        "body_domain",
        "query_domain_required_for_scoped",
        "existing_and_replacement_domain",
        "all_body_domains",
        "existing_and_new_domains",
        "comma_separated_query_domains",
        "authorized_domain_filter",
        "existing_resource_domains",
      ]),
    );

    expect(OPERATION_DESCRIPTORS.createMessage.resourceAuthorization).toMatchObject({
      kind: "body_domain",
      bodyPath: "from.email",
      quantifier: "one",
      roles: {
        global: "messages:send:all",
        domain: "messages:send:{domain}",
      },
    });
    expect(OPERATION_DESCRIPTORS.updateWebhook.resourceAuthorization).toMatchObject({
      kind: "existing_and_new_domains",
      scopeBodyPath: "scope",
      globalValue: "global",
      quantifier: "every",
      transition: "global_scope_requires_global_role",
    });
    expect(OPERATION_DESCRIPTORS.getBounceStatistics.resourceAuthorization).toMatchObject({
      kind: "comma_separated_query_domains",
      queryParameter: "sender_domain",
      quantifier: "every",
    });
  });

  it("rejects invalid profile and authorization registry entries", () => {
    const brokenProfile = structuredClone(profile) as {
      operations: JsonRecord[];
      iterators: JsonRecord[];
    };
    brokenProfile.operations[0] = brokenProfile.operations[1]!;
    expect(() => validateOperationProfile(document, brokenProfile)).toThrow(/parity failure/);

    const brokenRegistry = structuredClone(AUTHORIZATION_REGISTRY) as Record<string, JsonRecord>;
    brokenRegistry["createMessage"]!["bodyPath"] = "missing.field";
    expect(() => validateAuthorizationRegistry(document, brokenRegistry)).toThrow(
      /body field|properties containing/,
    );

    const brokenSecurityDocument = structuredClone(document);
    const createMessage = collectOperations(brokenSecurityDocument).find(
      ({ operationId }) => operationId === "createMessage",
    );
    expect(createMessage).toBeDefined();
    createMessage!.operation.security = [
      { BearerAuth: ["messages:send:all", "messages:send:{domain}"] },
      { BearerAuth: [] },
    ];
    expect(() => validateAuthorizationRegistry(brokenSecurityDocument)).toThrow(
      /singleton BearerAuth requirements/,
    );
  });
});
