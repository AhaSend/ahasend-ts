import type * as SDK from "@ahasend/sdk";
import {
  AhaSendAbortError,
  AhaSendAPIError,
  AhaSendAuthenticationError,
  AhaSendBadRequestError,
  AhaSendConflictError,
  AhaSendConfigurationError,
  AhaSendConnectionError,
  AhaSendError,
  AhaSendIdempotencyConflictError,
  AhaSendIdempotencyMismatchError,
  AhaSendNotFoundError,
  AhaSendPermissionError,
  AhaSendRateLimitError,
  AhaSendResponseParseError,
  AhaSendServerError,
  AhaSendTimeoutError,
  AhaSendUnprocessableEntityError,
} from "@ahasend/sdk";
import { optionsFromEnv } from "@ahasend/sdk";
import type {
  AnyWebhookEvent,
  ExpressHandler,
  FastifyHandler,
  KnownDeliveryAttemptClassification,
  NextHandler,
  NodeStyleRequest,
  NodeStyleResponse,
  WebhookAdapterOptions,
  WebhookDeliveryAttempt,
  WebhookContact,
  WebhookRawBody,
} from "@ahasend/sdk/webhooks";
import {
  AhaSendWebhookVerificationError,
  isKnownDeliveryAttemptClassification,
  WebhookVerifier,
} from "@ahasend/sdk/webhooks";

declare const client: SDK.AhaSendClient;
declare function result<T>(): SDK.AhaSendPromise<T>;
declare function iterator<T>(): AsyncGenerator<T, void, undefined>;

const uuid = "11111111-1111-4111-8111-111111111111";
// The `<uuid@domain>` form that older send results held; get() and cancel() still read it.
const messageId = "<11111111-1111-4111-8111-111111111111@example.com>";

const messageBody: SDK.CreateMessageRequest = {
  from: { email: "sender@example.com" },
  recipients: [{ email: "recipient@example.com" }],
  subject: "Package contract",
  attachments: [{ data: "hello", content_type: "text/plain", file_name: "hello.txt" }],
  tags: ["transactional"],
};
const conversationBody: SDK.CreateConversationMessageRequest = {
  from: { email: "sender@example.com" },
  to: [{ email: "recipient@example.com" }],
  subject: "Package conversation contract",
};
const domainBody: SDK.CreateDomainRequest = {
  domain: "example.com",
  dkim_selector: null,
  sending_type: "marketing",
};
const domainUpdate: SDK.UpdateDomainRequest = { dkim_selector: "", sending_type: "transactional" };
const domainModel: SDK.Domain = {
  object: "domain",
  id: uuid,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  domain: "example.com",
  account_id: uuid,
  dns_records: [
    {
      type: "TXT",
      host: "selector._domainkey.example.com",
      content: "public-key",
      required: true,
      propagated: false,
    },
  ],
  dns_valid: false,
  last_dns_check_at: null,
  tracking_subdomain: null,
  return_path_subdomain: null,
  subscription_subdomain: null,
  media_subdomain: null,
  dkim_rotation_interval_days: null,
  dkim_selector: null,
  rotation_ready: false,
  dsn_recipient: null,
  sending_type: "marketing",
  paused: true,
  paused_at: "2026-01-02T00:00:00Z",
  pause_reason: "bounce_rate",
};
const apiKeyBody: SDK.CreateAPIKeyRequest = {
  label: "Package key",
  scopes: ["messages:send:all"],
  ip_allow_list: ["192.0.2.1"],
};
const apiKeyUpdate: SDK.UpdateAPIKeyRequest = { scopes: ["messages:read:all"] };
const webhookBody: SDK.CreateWebhookRequest = {
  name: "Package webhook",
  url: "https://hooks.example.com/ahasend",
  scope: "scoped",
  domains: ["example.com"],
};
const webhookUpdate: SDK.UpdateWebhookRequest = { domains: [] };
const suppressionBody: SDK.CreateSuppressionRequest = {
  email: "recipient@example.com",
  expires_at: "2026-02-01T00:00:00Z",
};
const routeBody: SDK.CreateRouteRequest = {
  name: "Package route",
  url: "https://routes.example.com/ahasend",
  recipient: "inbox@example.com",
};
const routeUpdate: SDK.UpdateRouteRequest = { enabled: null, recipient: null };
const routeModel: SDK.Route = {
  object: "route",
  id: uuid,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  name: "Package route",
  url: "https://routes.example.com/ahasend",
  recipient: "inbox@example.com",
  attachments: false,
  headers: false,
  group_by_message_id: false,
  strip_replies: false,
  enabled: true,
  success_count: 0,
  error_count: 0,
  errors_since_last_success: 0,
  last_request_at: null,
};
const accountUpdate: SDK.UpdateAccountRequest = { track_opens: true };
const accountModel: SDK.Account = {
  object: "account",
  id: uuid,
  parent_account_id: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  name: "Package account",
  website: "https://example.com",
  about: "Package type fixture",
  track_opens: true,
  track_clicks: true,
  reject_bad_recipients: true,
  reject_mistyped_recipients: true,
  message_metadata_retention: 30,
  message_data_retention: 7,
  owner_id: uuid,
};
const memberBody: SDK.AddAccountMemberRequest = {
  email: "developer@example.com",
  role: "Developer",
};
const smtpBody: SDK.CreateSMTPCredentialRequest = {
  name: "Package SMTP credential",
  scope: "scoped",
  domains: ["example.com"],
};
const subAccountBody: SDK.CreateSubAccountRequest = {
  name: "Package child",
  website: "https://child.example.com",
};
const subAccountUpdate: SDK.UpdateSubAccountRequest = { monthly_credit: 1_000 };
const suspendBody: SDK.SuspendSubAccountRequest = { reason: "Package contract" };
const contactBody: SDK.CreateContactRequest = {
  email: "package+contact@example.com",
  attributes: { customer: true },
};
const contactUpdate: SDK.UpdateContactRequest = {
  unsubscribed: true,
  attributes: { obsolete: null },
};
const contactBatch: SDK.BatchUpsertContactsRequest = {
  data: [
    { email: "package+contact@example.com", first_name: "Updated" },
    { email: "package+batch@example.com", first_name: "Created" },
  ],
};

