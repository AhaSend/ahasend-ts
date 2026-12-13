import type { OperationExecutor } from "../operations.js";
import type { AhaSendPromise, RequestOptions, SuccessResponse, UUID } from "../types/common.js";
import { forwardOptions } from "./_helpers.js";

/** The type that a field of an event's `data` is stored as. */
export type EventFieldType = "string" | "number" | "boolean" | "date";

/**
 * The types of the fields of an event's `data`, by the field's name. A field is a key of `data`
 * itself, not of an object in it. Its name is 1–100 characters, with no dot, no control character
 * and no space at either end. At most 50 fields have a type.
 *
 * When an event of the name comes, the value of each field with a type is stored as that type:
 *
 * - `string` takes text, a number, `true` or `false`, and stores text.
 * - `number` takes a number, or text that is a JSON number, such as `"12.50"`, and stores a
 *   number.
 * - `boolean` takes `true`, `false`, 1 or 0, or one of them as text in any letter case, such as
 *   `"True"`, and stores `true` or `false`.
 * - `date` takes a day, such as `2026-12-08`, and stores it as it is, or an RFC 3339 time with its
 *   offset, such as `2026-12-08T09:30:00+01:00`, and stores it in UTC: `2026-12-08T08:30:00Z`.
 *
 * An event with any other value in such a field is refused. A field that is missing or `null`, and
 * a field without a type, is stored as it is.
 */
export type EventNameFields = Record<string, EventFieldType>;

/** A custom event name of the account: one that it has stored events of, one that it saved, or both. */
export interface EventName {
  object: "event_name";
  name: string;
  fields: EventNameFields;
  /**
   * The day, in UTC, of the name's last event. `null` for a saved name that has had no event, or
   * whose last event was removed after the 180 days that events are kept. The day stays when the
   * delete of a contact removes the event.
   */
  last_event_on: string | null;
}

/** The types of a name's fields. They replace all the types that the name had. */
export interface SaveEventNameRequest {
  fields: EventNameFields;
}

/** Every custom event name of the account, by name. */
export interface EventNamesResponse {
  object: "list";
  data: EventName[];
}

/**
 * Read, save and delete the account's custom event names. An account has at most 500 names, the
 * saved ones included. The SDK encodes a name such as `order.created` once as a path segment.
 */
export interface EventNamesClient {
  /**
   * Fetch every custom event name of the account, by name, each with the types of its fields and
   * the day of its last event: the names that it has stored events of, and the names that it saved.
   * A name that was not saved leaves the list when its last event is removed, after the 180 days
   * that events are kept; a saved name stays until it is deleted. The list has no pages.
   * Authorization requires `events:read`.
   */
  list(options?: RequestOptions): AhaSendPromise<EventNamesResponse>;

  /** Retrieve one custom event name. Authorization requires `events:read`. */
  get(name: string, options?: RequestOptions): AhaSendPromise<EventName>;

  /**
   * Save an event name with the types of the fields of its `data`, before the name's first event or
   * after it. The types replace all the types that the name had; an empty `fields` saves the name
   * without types. They hold for the events that come after the save: stored events, and the data
   * of runs, stay as they are. A new name is refused when the account has 500 names. A request body
   * over 64,000 bytes answers 413. Authorization requires `events:write`.
   */
  save(
    name: string,
    body: SaveEventNameRequest,
    options?: RequestOptions,
  ): AhaSendPromise<EventName>;

  /**
   * Delete an event name that has no `last_event_on`: a saved name that has had no event, or whose
   * last event was removed after the 180 days that events are kept. A name with the day of a last
   * event answers 409, with a message that says when it can be deleted or leaves the list by itself.
   * An automation that names the event stays as it is. Authorization requires `events:delete`.
   */
  delete(name: string, options?: RequestOptions): AhaSendPromise<SuccessResponse>;
}

class EventNamesClientImplementation implements EventNamesClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(options: RequestOptions = {}): AhaSendPromise<EventNamesResponse> {
    return this.#operations.execute(
      "getEventNames",
      { path: { account_id: this.#accountId } },
      forwardOptions(options),
    );
  }

  get(name: string, options: RequestOptions = {}): AhaSendPromise<EventName> {
    return this.#operations.execute(
      "getEventName",
      { path: { account_id: this.#accountId, name } },
      forwardOptions(options),
    );
  }

  save(
    name: string,
    body: SaveEventNameRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<EventName> {
    return this.#operations.execute(
      "saveEventName",
      { path: { account_id: this.#accountId, name }, body },
      forwardOptions(options),
    );
  }

  delete(name: string, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "deleteEventName",
      { path: { account_id: this.#accountId, name } },
      forwardOptions(options),
    );
  }
}

/** @internal Construct the event names resource implementation for the events client. */
export function createEventNamesClient(
  operations: OperationExecutor,
  accountId: UUID,
): EventNamesClient {
  return new EventNamesClientImplementation(operations, accountId);
}
