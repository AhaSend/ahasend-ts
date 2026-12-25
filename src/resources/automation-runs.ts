import type { OperationExecutor } from "../operations.js";
import { paginate } from "../pagination.js";
import type {
  AhaSendPromise,
  ISODateTime,
  PaginatedResponse,
  PaginationParams,
  RequestOptions,
  SuccessResponse,
  UUID,
} from "../types/common.js";
import type { AutomationStepID, AutomationTriggerType } from "./automation-definition.js";
import { forwardOptions } from "./_helpers.js";

/**
 * Where a run stands.
 *
 * - `active`: live, in its step or waiting in it until `wake_at`.
 * - `paused`: live and held in its step, because the automation is paused.
 * - `completed`: the run left a step by an exit with no next step.
 * - `exited`: an `exit` step, an `exit_on` rule, a built-in exit of a marketing automation (the
 *   contact unsubscribed, complained or left the run's list), or an email step whose contact could
 *   not get the email and that has no `not_sent` step, ended the run.
 * - `failed`: a step failed for good.
 * - `cancelled`: a cancel ended the run, or a test run stayed in one step for 7 days.
 */
export type AutomationRunStatus =
  | "active"
  | "paused"
  | "completed"
  | "exited"
  | "failed"
  | "cancelled";

/**
 * The outcome of a run's visit of a step.
 *
 * - `done`: the run left the step by one of its exits.
 * - `skipped`: the run left the step by one of its exits with nothing done, such as a list step for
 *   a contact who complained or an `update_contact` step that changed nothing; `detail` says why.
 * - `failed`: the step failed for good, which ended the run.
 * - `exited`: an `exit` step, an `exit_on` rule, a built-in exit, an email that the contact could
 *   not get, or a cancel ended the run in the step; the visit's `cause` says which.
 */
export type AutomationStepOutcome = "done" | "skipped" | "failed" | "exited";

/**
 * Why a run ended, for the outcome `exited`.
 *
 * - `unsubscribed`: the contact unsubscribed, which ends a run of a marketing automation by its
 *   built-in exit.
 * - `complained`: the contact reported an email as spam, which ends a run of a marketing automation
 *   by its built-in exit.
 * - `removed_from_list`: the contact left the run's list, which ends a run of a marketing
 *   automation by its built-in exit.
 * - `exit_rule`: an `exit_on` rule, of an event or of a segment; the `event` beside the cause names
 *   its event.
 * - `exit_step`: an `exit` step.
 * - `not_sent`: an email step whose contact could not get the email, when the step's `next` names
 *   no step for `not_sent`.
 * - `cancelled`: a cancel of the run, in the dashboard or by `runs.cancel()` or `cancelRuns()`, or
 *   a test run that stayed in one step for 7 days.
 */
export type AutomationExitCause =
  | "unsubscribed"
  | "complained"
  | "removed_from_list"
  | "exit_rule"
  | "exit_step"
  | "not_sent"
  | "cancelled";

/**
 * What started a run. Its fields are the `trigger` of the run data, which conditions and email
 * variables read.
 */
export interface AutomationRunTrigger {
  /** The type of the definition's trigger that started the run. */
  type: AutomationTriggerType;
  /**
   * The event: a custom event's name for an event trigger; the contact event, such as
   * `contact.subscribed`, for a list or contact trigger; `segment.entered` or `segment.exited` for
   * a segment trigger.
   */
  event: string;
  /** The stored event's ID. `null` for a segment trigger and for a test run. */
  event_id: UUID | null;
  /** When the event happened. */
  occurred_at: ISODateTime;
  /**
   * The event's data, with its numbers written out in full. A list or contact trigger has the data
   * of the contact event's webhook, and a segment trigger `{ segment_id }`.
   */
  data: Record<string, unknown>;
}