const listBody: SDK.CreateContactListRequest = {
  name: "Package list",
  description: null,
  tags: ["package"] as const,
};
const listUpdate: SDK.UpdateContactListRequest = { description: "", tags: [] };
const listFilter: SDK.ListListsParams = { name: "Package", after: "list-cursor" };
const memberFilter: SDK.ListListContactsParams = {
  subscription_status: "complained",
  include_contacts: true,
  before: "member-cursor",
};
const contactListFilter: SDK.ListContactListsParams = { subscription_status: "unsubscribed" };
const membership: SDK.UpsertListContactRequest = { subscription_status: "unsubscribed" };
const listBatch: SDK.BatchAddListContactsRequest = {
  data: [{ email: "package+member@example.com" }, { id: "22222222-2222-4222-8222-222222222222" }],
};

const direct: SDK.PaginationParams = { limit: 25, after: "direct-cursor" };
const domains: SDK.ListDomainsParams = {
  limit: 25,
  after: "domain-cursor",
  dns_valid: true,
  sending_type: "marketing",
};
const messages: SDK.ListMessagesParams = {
  limit: 25,
  after: "message-cursor",
  status: "delivered",
  sender: "sender@example.com",
  recipient: "recipient@example.com",
  subject: "subject",
  message_id_header: "<message@example.com>",
  tags: "transactional",
  from_time: "2026-01-01T00:00:00Z",
  to_time: "2026-01-02T00:00:00Z",
};
const routes: SDK.ListRoutesParams = {
  limit: 25,
  before: "route-cursor",
  domain: "example.com",
};
const suppressions: SDK.ListSuppressionsParams = {
  limit: 25,
  before: "suppression-cursor",
  domain: "example.com",
  email: "recipient@example.com",
  from_time: "2026-01-01T00:00:00Z",
  to_time: "2026-01-02T00:00:00Z",
};
const templates: SDK.ListTemplatesParams = {
  limit: 25,
  before: "template-cursor",
};
const templateBody: SDK.CreateTemplateRequest = {
  name: "Package template",
  content: { mjml: "<mjml><mj-body></mj-body></mjml>", text: null },
};
const templateUpdate: SDK.UpdateTemplateRequest = {
  subject: null,
  from: { email: "sender@example.com" },
  publish: true,
};
const campaignTemplateBody: SDK.CreateCampaignTemplateRequest = {
  name: "Package campaign template",
  content: { html: '<a href="{{ unsubscribe_url }}">Unsubscribe</a>' },
};
const campaignTemplateUpdate: SDK.UpdateCampaignTemplateRequest = { content: { text: null } };
const campaignFilter: SDK.ListCampaignsParams = { status: "draft", limit: 25 };
const campaignBody: SDK.CreateCampaignRequest = {
  name: "Package campaign",
  from: { email: "sender@example.com" },
  reply_to: "replies@example.com",
  list_ids: [uuid],
  template_id: uuid,
};
const campaignUpdate: SDK.UpdateCampaignRequest = { subject: null, list_ids: [uuid] };
const segmentAudience = [uuid] as const;
const segmentCampaignBody: SDK.CreateCampaignRequest = {
  name: "Package segment campaign",
  list_ids: [],
  segment_ids: segmentAudience,
  exclude_list_ids: [uuid],
  exclude_segment_ids: [],
};
const segmentCampaignUpdate: SDK.UpdateCampaignRequest = { exclude_segment_ids: [] };
const campaignTest: SDK.TestCampaignRequest = { to: ["Ann <ann@example.com>"] };
const campaignRecipientFilter: SDK.ListCampaignRecipientsParams = {
  bounce_classification: "Mailbox Full",
  limit: 25,
};
const contacts: SDK.ListContactsParams = {
  limit: 25,
  before: "contact-cursor",
  status: "enabled",
  subscribed: true,
};
const webhooks: SDK.ListWebhooksParams = {
  limit: 25,
  before: "webhook-cursor",
  enabled: true,
  on_reception: true,
  on_delivered: true,
  on_transient_error: true,
  on_failed: true,
  on_bounced: true,
  on_suppressed: true,
  on_opened: true,
  on_clicked: true,
  on_unsubscribed: true,
  on_complained: true,
  on_suppression_created: true,
  on_suppression_deleted: true,
  on_dns_error: true,
  on_sending_type_changed: true,
  on_contact_created: true,
  on_contact_updated: true,
  on_contact_deleted: true,
  on_contact_added_to_list: true,
  on_contact_removed_from_list: true,
  on_contact_subscribed: true,
  on_contact_unsubscribed: true,
  on_contact_complained: true,
};
const statistics: SDK.StatisticsParams = {
  sender_domain: "example.com",
  group_by: "day",
};
const emailStatistics: SDK.EmailStatisticsParams = {
  sender_domain: "example.com",
  group_by: "month",
  breakdown: "domain",
  limit: 10,
};
const readonlyHeaders: Readonly<Record<string, string>> = {
  "x-correlation-id": "package-type-fixture",
};
const requestOptions: SDK.RequestOptions = {
  headers: readonlyHeaders,
  timeoutMs: 2_000,
  retry: {
    enabled: true,
    maxRetries: 1,
    baseDelayMs: 100,
    maxDelayMs: 1_000,
    strategy: "exponential",
    jitter: true,
  },
};
const noRetryOptions: SDK.RequestOptions = { retry: false };
type Expect<Condition extends true> = Condition;
type Equal<Left, Right> = [Left, Right] extends [Right, Left] ? true : false;
type ErrorEventPhase = Expect<Equal<SDK.ErrorEvent["phase"], "pacing" | "attempt" | "backoff">>;
type AsyncTelemetryHookReturns = [
  Expect<
    Promise<void> extends ReturnType<NonNullable<SDK.TelemetryHooks["onRequest"]>> ? true : false
  >,
  Expect<
    Promise<void> extends ReturnType<NonNullable<SDK.TelemetryHooks["onResponse"]>> ? true : false
  >,
  Expect<
    Promise<void> extends ReturnType<NonNullable<SDK.TelemetryHooks["onRetry"]>> ? true : false
  >,
  Expect<
    Promise<void> extends ReturnType<NonNullable<SDK.TelemetryHooks["onError"]>> ? true : false
  >,
];
const asyncTelemetryHookReturns: AsyncTelemetryHookReturns = [true, true, true, true];
const errorEventPhase: ErrorEventPhase = true;
const telemetryHooks: SDK.TelemetryHooks = {
  onRequest: async (event) => {
    const requestEvent: SDK.RequestEvent = event;
    await Promise.resolve(requestEvent);
  },
  onResponse: async (event) => {
    const responseEvent: SDK.ResponseEvent = event;
    await Promise.resolve(responseEvent);
  },
  onRetry: async (event) => {
    const retryEvent: SDK.RetryEvent = event;
    await Promise.resolve(retryEvent);
  },
  onError: async (event) => {
    const errorEvent: SDK.ErrorEvent = event;
    await Promise.resolve(errorEvent);
  },
};
const phaseSixClientOptions: SDK.ClientOptions = {
  apiKey: "package-type-fixture",
  hooks: telemetryHooks,
};
if (requestOptions.headers) {
  // @ts-expect-error Per-call headers remain readonly through the packed declarations.
  requestOptions.headers["x-correlation-id"] = "changed";
}

