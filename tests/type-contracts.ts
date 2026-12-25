import type * as SDK from "../src/index.js";
import type { components } from "../src/generated/rest-types.js";
import type { OperationExecutor } from "../src/operations.js";
import type { paginate } from "../src/pagination.js";
import type * as WebhookSDK from "../src/webhooks/index.js";

// @ts-expect-error DomainRequestOptions was intentionally removed from the public API.
import type { DomainRequestOptions } from "../src/index.js";
// @ts-expect-error APIKeyRequestOptions was intentionally removed from the public API.
import type { APIKeyRequestOptions } from "../src/index.js";
// @ts-expect-error ListMembersParams was intentionally removed from the public API.
import type { ListMembersParams } from "../src/index.js";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <Value>() => Value extends Right ? 1 : 2
    ? (<Value>() => Value extends Right ? 1 : 2) extends <Value>() => Value extends Left ? 1 : 2
      ? true
      : false
    : false;
type Extends<Actual, Expected> = [Actual] extends [Expected] ? true : false;
type Expect<Condition extends true> = Condition;
type WireSchemas = components["schemas"];

/**
 * Every OpenAPI schema has an intentional public declaration. Some wire names
 * differ from their consumer-facing equivalent, and paginated wire envelopes
 * share the SDK's generic PaginatedResponse declaration.
 */
interface PublicSchemaContracts {
  ErrorResponse: SDK.ApiErrorBody;
  MarkupErrorResponse: SDK.MarkupErrorResponse;
  MarkupProblem: SDK.MarkupProblem;
  SuccessResponse: SDK.SuccessResponse;
  PaginationInfo: SDK.PaginationMeta;
  APIKeyScope: SDK.APIKeyScope;
  APIKey: SDK.APIKey;
  CreateAPIKeyRequest: SDK.CreateAPIKeyRequest;
  UpdateAPIKeyRequest: SDK.UpdateAPIKeyRequest;
  PaginatedAPIKeysResponse: SDK.PaginatedResponse<SDK.APIKey>;
  DNSRecord: SDK.DNSRecord;
  Domain: SDK.Domain;
  CreateDomainRequest: SDK.CreateDomainRequest;
  UpdateDomainRequest: SDK.UpdateDomainRequest;
  PaginatedDomainsResponse: SDK.PaginatedResponse<SDK.Domain>;
  Address: SDK.Address;
  Recipient: SDK.Recipient;
  Attachment: SDK.Attachment;
  Tracking: SDK.Tracking;
  Retention: SDK.Retention;
  MessageSchedule: SDK.MessageSchedule;
  CreateMessageRequest: SDK.CreateMessageRequest;
  CreateTemplateMessageRequest: SDK.CreateTemplateMessageRequest;
  CreateConversationMessageRequest: SDK.CreateConversationMessageRequest;
  CreateSingleMessageResponse: SDK.SendMessageResult;
  CreateMessageResponse: SDK.SendMessageResponse;
  DeliveryEvent: SDK.DeliveryAttempt;
  MessageContentPart: SDK.MessageContentPart;
  MessageAttachment: SDK.MessageContentAttachment;
  MessageContentParsed: SDK.MessageContentParsed;
  MessageSummary: SDK.MessageSummary;
  Message: SDK.Message;
  PaginatedMessagesResponse: SDK.PaginatedResponse<SDK.MessageSummary>;
  TemplateVariable: SDK.TemplateVariable;
  Template: SDK.Template;
  TemplateEditor: SDK.TemplateEditor;
  TemplateContent: SDK.TemplateContent;
  TemplatePublisher: SDK.TemplatePublisher;
  TemplateVersion: SDK.TemplateVersion;
  TemplateVersionDetail: SDK.TemplateVersionDetail;
  TemplateContentInput: SDK.TemplateContentInput;
  TemplateAddressInput: SDK.Address;
  CreateTemplateRequest: SDK.CreateTemplateRequest;
  UpdateTemplateRequest: SDK.UpdateTemplateRequest;
  RestoreTemplateVersionRequest: SDK.RestoreTemplateVersionRequest;
  TemplateVersionsResponse: SDK.ListTemplateVersionsResponse;
  PaginatedTemplatesResponse: SDK.PaginatedResponse<SDK.Template>;
  CampaignTemplate: SDK.CampaignTemplate;
  CreateCampaignTemplateRequest: SDK.CreateCampaignTemplateRequest;
  UpdateCampaignTemplateRequest: SDK.UpdateCampaignTemplateRequest;
  PaginatedCampaignTemplatesResponse: SDK.PaginatedResponse<SDK.CampaignTemplate>;
  CampaignStatus: SDK.CampaignStatus;
  CampaignIssue: SDK.CampaignIssue;
  CampaignListItem: SDK.CampaignListItem;
  Campaign: SDK.Campaign;
  CreateCampaignRequest: SDK.CreateCampaignRequest;
  UpdateCampaignRequest: SDK.UpdateCampaignRequest;
  DuplicateCampaignRequest: SDK.DuplicateCampaignRequest;
  PaginatedCampaignsResponse: SDK.PaginatedResponse<SDK.CampaignListItem>;
  SendCampaignRequest: SDK.SendCampaignRequest;
  CampaignSend: SDK.CampaignSend;
  CampaignNotReady: SDK.CampaignNotReady;
  TestCampaignRequest: SDK.TestCampaignRequest;
  CampaignTestFailure: SDK.CampaignTestFailure;
  CampaignTest: SDK.CampaignTest;
  CampaignStatsReport: SDK.CampaignStatsReport;
  CampaignStatsRates: SDK.CampaignStatsRates;
  CampaignStats: SDK.CampaignStats;
  CampaignRecipient: SDK.CampaignRecipient;
  PaginatedCampaignRecipientsResponse: SDK.PaginatedResponse<SDK.CampaignRecipient>;
  Account: SDK.Account;
  SubAccount: SDK.SubAccount;
  CreateSubAccountRequest: SDK.CreateSubAccountRequest;
  UpdateSubAccountRequest: SDK.UpdateSubAccountRequest;
  SuspendSubAccountRequest: SDK.SuspendSubAccountRequest;
  SubAccountUsageBreakdown: SDK.SubAccountUsageBreakdown;
  SubAccountUsageResponse: SDK.SubAccountUsageResponse;
  PaginatedSubAccountsResponse: SDK.PaginatedResponse<SDK.SubAccount>;
  UpdateAccountRequest: SDK.UpdateAccountRequest;
  UserAccount: SDK.UserAccount;
  AccountMembersResponse: SDK.ListAccountMembersResponse;
  AddMemberRequest: SDK.AddAccountMemberRequest;
  JSONValue: SDK.ContactJSONValue;
  CanonicalContactAttributeValue: SDK.CanonicalContactAttributeValue;
  CreateContactRequest: SDK.CreateContactRequest;
  BatchUpsertContactInput: SDK.BatchUpsertContactInput;
  BatchUpsertContactsRequest: SDK.BatchUpsertContactsRequest;
  BatchContactResult: SDK.BatchContactResult;
  BatchUpsertContactsResponse: SDK.BatchUpsertContactsResponse;
  Contact: SDK.Contact;
  UpdateContactRequest: SDK.UpdateContactRequest;
  ContactPagination: SDK.PaginationMeta;
  PaginatedContactsResponse: Awaited<ReturnType<SDK.ContactsClient["list"]>>;
  ContactField: SDK.ContactField;
  ContactFieldsResponse: SDK.ContactFieldsResponse;
  CreateContactFieldRequest: SDK.CreateContactFieldRequest;
  UpdateContactFieldRequest: SDK.UpdateContactFieldRequest;
  ContactList: SDK.ContactList;
  EmbeddedContactList: SDK.EmbeddedContactList;
  CreateContactListRequest: SDK.CreateContactListRequest;
  UpdateContactListRequest: SDK.UpdateContactListRequest;
  ListContact: SDK.ListContact;
  UpsertListContactRequest: SDK.UpsertListContactRequest;
  BatchAddListContactInput: SDK.BatchAddListContactInput;
  BatchAddListContactsRequest: SDK.BatchAddListContactsRequest;
  BatchListContactResult: SDK.BatchListContactResult;
  BatchAddListContactsResponse: SDK.BatchAddListContactsResponse;
  PaginatedContactListsResponse: Awaited<ReturnType<SDK.ListsClient["list"]>>;
  PaginatedListContactsResponse: Awaited<ReturnType<SDK.ListContactsClient["list"]>>;
  // The wire schema is nullable as a whole; the public request fields add the null themselves.
  ListContactConsent: SDK.ListContactConsent | null;
  ListContactAddResult: SDK.ListContactAddResult;
  ConsentRecord: SDK.ConsentRecord;
  ConsentRecordEmail: SDK.ConsentRecordEmail;
  ConsentRecordList: SDK.ConsentRecordList;
  PaginatedConsentRecordsResponse: SDK.PaginatedResponse<SDK.ConsentRecord>;
  Form: SDK.Form;
  FormSender: SDK.FormSender;
  FormContent: SDK.FormContent;
  FormField: SDK.FormField;
  FormFooterLink: SDK.FormFooterLink;
  FormDesign: SDK.FormDesign;
  FormTexts: SDK.FormTexts;
  FormTranslation: SDK.FormTranslation;
  FormTranslationContent: SDK.FormTranslationContent;
  FormFieldTexts: SDK.FormFieldTexts;
  FormUnsubscribePage: SDK.FormUnsubscribePage;
  FormTranslationUnsubscribePage: SDK.FormTranslationUnsubscribePage;
  FormUnsubscribeTexts: SDK.FormUnsubscribeTexts;
  FormURLs: SDK.FormURLs;
  FormPublish: SDK.FormPublish;
  FormSenderInput: SDK.FormSenderInput;
  FormContentInput: SDK.FormContentInput;
  FormFieldInput: SDK.FormFieldInput;
  FormFooterLinkInput: SDK.FormFooterLinkInput;
  FormDesignInput: SDK.FormDesignInput;
  FormTextsInput: SDK.FormTextsInput;
  FormTranslationInput: SDK.FormTranslationInput;
  FormTranslationContentInput: SDK.FormTranslationContentInput;
  FormFieldTextsInput: SDK.FormFieldTextsInput;
  FormUnsubscribePageInput: SDK.FormUnsubscribePageInput;
  FormTranslationUnsubscribePageInput: SDK.FormTranslationUnsubscribePageInput;
  FormUnsubscribeTextsInput: SDK.FormUnsubscribeTextsInput;
  CreateFormRequest: SDK.CreateFormRequest;
  UpdateFormRequest: SDK.UpdateFormRequest;
  PaginatedFormsResponse: SDK.PaginatedResponse<SDK.Form>;
  FormSignup: SDK.FormSignup;
  FormSignupEmail: SDK.FormSignupEmail;
  PaginatedFormSignupsResponse: SDK.PaginatedResponse<SDK.FormSignup>;
  Segment: SDK.Segment;
  SegmentDetail: SDK.SegmentDetail;
  SegmentDefinition: SDK.SegmentDefinition;
  SegmentGroup: SDK.SegmentGroup;
  SegmentCondition: SDK.SegmentCondition;
  SegmentCampaignCount: SDK.SegmentCampaignCount;
  CreateSegmentRequest: SDK.CreateSegmentRequest;
  UpdateSegmentRequest: SDK.UpdateSegmentRequest;
  PreviewSegmentRequest: SDK.PreviewSegmentRequest;
  SegmentPreview: SDK.SegmentPreview;
  SegmentPreviewContact: SDK.SegmentPreviewContact;
  SegmentContact: SDK.SegmentContact;
  PaginatedSegmentsResponse: SDK.PaginatedResponse<SDK.Segment>;
  PaginatedSegmentContactsResponse: SDK.PaginatedResponse<SDK.SegmentContact>;
  SendEventRequest: SDK.SendEventRequest;
  SendEventBatchRequest: SDK.SendEventBatchRequest;
  EventReceipt: SDK.EventReceipt;
  BatchEventResult: SDK.BatchEventResult;
  SendEventBatchResponse: SDK.SendEventBatchResponse;
  Event: SDK.StoredEvent;
  PaginatedEventsResponse: SDK.PaginatedResponse<SDK.StoredEvent>;
  EventNameFields: SDK.EventNameFields;
  EventName: SDK.EventName;
  SaveEventNameRequest: SDK.SaveEventNameRequest;
  EventNamesResponse: SDK.EventNamesResponse;
  Automation: SDK.Automation;
  AutomationProblem: SDK.AutomationProblem;
  AutomationVersion: SDK.AutomationVersion;
  PaginatedAutomationsResponse: SDK.PaginatedResponse<SDK.Automation>;
  PaginatedAutomationVersionsResponse: SDK.PaginatedResponse<SDK.AutomationVersion>;
  CreateAutomationRequest: SDK.CreateAutomationRequest;
  UpdateAutomationRequest: SDK.UpdateAutomationRequest;
  TestAutomationRequest: SDK.TestAutomationRequest;
  AutomationRunSkipWaitRequest: SDK.AutomationRunSkipWaitRequest;
  AutomationRunEventRequest: SDK.AutomationRunEventRequest;
  PreviewAutomationRequest: SDK.PreviewAutomationRequest;
  SimulateAutomationRequest: SDK.SimulateAutomationRequest;
  AutomationRun: SDK.AutomationRun;
  AutomationRunTrigger: SDK.AutomationRunTrigger;
  AutomationRunDetail: SDK.AutomationRunDetail;
  AutomationStepVisit: SDK.AutomationStepVisit;
  PaginatedAutomationRunsResponse: SDK.PaginatedResponse<SDK.AutomationRun>;
  AutomationPreview: SDK.AutomationPreview;
  AutomationTriggerPreview: SDK.AutomationTriggerPreview;
  AutomationSimulation: SDK.AutomationSimulation;
  AutomationSimulatedStep: SDK.AutomationSimulatedStep;
  AutomationStatistics: SDK.AutomationStatistics;
  AutomationStepStatistics: SDK.AutomationStepStatistics;
  AutomationExitCount: SDK.AutomationExitCount;
  AutomationMessageCounts: SDK.AutomationMessageCounts;
  AutomationDefinition: SDK.AutomationDefinition;
  AutomationStepID: SDK.AutomationStepID;
  AutomationStepName: SDK.AutomationStepName;
  AutomationStepDescription: SDK.AutomationStepDescription;
  AutomationDuration: SDK.AutomationDuration;
  AutomationEventName: SDK.AutomationEventName;
  AutomationTrigger: SDK.AutomationTrigger;
  AutomationEventTrigger: SDK.AutomationEventTrigger;
  AutomationListTrigger: SDK.AutomationListTrigger;
  AutomationSegmentTrigger: SDK.AutomationSegmentTrigger;
  AutomationContactTrigger: SDK.AutomationContactTrigger;
  AutomationEntry: SDK.AutomationEntry;
  AutomationExitRule: SDK.AutomationExitRule;
  AutomationEventExitRule: SDK.AutomationEventExitRule;
  AutomationSegmentExitRule: SDK.AutomationSegmentExitRule;
  AutomationConditionGroup: SDK.AutomationConditionGroup;
  AutomationNestedConditionGroup: SDK.AutomationNestedConditionGroup;
  AutomationCondition: SDK.AutomationCondition;
  AutomationPathValue: SDK.AutomationPathValue;
  AutomationCampaignCount: SDK.AutomationCampaignCount;
  AutomationStep: SDK.AutomationStep;
  AutomationSendEmailStep: SDK.AutomationSendEmailStep;
  AutomationSendEmailConfig: SDK.AutomationSendEmailConfig;
  AutomationDelayStep: SDK.AutomationDelayStep;
  AutomationDelayConfig: SDK.AutomationDelayConfig;
  AutomationConditionStep: SDK.AutomationConditionStep;
  AutomationConditionConfig: SDK.AutomationConditionConfig;
  AutomationWaitForEventStep: SDK.AutomationWaitForEventStep;
  AutomationWaitForEventConfig: SDK.AutomationWaitForEventConfig;
  AutomationUpdateContactStep: SDK.AutomationUpdateContactStep;
  AutomationUpdateContactConfig: SDK.AutomationUpdateContactConfig;
  AutomationAddToListStep: SDK.AutomationAddToListStep;
  AutomationAddToListConfig: SDK.AutomationAddToListConfig;
  AutomationRemoveFromListStep: SDK.AutomationRemoveFromListStep;
  AutomationRemoveFromListConfig: SDK.AutomationRemoveFromListConfig;
  AutomationExitStep: SDK.AutomationExitStep;
  AutomationExitConfig: SDK.AutomationExitConfig;
  Suppression: SDK.Suppression;
  CreateSuppressionResponse: SDK.CreateSuppressionResponse;
  CreateSuppressionRequest: SDK.CreateSuppressionRequest;
  PaginatedSuppressionsResponse: SDK.PaginatedResponse<SDK.Suppression>;
  Route: SDK.Route;
  CreatedRoute: SDK.CreatedRoute;
  CreateRouteRequest: SDK.CreateRouteRequest;
  UpdateRouteRequest: SDK.UpdateRouteRequest;
  PaginatedRoutesResponse: SDK.PaginatedResponse<SDK.Route>;
  WebhookOrigin: SDK.WebhookOrigin;
  Webhook: SDK.Webhook;
  CreatedWebhook: SDK.CreatedWebhook;
  CreateWebhookRequest: SDK.CreateWebhookRequest;
  UpdateWebhookRequest: SDK.UpdateWebhookRequest;
  PaginatedWebhooksResponse: SDK.PaginatedResponse<SDK.Webhook>;
  SMTPCredential: SDK.SMTPCredential;
  CreatedSMTPCredential: SDK.CreatedSMTPCredential;
  CreateSMTPCredentialRequest: SDK.CreateSMTPCredentialRequest;
  PaginatedSMTPCredentialsResponse: SDK.PaginatedResponse<SDK.SMTPCredential>;
  DeliverabilityStatistics: SDK.DeliverabilityStatistics;
  DeliverabilityStatisticsResponse: SDK.DeliverabilityStatisticsResponse;
  Bounce: SDK.BounceClassificationCount;
  BounceStatistics: SDK.BounceStatistics;
  BounceStatisticsResponse: SDK.BounceStatisticsResponse;
  DeliveryTimeStatistics: SDK.DeliveryTimeStatistics;
  DeliveryTime: SDK.DeliveryTimeBreakdown;
  DeliveryTimeStatisticsResponse: SDK.DeliveryTimeStatisticsResponse;
  EmailStatisticsTotals: SDK.EmailStatisticsTotals;
  EmailStatistics: SDK.EmailStatistics;
  EmailStatisticsResponse: SDK.EmailStatisticsResponse;
}

