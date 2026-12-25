import type { ClientOptions, ProcessEnvLike } from "./config.js";
import { assertPlainRecord, defaultProcessEnv, optionsFromEnv, resolveConfig } from "./config.js";
import { AhaSendConfigurationError } from "./errors.js";
import { HttpClient } from "./http.js";
import { createRateLimiterController } from "./rate-limit.js";
import type { RateLimiterController } from "./rate-limit.js";
import { OperationExecutor } from "./operations.js";
import { createAccountsClient } from "./resources/accounts.js";
import type { AccountsClient } from "./resources/accounts.js";
import { createAPIKeysClient } from "./resources/api-keys.js";
import type { APIKeysClient } from "./resources/api-keys.js";
import { createCampaignsClient } from "./resources/campaigns.js";
import type { CampaignsClient } from "./resources/campaigns.js";
import { createCampaignTemplatesClient } from "./resources/campaign-templates.js";
import type { CampaignTemplatesClient } from "./resources/campaign-templates.js";
import { createDomainsClient } from "./resources/domains.js";
import type { DomainsClient } from "./resources/domains.js";
import { createContactsClient } from "./resources/contacts.js";
import type { ContactsClient } from "./resources/contacts.js";
import { createContactFieldsClient } from "./resources/contact-fields.js";
import type { ContactFieldsClient } from "./resources/contact-fields.js";
import { createEventsClient } from "./resources/events.js";
import type { EventsClient } from "./resources/events.js";
import { createAutomationsClient } from "./resources/automations.js";
import type { AutomationsClient } from "./resources/automations.js";
import { createListsClient } from "./resources/lists.js";
import type { ListsClient } from "./resources/lists.js";
import { createConsentRecordsClient } from "./resources/consent-records.js";
import type { ConsentRecordsClient } from "./resources/consent-records.js";
import { createFormsClient } from "./resources/forms.js";
import type { FormsClient } from "./resources/forms.js";
import { createSegmentsClient } from "./resources/segments.js";
import type { SegmentsClient } from "./resources/segments.js";
import { createMessagesClient } from "./resources/messages.js";
import type { MessagesClient } from "./resources/messages.js";
import { createRoutesClient } from "./resources/routes.js";
import type { RoutesClient } from "./resources/routes.js";
import { createSMTPCredentialsClient } from "./resources/smtp-credentials.js";
import type { SMTPCredentialsClient } from "./resources/smtp-credentials.js";
import { createStatisticsClient } from "./resources/statistics.js";
import type { StatisticsClient } from "./resources/statistics.js";
import { createSubAccountsClient } from "./resources/sub-accounts.js";
import type { SubAccountsClient } from "./resources/sub-accounts.js";
import { createSuppressionsClient } from "./resources/suppressions.js";
import type { SuppressionsClient } from "./resources/suppressions.js";
import { createTemplatesClient } from "./resources/templates.js";
import type { TemplatesClient } from "./resources/templates.js";
import { createWebhooksClient } from "./resources/webhooks.js";
import type { WebhooksClient } from "./resources/webhooks.js";
import { createFrozenFacade, forwardOptions } from "./resources/_helpers.js";
import type { AhaSendPromise, RequestOptions, UUID } from "./types/common.js";

const INSPECT_CUSTOM = Symbol.for("nodejs.util.inspect.custom");
const REDACTED = "[REDACTED]" as const;
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Options for an {@link AhaSendClient}, including the account that its resources target. */
export interface AhaSendClientOptions extends ClientOptions {
  /** Account ID used by every account-scoped resource request. */
  accountId: UUID;
}

/** Response returned by {@link AhaSendClient.ping}. */
export interface PingResponse {
  /** API health-check message. */
  message: string;
}