void [
  accountModel,
  domainModel,
  routeModel,
  phaseSixClientOptions,
  asyncTelemetryHookReturns,
  errorEventPhase,
];

const pingResponse: Promise<SDK.AhaSendResponse<SDK.PingResponse>> = client.ping().withResponse();
const messageListResponse: Promise<SDK.AhaSendResponse<SDK.PaginatedResponse<SDK.MessageSummary>>> =
  client.messages.list(messages).withResponse();
const messageResponse: Promise<SDK.AhaSendResponse<SDK.Message>> = client.messages
  .get(messageId)
  .withResponse();
const createdDomainResponse: Promise<SDK.AhaSendResponse<SDK.Domain>> = client.domains
  .create(domainBody)
  .withResponse();
const deletedDomainResponse: Promise<SDK.AhaSendResponse<SDK.SuccessResponse>> = client.domains
  .delete("example.com")
  .withResponse();

void [
  pingResponse,
  messageListResponse,
  messageResponse,
  createdDomainResponse,
  deletedDomainResponse,
];

// Every resource operation must retain the response-envelope escape hatch in the packed package.
void client.messages.send(messageBody).withResponse();
void client.messages.sendConversation(conversationBody).withResponse();
void client.messages.cancel(messageId).withResponse();
void client.messages.get(messageId, requestOptions).withResponse();
void client.messages.list(messages, noRetryOptions).withResponse();

void client.domains.list(domains).withResponse();
void client.domains.get("example.com").withResponse();
void client.domains.update("example.com", domainUpdate).withResponse();
void client.domains.checkDns("example.com").withResponse();

void client.apiKeys.list(direct).withResponse();
void client.apiKeys.create(apiKeyBody).withResponse();
void client.apiKeys.get(uuid).withResponse();
void client.apiKeys.update(uuid, apiKeyUpdate).withResponse();
void client.apiKeys.delete(uuid).withResponse();

void client.webhooks.list(webhooks).withResponse();
void client.webhooks.create(webhookBody).withResponse();
void client.webhooks.get(uuid).withResponse();
void client.webhooks.update(uuid, webhookUpdate).withResponse();
void client.webhooks.delete(uuid).withResponse();

void client.statistics.deliverability(statistics).withResponse();
void client.statistics.bounces(statistics).withResponse();
void client.statistics.deliveryTimes(statistics).withResponse();
void client.statistics.emails(emailStatistics).withResponse();
void client.statistics.emailsPages(emailStatistics).next();

void client.templates.list(templates).withResponse();
void client.templates.create(templateBody, { idempotencyKey: "package-template" }).withResponse();
void client.templates.get(uuid).withResponse();
void client.templates.getPublished(uuid).withResponse();
void client.templates
  .update(uuid, templateUpdate, { idempotencyKey: "package-template-update" })
  .withResponse();
void client.templates.delete(uuid).withResponse();
void client.templates.discardDraft(uuid).withResponse();
void client.templates.publish(uuid, { idempotencyKey: "package-template-publish" }).withResponse();
void client.templates.listVersions(uuid).withResponse();
void client.templates.getVersion(uuid, uuid).withResponse();
void client.templates.restoreVersion(uuid, uuid).withResponse();
void client.templates.restoreVersion(uuid, uuid, { publish: true }).withResponse();

void client.campaignTemplates.list({ limit: 25 }).withResponse();
void client.campaignTemplates
  .create(campaignTemplateBody, { idempotencyKey: "package-campaign-template" })
  .withResponse();
void client.campaignTemplates.get(uuid).withResponse();
void client.campaignTemplates.update(uuid, campaignTemplateUpdate).withResponse();
void client.campaignTemplates.delete(uuid).withResponse();

void client.campaigns.list(campaignFilter).withResponse();
void client.campaigns.create(campaignBody, { idempotencyKey: "package-campaign" }).withResponse();
void client.campaigns.get(uuid).withResponse();
void client.campaigns.update(uuid, campaignUpdate).withResponse();
void client.campaigns.delete(uuid).withResponse();
void client.campaigns.duplicate(uuid).withResponse();
void client.campaigns.duplicate(uuid, { name: "Package copy" }).withResponse();
void client.campaigns.send(uuid).withResponse();
void client.campaigns.send(uuid, { send_at: "2030-01-01T09:00:00Z" }).withResponse();
void client.campaigns.unschedule(uuid).withResponse();
void client.campaigns.test(uuid, campaignTest).withResponse();
void client.campaigns.getStats(uuid).withResponse();
void client.campaigns.recipients.list(uuid, campaignRecipientFilter).withResponse();
void client.campaigns.create(segmentCampaignBody).withResponse();
void client.campaigns.update(uuid, segmentCampaignUpdate).withResponse();
declare const packageRecipient: SDK.CampaignRecipient;
const packageRecipientSource: string | null =
  packageRecipient.list_name ?? packageRecipient.segment_name;

const segmentDefinition: SDK.SegmentDefinition = {
  schema_version: 1,
  match: "all",
  conditions: [
    { field: "attributes.country", op: "equal", value: "DE" },
    {
      match: "any",
      conditions: [
        { field: "campaign", op: "opened", value: uuid },
        {
          field: "campaign_count",
          op: "opened_at_least",
          value: { count: 3, since: "90 days ago" },
        },
      ],
    },
  ],
};
void client.segments.list({ limit: 25 }).withResponse();
void client.segments.iterate().next();
void client.segments
  .create(
    { name: "Package segment", definition: segmentDefinition, timezone: "Europe/Berlin" },
    { idempotencyKey: "package-segment" },
  )
  .withResponse();
