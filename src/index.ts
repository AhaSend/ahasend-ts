export { AhaSendClient } from "./client.js";
export type { AhaSendClientOptions, PingResponse } from "./client.js";

export type { ClientOptions, ProcessEnvLike } from "./config.js";
export { optionsFromEnv } from "./config.js";

export {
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
  AhaSendRateLimitQueueFullError,
  AhaSendResponseParseError,
  AhaSendResponseTooLargeError,
  AhaSendServerError,
  AhaSendTimeoutError,
  AhaSendUnprocessableEntityError,
  isAhaSendError,
} from "./errors.js";
export type {
  AhaSendErrorCode,
  ApiErrorBody,
  MarkupErrorResponse,
  MarkupProblem,
  SerializedAhaSendError,
} from "./errors.js";

export { IdempotencyKeyBuilder, generateIdempotencyKey } from "./idempotency.js";
export type { IdempotencyConfig } from "./idempotency.js";

export type { RetryConfig, RetryStrategy } from "./retry.js";

export { DEFAULT_MAX_QUEUE } from "./rate-limit.js";
export type {
  CategoryRateLimit,
  RateLimitCategory,
  RateLimitConfig,
  RateLimiterController,
  RateLimitSetting,
  RateLimitSnapshot,
} from "./rate-limit.js";

export type {
  ErrorEvent,
  RequestEvent,
  ResponseEvent,
  RetryEvent,
  TelemetryHooks,
} from "./telemetry.js";

export type {
  Address,
  AhaSendPromise,
  AhaSendResponse,
  IdempotencyRequestOptions,
  ISODateTime,
  PaginatedResponse,
  PaginationMeta,
  PaginationParams,
  RequestOptions,
  SuccessResponse,
  UUID,
} from "./types/common.js";

export type {
  Attachment,
  CreateConversationMessageRequest,
  CreateMessageRequest,
  CreateTemplateMessageRequest,
  DeliveryAttempt,
  ListMessagesParams,
  Message,
  MessageSummary,
  MessageContentAttachment,
  MessageContentParsed,
  MessageContentPart,
  MessageSchedule,
  Recipient,
  Retention,
  SandboxResult,
  SendMessageResponse,
  SendMessageResult,
  SendMessageStatus,
  SubstitutionValue,
  Tracking,
  MessagesClient,
} from "./resources/messages.js";

export type {
  CreateTemplateRequest,
  ListTemplatesParams,
  ListTemplateVersionsResponse,
  RestoreTemplateVersionRequest,
  Template,
  TemplateContent,
  TemplateContentInput,
  TemplateEditor,
  TemplateMarkupError,
  TemplateMarkupErrorCode,
  TemplatePublisher,
  TemplatesClient,
  TemplateVariable,
  TemplateVariableKind,
  TemplateVersion,
  TemplateVersionDetail,
  UpdateTemplateRequest,
} from "./resources/templates.js";

export type {
  CampaignTemplate,
  CampaignTemplatesClient,
  CreateCampaignTemplateRequest,
  ListCampaignTemplatesParams,
  UpdateCampaignTemplateRequest,
} from "./resources/campaign-templates.js";

export type {
  Campaign,
  CampaignIssue,
  CampaignIssueCode,
  CampaignListItem,
  CampaignNotReady,
  CampaignSend,
  CampaignsClient,
  CampaignStats,
  CampaignStatsRates,
  CampaignStatsReport,
  CampaignStatus,
  CampaignTest,
  CampaignTestFailure,
  CreateCampaignRequest,
  DuplicateCampaignRequest,
  ListCampaignsParams,
  SendCampaignRequest,
  TestCampaignRequest,
  UpdateCampaignRequest,
} from "./resources/campaigns.js";
export type {
  CampaignRecipient,
  CampaignRecipientsClient,
  ListCampaignRecipientsParams,
} from "./resources/campaign-recipients.js";

export type {
  CreateDomainRequest,
  DNSRecord,
  Domain,
  DomainPauseReason,
  DomainSendingType,
  DomainsClient,
  ListDomainsParams,
  UpdateDomainRequest,
} from "./resources/domains.js";

export type {
  APIKey,
  APIKeyScope,
  APIKeyScopeName,
  APIKeysClient,
  CreateAPIKeyRequest,
  CreatedAPIKey,
  UpdateAPIKeyRequest,
} from "./resources/api-keys.js";

