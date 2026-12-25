import type { OperationExecutor } from "../operations.js";
import { paginate } from "../pagination.js";
import type {
  AhaSendPromise,
  IdempotencyRequestOptions,
  ISODateTime,
  PaginatedResponse,
  PaginationParams,
  RequestOptions,
  SuccessResponse,
  UUID,
} from "../types/common.js";
import {
  assertNonEmptyArray,
  createFrozenFacade,
  forwardOptions,
  forwardWithIdempotency,
} from "./_helpers.js";
import { createContactAutomationRunsClient } from "./contact-automation-runs.js";
import type { ContactAutomationRunsClient } from "./contact-automation-runs.js";
import { createContactListsClient } from "./contact-lists.js";
import type { ContactListsClient } from "./contact-lists.js";
import { createContactSegmentsClient } from "./contact-segments.js";
import type { ContactSegmentsClient } from "./contact-segments.js";

/** A recursively nested JSON value returned from a legacy contact attribute. */
export type ContactJSONValue =
  | null
  | boolean
  | number
  | string
  | ContactJSONValue[]
  | { [key: string]: ContactJSONValue };

/**
 * A non-null value written to a contact attribute. The type of the account's
 * contact field with the attribute's key picks the accepted form: a string, a
 * finite number, a boolean, a strict `YYYY-MM-DD` date string, or an RFC3339
 * timestamp string.
 */
export type CanonicalContactAttributeValue = string | number | boolean;

/** An account-global contact and its subscription, validation, and attribute state. */
export interface Contact {
  object: "contact";
  id: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  email: string;
  /** Your own ID for the contact, unique in the account; `null` when it has none. */
  external_id: string | null;
  first_name: string;
  last_name: string;
  /**
   * The contact's language as a base language code, such as `de`, or `null` when the contact has
   * no language. The pages that a recipient opens from an email, such as the unsubscribe page, use
   * it before the language of the browser and the default language of the page.
   */
  language: string | null;
  status: "enabled" | "disabled" | "blocked";
  status_reason: string;
  unsubscribed: boolean;
  unsubscribed_at: ISODateTime | null;
  attributes: Record<string, ContactJSONValue>;
  validation_status: "unvalidated" | "valid" | "invalid" | "risky" | "unknown";
  last_validated_at: ISODateTime | null;
}

/** Fields accepted when creating one contact. Attribute members cannot be null. */
export interface CreateContactRequest {
  email: string;
  /**
   * Your own ID for the contact, at most 255 characters, unique in the account and stored as given.
   * An empty string, `null` or leaving it out creates the contact without one. An ID that another
   * contact has answers 409.
   */
  external_id?: string | null | undefined;
  first_name?: string | null | undefined;
  last_name?: string | null | undefined;
  /**
   * The contact's language: a language tag such as `de` or `de-AT`, or the English or native name
   * of a language such as `German` or `Deutsch`. The API stores the base language code, `de`. An
   * empty string, `null` or leaving it out gives the contact no language. `attributes.language` is
   * another name for this field; when both are set, they must give the same language.
   */
  language?: string | null | undefined;
  status?: "enabled" | "disabled" | "blocked" | null | undefined;
  status_reason?: string | null | undefined;
  unsubscribed?: boolean | null | undefined;
  attributes?: Record<string, CanonicalContactAttributeValue> | null | undefined;
}

/** Partial contact changes. A null attribute member removes the stored attribute. */
export interface UpdateContactRequest {
  email?: string | null | undefined;
  /**
   * Your own ID for the contact, at most 255 characters, unique in the account. An empty string
   * removes it; `null` or leaving it out leaves it as it is. An ID that another contact has answers
   * 409 to an update. In a batch upsert it fails only that input, as does an ID that another input
   * of the batch has, and the batch answers 200.
   */
  external_id?: string | null | undefined;
  first_name?: string | null | undefined;
  last_name?: string | null | undefined;
  /**
   * The contact's language, as in {@link CreateContactRequest.language}. An empty string removes
   * it; `null` or leaving it out leaves it as it is, and gives a new contact in a batch upsert no
   * language.
   */
  language?: string | null | undefined;
  status?: "enabled" | "disabled" | "blocked" | null | undefined;
  status_reason?: string | null | undefined;
  unsubscribed?: boolean | null | undefined;
  attributes?: Record<string, CanonicalContactAttributeValue | null> | null | undefined;
}

/** One ordered create-or-update input in a synchronous contact batch. */
export interface BatchUpsertContactInput extends UpdateContactRequest {
  email: string;
}

/** A synchronous batch of one through 1,000 contact upserts. */
export interface BatchUpsertContactsRequest {
  data: ReadonlyArray<BatchUpsertContactInput>;
}

/** One position-preserving result from a contact batch upsert. */
export interface BatchContactResult {
  position: number;
  email: string;
  outcome: "created" | "updated" | "failed";
  contact?: Contact;
  reason?: string;
}

/** Counts and ordered outcomes returned from a synchronous contact batch upsert. */
export interface BatchUpsertContactsResponse {
  object: "list";
  created: number;
  updated: number;
  failed: number;
  data: BatchContactResult[];
}