void client.segments.preview({ definition: segmentDefinition }).withResponse();
void client.segments.get(uuid).withResponse();
void client.segments.update(uuid, { name: "Renamed", definition: null }).withResponse();
void client.segments.delete(uuid).withResponse();
void client.segments.contacts.list(uuid, { limit: 25 }).withResponse();
void client.segments.contacts.iterate(uuid).next();
void client.contacts.segments.list("package+member@example.com").withResponse();
void client.contacts.segments.iterate("package+member@example.com").next();
const nestedGroup: SDK.SegmentGroup = {
  match: "all",
  // @ts-expect-error Groups hold conditions only, so groups do not nest.
  conditions: [{ match: "any", conditions: [] }],
};
// @ts-expect-error A segment preview takes no idempotency key.
void client.segments.preview({ definition: segmentDefinition }, { idempotencyKey: "not-accepted" });
// @ts-expect-error A segment update takes no idempotency key.
void client.segments.update(uuid, {}, { idempotencyKey: "not-accepted" });

void client.contactFields.list().withResponse();
void client.contactFields
  .create({ key: "plan_tier", label: null, type: "string" }, { idempotencyKey: "package-field" })
  .withResponse();
void client.contactFields.get("plan_tier").withResponse();
void client.contactFields.update("plan_tier", { label: "Plan" }).withResponse();
void client.contactFields.delete("plan_tier").withResponse();

void client.events
  .list({ email: "package+event@example.com", event: "order.created", limit: 20 })
  .withResponse();
void client.events.iterate({ external_id: "crm-1042" }).next();
void client.events
  .send({ event: "order.created", email: "package@example.com", data: { total: 49.9 } })
  .withResponse();
void client.events
  .sendBatch({ data: [{ event: "order.created", contact_id: uuid }] }, { idempotencyKey: "b" })
  .withResponse();
void client.events.names.list().withResponse();
void client.events.names.get("order.created").withResponse();
void client.events.names.save("order.created", { fields: { total: "number" } }).withResponse();
void client.events.names.delete("order.created").withResponse();
// @ts-expect-error A list of events names a contact or an event, so it takes its params.
void client.events.list();

const automationDefinition: SDK.AutomationDefinition = {
  schema_version: 1,
  triggers: [
    {
      type: "event",
      event: "order.created",
      filter: {
        match: "all",
        conditions: [
          { field: "event.data.total", op: "greater", value: 50 },
          {
            match: "any",
            conditions: [{ field: "campaign_count", value: { count: 2, since: "30 days ago" } }],
          },
        ],
      },
    },
    { type: "list", list_id: uuid, on: "subscribed" },
    { type: "segment", segment_id: uuid, on: "entered" },
    { type: "contact", on: "created" },
  ],
  entry: { mode: "after", duration: "7d", key: "trigger.data.order_id" },
  exit_on: [
    { type: "event", event: "order.cancelled" },
    { type: "segment", segment_id: uuid, on: "exited" },
  ],
  start: "email",
  steps: [
    {
      id: "email",
      name: "Confirmation",
      description: "Thanks the contact.",
      type: "send_email",
      config: { template_id: uuid, domain_id: uuid, from: "orders", subject: "Thanks" },
      next: { default: "wait", not_sent: "done" },
    },
    { id: "wait", type: "delay", config: { duration: "3d" }, next: { default: "check" } },
    {
      id: "check",
      type: "condition",
      config: { match: "any", conditions: [{ field: "segment", op: "in", value: uuid }] },
      next: { true: "await", false: "done" },
    },
    {
      id: "await",
      type: "wait_for_event",
      config: {
        event: "order.delivered",
        timeout: "7d",
        filter: {
          match: "all",
          conditions: [
            { field: "event.data.order_id", op: "equal", value: { path: "trigger.data.order_id" } },
          ],
        },
      },
      next: { received: "tag", timeout: "list" },
    },
    {
      id: "tag",
      type: "update_contact",
      config: { fields: { first_name: "Ada", "attributes.last_order": { path: "trigger.event" } } },
      next: { default: "list" },
    },
    { id: "list", type: "add_to_list", config: { list_id: uuid }, next: { default: "unlist" } },
    { id: "unlist", type: "remove_from_list", config: { list_id: uuid }, next: {} },
    { id: "done", type: "exit", config: { reason: "Done" } },
  ],
};
const constantDefinition = {
  schema_version: 1,
  triggers: [{ type: "event", event: "order.created" }],
  entry: { mode: "every_time" },
  start: "wait",
  steps: [{ id: "wait", type: "delay", config: { duration: "1d" } }],
} as const;
void client.automations.list({ limit: 20 }).withResponse();
void client.automations.iterate().next();
void client.automations
  .create(
    { name: "Package automation", type: "transactional", definition: automationDefinition },
    { idempotencyKey: "package-automation" },
  )
  .withResponse();
void client.automations
  .create({ name: "Constant automation", type: "marketing", definition: constantDefinition })
  .withResponse();
void client.automations
  .preview({ type: "transactional", definition: constantDefinition, to_time: null })
  .withResponse();
void client.automations
  .simulate({ type: "transactional", definition: constantDefinition, external_id: "crm-1042" })
  .withResponse();
void client.automations.get(uuid).withResponse();
void client.automations
  .update(uuid, { name: "Renamed", definition: automationDefinition }, { ifRevision: 3 })
  .withResponse();
void client.automations.delete(uuid).withResponse();
void client.automations.publish(uuid, { ifRevision: 4, timeoutMs: 5_000 }).withResponse();
void client.automations.publish(uuid).withResponse();
void client.automations.pause(uuid).withResponse();
void client.automations.resume(uuid).withResponse();
void client.automations.stop(uuid).withResponse();
void client.automations.cancelRuns(uuid).withResponse();
void client.automations.getStats(uuid, { from_time: "2026-01-01T00:00:00Z" }).withResponse();
void client.automations
  .test(uuid, { version: "draft", email: "package@example.com", sandbox: true })
  .withResponse();
void client.automations.versions.list(uuid, { limit: 20 }).withResponse();
void client.automations.versions.iterate(uuid).next();
void client.automations.runs.list(uuid, { status: "active" }).withResponse();
void client.automations.runs.iterate(uuid, { status: "completed", limit: 10 }).next();
void client.automations.runs.get(uuid, uuid).withResponse();
void client.automations.runs.cancel(uuid, uuid).withResponse();
void client.automations.runs.skipWait(uuid, uuid, { step_id: "wait" }).withResponse();
void client.automations.runs
  .sendEvent(uuid, uuid, { step_id: "await", data: { order_id: "A-1" } })
  .withResponse();