type AllWireSchemasHavePublicContracts = Expect<
  Equal<keyof PublicSchemaContracts, keyof WireSchemas>
>;

/**
 * These request models deliberately accept readonly arrays so callers can pass
 * `as const` data without copying it. The generated wire models use mutable
 * arrays for these fields, but JSON serialization does not mutate them.
 */
interface ReadonlyPublicSchemaRefinements {
  CreateAPIKeyRequest: "ip_allow_list is readonly in the public request model";
  UpdateAPIKeyRequest: "ip_allow_list is readonly in the public request model";
  CreateMessageRequest: "attachments and tags are readonly in the public request model";
  CreateTemplateMessageRequest: "attachments and tags are readonly in the public request model";
  CreateConversationMessageRequest: "attachments and tags are readonly in the public request model";
  CreateWebhookRequest: "global webhook domains are readonly in the public request model";
  UpdateWebhookRequest: "domains is readonly in the public request model";
  CreateSMTPCredentialRequest: "global credential domains are readonly in the public request model";
  CreateContactListRequest: "tags is readonly in the public request model";
  UpdateContactListRequest: "tags is readonly in the public request model";
  CreateCampaignRequest: "the audience ID arrays are readonly in the public request model";
  UpdateCampaignRequest: "the audience ID arrays are readonly in the public request model";
  CreateFormRequest: "list_ids and the content arrays are readonly in the public request model";
  UpdateFormRequest: "list_ids and the content arrays are readonly in the public request model";
  FormContentInput: "fields, their options and footer are readonly in the public request model";
  FormFieldInput: "options is readonly in the public request model";
  AutomationDefinition: "triggers, exit_on and steps are readonly in the public definition";
  AutomationConditionGroup: "conditions is readonly in the public definition";
  AutomationNestedConditionGroup: "conditions is readonly in the public definition";
  AutomationConditionConfig: "conditions is readonly in the public definition";
  AutomationEventTrigger: "the filter's conditions are readonly in the public definition";
  AutomationTrigger: "the event trigger's filter conditions are readonly in the public definition";
  AutomationConditionStep: "the config's conditions are readonly in the public definition";
  AutomationWaitForEventConfig: "the filter's conditions are readonly in the public definition";
  AutomationWaitForEventStep: "the filter's conditions are readonly in the public definition";
  AutomationStep: "the condition and wait-for-event steps hold readonly conditions";
  AutomationVersion: "the definition's arrays are readonly in the public model";
  Automation: "the versions' definition arrays are readonly in the public model";
  CreateAutomationRequest: "the definition's arrays are readonly in the public request model";
  UpdateAutomationRequest: "the definition's arrays are readonly in the public request model";
  PreviewAutomationRequest: "the definition's arrays are readonly in the public request model";
  SimulateAutomationRequest: "the definition's arrays are readonly in the public request model";
}