export type {
  CreateWebhookRequest,
  CreatedWebhook,
  ListWebhooksParams,
  UpdateWebhookRequest,
  Webhook,
  WebhookOrigin,
  WebhooksClient,
  WebhookScope,
} from "./resources/webhooks.js";

export type {
  BounceClassificationCount,
  BounceStatistics,
  BounceStatisticsResponse,
  DeliverabilityStatistics,
  DeliverabilityStatisticsResponse,
  DeliveryTimeBreakdown,
  DeliveryTimeStatistics,
  DeliveryTimeStatisticsResponse,
  EmailStatistics,
  EmailStatisticsParams,
  EmailStatisticsResponse,
  EmailStatisticsTotals,
  StatisticsGranularity,
  StatisticsClient,
  StatisticsParams,
} from "./resources/statistics.js";

export type {
  CreateSuppressionRequest,
  CreateSuppressionResponse,
  DeleteSuppressionParams,
  ListSuppressionsParams,
  Suppression,
  SuppressionsClient,
  WipeSuppressionsParams,
} from "./resources/suppressions.js";

export type {
  CreateRouteRequest,
  CreatedRoute,
  ListRoutesParams,
  Route,
  RoutesClient,
  UpdateRouteRequest,
} from "./resources/routes.js";

export type {
  Account,
  AccountMemberRole,
  AccountsClient,
  AddAccountMemberRequest,
  ListAccountMembersResponse,
  UpdateAccountRequest,
  UserAccount,
} from "./resources/accounts.js";

export type {
  CreateSMTPCredentialRequest,
  CreatedSMTPCredential,
  SMTPCredential,
  SMTPCredentialsClient,
  SMTPCredentialScope,
} from "./resources/smtp-credentials.js";

export type {
  CreateSubAccountRequest,
  ListSubAccountsParams,
  SubAccount,
  SubAccountStatus,
  SubAccountUsageBreakdown,
  SubAccountUsageResponse,
  SubAccountsClient,
  SuspendSubAccountRequest,
  UpdateSubAccountRequest,
} from "./resources/sub-accounts.js";
export type { SubAccountAPIKeysClient } from "./resources/sub-account-api-keys.js";

export type {
  BatchContactResult,
  BatchUpsertContactInput,
  BatchUpsertContactsRequest,
  BatchUpsertContactsResponse,
  CanonicalContactAttributeValue,
  Contact,
  ContactJSONValue,
  ContactsClient,
  CreateContactRequest,
  ListContactsParams,
  UpdateContactRequest,
} from "./resources/contacts.js";

export type {
  ContactList,
  CreateContactListRequest,
  ListListsParams,
  ListsClient,
  UpdateContactListRequest,
} from "./resources/lists.js";
export type {
  BatchAddListContactInput,
  BatchAddListContactsRequest,
  BatchAddListContactsResponse,
  BatchListContactResult,
  EmbeddedContactList,
  ListContact,
  ListContactAddResult,
  ListContactConsent,
  ListContactsClient,
  ListContactSubscriptionStatus,
  ListListContactsParams,
  ListOptIn,
  UpsertListContactRequest,
} from "./resources/list-contacts.js";
export type { ContactListsClient, ListContactListsParams } from "./resources/contact-lists.js";

export type {
  ConsentEndReason,
  ConsentRecord,
  ConsentRecordEmail,
  ConsentRecordList,
  ConsentRecordsClient,
  ConsentRecordSource,
  ListConsentRecordsParams,
} from "./resources/consent-records.js";
export type {
  CreateFormRequest,
  Form,
  FormAfter,
  FormContent,
  FormContentInput,
  FormDesign,
  FormDesignInput,
  FormField,
  FormFieldInput,
  FormFieldSource,
  FormFieldTexts,
  FormFieldTextsInput,
  FormFieldType,
  FormFooterLink,
  FormFooterLinkInput,
  FormLanguage,
  FormOptIn,
  FormPublish,
  FormPublishStatus,
  FormsClient,
  FormSender,
  FormSenderInput,
  FormSignup,
  FormSignupEmail,
  FormSignupEmailStatus,
  FormSignupsClient,
  FormSignupSource,
  FormSignupStatus,
  FormState,
  FormTexts,
  FormTextsInput,
  FormTranslation,
  FormTranslationContent,
  FormTranslationContentInput,
  FormTranslationInput,
  FormTranslationUnsubscribePage,
  FormTranslationUnsubscribePageInput,
  FormUnsubscribePage,
  FormUnsubscribePageInput,
  FormUnsubscribeTexts,
  FormUnsubscribeTextsInput,
  FormURLs,
  ListFormSignupsParams,
  ListFormsParams,
  UpdateFormRequest,
} from "./resources/forms.js";