void client.contacts.automationRuns.list("package+runs@example.com", { limit: 5 }).withResponse();
void client.contacts.automationRuns.iterate("package+runs@example.com").next();
// @ts-expect-error ifRevision is a revision number, not an entity tag.
void client.automations.update(uuid, {}, { ifRevision: '"3"' });
// @ts-expect-error A publish takes no idempotency key.
void client.automations.publish(uuid, { idempotencyKey: "not-accepted" });

declare const packageAutomation: SDK.Automation;
const draftDefinition: SDK.AutomationDefinition | undefined = packageAutomation.draft?.definition;
void client.automations.update(uuid, { definition: draftDefinition ?? null });
declare const packageContact: SDK.Contact;
const packageExternalId: string | null = packageContact.external_id;
declare const packageWebhookContact: WebhookContact;
const packageWebhookExternalId: string | null = packageWebhookContact.external_id;
void [packageExternalId, packageWebhookExternalId];
const sentMessage: SDK.SendMessageResult = {
  object: "message",
  id: uuid,
  message_id_header: `<${uuid}@example.com>`,
  recipient: { email: "recipient@example.com", name: "" },
  status: "queued",
  error: null,
};
// Older send results, and Idempotency-Key replays of them, lack message_id_header.
const olderSentMessage: SDK.SendMessageResult = {
  object: "message",
  id: messageId,
  recipient: { email: "recipient@example.com", name: "" },
  status: "queued",
  error: null,
};
const sentMessageIdHeader: string | null | undefined = sentMessage.message_id_header;
void client.messages.get(sentMessage.id ?? uuid);
void client.messages.cancel(sentMessage.id ?? uuid);
void [olderSentMessage, sentMessageIdHeader];
declare const packageAttempt: SDK.DeliveryAttempt;
const packageReportMessageId: string | undefined = packageAttempt.report_message_id;
void [packageRecipientSource, nestedGroup, packageReportMessageId];

void client.contacts.list(contacts).withResponse();
void client.contacts.create(contactBody).withResponse();
void client.contacts.batchUpsert(contactBatch).withResponse();
void client.contacts.get("package+contact@example.com").withResponse();
void client.contacts.update("package+contact@example.com", contactUpdate).withResponse();
void client.contacts.delete("package+contact@example.com").withResponse();

void client.lists.list(listFilter).withResponse();
void client.lists.create(listBody, { idempotencyKey: "package-list" }).withResponse();
void client.lists.get(uuid).withResponse();
void client.lists.update(uuid, listUpdate).withResponse();
void client.lists.delete(uuid).withResponse();
void client.contacts.lists.list("package+member@example.com", contactListFilter).withResponse();
void client.contacts.lists.iterate("package+member@example.com").next();
void client.lists.contacts.list(uuid, memberFilter).withResponse();
void client.lists.contacts.iterate(uuid).next();
void client.lists.contacts.upsert(uuid, "package+member@example.com").withResponse();
void client.lists.contacts.upsert(uuid, "package+member@example.com", membership).withResponse();
void client.lists.contacts.delete(uuid, "package+member@example.com").withResponse();
void client.lists.contacts.batchAdd(uuid, listBatch, { idempotencyKey: "package-batch" });
// @ts-expect-error A complained status is the mailbox provider's verdict and is never writable.
void client.lists.contacts.upsert(uuid, "x@example.com", { subscription_status: "complained" });
// @ts-expect-error Only list creation and batch add accept an idempotency key.
void client.lists.update(uuid, listUpdate, { idempotencyKey: "not-accepted" });
void client.lists.create({ name: "Double", opt_in: "double", form_id: uuid }).withResponse();
void client.lists.update(uuid, { opt_in: "single", form_id: null }).withResponse();
const consentedMember: SDK.UpsertListContactRequest = {
  subscription_status: "confirmed",
  consent: { given_at: "2026-12-01T09:30:00Z", text: "Yes, send me news.", ip: "203.0.113.7" },
};
void client.lists.contacts
  .upsert(uuid, "package+consent@example.com", consentedMember)
  .then((added: SDK.ListContactAddResult) => {
    const sent: boolean = added.confirmation_email;
    const recordId: string | null = added.consent_record_id;
    void [sent, recordId];
  });

void client.forms.list({ limit: 10 }).withResponse();
void client.forms.iterate().next();
void client.forms
  .create(
    {
      name: "Package form",
      list_ids: [uuid],
      from: { email: "news@example.com", name: null },
      content: { fields: [{ source: "first_name", required: true }] },
      design: { button: "#0b5fff", logo: null },
      translations: { de: { content: { fields: { first_name: { label: "Vorname" } } } } },
      unsubscribe_page: { enabled: true, texts: { note: "" } },
    },
    { idempotencyKey: "package-form" },
  )
  .withResponse();
void client.forms.get(uuid).withResponse();
void client.forms.update(uuid, { language: "de", opt_in: "single" }).withResponse();
void client.forms
  .update(uuid, {
    translations: { fr: null, nl: { unsubscribe_page: { texts: { heading: null, note: "" } } } },
    unsubscribe_page: { texts: { heading: null } },
  })
  .withResponse();
void client.forms.delete(uuid).withResponse();
void client.forms.publish(uuid, { idempotencyKey: "package-publish" }).withResponse();
void client.forms.turnOn(uuid).withResponse();
void client.forms.turnOff(uuid).withResponse();
void client.forms.signups.list(uuid, { status: "waiting", limit: 5 }).withResponse();
void client.forms.signups.iterate(uuid, { from_time: "2026-12-01T00:00:00Z" }).next();
void client.consentRecords.list({ email: "package@example.com", limit: 5 }).withResponse();
void client.consentRecords.list({ contact_id: uuid, list_id: uuid, form_id: uuid }).withResponse();
void client.consentRecords.iterate().next();
void client.consentRecords.get(uuid).withResponse();
declare const packageForm: SDK.Form;
const packagePublishStatus: SDK.FormPublishStatus | undefined = packageForm.publish?.status;
const packageGerman: SDK.FormTranslation | undefined = packageForm.translations.de;
declare const packageSignup: SDK.FormSignup;
const packageSignupEmail: SDK.FormSignupEmailStatus | undefined =
  packageSignup.last_confirmation_email?.status;
declare const packageConsentRecord: SDK.ConsentRecord;
const packageRecordEnd: SDK.ConsentEndReason | null | undefined =
  packageConsentRecord.lists[0]?.end_reason;