/**
 * AhaSend API client, bound to a single account.
 *
 * ```ts
 * const client = new AhaSendClient({
 *   apiKey: process.env.AHASEND_API_KEY!,
 *   accountId: process.env.AHASEND_ACCOUNT_ID!,
 * });
 * await client.messages.send({ ... });
 * ```
 *
 * Server-side only — construction throws in browser-like environments
 * to keep the bearer key out of front-end bundles. One client maps to
 * one account; instantiate multiple clients for multi-account tooling.
 *
 * The client exposes readonly structural facades for messages, transactional
 * templates, campaign templates, campaigns, domains, API keys, outbound
 * webhooks, statistics, contacts, contact fields, lists, sign-up forms, consent
 * records, segments, events, automations, suppressions, routes, accounts, SMTP
 * credentials, and sub-accounts. List memberships are available through
 * `client.lists.contacts`, a form's sign-ups through `client.forms.signups`,
 * segment members through `client.segments.contacts`, a contact's automation
 * runs through `client.contacts.automationRuns`, event names through
 * `client.events.names`, automation versions and runs through
 * `client.automations.versions` and `client.automations.runs`, campaign
 * recipients through `client.campaigns.recipients`, and child-account API keys
 * through `client.subAccounts.apiKeys`.
 *
 * Retries (with backoff + `Retry-After`), opt-in two-bucket rate limiting,
 * and automatic idempotency keys on create and batch operations are built in and
 * configurable via {@link AhaSendClientOptions}.
 */
export class AhaSendClient {
  readonly #accountId: UUID;
  readonly #http: HttpClient;
  readonly #operations: OperationExecutor;
  readonly #messages: Readonly<MessagesClient>;
  readonly #templates: Readonly<TemplatesClient>;
  readonly #campaignTemplates: Readonly<CampaignTemplatesClient>;
  readonly #campaigns: Readonly<CampaignsClient>;
  readonly #domains: Readonly<DomainsClient>;
  readonly #apiKeys: Readonly<APIKeysClient>;
  readonly #webhooks: Readonly<WebhooksClient>;
  readonly #statistics: Readonly<StatisticsClient>;
  readonly #contacts: Readonly<ContactsClient>;
  readonly #contactFields: Readonly<ContactFieldsClient>;
  readonly #lists: Readonly<ListsClient>;
  readonly #forms: Readonly<FormsClient>;
  readonly #consentRecords: Readonly<ConsentRecordsClient>;
  readonly #segments: Readonly<SegmentsClient>;
  readonly #events: Readonly<EventsClient>;
  readonly #automations: Readonly<AutomationsClient>;
  readonly #suppressions: Readonly<SuppressionsClient>;
  readonly #routes: Readonly<RoutesClient>;
  readonly #accounts: Readonly<AccountsClient>;
  readonly #smtpCredentials: Readonly<SMTPCredentialsClient>;
  readonly #subAccounts: Readonly<SubAccountsClient>;
  readonly #rateLimiter: Readonly<RateLimiterController>;

