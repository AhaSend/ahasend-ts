import type { OperationExecutor } from "../operations.js";
import { paginate } from "../pagination.js";
import type {
  AhaSendPromise,
  PaginatedResponse,
  PaginationParams,
  RequestOptions,
  UUID,
} from "../types/common.js";
import type { AutomationRun } from "./automation-runs.js";
import { forwardOptions } from "./_helpers.js";

/** Cursor controls accepted when listing one contact's automation runs, which takes no filters. */
export type ListContactAutomationRunsParams = PaginationParams;

/** Read the automation runs of one contact. */
export interface ContactAutomationRunsClient {
  /**
   * Fetch one newest-first page of the runs of one contact, by UUID or raw email, in every
   * automation that is not deleted, test runs included, using mutually exclusive cursors. The SDK
   * encodes the path segment once. A run is kept 30 days after it ends.
   * Authorization requires `automations:read` and `contacts:read`.
   */
  list(
    idOrEmail: string,
    params?: ListContactAutomationRunsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<AutomationRun>>;

  /** Iterate through every automation run of one contact, fetching cursor pages lazily. */
  iterate(
    idOrEmail: string,
    params?: ListContactAutomationRunsParams,
    options?: RequestOptions,
  ): AsyncGenerator<AutomationRun, void, undefined>;
}

class ContactAutomationRunsClientImplementation implements ContactAutomationRunsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(
    idOrEmail: string,
    params: ListContactAutomationRunsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<AutomationRun>> {
    return this.#operations.execute(
      "getContactAutomationRuns",
      {
        path: { account_id: this.#accountId, id_or_email: idOrEmail },
        query: params,
      },
      forwardOptions(options),
    );
  }

  iterate(
    idOrEmail: string,
    params: ListContactAutomationRunsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<AutomationRun, void, undefined> {
    return paginate<AutomationRun, ListContactAutomationRunsParams>(
      (page) => this.list(idOrEmail, page, options),
      params,
    );
  }
}

/** @internal Construct the contact automation runs resource implementation for the contacts client. */
export function createContactAutomationRunsClient(
  operations: OperationExecutor,
  accountId: UUID,
): ContactAutomationRunsClient {
  return new ContactAutomationRunsClientImplementation(operations, accountId);
}