void [packagePublishStatus, packageGerman, packageSignupEmail, packageRecordEnd];
// @ts-expect-error A form delete takes no idempotency key.
void client.forms.delete(uuid, { idempotencyKey: "not-accepted" });
void client.forms.create({
  name: "Bad",
  list_ids: [uuid],
  from: {},
  // @ts-expect-error A create has no language to remove.
  translations: { de: null },
});
// @ts-expect-error An unset ID is not a filter.
void client.consentRecords.list({ contact_id: packageSignup.contact_id });
// @ts-expect-error A list's opt_in is single or double.
void client.lists.create({ name: "Bad", opt_in: "confirmed" });

void client.suppressions.list(suppressions).withResponse();
void client.suppressions.create(suppressionBody).withResponse();
void client.suppressions.delete({ email: "recipient@example.com" }).withResponse();
void client.suppressions.wipe({ domain: "example.com" }).withResponse();

void client.routes.list(routes).withResponse();
void client.routes.create(routeBody).withResponse();
void client.routes.get(uuid).withResponse();
void client.routes.update(uuid, routeUpdate).withResponse();
void client.routes.delete(uuid).withResponse();

void client.accounts.get().withResponse();
void client.accounts.update(accountUpdate).withResponse();
void client.accounts.listMembers().withResponse();
void client.accounts.addMember(memberBody).withResponse();
void client.accounts.removeMember(uuid).withResponse();

void client.smtpCredentials.list(direct).withResponse();
void client.smtpCredentials.create(smtpBody).withResponse();
void client.smtpCredentials.get(uuid).withResponse();
void client.smtpCredentials.delete(uuid).withResponse();

void client.subAccounts.list(direct).withResponse();
void client.subAccounts.create(subAccountBody).withResponse();
void client.subAccounts.usage().withResponse();
void client.subAccounts.get(uuid).withResponse();
void client.subAccounts.update(uuid, subAccountUpdate).withResponse();
void client.subAccounts.delete(uuid).withResponse();
void client.subAccounts.suspend(uuid, suspendBody).withResponse();
void client.subAccounts.unsuspend(uuid).withResponse();
void client.subAccounts.unpauseDomain(uuid, "example.com").withResponse();

void client.subAccounts.apiKeys.list(uuid, direct).withResponse();
void client.subAccounts.apiKeys.create(uuid, apiKeyBody).withResponse();
void client.subAccounts.apiKeys.get(uuid, uuid).withResponse();
void client.subAccounts.apiKeys.update(uuid, uuid, apiKeyUpdate).withResponse();
void client.subAccounts.apiKeys.delete(uuid, uuid).withResponse();

const messagesMock: SDK.MessagesClient = {
  send: () => result<SDK.SendMessageResponse>(),
  sendTemplate: () => result<SDK.SendMessageResponse>(),
  sendConversation: () => result<SDK.SendMessageResponse>(),
  list: () => result<SDK.PaginatedResponse<SDK.MessageSummary>>(),
  iterate: () => iterator<SDK.MessageSummary>(),
  get: () => result<SDK.Message>(),
  cancel: () => result<SDK.SuccessResponse>(),
};

const domainsMock: SDK.DomainsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Domain>>(),
  iterate: () => iterator<SDK.Domain>(),
  create: () => result<SDK.Domain>(),
  get: () => result<SDK.Domain>(),
  update: () => result<SDK.Domain>(),
  delete: () => result<SDK.SuccessResponse>(),
  checkDns: () => result<SDK.Domain>(),
};

const apiKeysMock: SDK.APIKeysClient = {
  list: () => result<SDK.PaginatedResponse<SDK.APIKey>>(),
  iterate: () => iterator<SDK.APIKey>(),
  create: () => result<SDK.CreatedAPIKey>(),
  get: () => result<SDK.APIKey>(),
  update: () => result<SDK.APIKey>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const webhooksMock: SDK.WebhooksClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Webhook>>(),
  iterate: () => iterator<SDK.Webhook>(),
  create: () => result<SDK.CreatedWebhook>(),
  get: () => result<SDK.Webhook>(),
  update: () => result<SDK.Webhook>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const statisticsMock: SDK.StatisticsClient = {
  deliverability: () => result<SDK.DeliverabilityStatisticsResponse>(),
  bounces: () => result<SDK.BounceStatisticsResponse>(),
  deliveryTimes: () => result<SDK.DeliveryTimeStatisticsResponse>(),
  emails: () => result<SDK.EmailStatisticsResponse>(),
  emailsPages: () => iterator<SDK.EmailStatisticsResponse>(),
};

const templatesMock: SDK.TemplatesClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Template>>(),
  iterate: () => iterator<SDK.Template>(),
  create: () => result<SDK.Template>(),
  get: () => result<SDK.Template>(),
  getPublished: () => result<SDK.Template>(),
  update: () => result<SDK.Template>(),
  delete: () => result<SDK.SuccessResponse>(),
  discardDraft: () => result<SDK.Template>(),
  publish: () => result<SDK.Template>(),
  listVersions: () => result<SDK.ListTemplateVersionsResponse>(),
  getVersion: () => result<SDK.TemplateVersionDetail>(),
  restoreVersion: () => result<SDK.Template>(),
};

const campaignTemplatesMock: SDK.CampaignTemplatesClient = {
  list: () => result<SDK.PaginatedResponse<SDK.CampaignTemplate>>(),
  iterate: () => iterator<SDK.CampaignTemplate>(),
  create: () => result<SDK.CampaignTemplate>(),
  get: () => result<SDK.CampaignTemplate>(),
  update: () => result<SDK.CampaignTemplate>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const campaignRecipientsMock: SDK.CampaignRecipientsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.CampaignRecipient>>(),
  iterate: () => iterator<SDK.CampaignRecipient>(),
};

const campaignsMock: SDK.CampaignsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.CampaignListItem>>(),
  iterate: () => iterator<SDK.CampaignListItem>(),
  create: () => result<SDK.Campaign>(),
  get: () => result<SDK.Campaign>(),
  update: () => result<SDK.Campaign>(),
  delete: () => result<SDK.SuccessResponse>(),
  duplicate: () => result<SDK.Campaign>(),
  send: () => result<SDK.CampaignSend>(),
  unschedule: () => result<SDK.Campaign>(),
  test: () => result<SDK.CampaignTest>(),
  getStats: () => result<SDK.CampaignStats>(),
  recipients: campaignRecipientsMock,
};

