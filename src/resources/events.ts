import type { OperationExecutor } from "../operations.js";
import { paginate } from "../pagination.js";
import type {
  AhaSendPromise,
  IdempotencyRequestOptions,
  ISODateTime,
  PaginatedResponse,
  PaginationParams,
  RequestOptions,
  UUID,
} from "../types/common.js";
import {
  assertNonEmptyArray,
  createFrozenFacade,
  forwardOptions,
  forwardWithIdempotency,
} from "./_helpers.js";
import { createEventNamesClient } from "./event-names.js";
import type { EventNamesClient } from "./event-names.js";

/**
 * A custom event of one contact. Name the contact with `contact_id` alone, or with `email`,
 * `external_id` or both. An `email` that the account does not have makes the contact, enabled and
 * on no list, with the `external_id` when the event has one. An `external_id` that the account has
 * names its contact, also when the `email` is new, and an `email` that the account has names its
 * contact, also when the `external_id` is new. An event never changes a contact that exists.
 */
export interface SendEventRequest {
  /**
   * The event's name: 1–100 letters, digits, dots, underscores, colons and hyphens, starting with
   * a letter or a digit. A name cannot start with `contact.`, `segment.`, `message.`, `domain.` or
   * `suppression.`, which start the names of AhaSend's own events. An account has at most 500
   * names, and an event with a new name is refused when it has them all. A value that changes from
   * event to event, such as an order ID, belongs in `data`, not in the name.
   */
  event: string;
  /** The contact's ID. It names the contact alone, without `email` and `external_id`. */
  contact_id?: UUID | null | undefined;
  /** The contact's email address. An email that the account does not have makes the contact. */
  email?: string | null | undefined;
  /**
   * Your own ID of the contact, at most 255 characters. An external ID that the account does not
   * have needs an `email` too, to make the contact with it. An `email` and an `external_id` that
   * name two different contacts are refused.
   */
  external_id?: string | null | undefined;
  /**
   * The event's data: a JSON object of at most 32,768 bytes as stored, nested at most 10 levels
   * deep. When the event's name is saved with types for its fields, each of those fields is stored
   * as its type, as {@link EventNameFields} describes, and a value that does not fit is refused.
   */
  data?: Record<string, unknown> | null | undefined;
  /**
   * When the event happened, in RFC3339; the time the server received the event when omitted. It
   * is at most 5 minutes ahead of the server's time. An event that happened more than 72 hours ago
   * is stored without dispatch: it starts, wakes and ends no run.
   */
  occurred_at?: ISODateTime | null | undefined;
}

/** One through 100 custom events. */
export interface SendEventBatchRequest {
  /** The events. Each one is checked alone, and a refused event does not stop the others. */
  data: readonly SendEventRequest[];
}

/** A stored event. */
export interface EventReceipt {
  object: "event_receipt";
  /** The stored event's ID. */
  id: UUID;
  /** The event's contact, which the event made when the account did not have it. */
  contact_id: UUID;
  /**
   * Whether the event went to the automations that listen for it. `false` for an event that
   * happened more than 72 hours ago, which is stored only.
   */
  dispatched: boolean;
}

/** The outcome of one event of a batch. */
export interface BatchEventResult {
  /** The event's position in `data`, from 0. */
  position: number;
  /**
   * `stored`: stored and dispatched. `stored_not_dispatched`: stored only, as an event that
   * happened more than 72 hours ago. `failed`: not stored, for the `reason`.
   */
  outcome: "stored" | "stored_not_dispatched" | "failed";
  /** The stored event's ID; present unless the event failed. */
  id?: UUID;
  /** Why the event was not stored; present only for a failed event. */
  reason?: string;
}

/** The outcomes of a batch, one per event in the order of the request. */
export interface SendEventBatchResponse {
  object: "list";
  /** The events stored, with or without dispatch. */
  stored: number;
  /** The events not stored. */
  failed: number;
  data: BatchEventResult[];
}

/**
 * A stored event of a contact. The API calls this schema `Event`; the SDK names it `StoredEvent`
 * so that it does not shadow the global `Event` type.
 */
export interface StoredEvent {
  object: "event";
  id: UUID;
  /** The event's name. */
  event: string;
  contact_id: UUID;
  /**
   * `api` for a custom event sent through the API; `system` for one of AhaSend's own contact
   * events, such as `contact.created`, which an account with an automation stores.
   */
  source: "api" | "system";
  /** When the event happened. */
  occurred_at: ISODateTime;
  /** When the server received the event. */
  received_at: ISODateTime;
  /** The event's data, with its numbers written out in full. */
  data: Record<string, unknown> | null;
}