  /** Create a server-side client bound to `options.accountId`. */
  constructor(options: AhaSendClientOptions) {
    assertPlainRecord(options, "client options");
    if (typeof options.accountId !== "string" || options.accountId.trim().length === 0) {
      throw new AhaSendConfigurationError("AhaSend: `accountId` is required.");
    }
    // Every account_id path parameter is declared `format: uuid`, so a
    // malformed value can only ever fail. Reject it here rather than at the
    // first call: a client built from a dashboard slug or a `.env` typo
    // otherwise looks healthy — `ping()` takes no account_id and still
    // succeeds — and then throws a bare TypeError from inside the transport,
    // which `isAhaSendError()` does not match.
    // Validate and store the SAME value. Secrets arrive from files and shells
    // with trailing newlines (`$(cat id)`, a file-backed Kubernetes secret, a
    // stray space in a `.env`), so trim first — validating the trimmed form
    // while storing the raw one would let padding through and reproduce the
    // exact late TypeError this check exists to prevent.
    const accountId = options.accountId.trim();
    if (!UUID_PATTERN.test(accountId)) {
      // Deliberately does not echo the value: a swapped `AHASEND_ACCOUNT_ID`
      // / `AHASEND_API_KEY` pair is a common mistake, and this message reaches
      // logs.
      throw new AhaSendConfigurationError("AhaSend: `accountId` must be a UUID.");
    }

    const { accountId: _rawAccountId, ...clientOptions } = options;
    const config = resolveConfig(clientOptions);
    this.#http = new HttpClient(config);
    this.#operations = new OperationExecutor(this.#http);
    this.#accountId = accountId;

    this.#messages = createFrozenFacade(createMessagesClient(this.#operations, accountId));
    this.#templates = createFrozenFacade(createTemplatesClient(this.#operations, accountId));
    this.#campaignTemplates = createFrozenFacade(
      createCampaignTemplatesClient(this.#operations, accountId),
    );
    this.#campaigns = createFrozenFacade(createCampaignsClient(this.#operations, accountId));
    this.#domains = createFrozenFacade(createDomainsClient(this.#operations, accountId));
    this.#apiKeys = createFrozenFacade(createAPIKeysClient(this.#operations, accountId));
    this.#webhooks = createFrozenFacade(createWebhooksClient(this.#operations, accountId));
    this.#statistics = createFrozenFacade(createStatisticsClient(this.#operations, accountId));
    this.#contacts = createFrozenFacade(createContactsClient(this.#operations, accountId));
    this.#contactFields = createFrozenFacade(
      createContactFieldsClient(this.#operations, accountId),
    );
    this.#lists = createFrozenFacade(createListsClient(this.#operations, accountId));
    this.#forms = createFrozenFacade(createFormsClient(this.#operations, accountId));
    this.#consentRecords = createFrozenFacade(
      createConsentRecordsClient(this.#operations, accountId),
    );
    this.#segments = createFrozenFacade(createSegmentsClient(this.#operations, accountId));
    this.#events = createFrozenFacade(createEventsClient(this.#operations, accountId));
    this.#automations = createFrozenFacade(createAutomationsClient(this.#operations, accountId));
    this.#suppressions = createFrozenFacade(createSuppressionsClient(this.#operations, accountId));
    this.#routes = createFrozenFacade(createRoutesClient(this.#operations, accountId));
    this.#accounts = createFrozenFacade(createAccountsClient(this.#operations, accountId));
    this.#smtpCredentials = createFrozenFacade(
      createSMTPCredentialsClient(this.#operations, accountId),
    );
    this.#subAccounts = createFrozenFacade(createSubAccountsClient(this.#operations, accountId));
    this.#rateLimiter = createRateLimiterController(this.#http.rateLimiter);
  }

  /** Account ID used by every account-scoped resource facade. */
  get accountId(): UUID {
    return this.#accountId;
  }

  /** Send, inspect, list, and cancel transactional messages. */
  get messages(): Readonly<MessagesClient> {
    return this.#messages;
  }

  /** List and inspect the account's transactional templates. */
  get templates(): Readonly<TemplatesClient> {
    return this.#templates;
  }

  /** Create, inspect, list, update, and delete the account's campaign templates. */
  get campaignTemplates(): Readonly<CampaignTemplatesClient> {
    return this.#campaignTemplates;
  }

  /**
   * Create, change, test, send, unschedule, and delete marketing campaigns, and read their stats
   * and recipients.
   */
  get campaigns(): Readonly<CampaignsClient> {
    return this.#campaigns;
  }

  /** Create, verify, inspect, update, and delete sending domains. */
  get domains(): Readonly<DomainsClient> {
    return this.#domains;
  }

  /** Create, inspect, update, and delete API keys for the current account. */
  get apiKeys(): Readonly<APIKeysClient> {
    return this.#apiKeys;
  }

  /** Create, inspect, update, and delete outbound webhook endpoints. */
  get webhooks(): Readonly<WebhooksClient> {
    return this.#webhooks;
  }

  /** Query deliverability, bounce, delivery-time, and email statistics. */
  get statistics(): Readonly<StatisticsClient> {
    return this.#statistics;
  }