const contactsMock: SDK.ContactsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Contact>>(),
  iterate: () => iterator<SDK.Contact>(),
  get: () => result<SDK.Contact>(),
  create: () => result<SDK.Contact>(),
  update: () => result<SDK.Contact>(),
  delete: () => result<SDK.SuccessResponse>(),
  batchUpsert: () => result<SDK.BatchUpsertContactsResponse>(),
  lists: {
    list: () => result<SDK.PaginatedResponse<SDK.ListContact>>(),
    iterate: () => iterator<SDK.ListContact>(),
  },
  segments: {
    list: () => result<SDK.PaginatedResponse<SDK.Segment>>(),
    iterate: () => iterator<SDK.Segment>(),
  },
  automationRuns: {
    list: () => result<SDK.PaginatedResponse<SDK.AutomationRun>>(),
    iterate: () => iterator<SDK.AutomationRun>(),
  },
};

const listContactsMock: SDK.ListContactsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.ListContact>>(),
  iterate: () => iterator<SDK.ListContact>(),
  upsert: () => result<SDK.ListContactAddResult>(),
  delete: () => result<SDK.SuccessResponse>(),
  batchAdd: () => result<SDK.BatchAddListContactsResponse>(),
};

const listsMock: SDK.ListsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.ContactList>>(),
  iterate: () => iterator<SDK.ContactList>(),
  get: () => result<SDK.ContactList>(),
  create: () => result<SDK.ContactList>(),
  update: () => result<SDK.ContactList>(),
  delete: () => result<SDK.SuccessResponse>(),
  contacts: listContactsMock,
};

const segmentsMock: SDK.SegmentsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Segment>>(),
  iterate: () => iterator<SDK.Segment>(),
  create: () => result<SDK.Segment>(),
  preview: () => result<SDK.SegmentPreview>(),
  get: () => result<SDK.SegmentDetail>(),
  update: () => result<SDK.Segment>(),
  delete: () => result<SDK.SuccessResponse>(),
  contacts: {
    list: () => result<SDK.PaginatedResponse<SDK.SegmentContact>>(),
    iterate: () => iterator<SDK.SegmentContact>(),
  },
};

const suppressionsMock: SDK.SuppressionsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Suppression>>(),
  iterate: () => iterator<SDK.Suppression>(),
  create: () => result<SDK.CreateSuppressionResponse>(),
  delete: () => result<SDK.SuccessResponse>(),
  wipe: () => result<SDK.SuccessResponse>(),
};

