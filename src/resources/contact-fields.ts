import type { OperationExecutor } from "../operations.js";
import type {
  AhaSendPromise,
  IdempotencyRequestOptions,
  RequestOptions,
  SuccessResponse,
  UUID,
} from "../types/common.js";
import { forwardOptions, forwardWithIdempotency } from "./_helpers.js";

/** How a contact field's values are stored. A field's type never changes. */
export type ContactFieldType = "string" | "number" | "boolean" | "date" | "timestamp";

/** A contact field of the account. Contacts hold its values in `attributes`, under its key. */
export interface ContactField {
  object: "contact_field";
  /**
   * The field's name in a contact's `attributes`, in segment and automation conditions as
   * `attributes.<key>`, and in emails. It never changes.
   */
  key: string;
  /** The field's name in the dashboard and in contact imports. */
  label: string;
  type: ContactFieldType;
}

/** Every contact field of the account, in the order that the dashboard shows them. */
export interface ContactFieldsResponse {
  object: "list";
  data: ContactField[];
}

/** A new contact field. */
export interface CreateContactFieldRequest {
  /**
   * The field's name in a contact's `attributes`: 1–50 characters of `a-z`, `0-9` and `_`, not
   * starting with a digit. It cannot be a reserved key, another field's key, another field's label
   * in lower case with spaces as underscores, or the key of a deleted field whose values are still
   * being removed.
   */
  key: string;
  /**
   * The field's name in the dashboard and in contact imports: 1–50 letters, numbers, underscores
   * and spaces, not starting or ending with a space. In lower case with spaces as underscores, it
   * cannot be a built-in contact field, another field's label in that form, or another field's key.
   * Left out, `null` or empty, the label is the key.
   */
  label?: string | null | undefined;
  type: ContactFieldType;
}

/** The new label. The key and the type of a field never change. */
export interface UpdateContactFieldRequest {
  /** The field's name in the dashboard and in contact imports, with the rules of a new label. */
  label: string;
}

/**
 * Manage the account's contact fields, which set the keys and types of the `attributes` that
 * contacts can hold. An account has at most 100 fields.
 */
export interface ContactFieldsClient {
  /**
   * Fetch every contact field of the account, in the order that the dashboard shows them. The
   * list has no pages. Authorization requires `contact-fields:read`.
   */
  list(options?: RequestOptions): AhaSendPromise<ContactFieldsResponse>;

  /**
   * Add a contact field, so that contacts can hold values under its key in `attributes`. An
   * account that has 100 fields already, or a key or label that clashes, answers 409
   * (`AhaSendConflictError`). Unlike most creates, a 4xx answer is not stored for the idempotency
   * key, so a retry with the same key runs again. Authorization requires `contact-fields:write`.
   */
  create(
    body: CreateContactFieldRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<ContactField>;

  /**
   * Retrieve one contact field by its key; the SDK encodes the path segment once.
   * Authorization requires `contact-fields:read`.
   */
  get(key: string, options?: RequestOptions): AhaSendPromise<ContactField>;

  /**
   * Change the label of a contact field, the only property that changes. A label that is another
   * field's label or key, in lower case with spaces as underscores, answers 409.
   * Authorization requires `contact-fields:write`.
   */
  update(
    key: string,
    body: UpdateContactFieldRequest,
    options?: RequestOptions,
  ): AhaSendPromise<ContactField>;

  /**
   * Delete a contact field. The field goes at once, and its values are removed from every contact
   * in the background; until that is done, its key cannot be used for a new field. Emails that
   * print the field print an empty value. A field that a live segment, an automation or a sign-up
   * form uses answers 409, with a message that names them. Authorization requires
   * `contact-fields:delete`.
   */
  delete(key: string, options?: RequestOptions): AhaSendPromise<SuccessResponse>;
}

class ContactFieldsClientImplementation implements ContactFieldsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(options: RequestOptions = {}): AhaSendPromise<ContactFieldsResponse> {
    return this.#operations.execute(
      "getContactFields",
      { path: { account_id: this.#accountId } },
      forwardOptions(options),
    );
  }

  create(
    body: CreateContactFieldRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<ContactField> {
    return this.#operations.execute(
      "createContactField",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  get(key: string, options: RequestOptions = {}): AhaSendPromise<ContactField> {
    return this.#operations.execute(
      "getContactField",
      { path: { account_id: this.#accountId, key } },
      forwardOptions(options),
    );
  }

  update(
    key: string,
    body: UpdateContactFieldRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<ContactField> {
    return this.#operations.execute(
      "updateContactField",
      { path: { account_id: this.#accountId, key }, body },
      forwardOptions(options),
    );
  }

  delete(key: string, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "deleteContactField",
      { path: { account_id: this.#accountId, key } },
      forwardOptions(options),
    );
  }
}

/** @internal Construct the contact fields resource implementation for the root client. */
export function createContactFieldsClient(
  operations: OperationExecutor,
  accountId: UUID,
): ContactFieldsClient {
  return new ContactFieldsClientImplementation(operations, accountId);
}