type ReadonlyArrays<Value> = Value extends readonly unknown[]
  ? number extends Value["length"]
    ? readonly ReadonlyArrays<Value[number]>[]
    : { readonly [Index in keyof Value]: ReadonlyArrays<Value[Index]> }
  : Value extends object
    ? { [Key in keyof Value]: ReadonlyArrays<Value[Key]> }
    : Value;

/**
 * The shared pagination envelope accepts both the optional cursors used by
 * PaginationInfo and the required nullable cursors used by contacts. The
 * email statistics response carries the same shared `pagination` envelope.
 */
type PaginationSchema = Extract<
  keyof PublicSchemaContracts,
  "PaginationInfo" | "ContactPagination" | `Paginated${string}Response` | "EmailStatisticsResponse"
>;

type BidirectionalSchema = Exclude<
  keyof PublicSchemaContracts,
  keyof ReadonlyPublicSchemaRefinements | PaginationSchema
>;

type PublicSchemasAssignableToWire = Expect<
  Equal<
    {
      [Schema in BidirectionalSchema]: Extends<PublicSchemaContracts[Schema], WireSchemas[Schema]>;
    },
    { [Schema in BidirectionalSchema]: true }
  >
>;

type WireSchemasAssignableToPublic = Expect<
  Equal<
    {
      [Schema in keyof PublicSchemaContracts]: Extends<
        WireSchemas[Schema],
        PublicSchemaContracts[Schema]
      >;
    },
    { [Schema in keyof PublicSchemaContracts]: true }
  >
>;

type ContactPageFetcherAcceptedBySharedPaginator = Expect<
  Extends<
    (params: SDK.ListContactsParams) => ReturnType<SDK.ContactsClient["list"]>,
    Parameters<typeof paginate<SDK.Contact, SDK.ListContactsParams>>[0]
  >
>;

type ListPageFetchersAcceptedBySharedPaginator = [
  Expect<
    Extends<
      (params: SDK.ListListsParams) => ReturnType<SDK.ListsClient["list"]>,
      Parameters<typeof paginate<SDK.ContactList, SDK.ListListsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListListContactsParams) => ReturnType<SDK.ListContactsClient["list"]>,
      Parameters<typeof paginate<SDK.ListContact, SDK.ListListContactsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListContactListsParams) => ReturnType<SDK.ContactListsClient["list"]>,
      Parameters<typeof paginate<SDK.ListContact, SDK.ListContactListsParams>>[0]
    >
  >,
];

type FormPageFetchersAcceptedBySharedPaginator = [
  Expect<
    Extends<
      (params: SDK.ListFormsParams) => ReturnType<SDK.FormsClient["list"]>,
      Parameters<typeof paginate<SDK.Form, SDK.ListFormsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListFormSignupsParams) => ReturnType<SDK.FormSignupsClient["list"]>,
      Parameters<typeof paginate<SDK.FormSignup, SDK.ListFormSignupsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListConsentRecordsParams) => ReturnType<SDK.ConsentRecordsClient["list"]>,
      Parameters<typeof paginate<SDK.ConsentRecord, SDK.ListConsentRecordsParams>>[0]
    >
  >,
];

type SegmentPageFetchersAcceptedBySharedPaginator = [
  Expect<
    Extends<
      (params: SDK.ListSegmentsParams) => ReturnType<SDK.SegmentsClient["list"]>,
      Parameters<typeof paginate<SDK.Segment, SDK.ListSegmentsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListSegmentContactsParams) => ReturnType<SDK.SegmentContactsClient["list"]>,
      Parameters<typeof paginate<SDK.SegmentContact, SDK.ListSegmentContactsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListContactSegmentsParams) => ReturnType<SDK.ContactSegmentsClient["list"]>,
      Parameters<typeof paginate<SDK.Segment, SDK.ListContactSegmentsParams>>[0]
    >
  >,
];

type AutomationPageFetchersAcceptedBySharedPaginator = [
  Expect<
    Extends<
      (params: SDK.ListEventsParams) => ReturnType<SDK.EventsClient["list"]>,
      Parameters<typeof paginate<SDK.StoredEvent, SDK.ListEventsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListAutomationsParams) => ReturnType<SDK.AutomationsClient["list"]>,
      Parameters<typeof paginate<SDK.Automation, SDK.ListAutomationsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (
        params: SDK.ListAutomationVersionsParams,
      ) => ReturnType<SDK.AutomationVersionsClient["list"]>,
      Parameters<typeof paginate<SDK.AutomationVersion, SDK.ListAutomationVersionsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (params: SDK.ListAutomationRunsParams) => ReturnType<SDK.AutomationRunsClient["list"]>,
      Parameters<typeof paginate<SDK.AutomationRun, SDK.ListAutomationRunsParams>>[0]
    >
  >,
  Expect<
    Extends<
      (
        params: SDK.ListContactAutomationRunsParams,
      ) => ReturnType<SDK.ContactAutomationRunsClient["list"]>,
      Parameters<typeof paginate<SDK.AutomationRun, SDK.ListContactAutomationRunsParams>>[0]
    >
  >,
];

type RefinedPublicSchemasAssignableToWire = Expect<
  Equal<
    {
      [Schema in keyof ReadonlyPublicSchemaRefinements]: Extends<
        PublicSchemaContracts[Schema],
        ReadonlyArrays<WireSchemas[Schema]>
      >;
    },
    { [Schema in keyof ReadonlyPublicSchemaRefinements]: true }
  >
>;

type RefinedWireSchemasAssignableToPublic = Expect<
  Equal<
    {
      [Schema in keyof ReadonlyPublicSchemaRefinements]: Extends<
        WireSchemas[Schema],
        PublicSchemaContracts[Schema]
      >;
    },
    { [Schema in keyof ReadonlyPublicSchemaRefinements]: true }
  >
>;

type CommonSignatures = [
  Expect<Equal<SDK.UUID, string>>,
  Expect<Equal<SDK.ISODateTime, string>>,
  Expect<
    Equal<
      SDK.PaginationParams,
      Readonly<
        | { limit?: number; after?: string; before?: never }
        | { limit?: number; after?: never; before?: string }
      >
    >
  >,
  Expect<
    Equal<SDK.AhaSendPromise<string>["withResponse"], () => Promise<SDK.AhaSendResponse<string>>>
  >,
  Expect<Extends<SDK.AhaSendPromise<string>, Promise<string>>>,
];