const routesMock: SDK.RoutesClient = {
  list: () => result<SDK.PaginatedResponse<SDK.Route>>(),
  iterate: () => iterator<SDK.Route>(),
  create: () => result<SDK.CreatedRoute>(),
  get: () => result<SDK.Route>(),
  update: () => result<SDK.Route>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const accountsMock: SDK.AccountsClient = {
  get: () => result<SDK.Account>(),
  update: () => result<SDK.Account>(),
  listMembers: () => result<SDK.ListAccountMembersResponse>(),
  addMember: () => result<SDK.UserAccount>(),
  removeMember: () => result<SDK.SuccessResponse>(),
};

const smtpCredentialsMock: SDK.SMTPCredentialsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.SMTPCredential>>(),
  iterate: () => iterator<SDK.SMTPCredential>(),
  create: () => result<SDK.CreatedSMTPCredential>(),
  get: () => result<SDK.SMTPCredential>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const subAccountAPIKeysMock: SDK.SubAccountAPIKeysClient = {
  list: () => result<SDK.PaginatedResponse<SDK.APIKey>>(),
  iterate: () => iterator<SDK.APIKey>(),
  create: () => result<SDK.CreatedAPIKey>(),
  get: () => result<SDK.APIKey>(),
  update: () => result<SDK.APIKey>(),
  delete: () => result<SDK.SuccessResponse>(),
};

const subAccountsMock: SDK.SubAccountsClient = {
  list: () => result<SDK.PaginatedResponse<SDK.SubAccount>>(),
  iterate: () => iterator<SDK.SubAccount>(),
  create: () => result<SDK.SubAccount>(),
  usage: () => result<SDK.SubAccountUsageResponse>(),
  get: () => result<SDK.SubAccount>(),
  update: () => result<SDK.SubAccount>(),
  delete: () => result<SDK.SuccessResponse>(),
  suspend: () => result<SDK.SubAccount>(),
  unsuspend: () => result<SDK.SubAccount>(),
  unpauseDomain: () => result<SDK.Domain>(),
  apiKeys: subAccountAPIKeysMock,
};

type ClientResourceSurface = Pick<
  SDK.AhaSendClient,
  | "messages"
  | "templates"
  | "campaignTemplates"
  | "campaigns"
  | "domains"
  | "apiKeys"
  | "webhooks"
  | "statistics"
  | "contacts"
  | "lists"
  | "segments"
  | "suppressions"
  | "routes"
  | "accounts"
  | "smtpCredentials"
  | "subAccounts"
>;

const clientMock: ClientResourceSurface = {
  messages: messagesMock,
  templates: templatesMock,
  campaignTemplates: campaignTemplatesMock,
  campaigns: campaignsMock,
  domains: domainsMock,
  apiKeys: apiKeysMock,
  webhooks: webhooksMock,
  statistics: statisticsMock,
  contacts: contactsMock,
  lists: listsMock,
  segments: segmentsMock,
  suppressions: suppressionsMock,
  routes: routesMock,
  accounts: accountsMock,
  smtpCredentials: smtpCredentialsMock,
  subAccounts: subAccountsMock,
};

void clientMock;

const expressHandler: ExpressHandler = (event, request, response) => {
  void [event, request, response];
};
const fastifyHandler: FastifyHandler = (event, request, reply) => {
  void [event, request, reply];
};
const nextHandler: NextHandler = (event, request) => {
  void [event, request];
  return new Response(null, { status: 204 });
};

void [expressHandler, fastifyHandler, nextHandler, new WebhookVerifier("whsec_dGVzdA==")];

// The delivery-attempt surface, exercised through the packed declarations the
// same way a consumer would reach it.
declare const packedAttempt: WebhookDeliveryAttempt;
const packedSmtpCode: number = packedAttempt.smtp_code;
const packedClassification: string | undefined = packedAttempt.classification;
const packedKnown: KnownDeliveryAttemptClassification = "Uncategorized";
const packedNarrowed: boolean = isKnownDeliveryAttemptClassification(packedKnown);
void [packedSmtpCode, packedClassification, packedNarrowed];

declare const webhookVerifier: WebhookVerifier;
const verificationResult: Promise<void> = webhookVerifier.verify({}, "{}");
const parseResult: Promise<AnyWebhookEvent> = webhookVerifier.parse({}, "{}");
void [verificationResult, parseResult];

// The declarations no longer name `Buffer` or `NodeJS.ProcessEnv` (see the
// types-no-node fixture, which compiles them with no @types/node installed).
// Widening them is only correct if what a Node consumer actually holds still
// flows through: a real Buffer for raw bodies, and the real process.env.
const bufferRawBody: WebhookRawBody = Buffer.from("{}", "utf-8");
const bufferRequest: NodeStyleRequest = { headers: {}, rawBody: Buffer.from("{}", "utf-8") };
const bufferResponse: NodeStyleResponse = { end: (payload?: string | Buffer) => payload };
const envOptions: SDK.ClientOptions = optionsFromEnv(process.env);
void [bufferRawBody, bufferRequest, bufferResponse, envOptions];

// `rawBody` is the one widening a handler also RECEIVES, so inside a handler it
// arrives as `Uint8Array` and no longer passes straight into a `Buffer`
// parameter. Both documented recoveries are pinned here.
declare function acceptsBuffer(value: Buffer): void;
const rawBodyRecovery: ExpressHandler = (_event, req) => {
  if (req.rawBody === undefined || typeof req.rawBody === "string") return;
  if (Buffer.isBuffer(req.rawBody)) acceptsBuffer(req.rawBody);
  acceptsBuffer(Buffer.from(req.rawBody.buffer, req.rawBody.byteOffset, req.rawBody.byteLength));
};
void rawBodyRecovery;

// Under `exactOptionalPropertyTypes` (on in this fixture's tsconfig) an
// optional member accepts a conditionally-present value only if its type says
// `| undefined`. Telemetry hooks and the adapter error observer are the
// ordinary places consumers wire optional observability, so both must accept
// the `Fn | undefined` shape.
declare const maybeRequestHook: ((event: SDK.RequestEvent) => void) | undefined;
declare const maybeResponseHook: ((event: SDK.ResponseEvent) => void) | undefined;
declare const maybeRetryHook: ((event: SDK.RetryEvent) => Promise<void>) | undefined;
declare const maybeErrorHook: ((event: SDK.ErrorEvent) => void) | undefined;
const conditionalHooks: SDK.TelemetryHooks = {
  onRequest: maybeRequestHook,
  onResponse: maybeResponseHook,
  onRetry: maybeRetryHook,
  onError: maybeErrorHook,
};
declare const maybeObserver: ((error: unknown) => void) | undefined;
const conditionalAdapterOptions: WebhookAdapterOptions = {
  maxBodyBytes: undefined,
  onError: maybeObserver,
};
// The request/response shapes a middleware adapter forwards are built from
// framework objects whose members may each be conditionally present.
declare const maybeListen:
  | ((event: string, listener: (...args: unknown[]) => void) => unknown)
  | undefined;
const conditionalRequest: NodeStyleRequest = {
  headers: {},
  rawBody: undefined,
  readableEnded: undefined,
  on: maybeListen,
  off: maybeListen,
};
const conditionalResponse: NodeStyleResponse = {
  statusCode: undefined,
  writableEnded: undefined,
  end: () => undefined,
};
void [conditionalHooks, conditionalAdapterOptions, conditionalRequest, conditionalResponse];

const apiErrorParams = { status: 400, message: "failed", body: null };
void new AhaSendError("failed");
void new AhaSendConfigurationError("failed");
void new AhaSendConnectionError("failed");
void new AhaSendAbortError();
void new AhaSendTimeoutError();
void new AhaSendResponseParseError({ status: 200, body: "invalid" });
void new AhaSendAPIError(apiErrorParams);
void new AhaSendAuthenticationError(apiErrorParams);
void new AhaSendPermissionError(apiErrorParams);
void new AhaSendNotFoundError(apiErrorParams);
void new AhaSendBadRequestError(apiErrorParams);
void new AhaSendConflictError(apiErrorParams);
const idempotencyConflict = new AhaSendIdempotencyConflictError({
  ...apiErrorParams,
  retryAfterSeconds: 1,
  idempotencyKey: "package-recovery-key",
});
const recoveryKey: string | undefined = idempotencyConflict.idempotencyKey;
void recoveryKey;
void new AhaSendUnprocessableEntityError(apiErrorParams);
void new AhaSendIdempotencyMismatchError(apiErrorParams);
void new AhaSendRateLimitError({ ...apiErrorParams, retryAfterSeconds: 1 });
void new AhaSendServerError(apiErrorParams);
void new AhaSendWebhookVerificationError("signature_mismatch");

function narrowAhaSendErrors(value: unknown): void {
  if (AhaSendError.is(value)) {
    const sdkError: AhaSendError = value;
    void sdkError;
  }
  if (AhaSendAPIError.is(value)) {
    const apiError: AhaSendAPIError = value;
    void apiError;
  }
}

void narrowAhaSendErrors;

// @ts-expect-error Pagination cursors are mutually exclusive.
void client.apiKeys.list({ limit: 25, after: "after", before: "before" });
// @ts-expect-error Pagination cursors are mutually exclusive.
void client.smtpCredentials.list({ limit: 25, after: "after", before: "before" });
// @ts-expect-error Pagination cursors are mutually exclusive.
void client.subAccounts.list({ limit: 25, after: "after", before: "before" });
void client.subAccounts.apiKeys.list(uuid, {
  limit: 25,
  after: "after",
  // @ts-expect-error Pagination cursors are mutually exclusive.
  before: "before",
});
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.domains.list({ dns_valid: true, after: "after", before: "before" });
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.messages.list({ status: "delivered", after: "after", before: "before" });
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.routes.list({ domain: "example.com", after: "after", before: "before" });
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.contacts.list({ status: "enabled", after: "after", before: "before" });
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.lists.contacts.list(uuid, { email: "x@example.com", after: "after", before: "before" });
void client.suppressions.list({
  email: "recipient@example.com",
  after: "after",
  // @ts-expect-error Filtered list parameters retain the cursor XOR.
  before: "before",
});
// @ts-expect-error Filtered list parameters retain the cursor XOR.
void client.webhooks.list({ enabled: true, after: "after", before: "before" });
