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
import type { AutomationDefinition } from "./automation-definition.js";
import { forwardOptions } from "./_helpers.js";

/**
 * Where a version of an automation stands.
 *
 * - `draft`: the draft, which `update()` writes.
 * - `validating`: a draft whose publish waits for the content checks of its emails. It is published
 *   when they pass, and is a `draft` again, with `check_note`, when one fails. `update()` makes it a
 *   `draft` again too.
 * - `published`: the version that new runs start on.
 * - `retired`: a version that a later publish replaced. Its live runs finish on it.
 */
export type AutomationVersionStatus = "draft" | "validating" | "published" | "retired";

/** A version of an automation's definition. */
export interface AutomationVersion {
  object: "automation_version";
  id: UUID;
  /** The version's number. A later version has a higher number. */
  number: number;
  status: AutomationVersionStatus;
  /**
   * The version's definition. `automations.list()` leaves this field out; every other method that
   * returns a version sets it.
   */
  definition?: AutomationDefinition;
  /**
   * The email step that did not pass the automated content check of a publish, and what to do.
   * `null` on every other version.
   */
  check_note: string | null;
  /** When the version was created. */
  created_at: ISODateTime;
  /** When the version was published. `null` for a draft. */
  published_at: ISODateTime | null;
}

/**
 * Cursor controls accepted when listing an automation's versions, which takes no filters. `limit`
 * is at most 20, and the API returns 20 when it is left out.
 */
export type ListAutomationVersionsParams = PaginationParams;

/** Read the versions of an automation. */
export interface AutomationVersionsClient {
  /**
   * Fetch one newest-first page of an automation's versions, using mutually exclusive cursors: its
   * draft, its published version and the versions that a publish retired. The copies of a draft
   * that test runs use are left out. Authorization requires `automations:read`.
   */
  list(
    automationId: UUID,
    params?: ListAutomationVersionsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<AutomationVersion>>;

  /** Iterate through every version of an automation, fetching cursor pages lazily. */
  iterate(
    automationId: UUID,
    params?: ListAutomationVersionsParams,
    options?: RequestOptions,
  ): AsyncGenerator<AutomationVersion, void, undefined>;
}

class AutomationVersionsClientImplementation implements AutomationVersionsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(
    automationId: UUID,
    params: ListAutomationVersionsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<AutomationVersion>> {
    return this.#operations.execute(
      "getAutomationVersions",
      {
        path: { account_id: this.#accountId, automation_id: automationId },
        query: params,
      },
      forwardOptions(options),
    );
  }

  iterate(
    automationId: UUID,
    params: ListAutomationVersionsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<AutomationVersion, void, undefined> {
    return paginate<AutomationVersion, ListAutomationVersionsParams>(
      (page) => this.list(automationId, page, options),
      params,
    );
  }
}

/** @internal Construct the automation versions resource implementation for the automations client. */
export function createAutomationVersionsClient(
  operations: OperationExecutor,
  accountId: UUID,
): AutomationVersionsClient {
  return new AutomationVersionsClientImplementation(operations, accountId);
}
