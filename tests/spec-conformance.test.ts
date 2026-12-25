/**
 * Facade contract matrix.
 *
 * The expected facade and method names below are deliberately handwritten.
 * Generated profile and descriptor values are the actual side of the
 * comparison; openapi.yaml supplies the independent HTTP contract.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import yaml from "js-yaml";
import { beforeAll, describe, expect, it } from "vitest";
import type { AhaSendClient } from "../src/client.js";
import type {
  AddAccountMemberRequest,
  AutomationDefinition,
  AutomationRunEventRequest,
  AutomationRunSkipWaitRequest,
  CreateAutomationRequest,
  CreateCampaignRequest,
  CreateCampaignTemplateRequest,
  CreateAPIKeyRequest,
  BatchAddListContactsRequest,
  CreateContactFieldRequest,
  CreateContactListRequest,
  CreateContactRequest,
  CreateConversationMessageRequest,
  CreateFormRequest,
  CreateSegmentRequest,
  CreateMessageRequest,
  CreateSMTPCredentialRequest,
  CreateTemplateMessageRequest,
  CreateTemplateRequest,
  CreateWebhookRequest,
  PreviewAutomationRequest,
  PreviewSegmentRequest,
  SaveEventNameRequest,
  SendEventBatchRequest,
  SendEventRequest,
  SimulateAutomationRequest,
  TestAutomationRequest,
  UpdateAutomationRequest,
  UpdateCampaignRequest,
  UpdateCampaignTemplateRequest,
  UpdateFormRequest,
  UpdateSegmentRequest,
  UpdateTemplateRequest,
} from "../src/index.js";
import type { OperationId, RetryMode } from "../src/generated/operations.js";
import { OPERATION_DESCRIPTORS } from "../src/generated/operations.js";
import type { OperationProfileMapping } from "../src/generated/operation-profile.js";
import { OPERATION_PROFILE } from "../src/generated/operation-profile.js";
import type { IdempotencyRequestOptions, RequestOptions } from "../src/types/common.js";
import type { ResourceCall } from "./helpers/resource-call.js";
import {
  ACCOUNT_ID,
  API_KEY_ID,
  AUTOMATION_ID,
  AUTOMATION_RUN_ID,
  CAMPAIGN_ID,
  CAMPAIGN_TEMPLATE_ID,
  captureFetch,
  CONSENT_RECORD_ID,
  FORM_ID,
  HOSTNAME,
  LIST_ID,
  makeClient,
  ROUTE_ID,
  SEGMENT_ID,
  SMTP_CREDENTIAL_ID,
  SUB_ACCOUNT_ID,
  TEMPLATE_ID,
  TEMPLATE_VERSION_ID,
  USER_ID,
  WEBHOOK_ID,
} from "./helpers/resource-call.js";

const SPEC_PATH = resolve(process.cwd(), "openapi.yaml");
const ACCOUNT_PATH = `/v2/accounts/${ACCOUNT_ID}`;
const CONTRACT_HEADER = "matrix-options";
const IDEMPOTENCY_KEY = "matrix-idempotency-key";

const IDS = {
  key: API_KEY_ID,
  domain: HOSTNAME,
  // The `<uuid@domain>` form that older send responses held: the facade must
  // reduce it to the bare UUID, the one spelling the server reads back
  // identically (it does not decode path parameters).
  message: "<0198ffc3-2c0f-7000-8000-4a6d2b3c5d6e@mail.example.com>",
  user: USER_ID,
  subAccount: SUB_ACCOUNT_ID,
  webhook: WEBHOOK_ID,
  route: ROUTE_ID,
  smtpCredential: SMTP_CREDENTIAL_ID,
  contact: "User+Tag/Segment@Example.COM",
  list: LIST_ID,
  template: TEMPLATE_ID,
  templateVersion: TEMPLATE_VERSION_ID,
  campaignTemplate: CAMPAIGN_TEMPLATE_ID,
  campaign: CAMPAIGN_ID,
  segment: SEGMENT_ID,
  contactField: "plan_tier",
  eventName: "order.created",
  automation: AUTOMATION_ID,
  automationRun: AUTOMATION_RUN_ID,
  form: FORM_ID,
  consentRecord: CONSENT_RECORD_ID,
} as const;

const AUTOMATION_DEFINITION = {
  schema_version: 1,
  triggers: [{ type: "event", event: "order.created" }],
  entry: { mode: "every_time" },
  start: "wait",
  steps: [
    { id: "wait", type: "delay", config: { duration: "1d" }, next: { default: "done" } },
    { id: "done", type: "exit", config: { reason: "Matrix" } },
  ],
} satisfies AutomationDefinition;

const REQUEST_OPTIONS: RequestOptions = {
  headers: { "x-contract-test": CONTRACT_HEADER },
};
const IDEMPOTENCY_OPTIONS: IdempotencyRequestOptions = {
  ...REQUEST_OPTIONS,
  idempotencyKey: IDEMPOTENCY_KEY,
};

const PAGINATION_QUERY = { limit: "17", after: "matrix-cursor" } as const;
const PAGINATION_PARAMS = { limit: 17, after: "matrix-cursor" } as const;
const SIGNUP_FILTERS = {
  email: "person@example.test",
  from_time: "2026-12-01T00:00:00Z",
  to_time: "2026-12-24T00:00:00Z",
} as const;
const CONSENT_RECORD_FILTERS = {
  ...SIGNUP_FILTERS,
  contact_id: USER_ID,
  list_id: LIST_ID,
  form_id: FORM_ID,
} as const;
const CONSENT_RECORD_QUERY = { ...CONSENT_RECORD_FILTERS, ...PAGINATION_QUERY } as const;
const CONSENT_RECORD_PARAMS = { ...CONSENT_RECORD_FILTERS, ...PAGINATION_PARAMS } as const;
const FORM_SIGNUP_QUERY = { ...SIGNUP_FILTERS, status: "joined", ...PAGINATION_QUERY } as const;
const FORM_SIGNUP_PARAMS = { ...SIGNUP_FILTERS, status: "joined", ...PAGINATION_PARAMS } as const;
const STATISTICS_PARAMS = {
  from_time: "2026-01-01T00:00:00Z",
  to_time: "2026-01-02T00:00:00Z",
  sender_domain: "example.test",
  group_by: "day",
} as const;
const EMAIL_STATISTICS_PARAMS = {
  from_time: "2026-01-01T00:00:00Z",
  to_time: "2026-04-01T00:00:00Z",
  group_by: "month",
  sender_domain: "example.test,example.org",
  breakdown: "domain",
  ...PAGINATION_PARAMS,
} as const;
const EMAIL_STATISTICS_QUERY = {
  from_time: "2026-01-01T00:00:00Z",
  to_time: "2026-04-01T00:00:00Z",
  group_by: "month",
  sender_domain: "example.test,example.org",
  breakdown: "domain",
  ...PAGINATION_QUERY,
} as const;

interface OpenAPIParameter {
  readonly $ref?: string;
  readonly name?: string;
  readonly in?: string;
  readonly required?: boolean;
  readonly schema?: {
    readonly format?: unknown;
  };
}

interface OpenAPIOperation {
  readonly operationId: string;
  readonly parameters?: readonly OpenAPIParameter[];
  readonly requestBody?: {
    readonly required?: boolean;
    readonly content?: Readonly<Record<string, { readonly schema?: unknown }>>;
  };
  readonly responses: Readonly<
    Record<
      string,
      {
        readonly content?: Readonly<Record<string, { readonly schema?: unknown }>>;
      }
    >
  >;
  readonly security?: readonly Readonly<Record<string, readonly string[]>>[];
}

interface OpenAPIDocument {
  readonly security?: readonly Readonly<Record<string, readonly string[]>>[];
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly components?: {
    readonly schemas?: Readonly<Record<string, unknown>>;
    readonly parameters?: Readonly<Record<string, OpenAPIParameter>>;
  };
}

interface SpecOperation {
  readonly httpMethod: "GET" | "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly operation: OpenAPIOperation;
}

interface ExpectedInput {
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

interface Invocation {
  readonly result: Promise<unknown>;
  readonly input: ExpectedInput;
}

interface PrimaryMatrixRow {
  readonly operationId: OperationId;
  readonly facade: string;
  readonly method: string;
  readonly invoke: (client: AhaSendClient) => Invocation;
}

interface IteratorMatrixRow {
  readonly operationId: OperationId;
  readonly facade: string;
  readonly method: "iterate" | "emailsPages";
  readonly invoke: (client: AhaSendClient) => Invocation;
}

let specDocument: OpenAPIDocument;
let specOperations: ReadonlyMap<string, SpecOperation>;

beforeAll(() => {
  specDocument = yaml.load(readFileSync(SPEC_PATH, "utf8")) as OpenAPIDocument;
  const entries = collectSpecOperations(specDocument);
  specOperations = new Map(entries.map((entry) => [entry.operation.operationId, entry]));
});

const PRIMARY_MATRIX = [
  primary("ping", "client", "ping", (client) => ({
    result: client.ping(REQUEST_OPTIONS),
    input: { path: "/v2/ping" },
  })),
  primary("getAPIKeys", "apiKeys", "list", (client) => ({
    result: client.apiKeys.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/api-keys`, query: PAGINATION_QUERY },
  })),
  primary("createAPIKey", "apiKeys", "create", (client) => {
    const body = {
      label: "matrix",
      scopes: ["messages:send:all"],
    } satisfies CreateAPIKeyRequest;
    return {
      result: client.apiKeys.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/api-keys`, body },
    };
  }),
  primary("getAPIKey", "apiKeys", "get", (client) => ({
    result: client.apiKeys.get(IDS.key, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/api-keys/${API_KEY_ID}` },
  })),
  primary("updateAPIKey", "apiKeys", "update", (client) => {
    const body = { label: "updated" };
    return {
      result: client.apiKeys.update(IDS.key, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/api-keys/${API_KEY_ID}`, body },
    };
  }),
  primary("deleteAPIKey", "apiKeys", "delete", (client) => ({
    result: client.apiKeys.delete(IDS.key, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/api-keys/${API_KEY_ID}` },
  })),
  primary("getDomains", "domains", "list", (client) => ({
    result: client.domains.list(
      { ...PAGINATION_PARAMS, dns_valid: true, sending_type: "marketing" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/domains`,
      query: { dns_valid: "true", sending_type: "marketing", ...PAGINATION_QUERY },
    },
  })),
  primary("createDomain", "domains", "create", (client) => {
    const body = { domain: "example.test" };
    return {
      result: client.domains.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/domains`, body },
    };
  }),
  primary("getDomain", "domains", "get", (client) => ({
    result: client.domains.get(IDS.domain, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/domains/${HOSTNAME}` },
  })),
  primary("updateDomain", "domains", "update", (client) => {
    const body = { tracking_subdomain: "track" };
    return {
      result: client.domains.update(IDS.domain, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/domains/${HOSTNAME}`, body },
    };
  }),
  primary("deleteDomain", "domains", "delete", (client) => ({
    result: client.domains.delete(IDS.domain, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/domains/${HOSTNAME}` },
  })),
  primary("checkDomainDNS", "domains", "checkDns", (client) => ({
    result: client.domains.checkDns(IDS.domain, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/domains/${HOSTNAME}/check-dns` },
  })),
  primary("getMessages", "messages", "list", (client) => ({
    result: client.messages.list(
      { ...PAGINATION_PARAMS, status: "Delivered", sender: "sender@example.test" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/messages`,
      query: {
        status: "Delivered",
        sender: "sender@example.test",
        ...PAGINATION_QUERY,
      },
    },
  })),
  primary("createMessage", "messages", "send", (client) => {
    const body = {
      from: { email: "sender@example.test" },
      recipients: [{ email: "recipient@example.test" }],
      subject: "Matrix",
      attachments: [{ data: "hello", content_type: "text/plain", file_name: "hello.txt" }],
      tags: ["transactional"],
    } satisfies CreateMessageRequest;
    return {
      result: client.messages.send(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/messages`, body },
    };
  }),
  primary("createTemplateMessage", "messages", "sendTemplate", (client) => {
    const body = {
      template_id: TEMPLATE_ID,
      recipients: [{ email: "recipient@example.test", substitutions: { first_name: "Matrix" } }],
      attachments: [{ data: "hello", content_type: "text/plain", file_name: "hello.txt" }],
      tags: ["transactional"],
    } satisfies CreateTemplateMessageRequest;
    return {
      result: client.messages.sendTemplate(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/messages/template`, body },
    };
  }),
  primary("createConversationMessage", "messages", "sendConversation", (client) => {
    const body = {
      from: { email: "sender@example.test" },
      to: [{ email: "recipient@example.test" }],
      subject: "Matrix conversation",
      attachments: [{ data: "hello", content_type: "text/plain", file_name: "hello.txt" }],
      tags: ["transactional"],
    } satisfies CreateConversationMessageRequest;
    return {
      result: client.messages.sendConversation(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/messages/conversation`, body },
    };
  }),
  primary("getMessage", "messages", "get", (client) => ({
    result: client.messages.get(IDS.message, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/messages/0198ffc3-2c0f-7000-8000-4a6d2b3c5d6e` },
  })),
  primary("cancelMessage", "messages", "cancel", (client) => ({
    result: client.messages.cancel(IDS.message, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/messages/0198ffc3-2c0f-7000-8000-4a6d2b3c5d6e/cancel` },
  })),
  primary("listTemplates", "templates", "list", (client) => ({
    result: client.templates.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates`, query: PAGINATION_QUERY },
  })),
  primary("createTemplate", "templates", "create", (client) => {
    const body = {
      name: "Matrix template",
      subject: "Hello {{ first_name }}",
      from: { email: "sender@example.test", name: "Matrix" },
      content: { mjml: "<mjml><mj-body></mj-body></mjml>", text: null },
      publish: true,
    } satisfies CreateTemplateRequest;
    return {
      result: client.templates.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/templates`, body },
    };
  }),
  primary("getTemplate", "templates", "get", (client) => ({
    result: client.templates.get(IDS.template, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}` },
  })),
  primary("updateTemplate", "templates", "update", (client) => {
    const body = {
      subject: null,
      reply_to: null,
      content: { text: "Hello" },
    } satisfies UpdateTemplateRequest;
    return {
      result: client.templates.update(IDS.template, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}`, body },
    };
  }),
  primary("deleteTemplate", "templates", "delete", (client) => ({
    result: client.templates.delete(IDS.template, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}` },
  })),
  primary("getPublishedTemplate", "templates", "getPublished", (client) => ({
    result: client.templates.getPublished(IDS.template, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/published` },
  })),
  primary("discardTemplateDraft", "templates", "discardDraft", (client) => ({
    result: client.templates.discardDraft(IDS.template, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/draft` },
  })),
  primary("publishTemplate", "templates", "publish", (client) => ({
    result: client.templates.publish(IDS.template, IDEMPOTENCY_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/publish` },
  })),
  primary("listTemplateVersions", "templates", "listVersions", (client) => ({
    result: client.templates.listVersions(IDS.template, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/versions` },
  })),
  primary("getTemplateVersion", "templates", "getVersion", (client) => ({
    result: client.templates.getVersion(IDS.template, IDS.templateVersion, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/versions/${TEMPLATE_VERSION_ID}` },
  })),
  primary("restoreTemplateVersion", "templates", "restoreVersion", (client) => {
    const body = { publish: true };
    return {
      result: client.templates.restoreVersion(
        IDS.template,
        IDS.templateVersion,
        body,
        IDEMPOTENCY_OPTIONS,
      ),
      input: {
        path: `${ACCOUNT_PATH}/templates/${TEMPLATE_ID}/versions/${TEMPLATE_VERSION_ID}/restore`,
        body,
      },
    };
  }),
  primary("listCampaignTemplates", "campaignTemplates", "list", (client) => ({
    result: client.campaignTemplates.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaign-templates`, query: PAGINATION_QUERY },
  })),
  primary("createCampaignTemplate", "campaignTemplates", "create", (client) => {
    const body = {
      name: "Matrix campaign template",
      editor: "html",
      content: { html: '<a href="{{ unsubscribe_url }}">Unsubscribe</a>', text: null },
    } satisfies CreateCampaignTemplateRequest;
    return {
      result: client.campaignTemplates.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaign-templates`, body },
    };
  }),
  primary("getCampaignTemplate", "campaignTemplates", "get", (client) => ({
    result: client.campaignTemplates.get(IDS.campaignTemplate, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaign-templates/${CAMPAIGN_TEMPLATE_ID}` },
  })),
  primary("updateCampaignTemplate", "campaignTemplates", "update", (client) => {
    const body = {
      name: "Matrix campaign template v2",
      content: { text: "Hello" },
    } satisfies UpdateCampaignTemplateRequest;
    return {
      result: client.campaignTemplates.update(IDS.campaignTemplate, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaign-templates/${CAMPAIGN_TEMPLATE_ID}`, body },
    };
  }),
  primary("deleteCampaignTemplate", "campaignTemplates", "delete", (client) => ({
    result: client.campaignTemplates.delete(IDS.campaignTemplate, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaign-templates/${CAMPAIGN_TEMPLATE_ID}` },
  })),
  primary("listCampaigns", "campaigns", "list", (client) => ({
    result: client.campaigns.list(
      { ...PAGINATION_PARAMS, status: "waiting_for_review" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/campaigns`,
      query: { status: "waiting_for_review", ...PAGINATION_QUERY },
    },
  })),
  primary("createCampaign", "campaigns", "create", (client) => {
    const body = {
      name: "Matrix campaign",
      subject: "Hello {{ first_name }}",
      preheader: null,
      from: { email: "sender@example.test", name: "Matrix" },
      reply_to: "replies@example.test",
      list_ids: [LIST_ID],
      template_id: CAMPAIGN_TEMPLATE_ID,
    } satisfies CreateCampaignRequest;
    return {
      result: client.campaigns.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaigns`, body },
    };
  }),
  primary("getCampaign", "campaigns", "get", (client) => ({
    result: client.campaigns.get(IDS.campaign, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}` },
  })),
  primary("updateCampaign", "campaigns", "update", (client) => {
    const body = {
      subject: null,
      from: null,
      reply_to: null,
      list_ids: [LIST_ID],
      content: { mjml: "<mjml><mj-body></mj-body></mjml>" },
    } satisfies UpdateCampaignRequest;
    return {
      result: client.campaigns.update(IDS.campaign, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}`, body },
    };
  }),
  primary("deleteCampaign", "campaigns", "delete", (client) => ({
    result: client.campaigns.delete(IDS.campaign, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}` },
  })),
  primary("duplicateCampaign", "campaigns", "duplicate", (client) => {
    const body = { name: "Matrix copy" };
    return {
      result: client.campaigns.duplicate(IDS.campaign, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/duplicate`, body },
    };
  }),
  primary("sendCampaign", "campaigns", "send", (client) => {
    const body = { send_at: "2030-01-01T09:00:00Z" };
    return {
      result: client.campaigns.send(IDS.campaign, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/send`, body },
    };
  }),
  primary("unscheduleCampaign", "campaigns", "unschedule", (client) => ({
    result: client.campaigns.unschedule(IDS.campaign, IDEMPOTENCY_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/unschedule` },
  })),
  primary("testCampaign", "campaigns", "test", (client) => {
    const body = { to: ["Ann <ann@example.test>", "bob@example.test"] };
    return {
      result: client.campaigns.test(IDS.campaign, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/test`, body },
    };
  }),
  primary("getCampaignStats", "campaigns", "getStats", (client) => ({
    result: client.campaigns.getStats(IDS.campaign, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/stats` },
  })),
  primary("listCampaignRecipients", "campaigns.recipients", "list", (client) => ({
    result: client.campaigns.recipients.list(
      IDS.campaign,
      { ...PAGINATION_PARAMS, status: "Administratively Bounced" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/recipients`,
      query: { status: "Administratively Bounced", ...PAGINATION_QUERY },
    },
  })),
  primary("getAccount", "accounts", "get", (client) => ({
    result: client.accounts.get(REQUEST_OPTIONS),
    input: { path: ACCOUNT_PATH },
  })),
  primary("updateAccount", "accounts", "update", (client) => {
    const body = { name: "Matrix account" };
    return {
      result: client.accounts.update(body, REQUEST_OPTIONS),
      input: { path: ACCOUNT_PATH, body },
    };
  }),
  primary("getAccountMembers", "accounts", "listMembers", (client) => ({
    result: client.accounts.listMembers(REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/members` },
  })),
  primary("addAccountMember", "accounts", "addMember", (client) => {
    const body = {
      email: "member@example.test",
      role: "Developer",
    } satisfies AddAccountMemberRequest;
    return {
      result: client.accounts.addMember(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/members`, body },
    };
  }),
  primary("removeAccountMember", "accounts", "removeMember", (client) => ({
    result: client.accounts.removeMember(IDS.user, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/members/${USER_ID}` },
  })),
  primary("listSubAccounts", "subAccounts", "list", (client) => ({
    result: client.subAccounts.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts`, query: PAGINATION_QUERY },
  })),
  primary("createSubAccount", "subAccounts", "create", (client) => {
    const body = { name: "Matrix child", website: "child.example.test" };
    return {
      result: client.subAccounts.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/sub-accounts`, body },
    };
  }),
  primary("getSubAccountsUsage", "subAccounts", "usage", (client) => ({
    result: client.subAccounts.usage(REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/usage` },
  })),
  primary("getSubAccount", "subAccounts", "get", (client) => ({
    result: client.subAccounts.get(IDS.subAccount, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}` },
  })),
  primary("updateSubAccount", "subAccounts", "update", (client) => {
    const body = { name: "Updated child" };
    return {
      result: client.subAccounts.update(IDS.subAccount, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}`, body },
    };
  }),
  primary("deleteSubAccount", "subAccounts", "delete", (client) => ({
    result: client.subAccounts.delete(IDS.subAccount, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}` },
  })),
  primary("suspendSubAccount", "subAccounts", "suspend", (client) => {
    const body = { reason: "Matrix suspension" };
    return {
      result: client.subAccounts.suspend(IDS.subAccount, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/suspend`, body },
    };
  }),
  primary("unsuspendSubAccount", "subAccounts", "unsuspend", (client) => ({
    result: client.subAccounts.unsuspend(IDS.subAccount, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/unsuspend` },
  })),
  primary("unpauseSubAccountDomain", "subAccounts", "unpauseDomain", (client) => ({
    result: client.subAccounts.unpauseDomain(IDS.subAccount, IDS.domain, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/domains/${HOSTNAME}/unpause` },
  })),
  primary("listSubAccountAPIKeys", "subAccounts.apiKeys", "list", (client) => ({
    result: client.subAccounts.apiKeys.list(IDS.subAccount, PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys`,
      query: PAGINATION_QUERY,
    },
  })),
  primary("createSubAccountAPIKey", "subAccounts.apiKeys", "create", (client) => {
    const body = {
      label: "Matrix child key",
      scopes: ["messages:send:all"],
    } satisfies CreateAPIKeyRequest;
    return {
      result: client.subAccounts.apiKeys.create(IDS.subAccount, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys`, body },
    };
  }),
  primary("getSubAccountAPIKey", "subAccounts.apiKeys", "get", (client) => ({
    result: client.subAccounts.apiKeys.get(IDS.subAccount, IDS.key, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys/${API_KEY_ID}` },
  })),
  primary("updateSubAccountAPIKey", "subAccounts.apiKeys", "update", (client) => {
    const body = { label: "Updated child key" };
    return {
      result: client.subAccounts.apiKeys.update(IDS.subAccount, IDS.key, body, REQUEST_OPTIONS),
      input: {
        path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys/${API_KEY_ID}`,
        body,
      },
    };
  }),
  primary("deleteSubAccountAPIKey", "subAccounts.apiKeys", "delete", (client) => ({
    result: client.subAccounts.apiKeys.delete(IDS.subAccount, IDS.key, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys/${API_KEY_ID}` },
  })),
  primary("getContacts", "contacts", "list", (client) => ({
    result: client.contacts.list(
      {
        ...PAGINATION_PARAMS,
        email: "person@example.test",
        status: "enabled",
        subscribed: false,
      },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/contacts`,
      query: {
        email: "person@example.test",
        status: "enabled",
        subscribed: "false",
        ...PAGINATION_QUERY,
      },
    },
  })),
  primary("createContact", "contacts", "create", (client) => {
    const body = {
      email: "new@example.test",
      attributes: { customer: true },
    } satisfies CreateContactRequest;
    return {
      result: client.contacts.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/contacts`, body },
    };
  }),
  primary("batchUpsertContacts", "contacts", "batchUpsert", (client) => {
    const body = {
      data: [{ email: "existing@example.test", attributes: { obsolete: null } }],
    };
    return {
      result: client.contacts.batchUpsert(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/contacts/batch`, body },
    };
  }),
  primary("getContact", "contacts", "get", (client) => ({
    result: client.contacts.get(IDS.contact, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM` },
  })),
  primary("updateContact", "contacts", "update", (client) => {
    const body = { unsubscribed: false, attributes: { obsolete: null } };
    return {
      result: client.contacts.update(IDS.contact, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM`, body },
    };
  }),
  primary("deleteContact", "contacts", "delete", (client) => ({
    result: client.contacts.delete(IDS.contact, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM` },
  })),
  primary("getContactFields", "contactFields", "list", (client) => ({
    result: client.contactFields.list(REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/contact-fields` },
  })),
  primary("createContactField", "contactFields", "create", (client) => {
    const body = {
      key: "plan_tier",
      label: "Plan tier",
      type: "string",
    } satisfies CreateContactFieldRequest;
    return {
      result: client.contactFields.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/contact-fields`, body },
    };
  }),
  primary("getContactField", "contactFields", "get", (client) => ({
    result: client.contactFields.get(IDS.contactField, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/contact-fields/plan_tier` },
  })),
  primary("updateContactField", "contactFields", "update", (client) => {
    const body = { label: "Subscription plan" };
    return {
      result: client.contactFields.update(IDS.contactField, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/contact-fields/plan_tier`, body },
    };
  }),
  primary("deleteContactField", "contactFields", "delete", (client) => ({
    result: client.contactFields.delete(IDS.contactField, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/contact-fields/plan_tier` },
  })),
  primary("getLists", "lists", "list", (client) => ({
    result: client.lists.list({ ...PAGINATION_PARAMS, name: "news" }, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/lists`, query: { name: "news", ...PAGINATION_QUERY } },
  })),
  primary("createList", "lists", "create", (client) => {
    const body = {
      name: "Matrix list",
      description: "Matrix description",
      tags: ["matrix"],
    } satisfies CreateContactListRequest;
    return {
      result: client.lists.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/lists`, body },
    };
  }),
  primary("getList", "lists", "get", (client) => ({
    result: client.lists.get(IDS.list, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/lists/${LIST_ID}` },
  })),
  primary("updateList", "lists", "update", (client) => {
    const body = { description: "", tags: [] };
    return {
      result: client.lists.update(IDS.list, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/lists/${LIST_ID}`, body },
    };
  }),
  primary("deleteList", "lists", "delete", (client) => ({
    result: client.lists.delete(IDS.list, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/lists/${LIST_ID}` },
  })),
  primary("getListContacts", "lists.contacts", "list", (client) => ({
    result: client.lists.contacts.list(
      IDS.list,
      {
        ...PAGINATION_PARAMS,
        subscription_status: "complained",
        email: "person@example.test",
        include_contacts: false,
      },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/lists/${LIST_ID}/contacts`,
      query: {
        subscription_status: "complained",
        email: "person@example.test",
        include_contacts: "false",
        ...PAGINATION_QUERY,
      },
    },
  })),
  primary("batchAddListContacts", "lists.contacts", "batchAdd", (client) => {
    const body = {
      data: [{ email: "person@example.test" }, { id: SUB_ACCOUNT_ID }],
    } satisfies BatchAddListContactsRequest;
    return {
      result: client.lists.contacts.batchAdd(IDS.list, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/lists/${LIST_ID}/contacts/batch`, body },
    };
  }),
  primary("upsertListContact", "lists.contacts", "upsert", (client) => {
    const body = { subscription_status: "unsubscribed" as const };
    return {
      result: client.lists.contacts.upsert(IDS.list, IDS.contact, body, REQUEST_OPTIONS),
      input: {
        path: `${ACCOUNT_PATH}/lists/${LIST_ID}/contacts/User%2BTag%2FSegment%40Example.COM`,
        body,
      },
    };
  }),
  primary("deleteListContact", "lists.contacts", "delete", (client) => ({
    result: client.lists.contacts.delete(IDS.list, IDS.contact, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/lists/${LIST_ID}/contacts/User%2BTag%2FSegment%40Example.COM`,
    },
  })),
  primary("getContactLists", "contacts.lists", "list", (client) => ({
    result: client.contacts.lists.list(
      IDS.contact,
      { ...PAGINATION_PARAMS, subscription_status: "confirmed" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/lists`,
      query: { subscription_status: "confirmed", ...PAGINATION_QUERY },
    },
  })),
  primary("getConsentRecords", "consentRecords", "list", (client) => ({
    result: client.consentRecords.list(CONSENT_RECORD_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/consent-records`, query: CONSENT_RECORD_QUERY },
  })),
  primary("getConsentRecord", "consentRecords", "get", (client) => ({
    result: client.consentRecords.get(IDS.consentRecord, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/consent-records/${CONSENT_RECORD_ID}` },
  })),
  primary("getForms", "forms", "list", (client) => ({
    result: client.forms.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms`, query: PAGINATION_QUERY },
  })),
  primary("createForm", "forms", "create", (client) => {
    const body = {
      name: "Matrix form",
      list_ids: [LIST_ID],
      from: { email: "news@example.test", name: "Matrix" },
      content: { heading: "Join", privacy_url: "https://example.test/privacy" },
    } satisfies CreateFormRequest;
    return {
      result: client.forms.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/forms`, body },
    };
  }),
  primary("getForm", "forms", "get", (client) => ({
    result: client.forms.get(IDS.form, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}` },
  })),
  primary("updateForm", "forms", "update", (client) => {
    const body = { design: { image: null, corners: 8 } } satisfies UpdateFormRequest;
    return {
      result: client.forms.update(IDS.form, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}`, body },
    };
  }),
  primary("deleteForm", "forms", "delete", (client) => ({
    result: client.forms.delete(IDS.form, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}` },
  })),
  primary("publishForm", "forms", "publish", (client) => ({
    result: client.forms.publish(IDS.form, IDEMPOTENCY_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}/publish` },
  })),
  primary("turnOnForm", "forms", "turnOn", (client) => ({
    result: client.forms.turnOn(IDS.form, IDEMPOTENCY_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}/turn-on` },
  })),
  primary("turnOffForm", "forms", "turnOff", (client) => ({
    result: client.forms.turnOff(IDS.form, IDEMPOTENCY_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}/turn-off` },
  })),
  primary("getFormSignups", "forms.signups", "list", (client) => ({
    result: client.forms.signups.list(IDS.form, FORM_SIGNUP_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}/signups`, query: FORM_SIGNUP_QUERY },
  })),
  primary("getSegments", "segments", "list", (client) => ({
    result: client.segments.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/segments`, query: PAGINATION_QUERY },
  })),
  primary("createSegment", "segments", "create", (client) => {
    const body = {
      name: "Matrix segment",
      description: null,
      timezone: "Europe/Berlin",
      definition: {
        schema_version: 1,
        match: "all",
        conditions: [
          { field: "attributes.country", op: "equal", value: "DE" },
          {
            match: "any",
            conditions: [
              {
                field: "campaign_count",
                op: "opened_at_least",
                value: { count: 3, since: "90 days ago" },
              },
              { field: "first_name", op: "is_empty" },
            ],
          },
        ],
      },
    } satisfies CreateSegmentRequest;
    return {
      result: client.segments.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/segments`, body },
    };
  }),
  primary("previewSegment", "segments", "preview", (client) => {
    const body = {
      definition: {
        schema_version: 1,
        match: "any",
        conditions: [{ field: "list", op: "in", value: LIST_ID }],
      },
    } satisfies PreviewSegmentRequest;
    return {
      result: client.segments.preview(body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/segments/preview`, body },
    };
  }),
  primary("getSegment", "segments", "get", (client) => ({
    result: client.segments.get(IDS.segment, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/segments/${SEGMENT_ID}` },
  })),
  primary("updateSegment", "segments", "update", (client) => {
    const body = { name: "Renamed segment", definition: null } satisfies UpdateSegmentRequest;
    return {
      result: client.segments.update(IDS.segment, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/segments/${SEGMENT_ID}`, body },
    };
  }),
  primary("deleteSegment", "segments", "delete", (client) => ({
    result: client.segments.delete(IDS.segment, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/segments/${SEGMENT_ID}` },
  })),
  primary("getSegmentContacts", "segments.contacts", "list", (client) => ({
    result: client.segments.contacts.list(IDS.segment, PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/segments/${SEGMENT_ID}/contacts`, query: PAGINATION_QUERY },
  })),
  primary("getContactSegments", "contacts.segments", "list", (client) => ({
    result: client.contacts.segments.list(IDS.contact, PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/segments`,
      query: PAGINATION_QUERY,
    },
  })),
  primary("getEvents", "events", "list", (client) => ({
    result: client.events.list(
      { ...PAGINATION_PARAMS, email: "person+tag@example.test", event: "order.created" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/events`,
      query: { email: "person+tag@example.test", event: "order.created", ...PAGINATION_QUERY },
    },
  })),
  primary("sendEvent", "events", "send", (client) => {
    const body = {
      event: "order.created",
      email: "person@example.test",
      data: { order_id: "A-1001", total: 49.9 },
    } satisfies SendEventRequest;
    return {
      result: client.events.send(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/events`, body },
    };
  }),
  primary("sendEventBatch", "events", "sendBatch", (client) => {
    const body = {
      data: [
        { event: "order.created", email: "person@example.test" },
        { event: "order.created", external_id: "crm-1042", email: "other@example.test" },
      ],
    } satisfies SendEventBatchRequest;
    return {
      result: client.events.sendBatch(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/events/batch`, body },
    };
  }),
  primary("getEventNames", "events.names", "list", (client) => ({
    result: client.events.names.list(REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/events/names` },
  })),
  primary("getEventName", "events.names", "get", (client) => ({
    result: client.events.names.get(IDS.eventName, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/events/names/order.created` },
  })),
  primary("saveEventName", "events.names", "save", (client) => {
    const body = { fields: { total: "number", paid_at: "date" } } satisfies SaveEventNameRequest;
    return {
      result: client.events.names.save(IDS.eventName, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/events/names/order.created`, body },
    };
  }),
  primary("deleteEventName", "events.names", "delete", (client) => ({
    result: client.events.names.delete(IDS.eventName, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/events/names/order.created` },
  })),
  primary("getAutomations", "automations", "list", (client) => ({
    result: client.automations.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations`, query: PAGINATION_QUERY },
  })),
  primary("createAutomation", "automations", "create", (client) => {
    const body = {
      name: "Matrix automation",
      type: "transactional",
      timezone: "Europe/Berlin",
      definition: AUTOMATION_DEFINITION,
    } satisfies CreateAutomationRequest;
    return {
      result: client.automations.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/automations`, body },
    };
  }),
  primary("previewAutomation", "automations", "preview", (client) => {
    const body = {
      type: "transactional",
      definition: AUTOMATION_DEFINITION,
      from_time: "2026-01-01T00:00:00Z",
    } satisfies PreviewAutomationRequest;
    return {
      result: client.automations.preview(body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/automations/preview`, body },
    };
  }),
  primary("simulateAutomation", "automations", "simulate", (client) => {
    const body = {
      type: "transactional",
      definition: AUTOMATION_DEFINITION,
      email: "person@example.test",
      data: { order_id: "A-1001" },
    } satisfies SimulateAutomationRequest;
    return {
      result: client.automations.simulate(body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/automations/simulate`, body },
    };
  }),
  primary("getAutomation", "automations", "get", (client) => ({
    result: client.automations.get(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}` },
  })),
  primary("updateAutomation", "automations", "update", (client) => {
    const body = { name: "Renamed automation", definition: null } satisfies UpdateAutomationRequest;
    return {
      result: client.automations.update(IDS.automation, body, {
        ...REQUEST_OPTIONS,
        ifRevision: 3,
      }),
      input: {
        path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}`,
        body,
        headers: { "if-match": '"3"' },
      },
    };
  }),
  primary("deleteAutomation", "automations", "delete", (client) => ({
    result: client.automations.delete(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}` },
  })),
  primary("publishAutomation", "automations", "publish", (client) => ({
    result: client.automations.publish(IDS.automation, { ...REQUEST_OPTIONS, ifRevision: 3 }),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/publish`,
      headers: { "if-match": '"3"' },
    },
  })),
  primary("pauseAutomation", "automations", "pause", (client) => ({
    result: client.automations.pause(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/pause` },
  })),
  primary("resumeAutomation", "automations", "resume", (client) => ({
    result: client.automations.resume(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/resume` },
  })),
  primary("stopAutomation", "automations", "stop", (client) => ({
    result: client.automations.stop(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/stop` },
  })),
  primary("cancelAutomationRuns", "automations", "cancelRuns", (client) => ({
    result: client.automations.cancelRuns(IDS.automation, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/cancel-runs` },
  })),
  primary("getAutomationVersions", "automations.versions", "list", (client) => ({
    result: client.automations.versions.list(IDS.automation, PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/versions`,
      query: PAGINATION_QUERY,
    },
  })),
  primary("getAutomationStatistics", "automations", "getStats", (client) => ({
    result: client.automations.getStats(
      IDS.automation,
      { from_time: "2026-01-01T00:00:00Z", to_time: "2026-02-01T00:00:00Z" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/statistics`,
      query: { from_time: "2026-01-01T00:00:00Z", to_time: "2026-02-01T00:00:00Z" },
    },
  })),
  primary("testAutomation", "automations", "test", (client) => {
    const body = {
      version: "draft",
      email: "person@example.test",
      data: { order_id: "A-1001" },
      sandbox: true,
    } satisfies TestAutomationRequest;
    return {
      result: client.automations.test(IDS.automation, body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/test`, body },
    };
  }),
  primary("getAutomationRuns", "automations.runs", "list", (client) => ({
    result: client.automations.runs.list(
      IDS.automation,
      { ...PAGINATION_PARAMS, status: "active" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs`,
      query: { status: "active", ...PAGINATION_QUERY },
    },
  })),
  primary("getAutomationRun", "automations.runs", "get", (client) => ({
    result: client.automations.runs.get(IDS.automation, IDS.automationRun, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}` },
  })),
  primary("cancelAutomationRun", "automations.runs", "cancel", (client) => ({
    result: client.automations.runs.cancel(IDS.automation, IDS.automationRun, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}/cancel`,
    },
  })),
  primary("skipAutomationRunWait", "automations.runs", "skipWait", (client) => {
    const body = { step_id: "wait" } satisfies AutomationRunSkipWaitRequest;
    return {
      result: client.automations.runs.skipWait(
        IDS.automation,
        IDS.automationRun,
        body,
        REQUEST_OPTIONS,
      ),
      input: {
        path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}/skip-wait`,
        body,
      },
    };
  }),
  primary("sendAutomationRunEvent", "automations.runs", "sendEvent", (client) => {
    const body = {
      step_id: "await",
      data: { order_id: "A-1001" },
    } satisfies AutomationRunEventRequest;
    return {
      result: client.automations.runs.sendEvent(
        IDS.automation,
        IDS.automationRun,
        body,
        REQUEST_OPTIONS,
      ),
      input: {
        path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs/${AUTOMATION_RUN_ID}/event`,
        body,
      },
    };
  }),
  primary("getContactAutomationRuns", "contacts.automationRuns", "list", (client) => ({
    result: client.contacts.automationRuns.list(IDS.contact, PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/automation-runs`,
      query: PAGINATION_QUERY,
    },
  })),
  primary("getSuppressions", "suppressions", "list", (client) => ({
    result: client.suppressions.list(
      { ...PAGINATION_PARAMS, domain: "example.test", email: "blocked@example.test" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/suppressions`,
      query: {
        domain: "example.test",
        email: "blocked@example.test",
        ...PAGINATION_QUERY,
      },
    },
  })),
  primary("createSuppression", "suppressions", "create", (client) => {
    const body = {
      email: "blocked@example.test",
      expires_at: "2027-01-01T00:00:00Z",
    };
    return {
      result: client.suppressions.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/suppressions`, body },
    };
  }),
  primary("deleteSuppression", "suppressions", "delete", (client) => ({
    result: client.suppressions.delete(
      { email: "blocked@example.test", domain: "example.test" },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/suppressions`,
      query: { email: "blocked@example.test", domain: "example.test" },
    },
  })),
  primary("deleteAllSuppressions", "suppressions", "wipe", (client) => ({
    result: client.suppressions.wipe({ domain: "example.test" }, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/suppressions/all`,
      query: { domain: "example.test" },
    },
  })),
  primary("getRoutes", "routes", "list", (client) => ({
    result: client.routes.list({ ...PAGINATION_PARAMS, domain: "example.test" }, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/routes`,
      query: { domain: "example.test", ...PAGINATION_QUERY },
    },
  })),
  primary("createRoute", "routes", "create", (client) => {
    const body = {
      name: "Matrix route",
      url: "https://example.test/route",
      recipient: "inbound@example.test",
    };
    return {
      result: client.routes.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/routes`, body },
    };
  }),
  primary("getRoute", "routes", "get", (client) => ({
    result: client.routes.get(IDS.route, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/routes/${ROUTE_ID}` },
  })),
  primary("updateRoute", "routes", "update", (client) => {
    const body = { name: "Updated route" };
    return {
      result: client.routes.update(IDS.route, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/routes/${ROUTE_ID}`, body },
    };
  }),
  primary("deleteRoute", "routes", "delete", (client) => ({
    result: client.routes.delete(IDS.route, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/routes/${ROUTE_ID}` },
  })),
  primary("getWebhooks", "webhooks", "list", (client) => ({
    result: client.webhooks.list(
      { ...PAGINATION_PARAMS, enabled: true, on_delivered: true },
      REQUEST_OPTIONS,
    ),
    input: {
      path: `${ACCOUNT_PATH}/webhooks`,
      query: { enabled: "true", on_delivered: "true", ...PAGINATION_QUERY },
    },
  })),
  primary("createWebhook", "webhooks", "create", (client) => {
    const body = {
      name: "Matrix webhook",
      url: "https://example.test/webhook",
      scope: "global",
    } satisfies CreateWebhookRequest;
    return {
      result: client.webhooks.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/webhooks`, body },
    };
  }),
  primary("getWebhook", "webhooks", "get", (client) => ({
    result: client.webhooks.get(IDS.webhook, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/webhooks/${WEBHOOK_ID}` },
  })),
  primary("updateWebhook", "webhooks", "update", (client) => {
    const body = { name: "Updated webhook" };
    return {
      result: client.webhooks.update(IDS.webhook, body, REQUEST_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/webhooks/${WEBHOOK_ID}`, body },
    };
  }),
  primary("deleteWebhook", "webhooks", "delete", (client) => ({
    result: client.webhooks.delete(IDS.webhook, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/webhooks/${WEBHOOK_ID}` },
  })),
  primary("getSMTPCredentials", "smtpCredentials", "list", (client) => ({
    result: client.smtpCredentials.list(PAGINATION_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/smtp-credentials`, query: PAGINATION_QUERY },
  })),
  primary("createSMTPCredential", "smtpCredentials", "create", (client) => {
    const body = {
      name: "Matrix SMTP",
      scope: "global",
    } satisfies CreateSMTPCredentialRequest;
    return {
      result: client.smtpCredentials.create(body, IDEMPOTENCY_OPTIONS),
      input: { path: `${ACCOUNT_PATH}/smtp-credentials`, body },
    };
  }),
  primary("getSMTPCredential", "smtpCredentials", "get", (client) => ({
    result: client.smtpCredentials.get(IDS.smtpCredential, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/smtp-credentials/${SMTP_CREDENTIAL_ID}` },
  })),
  primary("deleteSMTPCredential", "smtpCredentials", "delete", (client) => ({
    result: client.smtpCredentials.delete(IDS.smtpCredential, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/smtp-credentials/${SMTP_CREDENTIAL_ID}` },
  })),
  primary("getDeliverabilityStatistics", "statistics", "deliverability", (client) => ({
    result: client.statistics.deliverability(STATISTICS_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/statistics/transactional/deliverability`,
      query: STATISTICS_PARAMS,
    },
  })),
  primary("getBounceStatistics", "statistics", "bounces", (client) => ({
    result: client.statistics.bounces(STATISTICS_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/statistics/transactional/bounce`,
      query: STATISTICS_PARAMS,
    },
  })),
  primary("getDeliveryTimeStatistics", "statistics", "deliveryTimes", (client) => ({
    result: client.statistics.deliveryTimes(STATISTICS_PARAMS, REQUEST_OPTIONS),
    input: {
      path: `${ACCOUNT_PATH}/statistics/transactional/delivery-time`,
      query: STATISTICS_PARAMS,
    },
  })),
  primary("getEmailStatistics", "statistics", "emails", (client) => ({
    result: client.statistics.emails(EMAIL_STATISTICS_PARAMS, REQUEST_OPTIONS),
    input: { path: `${ACCOUNT_PATH}/statistics/emails`, query: EMAIL_STATISTICS_QUERY },
  })),
] as const satisfies readonly PrimaryMatrixRow[];

const ITERATOR_MATRIX = [
  iterator("getAPIKeys", "apiKeys", (client) => ({
    result: client.apiKeys.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/api-keys`, query: PAGINATION_QUERY },
  })),
  iterator("getDomains", "domains", (client) => ({
    result: client.domains
      .iterate({ ...PAGINATION_PARAMS, dns_valid: true }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/domains`,
      query: { dns_valid: "true", ...PAGINATION_QUERY },
    },
  })),
  iterator("getMessages", "messages", (client) => ({
    result: client.messages
      .iterate({ ...PAGINATION_PARAMS, status: "Delivered" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/messages`,
      query: { status: "Delivered", ...PAGINATION_QUERY },
    },
  })),
  iterator("listTemplates", "templates", (client) => ({
    result: client.templates.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/templates`, query: PAGINATION_QUERY },
  })),
  iterator("listCampaignTemplates", "campaignTemplates", (client) => ({
    result: client.campaignTemplates.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/campaign-templates`, query: PAGINATION_QUERY },
  })),
  iterator("listCampaigns", "campaigns", (client) => ({
    result: client.campaigns
      .iterate({ ...PAGINATION_PARAMS, status: "sent" }, REQUEST_OPTIONS)
      .next(),
    input: { path: `${ACCOUNT_PATH}/campaigns`, query: { status: "sent", ...PAGINATION_QUERY } },
  })),
  iterator("listCampaignRecipients", "campaigns.recipients", (client) => ({
    result: client.campaigns.recipients
      .iterate(
        IDS.campaign,
        { ...PAGINATION_PARAMS, bounce_classification: "Mailbox Full" },
        REQUEST_OPTIONS,
      )
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/campaigns/${CAMPAIGN_ID}/recipients`,
      query: { bounce_classification: "Mailbox Full", ...PAGINATION_QUERY },
    },
  })),
  iterator("listSubAccounts", "subAccounts", (client) => ({
    result: client.subAccounts.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/sub-accounts`, query: PAGINATION_QUERY },
  })),
  iterator("listSubAccountAPIKeys", "subAccounts.apiKeys", (client) => ({
    result: client.subAccounts.apiKeys
      .iterate(IDS.subAccount, PAGINATION_PARAMS, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/sub-accounts/${SUB_ACCOUNT_ID}/api-keys`,
      query: PAGINATION_QUERY,
    },
  })),
  iterator("getContacts", "contacts", (client) => ({
    result: client.contacts
      .iterate({ ...PAGINATION_PARAMS, email: "person@example.test" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/contacts`,
      query: { email: "person@example.test", ...PAGINATION_QUERY },
    },
  })),
  iterator("getLists", "lists", (client) => ({
    result: client.lists.iterate({ ...PAGINATION_PARAMS, name: "news" }, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/lists`, query: { name: "news", ...PAGINATION_QUERY } },
  })),
  iterator("getListContacts", "lists.contacts", (client) => ({
    result: client.lists.contacts
      .iterate(IDS.list, { ...PAGINATION_PARAMS, include_contacts: true }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/lists/${LIST_ID}/contacts`,
      query: { include_contacts: "true", ...PAGINATION_QUERY },
    },
  })),
  iterator("getContactLists", "contacts.lists", (client) => ({
    result: client.contacts.lists.iterate(IDS.contact, PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/lists`,
      query: PAGINATION_QUERY,
    },
  })),
  iterator("getConsentRecords", "consentRecords", (client) => ({
    result: client.consentRecords.iterate(CONSENT_RECORD_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/consent-records`, query: CONSENT_RECORD_QUERY },
  })),
  iterator("getForms", "forms", (client) => ({
    result: client.forms.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/forms`, query: PAGINATION_QUERY },
  })),
  iterator("getFormSignups", "forms.signups", (client) => ({
    result: client.forms.signups.iterate(IDS.form, FORM_SIGNUP_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/forms/${FORM_ID}/signups`, query: FORM_SIGNUP_QUERY },
  })),
  iterator("getSegments", "segments", (client) => ({
    result: client.segments.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/segments`, query: PAGINATION_QUERY },
  })),
  iterator("getSegmentContacts", "segments.contacts", (client) => ({
    result: client.segments.contacts
      .iterate(IDS.segment, PAGINATION_PARAMS, REQUEST_OPTIONS)
      .next(),
    input: { path: `${ACCOUNT_PATH}/segments/${SEGMENT_ID}/contacts`, query: PAGINATION_QUERY },
  })),
  iterator("getContactSegments", "contacts.segments", (client) => ({
    result: client.contacts.segments
      .iterate(IDS.contact, PAGINATION_PARAMS, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/segments`,
      query: PAGINATION_QUERY,
    },
  })),
  iterator("getEvents", "events", (client) => ({
    result: client.events
      .iterate({ ...PAGINATION_PARAMS, event: "order.created" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/events`,
      query: { event: "order.created", ...PAGINATION_QUERY },
    },
  })),
  iterator("getAutomations", "automations", (client) => ({
    result: client.automations.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/automations`, query: PAGINATION_QUERY },
  })),
  iterator("getAutomationVersions", "automations.versions", (client) => ({
    result: client.automations.versions
      .iterate(IDS.automation, PAGINATION_PARAMS, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/versions`,
      query: PAGINATION_QUERY,
    },
  })),
  iterator("getAutomationRuns", "automations.runs", (client) => ({
    result: client.automations.runs
      .iterate(IDS.automation, { ...PAGINATION_PARAMS, status: "completed" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/automations/${AUTOMATION_ID}/runs`,
      query: { status: "completed", ...PAGINATION_QUERY },
    },
  })),
  iterator("getContactAutomationRuns", "contacts.automationRuns", (client) => ({
    result: client.contacts.automationRuns
      .iterate(IDS.contact, PAGINATION_PARAMS, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/contacts/User%2BTag%2FSegment%40Example.COM/automation-runs`,
      query: PAGINATION_QUERY,
    },
  })),
  iterator("getSuppressions", "suppressions", (client) => ({
    result: client.suppressions
      .iterate({ ...PAGINATION_PARAMS, domain: "example.test" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/suppressions`,
      query: { domain: "example.test", ...PAGINATION_QUERY },
    },
  })),
  iterator("getRoutes", "routes", (client) => ({
    result: client.routes
      .iterate({ ...PAGINATION_PARAMS, domain: "example.test" }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/routes`,
      query: { domain: "example.test", ...PAGINATION_QUERY },
    },
  })),
  iterator("getWebhooks", "webhooks", (client) => ({
    result: client.webhooks
      .iterate({ ...PAGINATION_PARAMS, enabled: true }, REQUEST_OPTIONS)
      .next(),
    input: {
      path: `${ACCOUNT_PATH}/webhooks`,
      query: { enabled: "true", ...PAGINATION_QUERY },
    },
  })),
  iterator("getSMTPCredentials", "smtpCredentials", (client) => ({
    result: client.smtpCredentials.iterate(PAGINATION_PARAMS, REQUEST_OPTIONS).next(),
    input: { path: `${ACCOUNT_PATH}/smtp-credentials`, query: PAGINATION_QUERY },
  })),
  iterator(
    "getEmailStatistics",
    "statistics",
    (client) => ({
      result: client.statistics.emailsPages(EMAIL_STATISTICS_PARAMS, REQUEST_OPTIONS).next(),
      input: { path: `${ACCOUNT_PATH}/statistics/emails`, query: EMAIL_STATISTICS_QUERY },
    }),
    "emailsPages",
  ),
] as const satisfies readonly IteratorMatrixRow[];

describe("Facade operation conformance matrix", () => {
  it("accounts for all 154 implemented operations", () => {
    expect(PRIMARY_MATRIX).toHaveLength(154);
    expect(new Set(PRIMARY_MATRIX.map(({ operationId }) => operationId)).size).toBe(154);
    expect(OPERATION_PROFILE.operations).toHaveLength(154);
    expect(profileShape(OPERATION_PROFILE.operations)).toEqual(profileShape(PRIMARY_MATRIX));
  });

  for (const row of PRIMARY_MATRIX) {
    it(`${row.facade}.${row.method} -> ${row.operationId}`, async () => {
      await expectMatrixRow(row, OPERATION_PROFILE.operations);
    });
  }
});

describe("Facade iterator conformance matrix", () => {
  it("accounts for all 29 implemented iterator aliases", () => {
    expect(ITERATOR_MATRIX).toHaveLength(29);
    expect(new Set(ITERATOR_MATRIX.map(({ facade, method }) => `${facade}.${method}`)).size).toBe(
      29,
    );
    expect(OPERATION_PROFILE.iterators).toHaveLength(29);
    expect(profileShape(OPERATION_PROFILE.iterators)).toEqual(profileShape(ITERATOR_MATRIX));
  });

  for (const row of ITERATOR_MATRIX) {
    it(`${row.facade}.${row.method} -> ${row.operationId}`, async () => {
      await expectMatrixRow(row, OPERATION_PROFILE.iterators);
    });
  }
});

describe("Non-empty request array coverage", () => {
  it("guards every resource module that carries a minItems-one request schema", () => {
    // The spec's `minItems: 1` used to be enforced by a non-empty tuple type.
    // It is now a runtime guard, which means a NEW resource module reusing an
    // existing request type silently loses the guarantee — exactly what
    // happened to the sub-account API-key paths. Derive the requirement from
    // the spec so the next reuse cannot ship unguarded.
    const schemas = specDocument.components?.schemas ?? {};
    const constrained = new Set<string>();
    const walk = (node: unknown, schemaName: string): void => {
      if (node === null || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item, schemaName);
        return;
      }
      const record = node as Record<string, unknown>;
      if (record["minItems"] === 1) constrained.add(schemaName);
      for (const value of Object.values(record)) walk(value, schemaName);
    };
    for (const [name, schema] of Object.entries(schemas)) walk(schema, name);

    expect(constrained.size).toBeGreaterThan(0);

    const resourceDir = resolve(process.cwd(), "src/resources");
    const resourceFiles = readdirSync(resourceDir).filter((name) => name.endsWith(".ts"));
    const unguarded: string[] = [];

    for (const schemaName of constrained) {
      for (const file of resourceFiles) {
        const source = readFileSync(resolve(resourceDir, file), "utf8");
        // A module that names the constrained request type must also guard it.
        if (
          source.includes("class ") &&
          source.includes(schemaName) &&
          !source.includes("assertNonEmptyArray")
        ) {
          unguarded.push(`${file} uses ${schemaName} without assertNonEmptyArray`);
        }
      }
    }

    expect(unguarded).toEqual([]);
  });
});

describe("Generated operation inventory", () => {
  it("maps every OpenAPI operation to one descriptor and profile row", () => {
    const operationIds = [...specOperations.keys()];
    expect(operationIds).toHaveLength(154);
    expect(Object.keys(OPERATION_DESCRIPTORS)).toEqual(operationIds);
    expect(OPERATION_PROFILE.operations.map(({ operationId }) => operationId)).toEqual(
      operationIds,
    );
  });
});

function primary(
  operationId: OperationId,
  facade: string,
  method: string,
  invoke: (client: AhaSendClient) => Invocation,
): PrimaryMatrixRow {
  return { operationId, facade, method, invoke };
}

function iterator(
  operationId: OperationId,
  facade: string,
  invoke: (client: AhaSendClient) => Invocation,
  method: IteratorMatrixRow["method"] = "iterate",
): IteratorMatrixRow {
  return { operationId, facade, method, invoke };
}

function profileShape(
  mappings: readonly Pick<OperationProfileMapping, "operationId" | "facade" | "method">[],
): Array<Pick<OperationProfileMapping, "operationId" | "facade" | "method">> {
  return mappings.map(({ operationId, facade, method }) => ({ operationId, facade, method }));
}

async function expectMatrixRow(
  row: PrimaryMatrixRow | IteratorMatrixRow,
  profile: readonly OperationProfileMapping[],
): Promise<void> {
  const mapping = profile.find(
    ({ facade, method }) => facade === row.facade && method === row.method,
  );
  expect(mapping, `${row.facade}.${row.method}`).toEqual({
    operationId: row.operationId,
    facade: row.facade,
    method: row.method,
  });

  const spec = specOperations.get(row.operationId);
  expect(spec, row.operationId).toBeDefined();
  const descriptor = OPERATION_DESCRIPTORS[row.operationId];
  const parameters = spec!.operation.parameters ?? [];
  const idempotency = parameters.some(
    ({ $ref }) => $ref === "#/components/parameters/IdempotencyKey",
  );

  expect(descriptor.method, row.operationId).toBe(spec!.httpMethod);
  expect(descriptor.path, row.operationId).toBe(spec!.path);
  expect(descriptor.pathParameters, row.operationId).toEqual(
    parameters.filter((parameter) => parameter.in === "path").map(parameterDescriptorFact),
  );
  expect(descriptor.query, row.operationId).toEqual(
    parameters.filter((parameter) => parameter.in === "query").map(parameterDescriptorFact),
  );
  expect(descriptor.headers, row.operationId).toEqual(
    parameters
      .map(resolveParameter)
      .filter((parameter) => parameter.in === "header" && parameter.name !== "Idempotency-Key")
      .map(parameterDescriptorFact),
  );
  expect(descriptor.body, row.operationId).toEqual(requestBodyFact(spec!.operation));
  expect(descriptor.success, row.operationId).toEqual(successFacts(spec!.operation));
  expect(descriptor.idempotency, row.operationId).toBe(idempotency);
  expect(descriptor.retry, row.operationId).toBe(expectedRetryMode(spec!.httpMethod, idempotency));
  expect(descriptor.security, row.operationId).toEqual(
    (spec!.operation.security ?? specDocument.security ?? []).map(
      (requirement) => requirement["BearerAuth"] ?? [],
    ),
  );

  const { fetch, calls } = captureFetch(
    () =>
      new Response(
        JSON.stringify({
          object: "list",
          data: [],
          pagination: { has_more: false },
          message: "ok",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );
  const invocation = row.invoke(makeClient(fetch));
  await invocation.result;
  expect(calls).toHaveLength(1);
  expectSerializedInput(
    calls[0]!,
    invocation.input,
    row.operationId,
    descriptor.method,
    idempotency,
  );
}

function expectSerializedInput(
  call: ResourceCall,
  input: ExpectedInput,
  operationId: OperationId,
  method: SpecOperation["httpMethod"],
  idempotency: boolean,
): void {
  const url = new URL(call.url);
  expect(call.operationId).toBe(operationId);
  expect(call.method).toBe(method);
  expect(url.pathname).toBe(input.path);
  expect(Object.fromEntries(url.searchParams)).toEqual(input.query ?? {});
  expect(call.body).toBe(input.body === undefined ? undefined : JSON.stringify(input.body));
  expect(call.headers["x-contract-test"]).toBe(CONTRACT_HEADER);
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    expect(call.headers[name], name).toBe(value);
  }
  if (input.headers?.["if-match"] === undefined) {
    expect(call.headers).not.toHaveProperty("if-match");
  }
  if (idempotency) {
    expect(call.headers["idempotency-key"]).toBe(IDEMPOTENCY_KEY);
  } else {
    expect(call.headers).not.toHaveProperty("idempotency-key");
  }
}

function collectSpecOperations(document: OpenAPIDocument): SpecOperation[] {
  const entries: SpecOperation[] = [];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    for (const method of ["get", "post", "put", "delete"] as const) {
      const operation = pathItem[method] as OpenAPIOperation | undefined;
      if (operation === undefined) continue;
      entries.push({
        httpMethod: method.toUpperCase() as SpecOperation["httpMethod"],
        path,
        operation,
      });
    }
  }
  return entries;
}

function resolveParameter(parameter: OpenAPIParameter): OpenAPIParameter {
  const prefix = "#/components/parameters/";
  if (parameter.$ref === undefined) return parameter;
  expect(parameter.$ref.startsWith(prefix), parameter.$ref).toBe(true);
  const resolved = specDocument.components?.parameters?.[parameter.$ref.slice(prefix.length)];
  expect(resolved, parameter.$ref).toBeDefined();
  return resolved!;
}

function parameterDescriptorFact(parameter: OpenAPIParameter): {
  name: string;
  required: boolean;
  format: string | null;
} {
  return {
    name: parameter.name!,
    required: parameter.required === true,
    format:
      parameter.schema !== undefined &&
      typeof parameter.schema === "object" &&
      !Array.isArray(parameter.schema) &&
      typeof parameter.schema.format === "string"
        ? parameter.schema.format
        : null,
  };
}

function schemaName(schema: unknown): string | null {
  if (schema === null || typeof schema !== "object" || Array.isArray(schema)) return null;
  const reference = (schema as Record<string, unknown>)["$ref"];
  return typeof reference === "string" && reference.startsWith("#/components/schemas/")
    ? reference.slice("#/components/schemas/".length)
    : "inline";
}

function requestBodyFact(
  operation: OpenAPIOperation,
): { required: boolean; schema: string | null } | null {
  if (operation.requestBody === undefined) return null;
  return {
    required: operation.requestBody.required === true,
    schema: schemaName(operation.requestBody.content?.["application/json"]?.schema),
  };
}

function successFacts(
  operation: OpenAPIOperation,
): Array<{ status: number; schema: string | null }> {
  return Object.entries(operation.responses)
    .filter(([status]) => /^2\d\d$/.test(status))
    .map(([status, response]) => ({
      status: Number(status),
      schema: schemaName(response.content?.["application/json"]?.schema),
    }));
}

function expectedRetryMode(method: SpecOperation["httpMethod"], idempotency: boolean): RetryMode {
  if (method === "GET") return "safe";
  if (idempotency) return "idempotency_key";
  if (method === "PUT" || method === "DELETE") return "idempotent";
  return "never";
}