/** A run of an automation for one contact. Runs are kept 30 days after they end. */
export interface AutomationRun {
  object: "automation_run";
  /** The run's ID. Runs sort by it, the newest first. */
  id: UUID;
  automation_id: UUID;
  /**
   * The version that the run runs on. A test run of the draft runs on a copy of the draft, which
   * `automations.versions.list()` leaves out.
   */
  version_id: UUID;
  contact_id: UUID;
  status: AutomationRunStatus;
  /** Why the run ended. `null` for a live run and for a completed one. */
  reason: string | null;
  /** The step that the run is in, or that it ended in. */
  step_id: string;
  /**
   * Whether `automations.test()` started the run. A test run acts for real on its contact, and
   * counts in no entry rule and no usage.
   */
  test: boolean;
  /** Whether the emails of a test run go to the sandbox. `false` for every other run. */
  sandbox: boolean;
  /** When the run started. */
  created_at: ISODateTime;
  /** When the run last changed. */
  updated_at: ISODateTime;
  /** When the run reached its step. */
  entered_step_at: ISODateTime;
  /**
   * When the run is next due; a `paused` run is due only after a resume. `null` when the run has
   * ended, and while a test run waits on its clock.
   */
  wake_at: ISODateTime | null;
  /**
   * The time on a test run's clock. It starts at the time of the start and moves only with
   * `runs.skipWait()`. A step that acts outside AhaSend, such as an email, reads the real time;
   * every other step reads this clock. `null` for a run that is not a test run.
   */
  clock_at: ISODateTime | null;
  /**
   * The time on a test run's clock at which its wait ends. A test run that has it waits on its
   * clock: it goes on only after `runs.skipWait()`, or an event that its `wait_for_event` step waits
   * for. `null` when the run does not wait on its clock, and for a run that is not a test run.
   */
  clock_wake_at: ISODateTime | null;
  /** When the run ended. `null` while it is live. */
  ended_at: ISODateTime | null;
  trigger: AutomationRunTrigger;
}

/** A run's visit of one step, written when the run left the step or ended in it. */
export interface AutomationStepVisit {
  step_id: string;
  /** The step's type, such as `send_email`. */
  step_type: string;
  /** The run's step counter at the visit. It grows by one each time the run leaves a step. */
  seq: number;
  /** When the run reached the step. */
  entered_at: ISODateTime;
  /** When the run left the step, or ended in it. */
  left_at: ISODateTime;
  /**
   * The time on a test run's clock when the run left the step, or ended in it. `null` for a run
   * that is not a test run.
   */
  clock_at: ISODateTime | null;
  /** The exit that the run left by, such as `default` or `timeout`. `null` when the run ended in the step. */
  exit: string | null;
  outcome: AutomationStepOutcome;
  /**
   * Why the run ended, for the outcome `exited`. `null` for every other outcome, and for the visits
   * from before AhaSend recorded causes.
   */
  cause: AutomationExitCause | null;
  /**
   * The event name of the cause `exit_rule`, such as `order.cancelled` or `segment.exited`. `null`
   * for every other cause.
   */
  event: string | null;
  /** What the step reports of the visit, such as why an email was not sent. */
  detail: Record<string, unknown> | null;
  /** The ID of the message that an email step sent. `null` for every other visit. */
  message_id: UUID | null;
}

/** A run with its step visits. */
export interface AutomationRunDetail extends AutomationRun {
  /** The steps that the run left or ended in, in the order of `seq`. */
  visits: AutomationStepVisit[];
}

/** The step that a test run is at. */
export interface AutomationRunSkipWaitRequest {
  step_id: AutomationStepID;
}

/**
 * The step that a test run is at, and the data of the event that its `wait_for_event` step waits
 * for.
 */
export interface AutomationRunEventRequest {
  step_id: AutomationStepID;
  /**
   * The event's data, with the limits of the `data` of `events.send()`. It is converted to the types
   * of the event's name as `events.send()` converts it, and must pass the step's filter.
   */
  data?: Record<string, unknown> | null | undefined;
}

/** Filters and cursor controls accepted when listing an automation's runs. */
export type ListAutomationRunsParams = PaginationParams & {
  /** Only the runs in this status. */
  status?: AutomationRunStatus | undefined;
};

/**
 * Read an automation's runs, cancel one, and move a test run. Runs hold the data of their triggers,
 * so reading them needs `contacts:read` as well as `automations:read`.
 */