  /** Create, inspect, list, update, and delete account-global contacts. */
  get contacts(): Readonly<ContactsClient> {
    return this.#contacts;
  }

  /** Create, inspect, list, relabel, and delete the account's contact fields. */
  get contactFields(): Readonly<ContactFieldsClient> {
    return this.#contactFields;
  }

  /** Create, inspect, list, update, and delete contact lists, and manage their members. */
  get lists(): Readonly<ListsClient> {
    return this.#lists;
  }

  /** Create, change, publish, turn on and off, list, and delete sign-up forms, and read their sign-ups. */
  get forms(): Readonly<FormsClient> {
    return this.#forms;
  }

  /** List and inspect consent records: the proof that people agreed to get email. */
  get consentRecords(): Readonly<ConsentRecordsClient> {
    return this.#consentRecords;
  }

  /** Create, preview, inspect, list, update, and delete segments, and read their members. */
  get segments(): Readonly<SegmentsClient> {
    return this.#segments;
  }

  /** Send and list custom events, and save the types of their fields. */
  get events(): Readonly<EventsClient> {
    return this.#events;
  }

  /**
   * Create, preview, simulate, publish, control, test, and delete automations, and read their
   * versions, runs, and statistics.
   */
  get automations(): Readonly<AutomationsClient> {
    return this.#automations;
  }

  /** Create, list, delete, and wipe address suppressions. */
  get suppressions(): Readonly<SuppressionsClient> {
    return this.#suppressions;
  }

  /** Create, inspect, update, and delete inbound email routes. */
  get routes(): Readonly<RoutesClient> {
    return this.#routes;
  }

  /** Inspect and update accounts and manage account members. */
  get accounts(): Readonly<AccountsClient> {
    return this.#accounts;
  }

  /** Create, inspect, list, and delete SMTP credentials. */
  get smtpCredentials(): Readonly<SMTPCredentialsClient> {
    return this.#smtpCredentials;
  }

  /** Manage child accounts, their usage, and their nested API keys. */
  get subAccounts(): Readonly<SubAccountsClient> {
    return this.#subAccounts;
  }

  /**
   * Runtime control over local rate pacing.
   *
   * Pacing is off unless `rateLimit.enabled` was set at construction; this
   * controller can turn it on later, adjust either bucket, and read remaining
   * tokens. It is process-local — see `docs/rate-pacing.md`.
   */
  get rateLimiter(): Readonly<RateLimiterController> {
    return this.#rateLimiter;
  }

  /**
   * Construct a client from `AHASEND_*` environment variables.
   * Requires `AHASEND_API_KEY` (or `AHASEND_TOKEN`) and
   * `AHASEND_ACCOUNT_ID`; honours every other documented variable
   * (base URL, timeout, retries, rate limit, idempotency, debug).
   */
  static fromEnv(env: ProcessEnvLike = defaultProcessEnv()): AhaSendClient {
    const base = optionsFromEnv(env);
    const accountId = env.AHASEND_ACCOUNT_ID;
    if (!accountId) {
      throw new AhaSendConfigurationError(
        "AhaSend: AHASEND_ACCOUNT_ID environment variable is required.",
      );
    }
    return new AhaSendClient({ ...base, accountId });
  }

  /** Return a safe diagnostic representation without transport or resource state. */
  toJSON(): {
    readonly name: "AhaSendClient";
    readonly accountId: UUID;
    readonly apiKey: "[REDACTED]";
  } {
    return Object.freeze({
      name: "AhaSendClient",
      accountId: this.#accountId,
      apiKey: REDACTED,
    });
  }

  /** Health check (`GET /v2/ping`) — verifies connectivity and the API key. */
  ping(options: RequestOptions = {}): AhaSendPromise<PingResponse> {
    return this.#operations.execute("ping", {}, forwardOptions(options));
  }
}

Object.defineProperty(AhaSendClient.prototype, INSPECT_CUSTOM, {
  configurable: true,
  writable: true,
  value(this: AhaSendClient) {
    return this.toJSON();
  },
});