export type {
  CreateSegmentRequest,
  ListSegmentsParams,
  PreviewSegmentRequest,
  Segment,
  SegmentCampaignCount,
  SegmentCondition,
  SegmentConditionValue,
  SegmentContact,
  SegmentDefinition,
  SegmentDetail,
  SegmentGroup,
  SegmentMatch,
  SegmentOperator,
  SegmentPreview,
  SegmentPreviewContact,
  SegmentsClient,
  SegmentState,
  UpdateSegmentRequest,
} from "./resources/segments.js";
export type {
  ListSegmentContactsParams,
  SegmentContactsClient,
} from "./resources/segment-contacts.js";
export type {
  ContactSegmentsClient,
  ListContactSegmentsParams,
} from "./resources/contact-segments.js";
export type {
  ContactAutomationRunsClient,
  ListContactAutomationRunsParams,
} from "./resources/contact-automation-runs.js";

export type {
  ContactField,
  ContactFieldsClient,
  ContactFieldsResponse,
  ContactFieldType,
  CreateContactFieldRequest,
  UpdateContactFieldRequest,
} from "./resources/contact-fields.js";

export type {
  BatchEventResult,
  EventReceipt,
  EventsClient,
  ListEventsParams,
  SendEventBatchRequest,
  SendEventBatchResponse,
  SendEventRequest,
  StoredEvent,
} from "./resources/events.js";
export type {
  EventFieldType,
  EventName,
  EventNameFields,
  EventNamesClient,
  EventNamesResponse,
  SaveEventNameRequest,
} from "./resources/event-names.js";

export type {
  AutomationAddToListConfig,
  AutomationAddToListStep,
  AutomationCampaignCount,
  AutomationCondition,
  AutomationConditionConfig,
  AutomationConditionGroup,
  AutomationConditionStep,
  AutomationConditionValue,
  AutomationContactTrigger,
  AutomationDefinition,
  AutomationDelayConfig,
  AutomationDelayStep,
  AutomationDuration,
  AutomationEntry,
  AutomationEventExitRule,
  AutomationEventName,
  AutomationEventTrigger,
  AutomationExitConfig,
  AutomationExitRule,
  AutomationExitStep,
  AutomationListTrigger,
  AutomationNestedConditionGroup,
  AutomationPathValue,
  AutomationRemoveFromListConfig,
  AutomationRemoveFromListStep,
  AutomationSegmentExitRule,
  AutomationSegmentTrigger,
  AutomationSendEmailConfig,
  AutomationSendEmailStep,
  AutomationStep,
  AutomationStepDescription,
  AutomationStepID,
  AutomationStepName,
  AutomationTrigger,
  AutomationTriggerType,
  AutomationUpdateContactConfig,
  AutomationUpdateContactStep,
  AutomationUpdateContactValue,
  AutomationWaitForEventConfig,
  AutomationWaitForEventStep,
} from "./resources/automation-definition.js";
export type {
  Automation,
  AutomationExitCount,
  AutomationMessageCounts,
  AutomationPreview,
  AutomationProblem,
  AutomationsClient,
  AutomationSimulatedStep,
  AutomationSimulation,
  AutomationSimulationStatus,
  AutomationState,
  AutomationStatistics,
  AutomationStatisticsParams,
  AutomationStepStatistics,
  AutomationTriggerPreview,
  AutomationType,
  AutomationWriteOptions,
  CreateAutomationRequest,
  ListAutomationsParams,
  PreviewAutomationRequest,
  SimulateAutomationRequest,
  TestAutomationRequest,
  UpdateAutomationRequest,
} from "./resources/automations.js";
export type {
  AutomationVersion,
  AutomationVersionsClient,
  AutomationVersionStatus,
  ListAutomationVersionsParams,
} from "./resources/automation-versions.js";
export type {
  AutomationExitCause,
  AutomationRun,
  AutomationRunDetail,
  AutomationRunEventRequest,
  AutomationRunsClient,
  AutomationRunSkipWaitRequest,
  AutomationRunStatus,
  AutomationRunTrigger,
  AutomationStepOutcome,
  AutomationStepVisit,
  ListAutomationRunsParams,
} from "./resources/automation-runs.js";

export { SDK_VERSION } from "./version.js";