/** Filters and cursor controls accepted by the contact list operation. */
export type ListContactsParams = PaginationParams & {
  email?: string | undefined;
  /** The contact with exactly this external ID. */
  external_id?: string | undefined;
  status?: "enabled" | "disabled" | "blocked" | undefined;
  subscribed?: boolean | undefined;
  from_time?: ISODateTime | undefined;
  to_time?: ISODateTime | undefined;
};

/** Manage account-global contacts and their subscription state. */
export interface ContactsClient {
  /** Fetch one newest-first page of contacts using mutually exclusive cursors. */
  list(
    params?: ListContactsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<Contact>>;

  /** Iterate through every matching contact, fetching cursor pages lazily. */
  iterate(
    params?: ListContactsParams,
    options?: RequestOptions,
  ): AsyncGenerator<Contact, void, undefined>;

  /** Retrieve one contact by UUID or raw email; the SDK encodes the path segment once. */
  get(idOrEmail: string, options?: RequestOptions): AhaSendPromise<Contact>;

  /**
   * Create an account-global contact without list membership. An email that the account has, or an
   * `external_id` that another contact has, answers 409 (`AhaSendConflictError`).
   */
  create(body: CreateContactRequest, options?: IdempotencyRequestOptions): AhaSendPromise<Contact>;

  /**
   * Partially update one contact by UUID or raw email. A new email or an `external_id` that another
   * contact has answers 409 (`AhaSendConflictError`).
   */
  update(
    idOrEmail: string,
    body: UpdateContactRequest,
    options?: RequestOptions,
  ): AhaSendPromise<Contact>;

  /**
   * Permanently delete one contact and its contact history, its automation runs included. A
   * background job then removes the contact's stored events. The contact's consent records stay,
   * as the proof of its consent; delete them on the consent records page of the dashboard.
   */
  delete(idOrEmail: string, options?: RequestOptions): AhaSendPromise<SuccessResponse>;

  /**
   * Synchronously create or update one through 1,000 contacts in input order. Inputs that share an
   * email or an `external_id` all fail, and so does an input whose `external_id` another contact
   * has; the other inputs are applied.
   */
  batchUpsert(
    body: BatchUpsertContactsRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<BatchUpsertContactsResponse>;

  /** Read the lists one contact is on. Authorization requires `lists:read`. */
  readonly lists: Readonly<ContactListsClient>;

  /**
   * Read the segments one contact is a member of. Authorization requires `segments:read` and
   * `contacts:read`.
   */
  readonly segments: Readonly<ContactSegmentsClient>;

  /**
   * Read the automation runs of one contact. Authorization requires `automations:read` and
   * `contacts:read`.
   */
  readonly automationRuns: Readonly<ContactAutomationRunsClient>;
}

class ContactsClientImplementation implements ContactsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;
  readonly #lists: Readonly<ContactListsClient>;
  readonly #segments: Readonly<ContactSegmentsClient>;
  readonly #automationRuns: Readonly<ContactAutomationRunsClient>;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
    this.#lists = createFrozenFacade(createContactListsClient(operations, accountId));
    this.#segments = createFrozenFacade(createContactSegmentsClient(operations, accountId));
    this.#automationRuns = createFrozenFacade(
      createContactAutomationRunsClient(operations, accountId),
    );
  }

  list(
    params: ListContactsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<Contact>> {
    return this.#operations.execute(
      "getContacts",
      {
        path: { account_id: this.#accountId },
        query: params,
      },
      forwardOptions(options),
    );
  }

  iterate(
    params: ListContactsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<Contact, void, undefined> {
    return paginate<Contact, ListContactsParams>((page) => this.list(page, options), params);
  }

  get(idOrEmail: string, options: RequestOptions = {}): AhaSendPromise<Contact> {
    return this.#operations.execute(
      "getContact",
      {
        path: { account_id: this.#accountId, id_or_email: idOrEmail },
      },
      forwardOptions(options),
    );
  }

  create(
    body: CreateContactRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<Contact> {
    return this.#operations.execute(
      "createContact",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  update(
    idOrEmail: string,
    body: UpdateContactRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<Contact> {
    return this.#operations.execute(
      "updateContact",
      {
        path: { account_id: this.#accountId, id_or_email: idOrEmail },
        body,
      },
      forwardOptions(options),
    );
  }

  delete(idOrEmail: string, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "deleteContact",
      {
        path: { account_id: this.#accountId, id_or_email: idOrEmail },
      },
      forwardOptions(options),
    );
  }

  batchUpsert(
    body: BatchUpsertContactsRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<BatchUpsertContactsResponse> {
    assertNonEmptyArray(body?.data, "data");
    return this.#operations.execute(
      "batchUpsertContacts",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  /** Read the lists one contact is on. Authorization requires `lists:read`. */
  get lists(): Readonly<ContactListsClient> {
    return this.#lists;
  }

  /**
   * Read the segments one contact is a member of. Authorization requires `segments:read` and
   * `contacts:read`.
   */
  get segments(): Readonly<ContactSegmentsClient> {
    return this.#segments;
  }

  /**
   * Read the automation runs of one contact. Authorization requires `automations:read` and
   * `contacts:read`.
   */
  get automationRuns(): Readonly<ContactAutomationRunsClient> {
    return this.#automationRuns;
  }
}

/** @internal Construct the contacts resource implementation for the root client. */
export function createContactsClient(
  operations: OperationExecutor,
  accountId: UUID,
): ContactsClient {
  return new ContactsClientImplementation(operations, accountId);
}
