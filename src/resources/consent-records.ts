import type { OperationExecutor } from "../operations.js";
import { paginate } from "../pagination.js";
import type {
  AhaSendPromise,
  ISODateTime,
  PaginatedResponse,
  PaginationParams,
  RequestOptions,
  UUID,
} from "../types/common.js";
import { forwardOptions } from "./_helpers.js";

/**
 * Where a consent record comes from: `form` for a sign-up form, `api` for an add through the API,
 * with a confirmation email or with your own proof, and `preference_page` for a person who chose a
 * list on the page of their lists.
 */
export type ConsentRecordSource = "form" | "api" | "preference_page";

/**
 * How the consent for a list ended: an unsubscribe from the list or from everything, a spam
 * report, a change back to `unconfirmed`, a removal from the list, or the delete of the contact or
 * of the list.
 */
export type ConsentEndReason =
  | "unsubscribed"
  | "complained"
  | "unconfirmed"
  | "removed"
  | "contact_deleted"
  | "list_deleted";

/** The confirmation email of a record as it was sent. */
export interface ConsentRecordEmail {
  from_email: string;
  /** Empty for none. */
  from_name: string;
  subject: string;
  /** The text part, with the person's confirm link replaced. */
  text: string;
  /**
   * When the email went out: the first send, and each send that the person asked for with "send
   * again" on the page after a sign-up of a form. When no send is known to have gone out, it holds
   * one time instead: when the first send was first tried, or when it was queued if it was never
   * tried. Empty for a record with no send.
   */
  sent_at: ISODateTime[];
}

/** One list of a consent record, with the end of its consent. */
export interface ConsentRecordList {
  list_id: UUID;
  /** The name of the list at the time of the sign-up. */
  list_name: string;
  /** When the consent for this list ended; `null` while it holds. */
  ended_at: ISODateTime | null;
  /** How the consent ended; `null` while it holds. */
  end_reason: ConsentEndReason | null;
}

/**
 * The proof that a person agreed to get email. A record never changes; only the end of a list is
 * added. It is kept until the end of the third year after the year in which the consent ended for
 * its last list, also when the contact is deleted. A value that the source does not give is
 * `null`, such as the IP address of the sign-up when the API added the contact with a
 * confirmation email.
 */
export interface ConsentRecord {
  object: "consent_record";
  id: UUID;
  source: ConsentRecordSource;
  /** The form whose consent text and email were used; `null` for your own proof. */
  form_id: UUID | null;
  /** The name of the form at the time of the sign-up. */
  form_name: string | null;
  /** The contact who joined. */
  contact_id: UUID | null;
  /** Whether the contact is still in the account. */
  contact_exists: boolean;
  /** The address at the time of the sign-up. */
  email: string;
  /**
   * The language of the texts that the person saw, or of the contact for your own proof; empty when
   * unknown.
   */
  language: string;
  /** The exact consent text that the person agreed to. */
  consent_text: string;
  /** Whether the person ticked a box to agree. */
  consent_box: boolean;
  /** The page where the person signed up. */
  page_url: string | null;
  /** When the person signed up, or agreed for your own proof. */
  signed_up_at: ISODateTime;
  /** The IP address of the sign-up. */
  signup_ip: string | null;
  /** The confirmation email as it was sent; `null` for a record without one. */
  confirmation_email: ConsentRecordEmail | null;
  /**
   * When the person confirmed, or agreed for your own proof; `null` when they joined at once with
   * single opt-in.
   */
  confirmed_at: ISODateTime | null;
  /** The IP address of the confirmation. */
  confirmed_ip: string | null;
  lists: ConsentRecordList[];
  /**
   * The last day, in UTC and as `YYYY-MM-DD`, on which the record is kept. `null` while the
   * consent holds for a list.
   */
  kept_until: string | null;
  /**
   * When the sign-up was stored, or your own proof. A confirmation does not change it, so a record
   * can be up to 21 days older than the confirmation that made it.
   */
  created_at: ISODateTime;
}

/**
 * Filters and cursor controls accepted by the consent record list operation. The filters go
 * together: a record has all that they name. An ID that the account does not have gives an empty
 * page. A `contact_id`, `list_id` or `form_id` that is no ID, such as an empty string, or that is the
 * ID of zeros only, answers 400. `undefined` filters nothing, so check an ID that can be missing, such
 * as `contact_id` of a `waiting` sign-up, before you pass it on: without a filter, the request reads
 * the records of the whole account.
 */
export type ListConsentRecordsParams = PaginationParams & {
  /**
   * Exact email filter. The API trims and lowercases the value before it compares it, and an
   * empty value filters nothing.
   */
  email?: string | undefined;
  /** The records of one contact, also those from before the contact got another address. */
  contact_id?: UUID | undefined;
  /** The records that have this list, also when the consent for it ended. */
  list_id?: UUID | undefined;
  /** The records of one form. */
  form_id?: UUID | undefined;
  /**
   * The earliest time of the sign-up (`created_at`), included, in RFC3339. A confirmation does not
   * change that time, and a person can confirm for 21 days. To read only the new records, go back
   * 21 days before the last read and leave out the records that you have.
   */
  from_time?: ISODateTime | undefined;
  /** The latest time of the sign-up (`created_at`), included, in RFC3339. */
  to_time?: ISODateTime | undefined;
};

/**
 * Read the account's consent records: the proof that people agreed to get email. A record is
 * deleted only on the consent records page of the dashboard.
 */
export interface ConsentRecordsClient {
  /**
   * Fetch one newest-first page of consent records using mutually exclusive cursors, also those of
   * deleted contacts, lists and forms. A record past its keeping is gone. Authorization requires
   * `contacts:read`.
   */
  list(
    params?: ListConsentRecordsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<ConsentRecord>>;

  /** Iterate through every matching consent record, fetching cursor pages lazily. */
  iterate(
    params?: ListConsentRecordsParams,
    options?: RequestOptions,
  ): AsyncGenerator<ConsentRecord, void, undefined>;

  /**
   * Retrieve one consent record by UUID, also one of a deleted contact. A record past its keeping
   * answers 404. Authorization requires `contacts:read`.
   */
  get(recordId: UUID, options?: RequestOptions): AhaSendPromise<ConsentRecord>;
}

class ConsentRecordsClientImplementation implements ConsentRecordsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(
    params: ListConsentRecordsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<ConsentRecord>> {
    return this.#operations.execute(
      "getConsentRecords",
      { path: { account_id: this.#accountId }, query: params },
      forwardOptions(options),
    );
  }

  iterate(
    params: ListConsentRecordsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<ConsentRecord, void, undefined> {
    return paginate<ConsentRecord, ListConsentRecordsParams>(
      (page) => this.list(page, options),
      params,
    );
  }

  get(recordId: UUID, options: RequestOptions = {}): AhaSendPromise<ConsentRecord> {
    return this.#operations.execute(
      "getConsentRecord",
      { path: { account_id: this.#accountId, record_id: recordId } },
      forwardOptions(options),
    );
  }
}

/** @internal Construct the consent records resource implementation for the root client. */
export function createConsentRecordsClient(
  operations: OperationExecutor,
  accountId: UUID,
): ConsentRecordsClient {
  return new ConsentRecordsClientImplementation(operations, accountId);
}