/**
 * Filters and cursor controls accepted when listing events. Name a contact, an event name, or
 * both; the contact with one of `contact_id`, `email` and `external_id`.
 */
export type ListEventsParams = PaginationParams & {
  /** The contact's ID; cannot be combined with `email` or `external_id`. */
  contact_id?: UUID | undefined;
  /** The contact's email address; cannot be combined with `contact_id` or `external_id`. */
  email?: string | undefined;
  /** Your own ID of the contact; cannot be combined with `contact_id` or `email`. */
  external_id?: string | undefined;
  /** The event name. */
  event?: string | undefined;
  /** The earliest `received_at`, included, in RFC3339. */
  from_time?: ISODateTime | undefined;
  /** The latest `received_at`, included, in RFC3339. */
  to_time?: ISODateTime | undefined;
};

/** Send and read the account's custom events, and save the types of their fields. */
export interface EventsClient {
  /**
   * Fetch one page of the stored events of a contact, of an event name, or of both, latest received
   * first, using mutually exclusive cursors. Events are kept 180 days. A contact that the account
   * does not have answers 404. A read that takes more than 15 seconds answers 503
   * (`AhaSendServerError`), which the SDK retries; narrow the window with `from_time` and
   * `to_time`. Authorization requires `events:read` and `contacts:read`.
   */
  list(
    params: ListEventsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<StoredEvent>>;

  /** Iterate through every matching event, fetching cursor pages lazily. */
  iterate(
    params: ListEventsParams,
    options?: RequestOptions,
  ): AsyncGenerator<StoredEvent, void, undefined>;

  /**
   * Store a custom event of one contact, and dispatch it to the automations that listen for it. An
   * event with an `email` that the account does not have makes the contact. A refused event is a
   * 400 with the reason, and nothing of it is stored. An event that happened more than 72 hours ago
   * is stored without dispatch, and `dispatched` is `false`. A request body over 64,000 bytes
   * answers 413. The idempotency key stores the event at most once, and stores and replays the 202
   * and the 400. Authorization requires `events:send`.
   */
  send(body: SendEventRequest, options?: IdempotencyRequestOptions): AhaSendPromise<EventReceipt>;

  /**
   * Store one through 100 custom events. Each event is checked alone, and a refused event does not
   * stop the others: the answer gives, per event in the order of the request, its outcome and its
   * ID, or the reason it was not stored. An empty `data` is refused before anything is sent. A
   * request body over 500,000 bytes answers 413. A request over the account's batch rate answers 429
   * with `Retry-After`, and the SDK retries it after that delay with the same key. The idempotency
   * key stores the events at most once, and stores and replays the 202 and the 400. Send an event
   * that failed because of an error in AhaSend again in a new request, with a new key.
   * Authorization requires `events:send`.
   */
  sendBatch(
    body: SendEventBatchRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<SendEventBatchResponse>;

  /** Read, save and delete the account's custom event names. */
  readonly names: Readonly<EventNamesClient>;
}

class EventsClientImplementation implements EventsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;
  readonly #names: Readonly<EventNamesClient>;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
    this.#names = createFrozenFacade(createEventNamesClient(operations, accountId));
  }

  list(
    params: ListEventsParams,
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<StoredEvent>> {
    return this.#operations.execute(
      "getEvents",
      { path: { account_id: this.#accountId }, query: params },
      forwardOptions(options),
    );
  }

  iterate(
    params: ListEventsParams,
    options: RequestOptions = {},
  ): AsyncGenerator<StoredEvent, void, undefined> {
    return paginate<StoredEvent, ListEventsParams>((page) => this.list(page, options), params);
  }

  send(
    body: SendEventRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<EventReceipt> {
    return this.#operations.execute(
      "sendEvent",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  sendBatch(
    body: SendEventBatchRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<SendEventBatchResponse> {
    const forwarded = forwardWithIdempotency(options);
    assertNonEmptyArray(body?.data, "data");
    return this.#operations.execute(
      "sendEventBatch",
      { path: { account_id: this.#accountId }, body },
      forwarded,
    );
  }

  /** Read, save and delete the account's custom event names. */
  get names(): Readonly<EventNamesClient> {
    return this.#names;
  }
}

/** @internal Construct the events resource implementation for the root client. */
export function createEventsClient(operations: OperationExecutor, accountId: UUID): EventsClient {
  return new EventsClientImplementation(operations, accountId);
}