export interface AutomationRunsClient {
  /**
   * Fetch one newest-first page of an automation's runs, test runs included, using mutually
   * exclusive cursors. A run is kept 30 days after it ends.
   * Authorization requires `automations:read` and `contacts:read`.
   */
  list(
    automationId: UUID,
    params?: ListAutomationRunsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<AutomationRun>>;

  /** Iterate through every matching run of an automation, fetching cursor pages lazily. */
  iterate(
    automationId: UUID,
    params?: ListAutomationRunsParams,
    options?: RequestOptions,
  ): AsyncGenerator<AutomationRun, void, undefined>;

  /**
   * Retrieve one run of the automation with its step visits.
   * Authorization requires `automations:read` and `contacts:read`.
   */
  get(
    automationId: UUID,
    runId: UUID,
    options?: RequestOptions,
  ): AhaSendPromise<AutomationRunDetail>;

  /**
   * End one live run of the automation as `cancelled`. A run that has ended answers 409
   * (`AhaSendConflictError`). The request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:write`.
   */
  cancel(
    automationId: UUID,
    runId: UUID,
    options?: RequestOptions,
  ): AhaSendPromise<SuccessResponse>;

  /**
   * Move the clock of a test run that waits on its clock to the end of that wait, as
   * `clock_wake_at` gives it, and the run goes on: a `delay` step leaves, and a `wait_for_event`
   * step leaves by `timeout`. Name the step that the run waits in, so that a request that is sent
   * again after the run moved on changes nothing. A run that is not a test run, is not `active`, is
   * not at `step_id` or does not wait on its clock answers 409. The request takes no idempotency
   * key, so the SDK does not retry it. Authorization requires `automations:write`.
   */
  skipWait(
    automationId: UUID,
    runId: UUID,
    body: AutomationRunSkipWaitRequest,
    options?: RequestOptions,
  ): AhaSendPromise<SuccessResponse>;

  /**
   * Give a test run at a `wait_for_event` step that has not received its event that event, with
   * `data`, and the run goes on by `received`. The event is for this run alone: it is not stored and
   * starts, wakes or ends no other run. It happened at the time on the run's clock. Name the step
   * that the run waits in, so that a request that is sent again after the run moved on changes
   * nothing. A run that is not a test run waiting for its event at `step_id` answers 409. The
   * request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:write`.
   */
  sendEvent(
    automationId: UUID,
    runId: UUID,
    body: AutomationRunEventRequest,
    options?: RequestOptions,
  ): AhaSendPromise<SuccessResponse>;
}

class AutomationRunsClientImplementation implements AutomationRunsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(
    automationId: UUID,
    params: ListAutomationRunsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<AutomationRun>> {
    return this.#operations.execute(
      "getAutomationRuns",
      {
        path: { account_id: this.#accountId, automation_id: automationId },
        query: params,
      },
      forwardOptions(options),
    );
  }

  iterate(
    automationId: UUID,
    params: ListAutomationRunsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<AutomationRun, void, undefined> {
    return paginate<AutomationRun, ListAutomationRunsParams>(
      (page) => this.list(automationId, page, options),
      params,
    );
  }

  get(
    automationId: UUID,
    runId: UUID,
    options: RequestOptions = {},
  ): AhaSendPromise<AutomationRunDetail> {
    return this.#operations.execute(
      "getAutomationRun",
      { path: { account_id: this.#accountId, automation_id: automationId, run_id: runId } },
      forwardOptions(options),
    );
  }

  cancel(
    automationId: UUID,
    runId: UUID,
    options: RequestOptions = {},
  ): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "cancelAutomationRun",
      { path: { account_id: this.#accountId, automation_id: automationId, run_id: runId } },
      forwardOptions(options),
    );
  }

  skipWait(
    automationId: UUID,
    runId: UUID,
    body: AutomationRunSkipWaitRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "skipAutomationRunWait",
      {
        path: { account_id: this.#accountId, automation_id: automationId, run_id: runId },
        body,
      },
      forwardOptions(options),
    );
  }

  sendEvent(
    automationId: UUID,
    runId: UUID,
    body: AutomationRunEventRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "sendAutomationRunEvent",
      {
        path: { account_id: this.#accountId, automation_id: automationId, run_id: runId },
        body,
      },
      forwardOptions(options),
    );
  }
}

/** @internal Construct the automation runs resource implementation for the automations client. */
export function createAutomationRunsClient(
  operations: OperationExecutor,
  accountId: UUID,
): AutomationRunsClient {
  return new AutomationRunsClientImplementation(operations, accountId);
}