type ClientSignatures = [
  Expect<
    Equal<ConstructorParameters<typeof SDK.AhaSendClient>, [options: SDK.AhaSendClientOptions]>
  >,
  Expect<
    Equal<
      SDK.AhaSendClient["ping"],
      (options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.PingResponse>
    >
  >,
  Expect<Equal<SDK.AhaSendClient["messages"], Readonly<SDK.MessagesClient>>>,
  Expect<Equal<SDK.AhaSendClient["domains"], Readonly<SDK.DomainsClient>>>,
  Expect<Equal<SDK.AhaSendClient["apiKeys"], Readonly<SDK.APIKeysClient>>>,
  Expect<Equal<SDK.AhaSendClient["webhooks"], Readonly<SDK.WebhooksClient>>>,
  Expect<Equal<SDK.AhaSendClient["statistics"], Readonly<SDK.StatisticsClient>>>,
  Expect<Equal<SDK.AhaSendClient["contacts"], Readonly<SDK.ContactsClient>>>,
  Expect<Equal<SDK.AhaSendClient["lists"], Readonly<SDK.ListsClient>>>,
  Expect<Equal<SDK.AhaSendClient["forms"], Readonly<SDK.FormsClient>>>,
  Expect<Equal<SDK.AhaSendClient["consentRecords"], Readonly<SDK.ConsentRecordsClient>>>,
  Expect<Equal<SDK.AhaSendClient["segments"], Readonly<SDK.SegmentsClient>>>,
  Expect<Equal<SDK.AhaSendClient["contactFields"], Readonly<SDK.ContactFieldsClient>>>,
  Expect<Equal<SDK.AhaSendClient["events"], Readonly<SDK.EventsClient>>>,
  Expect<Equal<SDK.AhaSendClient["automations"], Readonly<SDK.AutomationsClient>>>,
  Expect<Equal<SDK.AhaSendClient["suppressions"], Readonly<SDK.SuppressionsClient>>>,
  Expect<Equal<SDK.AhaSendClient["routes"], Readonly<SDK.RoutesClient>>>,
  Expect<Equal<SDK.AhaSendClient["accounts"], Readonly<SDK.AccountsClient>>>,
  Expect<Equal<SDK.AhaSendClient["smtpCredentials"], Readonly<SDK.SMTPCredentialsClient>>>,
  Expect<Equal<SDK.AhaSendClient["subAccounts"], Readonly<SDK.SubAccountsClient>>>,
];

type MessageSignatures = [
  Expect<
    Equal<
      SDK.MessagesClient["send"],
      (
        body: SDK.CreateMessageRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.SendMessageResponse>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["sendTemplate"],
      (
        body: SDK.CreateTemplateMessageRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.SendMessageResponse>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["sendConversation"],
      (
        body: SDK.CreateConversationMessageRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.SendMessageResponse>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["list"],
      (
        params?: SDK.ListMessagesParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.MessageSummary>>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["iterate"],
      (
        params?: SDK.ListMessagesParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.MessageSummary, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["get"],
      (messageId: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Message>
    >
  >,
  Expect<
    Equal<
      SDK.MessagesClient["cancel"],
      (messageId: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

type SendMessageResultContracts = [
  Expect<Equal<SDK.SendMessageResult["message_id_header"], string | null | undefined>>,
  Expect<
    Equal<
      SDK.SendMessageResult["message_id_header"],
      WireSchemas["CreateSingleMessageResponse"]["message_id_header"]
    >
  >,
  // Optional: older send responses, and Idempotency-Key replays of them, lack the key.
  Expect<
    Extends<
      {
        object: "message";
        id: string;
        recipient: SDK.Recipient & { name: string };
        status: "queued";
        error: null;
      },
      SDK.SendMessageResult
    >
  >,
];

declare const messageListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.MessageSummary>>;
declare const messageIteratorResult: AsyncGenerator<SDK.MessageSummary, void, undefined>;
declare const sendMessageResult: SDK.AhaSendPromise<SDK.SendMessageResponse>;
declare const messageResult: SDK.AhaSendPromise<SDK.Message>;
declare const messageCancelResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralMessageMock: SDK.MessagesClient = {
  send: () => sendMessageResult,
  sendTemplate: () => sendMessageResult,
  sendConversation: () => sendMessageResult,
  list: () => messageListResult,
  iterate: () => messageIteratorResult,
  get: () => messageResult,
  cancel: () => messageCancelResult,
};

type DomainSignatures = [
  Expect<
    Equal<
      SDK.DomainsClient["list"],
      (
        params?: SDK.ListDomainsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Domain>>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["iterate"],
      (
        params?: SDK.ListDomainsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Domain, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["create"],
      (
        body: SDK.CreateDomainRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.Domain>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["get"],
      (domain: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Domain>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["update"],
      (
        domain: string,
        body: SDK.UpdateDomainRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Domain>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["delete"],
      (domain: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.DomainsClient["checkDns"],
      (domain: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Domain>
    >
  >,
];

declare const domainListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Domain>>;
declare const domainIteratorResult: AsyncGenerator<SDK.Domain, void, undefined>;
declare const domainResult: SDK.AhaSendPromise<SDK.Domain>;
declare const domainDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralDomainMock: SDK.DomainsClient = {
  list: () => domainListResult,
  iterate: () => domainIteratorResult,
  create: () => domainResult,
  get: () => domainResult,
  update: () => domainResult,
  delete: () => domainDeleteResult,
  checkDns: () => domainResult,
};

const createDomainWithDefaultSelector: SDK.CreateDomainRequest = {
  domain: "example.com",
  dkim_selector: null,
};
const createDomainWithCustomSelector: SDK.CreateDomainRequest = {
  domain: "example.net",
  dkim_selector: "selector-1",
};
const updateDomainWithoutSelectorChange: SDK.UpdateDomainRequest = { dkim_selector: null };
const updateDomainClearingSelector: SDK.UpdateDomainRequest = { dkim_selector: "" };
const updateDomainClearingWhitespaceSelector: SDK.UpdateDomainRequest = { dkim_selector: " \t " };

declare const domains: SDK.DomainsClient;
const createdDomainResponse: Promise<SDK.AhaSendResponse<SDK.Domain>> = domains
  .create(createDomainWithDefaultSelector)
  .withResponse();
domains.create(createDomainWithCustomSelector).withResponse();
domains.update("example.com", updateDomainWithoutSelectorChange).withResponse();
domains.update("example.com", updateDomainClearingSelector).withResponse();
const updatedDomainResponse: Promise<SDK.AhaSendResponse<SDK.Domain>> = domains
  .update("example.com", updateDomainClearingWhitespaceSelector)
  .withResponse();

type APIKeySignatures = [
  Expect<
    Equal<
      SDK.APIKeysClient["list"],
      (
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.APIKey>>
    >
  >,
  Expect<
    Equal<
      SDK.APIKeysClient["iterate"],
      (
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.APIKey, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.APIKeysClient["create"],
      (
        body: SDK.CreateAPIKeyRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreatedAPIKey>
    >
  >,
  Expect<
    Equal<
      SDK.APIKeysClient["get"],
      (keyId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.APIKey>
    >
  >,
  Expect<
    Equal<
      SDK.APIKeysClient["update"],
      (
        keyId: SDK.UUID,
        body: SDK.UpdateAPIKeyRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.APIKey>
    >
  >,
  Expect<
    Equal<
      SDK.APIKeysClient["delete"],
      (keyId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const apiKeyListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.APIKey>>;
declare const apiKeyIteratorResult: AsyncGenerator<SDK.APIKey, void, undefined>;
declare const apiKeyResult: SDK.AhaSendPromise<SDK.APIKey>;
declare const createdAPIKeyResult: SDK.AhaSendPromise<SDK.CreatedAPIKey>;
declare const apiKeyDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralAPIKeyMock: SDK.APIKeysClient = {
  list: () => apiKeyListResult,
  iterate: () => apiKeyIteratorResult,
  create: () => createdAPIKeyResult,
  get: () => apiKeyResult,
  update: () => apiKeyResult,
  delete: () => apiKeyDeleteResult,
};

type WebhookSignatures = [
  Expect<
    Equal<
      SDK.WebhooksClient["list"],
      (
        params?: SDK.ListWebhooksParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Webhook>>
    >
  >,
  Expect<
    Equal<
      SDK.WebhooksClient["iterate"],
      (
        params?: SDK.ListWebhooksParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Webhook, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.WebhooksClient["create"],
      (
        body: SDK.CreateWebhookRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreatedWebhook>
    >
  >,
  Expect<
    Equal<
      SDK.WebhooksClient["get"],
      (webhookId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Webhook>
    >
  >,
  Expect<
    Equal<
      SDK.WebhooksClient["update"],
      (
        webhookId: SDK.UUID,
        body: SDK.UpdateWebhookRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Webhook>
    >
  >,
  Expect<
    Equal<
      SDK.WebhooksClient["delete"],
      (webhookId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const webhookListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Webhook>>;
declare const webhookIteratorResult: AsyncGenerator<SDK.Webhook, void, undefined>;
declare const createdWebhookResult: SDK.AhaSendPromise<SDK.CreatedWebhook>;
declare const webhookResult: SDK.AhaSendPromise<SDK.Webhook>;
declare const webhookDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralWebhookMock: SDK.WebhooksClient = {
  list: () => webhookListResult,
  iterate: () => webhookIteratorResult,
  create: () => createdWebhookResult,
  get: () => webhookResult,
  update: () => webhookResult,
  delete: () => webhookDeleteResult,
};

type WebhookHandlerSignatures = [
  Expect<Equal<Parameters<WebhookSDK.ExpressHandler>[0], WebhookSDK.AnyWebhookEvent>>,
  Expect<Equal<Parameters<WebhookSDK.FastifyHandler>[0], WebhookSDK.AnyWebhookEvent>>,
  Expect<Equal<Parameters<WebhookSDK.NextHandler>[0], WebhookSDK.AnyWebhookEvent>>,
];

type WebhookVerifierSignatures = [
  Expect<
    Equal<
      WebhookSDK.WebhookVerifier["verify"],
      (headers: WebhookSDK.WebhookHeadersInput, rawBody: WebhookSDK.WebhookRawBody) => Promise<void>
    >
  >,
  Expect<
    Equal<
      WebhookSDK.WebhookVerifier["parse"],
      (
        headers: WebhookSDK.WebhookHeadersInput,
        rawBody: WebhookSDK.WebhookRawBody,
      ) => Promise<WebhookSDK.AnyWebhookEvent>
    >
  >,
];

const expressHandler: WebhookSDK.ExpressHandler = (event, request, response) => {
  void [event, request, response];
};

const fastifyHandler: WebhookSDK.FastifyHandler = (event, request, reply) => {
  void [event, request, reply];
};

const nextHandler: WebhookSDK.NextHandler = (event, request) => {
  void [event, request];
  return new Response(null, { status: 204 });
};

type StatisticsSignatures = [
  Expect<
    Equal<
      SDK.StatisticsClient["deliverability"],
      (
        params?: SDK.StatisticsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.DeliverabilityStatisticsResponse>
    >
  >,
  Expect<
    Equal<
      SDK.StatisticsClient["bounces"],
      (
        params?: SDK.StatisticsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.BounceStatisticsResponse>
    >
  >,
  Expect<
    Equal<
      SDK.StatisticsClient["deliveryTimes"],
      (
        params?: SDK.StatisticsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.DeliveryTimeStatisticsResponse>
    >
  >,
  Expect<
    Equal<
      SDK.StatisticsClient["emails"],
      (
        params?: SDK.EmailStatisticsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.EmailStatisticsResponse>
    >
  >,
  Expect<
    Equal<
      SDK.StatisticsClient["emailsPages"],
      (
        params?: SDK.EmailStatisticsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.EmailStatisticsResponse, void, undefined>
    >
  >,
  Expect<Equal<SDK.EmailStatisticsResponse["breakdown"], "domain" | null>>,
  Expect<Equal<SDK.EmailStatistics["sender_domain"], string | null>>,
  Expect<Equal<SDK.EmailStatisticsResponse["pagination"], SDK.PaginationMeta>>,
  Expect<Equal<SDK.EmailStatisticsParams["breakdown"], "domain" | undefined>>,
];

declare const deliverabilityStatisticsResult: SDK.AhaSendPromise<SDK.DeliverabilityStatisticsResponse>;
declare const bounceStatisticsResult: SDK.AhaSendPromise<SDK.BounceStatisticsResponse>;
declare const deliveryTimeStatisticsResult: SDK.AhaSendPromise<SDK.DeliveryTimeStatisticsResponse>;
declare const emailStatisticsResult: SDK.AhaSendPromise<SDK.EmailStatisticsResponse>;
declare const emailStatisticsPages: AsyncGenerator<SDK.EmailStatisticsResponse, void, undefined>;

const structuralStatisticsMock: SDK.StatisticsClient = {
  deliverability: () => deliverabilityStatisticsResult,
  bounces: () => bounceStatisticsResult,
  deliveryTimes: () => deliveryTimeStatisticsResult,
  emails: () => emailStatisticsResult,
  emailsPages: () => emailStatisticsPages,
};

type ContactSignatures = [
  Expect<
    Equal<
      SDK.ContactsClient["list"],
      (
        params?: SDK.ListContactsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Contact>>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["iterate"],
      (
        params?: SDK.ListContactsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Contact, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["get"],
      (idOrEmail: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Contact>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["create"],
      (
        body: SDK.CreateContactRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.Contact>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["update"],
      (
        idOrEmail: string,
        body: SDK.UpdateContactRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Contact>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["delete"],
      (idOrEmail: string, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.ContactsClient["batchUpsert"],
      (
        body: SDK.BatchUpsertContactsRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.BatchUpsertContactsResponse>
    >
  >,
];

declare const contactListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Contact>>;
declare const contactIteratorResult: AsyncGenerator<SDK.Contact, void, undefined>;
declare const contactResult: SDK.AhaSendPromise<SDK.Contact>;
declare const contactDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;
declare const contactBatchResult: SDK.AhaSendPromise<SDK.BatchUpsertContactsResponse>;
declare const contactListsPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ListContact>>;
declare const contactListsIteratorResult: AsyncGenerator<SDK.ListContact, void, undefined>;
declare const contactSegmentsPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Segment>>;
declare const contactSegmentsIteratorResult: AsyncGenerator<SDK.Segment, void, undefined>;
declare const contactAutomationRunsPageResult: SDK.AhaSendPromise<
  SDK.PaginatedResponse<SDK.AutomationRun>
>;
declare const contactAutomationRunsIteratorResult: AsyncGenerator<
  SDK.AutomationRun,
  void,
  undefined
>;

const structuralContactListsMock: SDK.ContactListsClient = {
  list: () => contactListsPageResult,
  iterate: () => contactListsIteratorResult,
};

const structuralContactSegmentsMock: SDK.ContactSegmentsClient = {
  list: () => contactSegmentsPageResult,
  iterate: () => contactSegmentsIteratorResult,
};

const structuralContactAutomationRunsMock: SDK.ContactAutomationRunsClient = {
  list: () => contactAutomationRunsPageResult,
  iterate: () => contactAutomationRunsIteratorResult,
};

const structuralContactMock: SDK.ContactsClient = {
  list: () => contactListResult,
  iterate: () => contactIteratorResult,
  get: () => contactResult,
  create: () => contactResult,
  update: () => contactResult,
  delete: () => contactDeleteResult,
  batchUpsert: () => contactBatchResult,
  lists: structuralContactListsMock,
  segments: structuralContactSegmentsMock,
  automationRuns: structuralContactAutomationRunsMock,
};

type ListSignatures = [
  Expect<
    Equal<
      SDK.ListsClient["list"],
      (
        params?: SDK.ListListsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ContactList>>
    >
  >,
  Expect<
    Equal<
      SDK.ListsClient["iterate"],
      (
        params?: SDK.ListListsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.ContactList, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ListsClient["get"],
      (listId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.ContactList>
    >
  >,
  Expect<
    Equal<
      SDK.ListsClient["create"],
      (
        body: SDK.CreateContactListRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.ContactList>
    >
  >,
  Expect<
    Equal<
      SDK.ListsClient["update"],
      (
        listId: SDK.UUID,
        body: SDK.UpdateContactListRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.ContactList>
    >
  >,
  Expect<
    Equal<
      SDK.ListsClient["delete"],
      (listId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.ContactListsClient["list"],
      (
        idOrEmail: string,
        params?: SDK.ListContactListsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ListContact>>
    >
  >,
  Expect<
    Equal<
      SDK.ContactListsClient["iterate"],
      (
        idOrEmail: string,
        params?: SDK.ListContactListsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.ListContact, void, undefined>
    >
  >,
  Expect<Equal<SDK.ListsClient["contacts"], Readonly<SDK.ListContactsClient>>>,
  Expect<Equal<SDK.ContactsClient["lists"], Readonly<SDK.ContactListsClient>>>,
  Expect<
    Equal<
      SDK.ListContactsClient["list"],
      (
        listId: SDK.UUID,
        params?: SDK.ListListContactsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ListContact>>
    >
  >,
  Expect<
    Equal<
      SDK.ListContactsClient["iterate"],
      (
        listId: SDK.UUID,
        params?: SDK.ListListContactsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.ListContact, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ListContactsClient["upsert"],
      (
        listId: SDK.UUID,
        idOrEmail: string,
        body?: SDK.UpsertListContactRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.ListContactAddResult>
    >
  >,
  Expect<
    Equal<
      SDK.ListContactsClient["delete"],
      (
        listId: SDK.UUID,
        idOrEmail: string,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.ListContactsClient["batchAdd"],
      (
        listId: SDK.UUID,
        body: SDK.BatchAddListContactsRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.BatchAddListContactsResponse>
    >
  >,
];

declare const listPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ContactList>>;
declare const listIteratorResult: AsyncGenerator<SDK.ContactList, void, undefined>;
declare const listResult: SDK.AhaSendPromise<SDK.ContactList>;
declare const listDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;
declare const listContactPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ListContact>>;
declare const listContactIteratorResult: AsyncGenerator<SDK.ListContact, void, undefined>;
declare const listContactResult: SDK.AhaSendPromise<SDK.ListContactAddResult>;
declare const listContactBatchResult: SDK.AhaSendPromise<SDK.BatchAddListContactsResponse>;

const structuralListContactMock: SDK.ListContactsClient = {
  list: () => listContactPageResult,
  iterate: () => listContactIteratorResult,
  upsert: () => listContactResult,
  delete: () => listDeleteResult,
  batchAdd: () => listContactBatchResult,
};

const structuralListMock: SDK.ListsClient = {
  list: () => listPageResult,
  iterate: () => listIteratorResult,
  get: () => listResult,
  create: () => listResult,
  update: () => listResult,
  delete: () => listDeleteResult,
  contacts: structuralListContactMock,
};

type FormSignatures = [
  Expect<
    Equal<
      SDK.FormsClient["list"],
      (
        params?: SDK.ListFormsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Form>>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["iterate"],
      (
        params?: SDK.ListFormsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Form, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["create"],
      (
        body: SDK.CreateFormRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["get"],
      (formId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["update"],
      (
        formId: SDK.UUID,
        body: SDK.UpdateFormRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["delete"],
      (formId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["publish"],
      (formId: SDK.UUID, options?: SDK.IdempotencyRequestOptions) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["turnOn"],
      (formId: SDK.UUID, options?: SDK.IdempotencyRequestOptions) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<
    Equal<
      SDK.FormsClient["turnOff"],
      (formId: SDK.UUID, options?: SDK.IdempotencyRequestOptions) => SDK.AhaSendPromise<SDK.Form>
    >
  >,
  Expect<Equal<SDK.FormsClient["signups"], Readonly<SDK.FormSignupsClient>>>,
  Expect<
    Equal<
      SDK.FormSignupsClient["list"],
      (
        formId: SDK.UUID,
        params?: SDK.ListFormSignupsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.FormSignup>>
    >
  >,
  Expect<
    Equal<
      SDK.FormSignupsClient["iterate"],
      (
        formId: SDK.UUID,
        params?: SDK.ListFormSignupsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.FormSignup, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ConsentRecordsClient["list"],
      (
        params?: SDK.ListConsentRecordsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ConsentRecord>>
    >
  >,
  Expect<
    Equal<
      SDK.ConsentRecordsClient["iterate"],
      (
        params?: SDK.ListConsentRecordsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.ConsentRecord, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ConsentRecordsClient["get"],
      (recordId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.ConsentRecord>
    >
  >,
  Expect<Equal<SDK.ContactList["opt_in"], SDK.ListOptIn>>,
  Expect<Equal<SDK.ContactList["form_id"], string | null>>,
  Expect<Equal<SDK.UpsertListContactRequest["consent"], SDK.ListContactConsent | null | undefined>>,
  Expect<Equal<SDK.CreateFormRequest["list_ids"], readonly SDK.UUID[]>>,
  Expect<Equal<SDK.Form["publish"], SDK.FormPublish | null>>,
  // null removes a language in an update; a create has none to remove.
  Expect<
    Equal<
      SDK.UpdateFormRequest["translations"],
      Partial<Record<SDK.FormLanguage, SDK.FormTranslationInput | null>> | undefined
    >
  >,
  Expect<
    Equal<
      SDK.CreateFormRequest["translations"],
      Partial<Record<SDK.FormLanguage, SDK.FormTranslationInput>> | undefined
    >
  >,
  // An ID filter takes no null, which the query would leave out.
  Expect<Equal<SDK.ListConsentRecordsParams["contact_id"], SDK.UUID | undefined>>,
  Expect<Equal<SDK.ListConsentRecordsParams["list_id"], SDK.UUID | undefined>>,
  Expect<Equal<SDK.ListConsentRecordsParams["form_id"], SDK.UUID | undefined>>,
  Expect<Equal<SDK.ListConsentRecordsParams["from_time"], SDK.ISODateTime | undefined>>,
  Expect<Equal<SDK.ListConsentRecordsParams["to_time"], SDK.ISODateTime | undefined>>,
];

declare const formPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Form>>;
declare const formIteratorResult: AsyncGenerator<SDK.Form, void, undefined>;
declare const formResult: SDK.AhaSendPromise<SDK.Form>;
declare const formDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;
declare const formSignupPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.FormSignup>>;
declare const formSignupIteratorResult: AsyncGenerator<SDK.FormSignup, void, undefined>;
declare const consentRecordPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.ConsentRecord>>;
declare const consentRecordIteratorResult: AsyncGenerator<SDK.ConsentRecord, void, undefined>;
declare const consentRecordResult: SDK.AhaSendPromise<SDK.ConsentRecord>;

const structuralFormSignupMock: SDK.FormSignupsClient = {
  list: () => formSignupPageResult,
  iterate: () => formSignupIteratorResult,
};

const structuralFormMock: SDK.FormsClient = {
  list: () => formPageResult,
  iterate: () => formIteratorResult,
  create: () => formResult,
  get: () => formResult,
  update: () => formResult,
  delete: () => formDeleteResult,
  publish: () => formResult,
  turnOn: () => formResult,
  turnOff: () => formResult,
  signups: structuralFormSignupMock,
};

const structuralConsentRecordMock: SDK.ConsentRecordsClient = {
  list: () => consentRecordPageResult,
  iterate: () => consentRecordIteratorResult,
  get: () => consentRecordResult,
};

type SegmentSignatures = [
  Expect<
    Equal<
      SDK.SegmentsClient["list"],
      (
        params?: SDK.ListSegmentsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Segment>>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["iterate"],
      (
        params?: SDK.ListSegmentsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Segment, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["create"],
      (
        body: SDK.CreateSegmentRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.Segment>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["preview"],
      (
        body: SDK.PreviewSegmentRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SegmentPreview>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["get"],
      (segmentId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SegmentDetail>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["update"],
      (
        segmentId: SDK.UUID,
        body: SDK.UpdateSegmentRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Segment>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentsClient["delete"],
      (segmentId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<Equal<SDK.SegmentsClient["contacts"], Readonly<SDK.SegmentContactsClient>>>,
  Expect<Equal<SDK.ContactsClient["segments"], Readonly<SDK.ContactSegmentsClient>>>,
  Expect<
    Equal<
      SDK.SegmentContactsClient["list"],
      (
        segmentId: SDK.UUID,
        params?: SDK.ListSegmentContactsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.SegmentContact>>
    >
  >,
  Expect<
    Equal<
      SDK.SegmentContactsClient["iterate"],
      (
        segmentId: SDK.UUID,
        params?: SDK.ListSegmentContactsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.SegmentContact, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.ContactSegmentsClient["list"],
      (
        idOrEmail: string,
        params?: SDK.ListContactSegmentsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Segment>>
    >
  >,
  Expect<
    Equal<
      SDK.ContactSegmentsClient["iterate"],
      (
        idOrEmail: string,
        params?: SDK.ListContactSegmentsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Segment, void, undefined>
    >
  >,
];

declare const segmentPageResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Segment>>;
declare const segmentIteratorResult: AsyncGenerator<SDK.Segment, void, undefined>;
declare const segmentResult: SDK.AhaSendPromise<SDK.Segment>;
declare const segmentDetailResult: SDK.AhaSendPromise<SDK.SegmentDetail>;
declare const segmentPreviewResult: SDK.AhaSendPromise<SDK.SegmentPreview>;
declare const segmentDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;
declare const segmentContactPageResult: SDK.AhaSendPromise<
  SDK.PaginatedResponse<SDK.SegmentContact>
>;
declare const segmentContactIteratorResult: AsyncGenerator<SDK.SegmentContact, void, undefined>;

const structuralSegmentContactMock: SDK.SegmentContactsClient = {
  list: () => segmentContactPageResult,
  iterate: () => segmentContactIteratorResult,
};

const structuralSegmentMock: SDK.SegmentsClient = {
  list: () => segmentPageResult,
  iterate: () => segmentIteratorResult,
  create: () => segmentResult,
  preview: () => segmentPreviewResult,
  get: () => segmentDetailResult,
  update: () => segmentResult,
  delete: () => segmentDeleteResult,
  contacts: structuralSegmentContactMock,
};

type SuppressionSignatures = [
  Expect<
    Equal<
      SDK.SuppressionsClient["list"],
      (
        params?: SDK.ListSuppressionsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Suppression>>
    >
  >,
  Expect<
    Equal<
      SDK.SuppressionsClient["iterate"],
      (
        params?: SDK.ListSuppressionsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Suppression, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.SuppressionsClient["create"],
      (
        body: SDK.CreateSuppressionRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreateSuppressionResponse>
    >
  >,
  Expect<
    Equal<
      SDK.SuppressionsClient["delete"],
      (
        params: SDK.DeleteSuppressionParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.SuppressionsClient["wipe"],
      (
        params?: SDK.WipeSuppressionsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const suppressionListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Suppression>>;
declare const suppressionIteratorResult: AsyncGenerator<SDK.Suppression, void, undefined>;
declare const createSuppressionResult: SDK.AhaSendPromise<SDK.CreateSuppressionResponse>;
declare const suppressionDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralSuppressionMock: SDK.SuppressionsClient = {
  list: () => suppressionListResult,
  iterate: () => suppressionIteratorResult,
  create: () => createSuppressionResult,
  delete: () => suppressionDeleteResult,
  wipe: () => suppressionDeleteResult,
};

type RouteSignatures = [
  Expect<
    Equal<
      SDK.RoutesClient["list"],
      (
        params?: SDK.ListRoutesParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Route>>
    >
  >,
  Expect<
    Equal<
      SDK.RoutesClient["iterate"],
      (
        params?: SDK.ListRoutesParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.Route, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.RoutesClient["create"],
      (
        body: SDK.CreateRouteRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreatedRoute>
    >
  >,
  Expect<
    Equal<
      SDK.RoutesClient["get"],
      (routeId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Route>
    >
  >,
  Expect<
    Equal<
      SDK.RoutesClient["update"],
      (
        routeId: SDK.UUID,
        body: SDK.UpdateRouteRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Route>
    >
  >,
  Expect<
    Equal<
      SDK.RoutesClient["delete"],
      (routeId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const routeListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.Route>>;
declare const routeIteratorResult: AsyncGenerator<SDK.Route, void, undefined>;
declare const createdRouteResult: SDK.AhaSendPromise<SDK.CreatedRoute>;
declare const routeResult: SDK.AhaSendPromise<SDK.Route>;
declare const routeDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralRouteMock: SDK.RoutesClient = {
  list: () => routeListResult,
  iterate: () => routeIteratorResult,
  create: () => createdRouteResult,
  get: () => routeResult,
  update: () => routeResult,
  delete: () => routeDeleteResult,
};

type AccountSignatures = [
  Expect<
    Equal<
      SDK.AccountsClient["get"],
      (options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.Account>
    >
  >,
  Expect<
    Equal<
      SDK.AccountsClient["update"],
      (
        body: SDK.UpdateAccountRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Account>
    >
  >,
  Expect<
    Equal<
      SDK.AccountsClient["listMembers"],
      (options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.ListAccountMembersResponse>
    >
  >,
  Expect<
    Equal<
      SDK.AccountsClient["addMember"],
      (
        body: SDK.AddAccountMemberRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.UserAccount>
    >
  >,
  Expect<
    Equal<
      SDK.AccountsClient["removeMember"],
      (userId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const accountResult: SDK.AhaSendPromise<SDK.Account>;
declare const accountMembersResult: SDK.AhaSendPromise<SDK.ListAccountMembersResponse>;
declare const accountMemberResult: SDK.AhaSendPromise<SDK.UserAccount>;
declare const successResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralAccountMock: SDK.AccountsClient = {
  get: () => accountResult,
  update: () => accountResult,
  listMembers: () => accountMembersResult,
  addMember: () => accountMemberResult,
  removeMember: () => successResult,
};

type SMTPCredentialSignatures = [
  Expect<
    Equal<
      SDK.SMTPCredentialsClient["list"],
      (
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.SMTPCredential>>
    >
  >,
  Expect<
    Equal<
      SDK.SMTPCredentialsClient["iterate"],
      (
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.SMTPCredential, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.SMTPCredentialsClient["create"],
      (
        body: SDK.CreateSMTPCredentialRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreatedSMTPCredential>
    >
  >,
  Expect<
    Equal<
      SDK.SMTPCredentialsClient["get"],
      (
        credentialId: SDK.UUID,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SMTPCredential>
    >
  >,
  Expect<
    Equal<
      SDK.SMTPCredentialsClient["delete"],
      (
        credentialId: SDK.UUID,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const smtpCredentialListResult: SDK.AhaSendPromise<
  SDK.PaginatedResponse<SDK.SMTPCredential>
>;
declare const smtpCredentialIteratorResult: AsyncGenerator<SDK.SMTPCredential, void, undefined>;
declare const createdSMTPCredentialResult: SDK.AhaSendPromise<SDK.CreatedSMTPCredential>;
declare const smtpCredentialResult: SDK.AhaSendPromise<SDK.SMTPCredential>;
declare const smtpCredentialDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralSMTPCredentialMock: SDK.SMTPCredentialsClient = {
  list: () => smtpCredentialListResult,
  iterate: () => smtpCredentialIteratorResult,
  create: () => createdSMTPCredentialResult,
  get: () => smtpCredentialResult,
  delete: () => smtpCredentialDeleteResult,
};

type SubAccountSignatures = [
  Expect<
    Equal<
      SDK.SubAccountsClient["list"],
      (
        params?: SDK.ListSubAccountsParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.SubAccount>>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["iterate"],
      (
        params?: SDK.ListSubAccountsParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.SubAccount, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["create"],
      (
        body: SDK.CreateSubAccountRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.SubAccount>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["usage"],
      (options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SubAccountUsageResponse>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["get"],
      (subAccountId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SubAccount>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["update"],
      (
        subAccountId: SDK.UUID,
        body: SDK.UpdateSubAccountRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SubAccount>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["delete"],
      (
        subAccountId: SDK.UUID,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["suspend"],
      (
        subAccountId: SDK.UUID,
        body: SDK.SuspendSubAccountRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SubAccount>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["unsuspend"],
      (subAccountId: SDK.UUID, options?: SDK.RequestOptions) => SDK.AhaSendPromise<SDK.SubAccount>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountsClient["unpauseDomain"],
      (
        subAccountId: SDK.UUID,
        domain: string,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.Domain>
    >
  >,
  Expect<Equal<SDK.SubAccountsClient["apiKeys"], Readonly<SDK.SubAccountAPIKeysClient>>>,
];

type SubAccountAPIKeySignatures = [
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["list"],
      (
        subAccountId: SDK.UUID,
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.APIKey>>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["iterate"],
      (
        subAccountId: SDK.UUID,
        params?: SDK.PaginationParams,
        options?: SDK.RequestOptions,
      ) => AsyncGenerator<SDK.APIKey, void, undefined>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["create"],
      (
        subAccountId: SDK.UUID,
        body: SDK.CreateAPIKeyRequest,
        options?: SDK.IdempotencyRequestOptions,
      ) => SDK.AhaSendPromise<SDK.CreatedAPIKey>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["get"],
      (
        subAccountId: SDK.UUID,
        keyId: SDK.UUID,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.APIKey>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["update"],
      (
        subAccountId: SDK.UUID,
        keyId: SDK.UUID,
        body: SDK.UpdateAPIKeyRequest,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.APIKey>
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountAPIKeysClient["delete"],
      (
        subAccountId: SDK.UUID,
        keyId: SDK.UUID,
        options?: SDK.RequestOptions,
      ) => SDK.AhaSendPromise<SDK.SuccessResponse>
    >
  >,
];

declare const subAccountListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.SubAccount>>;
declare const subAccountIteratorResult: AsyncGenerator<SDK.SubAccount, void, undefined>;
declare const subAccountResult: SDK.AhaSendPromise<SDK.SubAccount>;
declare const subAccountUsageResult: SDK.AhaSendPromise<SDK.SubAccountUsageResponse>;
declare const subAccountDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;
declare const subAccountDomainResult: SDK.AhaSendPromise<SDK.Domain>;
declare const subAccountAPIKeyListResult: SDK.AhaSendPromise<SDK.PaginatedResponse<SDK.APIKey>>;
declare const subAccountAPIKeyIteratorResult: AsyncGenerator<SDK.APIKey, void, undefined>;
declare const createdSubAccountAPIKeyResult: SDK.AhaSendPromise<SDK.CreatedAPIKey>;
declare const subAccountAPIKeyResult: SDK.AhaSendPromise<SDK.APIKey>;
declare const subAccountAPIKeyDeleteResult: SDK.AhaSendPromise<SDK.SuccessResponse>;

const structuralSubAccountAPIKeyMock: SDK.SubAccountAPIKeysClient = {
  list: () => subAccountAPIKeyListResult,
  iterate: () => subAccountAPIKeyIteratorResult,
  create: () => createdSubAccountAPIKeyResult,
  get: () => subAccountAPIKeyResult,
  update: () => subAccountAPIKeyResult,
  delete: () => subAccountAPIKeyDeleteResult,
};

const structuralSubAccountMock: SDK.SubAccountsClient = {
  list: () => subAccountListResult,
  iterate: () => subAccountIteratorResult,
  create: () => subAccountResult,
  usage: () => subAccountUsageResult,
  get: () => subAccountResult,
  update: () => subAccountResult,
  delete: () => subAccountDeleteResult,
  suspend: () => subAccountResult,
  unsuspend: () => subAccountResult,
  unpauseDomain: () => subAccountDomainResult,
  apiKeys: structuralSubAccountAPIKeyMock,
};

type ClientResourceSurface = Pick<
  SDK.AhaSendClient,
  | "messages"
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

const structuralClientMock: ClientResourceSurface = {
  messages: structuralMessageMock,
  domains: structuralDomainMock,
  apiKeys: structuralAPIKeyMock,
  webhooks: structuralWebhookMock,
  statistics: structuralStatisticsMock,
  contacts: structuralContactMock,
  lists: structuralListMock,
  segments: structuralSegmentMock,
  suppressions: structuralSuppressionMock,
  routes: structuralRouteMock,
  accounts: structuralAccountMock,
  smtpCredentials: structuralSMTPCredentialMock,
  subAccounts: structuralSubAccountMock,
};

type RefinementContracts = [
  Expect<Equal<SDK.CreateMessageRequest["recipients"], readonly SDK.Recipient[]>>,
  Expect<Equal<SDK.CreateConversationMessageRequest["to"], readonly SDK.Address[]>>,
  Expect<Equal<SDK.CreateConversationMessageRequest["cc"], readonly SDK.Address[] | undefined>>,
  Expect<Equal<SDK.CreateMessageRequest["attachments"], readonly SDK.Attachment[] | undefined>>,
  Expect<Equal<SDK.CreateMessageRequest["tags"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CreateTemplateMessageRequest["recipients"], readonly SDK.Recipient[]>>,
  Expect<
    Equal<SDK.CreateTemplateMessageRequest["attachments"], readonly SDK.Attachment[] | undefined>
  >,
  Expect<Equal<SDK.CreateTemplateMessageRequest["tags"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CreateAPIKeyRequest["scopes"], readonly string[]>>,
  Expect<Equal<{} extends SDK.UpdateAPIKeyRequest ? true : false, false>>,
  Expect<
    Equal<
      {
        label: null;
        scopes: null;
        ip_allow_list: null;
      } extends SDK.UpdateAPIKeyRequest
        ? true
        : false,
      false
    >
  >,
  Expect<Extends<{ label: string }, SDK.UpdateAPIKeyRequest>>,
  Expect<Extends<{ scopes: readonly string[] }, SDK.UpdateAPIKeyRequest>>,
  Expect<Extends<{ ip_allow_list: readonly string[] }, SDK.UpdateAPIKeyRequest>>,
  Expect<
    Equal<Extract<SDK.CreateWebhookRequest, { scope: "scoped" }>["domains"], readonly string[]>
  >,
  Expect<
    Equal<
      Extract<SDK.CreateWebhookRequest, { scope: "global" }>["domains"],
      readonly string[] | null | undefined
    >
  >,
  Expect<
    Equal<
      Extract<SDK.CreateSMTPCredentialRequest, { scope: "scoped" }>["domains"],
      readonly string[]
    >
  >,
  Expect<
    Equal<
      Extract<SDK.CreateSMTPCredentialRequest, { scope: "global" }>["domains"],
      readonly string[] | null | undefined
    >
  >,
  Expect<Equal<{} extends SDK.UpdateSubAccountRequest ? true : false, false>>,
  Expect<Equal<{ name: null } extends SDK.UpdateSubAccountRequest ? true : false, false>>,
  Expect<Extends<{ name: string }, SDK.UpdateSubAccountRequest>>,
  Expect<
    Equal<
      SDK.SubAccountUsageResponse["allocation_method"],
      WireSchemas["SubAccountUsageResponse"]["allocation_method"]
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountUsageResponse["parent"],
      SDK.SubAccountUsageBreakdown & { account_id: SDK.UUID }
    >
  >,
  Expect<
    Equal<
      SDK.SubAccountUsageResponse["sub_accounts"],
      Array<SDK.SubAccountUsageBreakdown & { account_id: SDK.UUID; name: string }>
    >
  >,
  Expect<Equal<Awaited<ReturnType<SDK.APIKeysClient["create"]>>, SDK.CreatedAPIKey>>,
  Expect<Equal<Awaited<ReturnType<SDK.SubAccountAPIKeysClient["create"]>>, SDK.CreatedAPIKey>>,
  Expect<Equal<Awaited<ReturnType<SDK.RoutesClient["create"]>>, SDK.CreatedRoute>>,
  Expect<Equal<Awaited<ReturnType<SDK.WebhooksClient["create"]>>, SDK.CreatedWebhook>>,
  Expect<
    Equal<Awaited<ReturnType<SDK.SMTPCredentialsClient["create"]>>, SDK.CreatedSMTPCredential>
  >,
  Expect<Equal<{} extends SDK.UpdateContactListRequest ? true : false, true>>,
  Expect<
    Equal<
      { name: null; description: null; tags: null } extends SDK.UpdateContactListRequest
        ? true
        : false,
      true
    >
  >,
  Expect<Extends<{ description: ""; tags: readonly [] }, SDK.UpdateContactListRequest>>,
  Expect<Equal<SDK.CreateContactListRequest["tags"], readonly string[] | null | undefined>>,
  Expect<Equal<{} extends SDK.CreateContactListRequest ? true : false, false>>,
  Expect<
    Equal<Parameters<SDK.ListContactsClient["upsert"]>[2], SDK.UpsertListContactRequest | undefined>
  >,
  Expect<Equal<{} extends SDK.UpsertListContactRequest ? true : false, true>>,
  Expect<
    Equal<
      { subscription_status: "complained" } extends SDK.UpsertListContactRequest ? true : false,
      false
    >
  >,
  Expect<
    Equal<
      SDK.ListContact["subscription_status"],
      "unconfirmed" | "confirmed" | "unsubscribed" | "complained"
    >
  >,
  Expect<Equal<SDK.ContactList["contact_count"], number>>,
  Expect<Equal<"contact_count" extends keyof SDK.EmbeddedContactList ? true : false, false>>,
  Expect<Equal<SDK.ListContact["list"], SDK.EmbeddedContactList | undefined>>,
  Expect<Equal<SDK.ListContact["contact"], SDK.Contact | undefined>>,
  Expect<
    Equal<
      SDK.BatchListContactResult["outcome"],
      "added" | "already_member" | "not_found" | "invalid"
    >
  >,
  Expect<Equal<SDK.ListListContactsParams["include_contacts"], boolean | undefined>>,
  Expect<
    Equal<SDK.SegmentDefinition["conditions"], readonly (SDK.SegmentCondition | SDK.SegmentGroup)[]>
  >,
  Expect<Equal<SDK.SegmentGroup["conditions"], readonly SDK.SegmentCondition[]>>,
  Expect<
    Equal<SDK.SegmentConditionValue, string | number | boolean | null | SDK.SegmentCampaignCount>
  >,
  Expect<Equal<SDK.SegmentDetail["marketable_count"], number | null>>,
  Expect<Equal<SDK.UpdateSegmentRequest["definition"], SDK.SegmentDefinition | null | undefined>>,
  Expect<Equal<SDK.CreateCampaignRequest["list_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CreateCampaignRequest["segment_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CreateCampaignRequest["exclude_list_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CreateCampaignRequest["exclude_segment_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.UpdateCampaignRequest["list_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.UpdateCampaignRequest["segment_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.UpdateCampaignRequest["exclude_list_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.UpdateCampaignRequest["exclude_segment_ids"], readonly string[] | undefined>>,
  Expect<Equal<SDK.CampaignRecipient["list_name"], string | null>>,
  Expect<Equal<SDK.CampaignRecipient["segment_id"], string | null>>,
  Expect<Equal<SDK.CampaignRecipient["segment_name"], string | null>>,
  Expect<Equal<SDK.DeliveryAttempt["report_message_id"], string | undefined>>,
  Expect<Equal<"secret_key" extends keyof SDK.APIKey ? true : false, false>>,
  Expect<Equal<"secret" extends keyof SDK.Route ? true : false, false>>,
  Expect<Equal<"secret" extends keyof SDK.Webhook ? true : false, false>>,
  Expect<Equal<"password" extends keyof SDK.SMTPCredential ? true : false, false>>,
];

declare const operations: OperationExecutor;

const readonlyAttachments: readonly SDK.Attachment[] = [
  { data: "hello", content_type: "text/plain", file_name: "hello.txt" },
];
const readonlyTags: readonly string[] = ["transactional"];
const readonlyRecipients: readonly SDK.Recipient[] = [{ email: "recipient@example.com" }];
const readonlyAddresses: readonly SDK.Address[] = [{ email: "recipient@example.com" }];
const messageBody: SDK.CreateMessageRequest = {
  from: { email: "sender@example.com" },
  recipients: readonlyRecipients,
  subject: "Readonly message",
  attachments: readonlyAttachments,
  tags: readonlyTags,
};
const templateMessageBody: SDK.CreateTemplateMessageRequest = {
  template_id: "33333333-3333-4333-8333-333333333333",
  recipients: readonlyRecipients,
  attachments: readonlyAttachments,
  tags: readonlyTags,
};
const conversationBody: SDK.CreateConversationMessageRequest = {
  from: { email: "sender@example.com" },
  to: readonlyAddresses,
  subject: "Readonly conversation",
  attachments: readonlyAttachments,
  tags: readonlyTags,
};
const readonlyWebhookDomains: readonly string[] = ["example.com"];
const createWebhookBody: SDK.CreateWebhookRequest = {
  name: "Readonly webhook",
  url: "https://hooks.example.com/ahasend",
  scope: "scoped",
  domains: readonlyWebhookDomains,
};
const updateWebhookDomains: readonly string[] = ["example.com", "example.net"];
const updateWebhookBody: SDK.UpdateWebhookRequest = { domains: updateWebhookDomains };
const readonlySMTPDomains: readonly string[] = ["example.com"];
const smtpBody: SDK.CreateSMTPCredentialRequest = {
  name: "Readonly SMTP credential",
  scope: "scoped",
  domains: readonlySMTPDomains,
};
const createAPIKeyBody: SDK.CreateAPIKeyRequest = {
  label: "Readonly API key",
  scopes: ["messages:send:all"],
  ip_allow_list: ["203.0.113.0/24"],
};
const updateAPIKeyBody: SDK.UpdateAPIKeyRequest = { ip_allow_list: [] };

const pingExecution: SDK.AhaSendPromise<SDK.SuccessResponse> = operations.execute("ping", {});
const messageExecution: SDK.AhaSendPromise<SDK.SendMessageResponse> = operations.execute(
  "createMessage",
  { path: { account_id: "22222222-2222-4222-8222-222222222222" }, body: messageBody },
);
operations.execute("createTemplateMessage", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  body: templateMessageBody,
});
operations.execute("createConversationMessage", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  body: conversationBody,
});
operations.execute("createWebhook", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  body: createWebhookBody,
});
operations.execute("updateWebhook", {
  path: { account_id: "22222222-2222-4222-8222-222222222222", webhook_id: "webhook-id" },
  body: updateWebhookBody,
});
operations.execute("createSMTPCredential", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  body: smtpBody,
});
operations.execute("createAPIKey", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  body: createAPIKeyBody,
});
operations.execute("updateAPIKey", {
  path: { account_id: "22222222-2222-4222-8222-222222222222", key_id: "key-id" },
  body: updateAPIKeyBody,
});

// @ts-expect-error Body-bearing operations require their generated request body.
operations.execute("createMessage", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
});
operations.execute("ping", {
  // @ts-expect-error Bodyless operations do not accept a request body.
  body: {},
});
operations.execute("createWebhook", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  // Scoped domains are typed as a plain array so runtime-built lists assign;
  // emptiness is rejected by assertNonEmptyArray at the resource boundary.
  body: {
    name: "Invalid empty scoped webhook",
    url: "https://hooks.example.com/ahasend",
    scope: "scoped",
    domains: [],
  },
});
operations.execute("createSMTPCredential", {
  path: { account_id: "22222222-2222-4222-8222-222222222222" },
  // Emptiness is rejected at runtime; see assertNonEmptyArray.
  body: {
    name: "Invalid empty scoped SMTP credential",
    scope: "scoped",
    domains: [],
  },
});

declare const client: SDK.AhaSendClient;
declare const dualCursor: { readonly limit: 10; readonly after: "next"; readonly before: "prev" };

// Every paginated list and iterator accepts limit with either cursor direction.
client.messages.list({ limit: 10, after: "next", status: "queued" });
client.messages.list({ limit: 10, before: "prev", sender: "sender@example.com" });
client.messages.iterate({ limit: 10, after: "next", recipient: "to@example.com" });
client.messages.iterate({ limit: 10, before: "prev", tags: "transactional" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.messages.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.messages.iterate(dualCursor);

client.domains.list({ limit: 10, after: "next", dns_valid: true });
client.domains.list({ limit: 10, before: "prev", dns_valid: false });
client.domains.iterate({ limit: 10, after: "next", dns_valid: true });
client.domains.iterate({ limit: 10, before: "prev", dns_valid: false });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.domains.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.domains.iterate(dualCursor);

client.apiKeys.list({ limit: 10, after: "next" });
client.apiKeys.list({ limit: 10, before: "prev" });
client.apiKeys.iterate({ limit: 10, after: "next" });
client.apiKeys.iterate({ limit: 10, before: "prev" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.apiKeys.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.apiKeys.iterate(dualCursor);

client.webhooks.list({ limit: 10, after: "next", enabled: true });
client.webhooks.list({ limit: 10, before: "prev", on_delivered: true });
client.webhooks.iterate({ limit: 10, after: "next", on_bounced: true });
client.webhooks.iterate({ limit: 10, before: "prev", on_clicked: true });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.webhooks.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.webhooks.iterate(dualCursor);

client.suppressions.list({ limit: 10, after: "next", domain: "example.com" });
client.suppressions.list({ limit: 10, before: "prev", email: "blocked@example.com" });
client.suppressions.iterate({ limit: 10, after: "next", from_time: "2026-01-01T00:00:00Z" });
client.suppressions.iterate({ limit: 10, before: "prev", to_time: "2026-02-01T00:00:00Z" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.suppressions.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.suppressions.iterate(dualCursor);

client.routes.list({ limit: 10, after: "next", domain: "example.com" });
client.routes.list({ limit: 10, before: "prev", domain: "example.net" });
client.routes.iterate({ limit: 10, after: "next", domain: "example.com" });
client.routes.iterate({ limit: 10, before: "prev", domain: "example.net" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.routes.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.routes.iterate(dualCursor);

client.smtpCredentials.list({ limit: 10, after: "next" });
client.smtpCredentials.list({ limit: 10, before: "prev" });
client.smtpCredentials.iterate({ limit: 10, after: "next" });
client.smtpCredentials.iterate({ limit: 10, before: "prev" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.smtpCredentials.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.smtpCredentials.iterate(dualCursor);

client.subAccounts.list({ limit: 10, after: "next" });
client.subAccounts.list({ limit: 10, before: "prev" });
client.subAccounts.iterate({ limit: 10, after: "next" });
client.subAccounts.iterate({ limit: 10, before: "prev" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.subAccounts.list(dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.subAccounts.iterate(dualCursor);

client.subAccounts.apiKeys.list("sub_account", { limit: 10, after: "next" });
client.subAccounts.apiKeys.list("sub_account", { limit: 10, before: "prev" });
client.subAccounts.apiKeys.iterate("sub_account", { limit: 10, after: "next" });
client.subAccounts.apiKeys.iterate("sub_account", { limit: 10, before: "prev" });
// @ts-expect-error Pagination cursors are mutually exclusive.
client.subAccounts.apiKeys.list("sub_account", dualCursor);
// @ts-expect-error Pagination cursors are mutually exclusive.
client.subAccounts.apiKeys.iterate("sub_account", dualCursor);

// Keep compile-only contracts referenced under noUnusedLocals configurations.
export type DeclarationContracts = [
  AllWireSchemasHavePublicContracts,
  CommonSignatures,
  ClientSignatures,
  MessageSignatures,
  SendMessageResultContracts,
  DomainSignatures,
  APIKeySignatures,
  WebhookSignatures,
  WebhookHandlerSignatures,
  StatisticsSignatures,
  ContactSignatures,
  ListSignatures,
  SuppressionSignatures,
  RouteSignatures,
  AccountSignatures,
  SMTPCredentialSignatures,
  SubAccountSignatures,
  SubAccountAPIKeySignatures,
  RefinementContracts,
  AutomationPageFetchersAcceptedBySharedPaginator,
  FormPageFetchersAcceptedBySharedPaginator,
  FormSignatures,
  typeof structuralFormMock,
  typeof structuralConsentRecordMock,
  typeof structuralMessageMock,
  typeof structuralAPIKeyMock,
  typeof structuralWebhookMock,
  typeof structuralRouteMock,
  typeof structuralAccountMock,
  typeof structuralStatisticsMock,
  typeof structuralContactMock,
  typeof structuralListMock,
  typeof structuralSubAccountMock,
  typeof structuralSubAccountAPIKeyMock,
  typeof structuralClientMock,
  typeof expressHandler,
  typeof fastifyHandler,
  typeof nextHandler,
  typeof pingExecution,
  typeof messageExecution,
  DomainRequestOptions,
  APIKeyRequestOptions,
  ListMembersParams,
];

// Optional members admit `undefined` explicitly. JSON has no `undefined`, so
// "absent" and "present but undefined" are the same value on the wire — but
// under `exactOptionalPropertyTypes` (which this SDK and a growing number of
// consumers enable) a bare `?: T` rejects the ordinary case of forwarding a
// value that is already `T | undefined`. These pin the ergonomics so the
// generator cannot silently drop the suffix again.
declare const partialTemplate: { html: string | undefined; text: string | undefined };
declare const optionalCursor: string | undefined;

const optionalRequestFields: SDK.CreateMessageRequest = {
  from: { email: "sender@example.com" },
  recipients: [{ email: "recipient@example.com" }],
  subject: "Optional content forwarded straight through",
  html_content: partialTemplate.html,
  text_content: partialTemplate.text,
};

// The manual cursor loop exactly as the docs present it.
const documentedCursorPage: SDK.ListDomainsParams = { limit: 100, after: optionalCursor };
const documentedBackwardPage: SDK.ListMessagesParams = { limit: 100, before: optionalCursor };

// Real assignability checks, not `undefined extends T[K]` — indexed access on
// an optional property always includes `undefined`, so that form is a tautology
// and passes with or without the explicit suffix. Assigning a literal whose
// property IS `undefined` is what `exactOptionalPropertyTypes` actually governs.
const explicitlyUndefinedBody: SDK.CreateMessageRequest = {
  from: { email: "sender@example.com" },
  recipients: [{ email: "recipient@example.com" }],
  subject: "Explicit undefined optionals",
  html_content: undefined,
  text_content: undefined,
  attachments: undefined,
};

const explicitlyUndefinedOptions: SDK.ClientOptions = {
  apiKey: "aha-sk-test",
  baseUrl: undefined,
  timeoutMs: undefined,
  userAgent: undefined,
};

const explicitlyUndefinedRetry: SDK.RetryConfig = {
  maxRetries: undefined,
  baseDelayMs: undefined,
};

const explicitlyUndefinedListParams: SDK.ListMessagesParams = {
  limit: undefined,
  after: undefined,
  status: undefined,
};

type OptionalUndefinedContracts = [
  // Cursor exclusivity survives the widening.
  Expect<Equal<{ after: "a"; before: "b" } extends SDK.PaginationParams ? true : false, false>>,
  // Response types stay bare: widening them would break assigning an SDK
  // response into a consumer's own interface, `"k" in obj` narrowing, and
  // `Required<T>`.
  Expect<
    Equal<
      { has_more: true; next_cursor: undefined } extends SDK.PaginationMeta ? true : false,
      false
    >
  >,
];

export type TypeSurfaceContracts = [
  ContactPageFetcherAcceptedBySharedPaginator,
  ListPageFetchersAcceptedBySharedPaginator,
  OptionalUndefinedContracts,
  typeof explicitlyUndefinedBody,
  typeof explicitlyUndefinedOptions,
  typeof explicitlyUndefinedRetry,
  typeof explicitlyUndefinedListParams,
  typeof optionalRequestFields,
  typeof documentedCursorPage,
  typeof documentedBackwardPage,
];
