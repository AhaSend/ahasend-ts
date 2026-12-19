import { assertPlainRecord } from "../config.js";
import { AhaSendConfigurationError } from "../errors.js";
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
import type { AutomationDefinition } from "./automation-definition.js";
import { createAutomationRunsClient } from "./automation-runs.js";
import type {
  AutomationExitCause,
  AutomationRun,
  AutomationRunsClient,
  AutomationStepOutcome,
} from "./automation-runs.js";
import { createAutomationVersionsClient } from "./automation-versions.js";
import type { AutomationVersion, AutomationVersionsClient } from "./automation-versions.js";
import { createFrozenFacade, forwardOptions, forwardWithIdempotency } from "./_helpers.js";

/**
 * An automation's type. It cannot change after the first publish.
 *
 * - `marketing`: each email step sends a campaign template, or an email that was made in the
 *   dashboard for this automation, on the marketing path, with an unsubscribe link, to a contact who
 *   may get marketing email.
 * - `transactional`: each email step sends a transactional template, or an email that was made in
 *   the dashboard for this automation, as a template message is sent.
 */
export type AutomationType = "marketing" | "transactional";

/**
 * Where an automation stands.
 *
 * - `draft`: nothing is published yet. Only test runs run.
 * - `active`: the triggers start runs, and the runs advance.
 * - `paused`: no run starts, and each live run holds in its step until a resume.
 * - `stopped`: no run starts, and the live runs go on to their end.
 *
 * An event while the automation is `paused` or `stopped` starts no run, also after a resume.
 */
export type AutomationState = "draft" | "active" | "paused" | "stopped";

/**
 * How a simulated run ended, as `AutomationRunStatus` describes it, or `active` for a run whose
 * step failed for now, which a live run would try again.
 */
export type AutomationSimulationStatus = "active" | "completed" | "exited" | "failed";

/** One problem of a draft. */
export interface AutomationProblem {
  /** Where the problem is in the definition, such as `steps[2].config.template_id`. */
  path: string;
  /** What is wrong there. */
  message: string;
}

/** A series of steps that runs for one contact at a time, with its published version and its draft. */
export interface Automation {
  object: "automation";
  id: UUID;
  created_at: ISODateTime;
  /** When the automation was last changed. */
  updated_at: ISODateTime;
  /** Names are not unique within an account. */
  name: string;
  type: AutomationType;
  state: AutomationState;
  /**
   * The IANA time zone that the relative times and days of the definition's conditions are read
   * in.
   */
  timezone: string;
  /**
   * 1 for a new automation; each `update()` that succeeds raises it by one. Pass it as `ifRevision`
   * to `update()` and `publish()`, so that a request made from an older revision is refused with 412
   * and does not overwrite a save that it has not seen.
   */
  revision: number;
  /**
   * When the automation last became `active`. A trigger from before this time starts no run. `null`
   * until the first publish.
   */
  active_since: ISODateTime | null;
  /** The version that new runs start on. `null` until the first publish. */
  published: AutomationVersion | null;
  /**
   * The draft that `update()` writes and `publish()` publishes. `null` when the automation has none,
   * as after a publish.
   */
  draft: AutomationVersion | null;
  /**
   * The draft's problems: what it lacks, and what it holds that a publish refuses, each with its
   * path. It lists at most 1,000, the first that the checks find, and `problems_total` counts them
   * all. `publish()` and `test()` refuse a draft with any problem. `create()`, `update()` and `get()`
   * give them, an empty list for a draft with none and for no draft; every other method gives
   * `null`.
   */
  problems: AutomationProblem[] | null;
  /**
   * The count of all the draft's problems, which can be more than `problems` lists. `null` when
   * `problems` is `null`.
   */
  problems_total: number | null;
}

/** A new automation, in the state `draft`. */
export interface CreateAutomationRequest {
  /** 1–255 characters; names are not unique within an account. */
  name: string;
  type: AutomationType;
  /**
   * The IANA time zone that the relative times and days of the definition's conditions are read
   * in. `UTC` when omitted or `null`.
   */
  timezone?: string | null | undefined;
  /** The first draft. Without it, the automation has no draft until `update()` gives it one. */
  definition?: AutomationDefinition | null | undefined;
}

/** The fields to change. A field that is omitted or `null` keeps its value. */
export interface UpdateAutomationRequest {
  /** 1–255 characters. */
  name?: string | null | undefined;
  /** The automation's type. It cannot change after the first publish. */
  type?: AutomationType | null | undefined;
  /**
   * The IANA time zone of the definition's conditions. A change needs no publish: it applies at
   * once, also to the steps that live runs still have to do.
   */
  timezone?: string | null | undefined;
  /**
   * The draft. It replaces the draft, or makes one when the automation has none. A draft that waits
   * for the content checks of a publish is a `draft` again, and the checks of that publish count
   * for nothing.
   */
  definition?: AutomationDefinition | null | undefined;
}

/** A definition to preview, and the window of received times that the preview reads. */
export interface PreviewAutomationRequest {
  /** The type of the automation that the definition is for. */
  type: AutomationType;
  /** The IANA time zone of the definition's conditions. `UTC` when omitted or `null`. */
  timezone?: string | null | undefined;
  definition: AutomationDefinition;
  /** Start of the window, included. 30 days before `to_time` when omitted or `null`. */
  from_time?: ISODateTime | null | undefined;
  /** End of the window, included. Now when omitted, `null` or after now. */
  to_time?: ISODateTime | null | undefined;
}

/** The counts of one trigger of a previewed definition. */
export interface AutomationTriggerPreview {
  /** The position of the trigger in the definition's `triggers`, from 0. */
  position: number;
  /**
   * The stored events of the window that the trigger matches first. `null` when the events were not
   * read within 15 seconds.
   */
  events: number | null;
  /**
   * The runs that those events would have started under the entry rule. `null` when the events were
   * not read within 15 seconds.
   */
  runs: number | null;
}

/** The counts of a definition's triggers over a window of received times. */
export interface AutomationPreview {
  object: "automation_preview";
  /** Start of the window that the preview read, included. */
  from_time: ISODateTime;
  /** End of the window that the preview read, included. */
  to_time: ISODateTime;
  /** The counts of each trigger, in the order of the definition's `triggers`. */
  triggers: AutomationTriggerPreview[];
}

/**
 * A definition to simulate for one contact of the account. Name the contact with exactly one of
 * `contact_id`, `email` and `external_id`, and the event either with `event_id` or with
 * `trigger_position` and `data`.
 */
export interface SimulateAutomationRequest {
  /** The type of the automation that the definition is for. */
  type: AutomationType;
  /** The IANA time zone of the definition's conditions. `UTC` when omitted or `null`. */
  timezone?: string | null | undefined;
  definition: AutomationDefinition;
  /** The contact's ID. */
  contact_id?: UUID | null | undefined;
  /** The contact's email address. */
  email?: string | null | undefined;
  /** Your own ID of the contact. */
  external_id?: string | null | undefined;
  /** The ID of a stored event of the contact, as `events.send()` and `events.list()` give it, that starts the run. */
  event_id?: UUID | null | undefined;
  /**
   * Without `event_id`, the position of the trigger in the definition's `triggers`, from 0, that
   * starts the run. The first trigger when omitted or `null`.
   */
  trigger_position?: number | null | undefined;
  /**
   * Without `event_id`, the event's data for an event trigger, with the limits of the `data` of
   * `events.send()`. Only an event trigger takes data, and the trigger's filter does not apply.
   */
  data?: Record<string, unknown> | null | undefined;
}

/** A simulated run's visit of one step. */
export interface AutomationSimulatedStep {
  step_id: string;
  /** The step's type, such as `send_email`. */
  step_type: string;
  /** When the run reached the step. */
  entered_at: ISODateTime;
  /** When the run left the step, or ended in it. */
  left_at: ISODateTime;
  /** The exit that the run left by, such as `default` or `timeout`. `null` when the run ended in the step. */
  exit: string | null;
  outcome: AutomationStepOutcome;
  /** Why the run would end, for the outcome `exited`. `null` for every other outcome. */
  cause: AutomationExitCause | null;
  /**
   * The event name of the cause `exit_rule`, such as `order.cancelled` or `segment.exited`. `null`
   * for every other cause.
   */
  event: string | null;
  /** What the step would have done, such as the email that it would have sent. */
  detail: Record<string, unknown> | null;
}

/** What a simulated run did. */
export interface AutomationSimulation {
  object: "automation_simulation";
  status: AutomationSimulationStatus;
  /** Why the run ended, or why its step failed for now. `null` for a completed run. */
  reason: string | null;
  /** The steps that the run left or ended in, in order. */
  steps: AutomationSimulatedStep[];
  /** The run data at the end, which conditions and email variables read. */
  data: Record<string, unknown>;
}

/** The visits of a step with one exit, outcome and cause. */
export interface AutomationExitCount {
  /** The exit that the runs left by. `null` for the runs that ended in the step. */
  exit: string | null;
  outcome: AutomationStepOutcome;
  /**
   * Why the runs ended, for the outcome `exited`. `null` for every other outcome, and for the visits
   * from before AhaSend recorded causes.
   */
  cause: AutomationExitCause | null;
  /**
   * The event name of the cause `exit_rule`, such as `order.cancelled` or `segment.exited`. `null`
   * for every other cause.
   */
  event: string | null;
  /** The visits with this exit, outcome and cause. */
  count: number;
}

/**
 * The email counts of a `send_email` step, of the emails of its runs that are not test runs. Each
 * count has the name of its count in the email statistics totals.
 */
export interface AutomationMessageCounts {
  /** The emails of the step that AhaSend accepted. */
  reception_count: number;
  /** The emails of the step that were delivered. */
  delivered_count: number;
  /**
   * The emails of the step that bounced. A bounce that comes after the delivery of its email moves
   * that delivery to the bounces.
   */
  bounced_count: number;
  /** The emails of the step that were not sent because the recipient was suppressed. */
  suppressed_count: number;
  /** The spam complaints about the emails of the step. */
  complained_count: number;
  /**
   * The recipients who unsubscribed through the unsubscribe link of an email of the step or their
   * mail program's unsubscribe button. A recipient counts once for each email, unless they
   * subscribe again and unsubscribe again.
   */
  unsubscribed_count: number;
  /** The opens of the emails of the step. One email can add more than one, and bots are filtered out on a best-effort basis. */
  opened_count: number;
  /** The clicks of the emails of the step. One email can add more than one, and bots are filtered out on a best-effort basis. */
  clicked_count: number;
}

/** The numbers of one step. A number that was not read within 15 seconds is `null`. */
export interface AutomationStepStatistics {
  step_id: string;
  /**
   * The step's type, such as `send_email`. `null` for a step that only runs name, which the
   * published version does not have.
   */
  step_type: string | null;
  /**
   * The runs that entered the step: without a window, the sum of the visits and `in_step`; with one,
   * the visits and the runs in the step now that entered it in the window.
   */
  entered: number | null;
  /** The live runs in the step now, `active` or `paused`, which no window bounds. */
  in_step: number | null;
  /**
   * The visits of the step, counted by exit, outcome and cause; with a window, those that left the
   * step in it.
   */
  exits: AutomationExitCount[] | null;
  /** The email counts of the emails of a `send_email` step. `null` for every other step. */
  messages: AutomationMessageCounts | null;
}

/** The numbers of each step of an automation, of its runs that are not test runs. */
export interface AutomationStatistics {
  object: "automation_statistics";
  automation_id: UUID;
  /**
   * The steps of the published version in its order, then by ID the steps that only runs, visits
   * and email counts of other versions name.
   */
  steps: AutomationStepStatistics[];
}

/**
 * A test run for one contact of the account. Name the contact with exactly one of `contact_id`,
 * `email` and `external_id`.
 */
export interface TestAutomationRequest {
  /**
   * The version that the run uses. A test of the draft runs on a copy of it, so a later `update()`
   * does not change the run.
   */
  version: "draft" | "published";
  /** The contact's ID. */
  contact_id?: UUID | null | undefined;
  /** The contact's email address. */
  email?: string | null | undefined;
  /** Your own ID of the contact. */
  external_id?: string | null | undefined;
  /**
   * The position of the trigger in the version's `triggers`, from 0, that starts the run. The first
   * trigger when omitted or `null`.
   */
  trigger_position?: number | null | undefined;
  /**
   * The event's data for an event trigger, with the limits of the `data` of `events.send()`. Only
   * an event trigger takes data. The trigger's filter does not apply to a test run.
   */
  data?: Record<string, unknown> | null | undefined;
  /**
   * Whether the run's emails go to the sandbox: each is a sandbox message, which is not delivered.
   * `false` when omitted or `null`.
   */
  sandbox?: boolean | null | undefined;
}

/** Cursor controls accepted by the automation list operation, which takes no filters. */
export type ListAutomationsParams = PaginationParams;

/**
 * The window of an automation's statistics. Each bound is included and may be left out; without
 * either, the numbers cover all the runs that are kept.
 */
export interface AutomationStatisticsParams {
  /** The start of the window, in RFC3339. */
  from_time?: ISODateTime | undefined;
  /** The end of the window, in RFC3339; after `from_time`. */
  to_time?: ISODateTime | undefined;
}

/** Request options of `automations.update()` and `publish()`. */
export type AutomationWriteOptions = RequestOptions & {
  /**
   * The automation's `revision` that the change was made from, a positive whole number. The SDK
   * sends it as the `If-Match` header. When the automation's revision is another, because a save
   * came after the read, the API answers 412 (`AhaSendAPIError` with `status` 412) and changes
   * nothing; read the automation again. Left out, nothing is checked.
   */
  ifRevision?: number | undefined;
};

/**
 * Manage the account's automations: series of steps that run for one contact at a time. An account
 * has at most 100 automations; deleted ones do not count. A write while the automation is being
 * changed answers 409 (`AhaSendConflictError`), and nothing was changed; try again in a moment.
 */
export interface AutomationsClient {
  /**
   * Fetch one newest-first page of automations using mutually exclusive cursors, each with its
   * published version and its draft, both without their `definition`; `get()` returns the
   * definitions. Authorization requires `automations:read`.
   */
  list(
    params?: ListAutomationsParams,
    options?: RequestOptions,
  ): AhaSendPromise<PaginatedResponse<Automation>>;

  /** Iterate through every automation, fetching cursor pages lazily. */
  iterate(
    params?: ListAutomationsParams,
    options?: RequestOptions,
  ): AsyncGenerator<Automation, void, undefined>;

  /**
   * Create an automation in the state `draft`, with its first draft when the request has a
   * definition; `publish()` makes it `active`. A draft can be unfinished, and `problems` names what
   * it lacks or holds that a publish refuses. An account that has 100 automations answers 409.
   * Unlike most creates, a 4xx answer is not stored for the idempotency key, so a retry with the same
   * key runs again. Authorization requires `automations:write`.
   */
  create(
    body: CreateAutomationRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<Automation>;

  /**
   * Count, per trigger of a definition, the account's stored events of a window that the trigger
   * matches, and the runs that the entry rule would have started from them, without saving
   * anything. The steps, `start` and the exit rules can be unfinished. The window is at most 30
   * days. The request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:read` and `contacts:read`.
   */
  preview(
    body: PreviewAutomationRequest,
    options?: RequestOptions,
  ): AhaSendPromise<AutomationPreview>;

  /**
   * Run a definition for one contact of the account without acting: it stores no run, sends no
   * email and changes no contact or list, and the clock jumps over each wait. A definition with any
   * problem is refused. A read of the contact's events that takes more than 15 seconds answers 503
   * (`AhaSendServerError`). The request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:read` and `contacts:read`.
   */
  simulate(
    body: SimulateAutomationRequest,
    options?: RequestOptions,
  ): AhaSendPromise<AutomationSimulation>;

  /**
   * Retrieve one automation with its published version, its draft and the draft's `problems`,
   * checked against the account's lists, campaigns and contact fields as they are now.
   * Authorization requires `automations:read`.
   */
  get(automationId: UUID, options?: RequestOptions): AhaSendPromise<Automation>;

  /**
   * Change the fields that the request names and keep the others: the name, the time zone, the type
   * until the first publish, and the draft. A definition replaces the draft, or makes one. The
   * published version does not change; `publish()` publishes the draft. Each update raises
   * `revision` by one, and no problem of the draft refuses it. With `ifRevision`, an automation
   * whose revision is another answers 412 and changes nothing; the SDK retries an update after a 5xx
   * or a lost answer, so a retry whose first attempt went through also answers 412.
   * Authorization requires `automations:write`.
   */
  update(
    automationId: UUID,
    body: UpdateAutomationRequest,
    options?: AutomationWriteOptions,
  ): AhaSendPromise<Automation>;

  /**
   * Delete an automation that has no live runs: cancel its runs, or wait for them to end, first. An
   * automation with live runs, test runs included, answers 409.
   * Authorization requires `automations:delete`.
   */
  delete(automationId: UUID, options?: RequestOptions): AhaSendPromise<SuccessResponse>;

  /**
   * Publish the draft: new runs start on it, and the version it replaces is `retired`, with its live
   * runs finishing on it. The first publish makes a `draft` automation `active`. A draft with any
   * problem is refused with 400, and an automation without a draft answers 409. A marketing
   * automation with an email step waits for the content checks of its emails: the API answers 202,
   * and `draft.status` is `validating` until they pass; `withResponse()` gives the status. With
   * `ifRevision`, an automation whose revision is another answers 412 and changes nothing. The
   * request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:write`.
   */
  publish(automationId: UUID, options?: AutomationWriteOptions): AhaSendPromise<Automation>;

  /**
   * Make an `active` or `stopped` automation `paused`. No run starts, and each live run holds in its
   * step until a resume. An automation in another state answers 409. The request takes no
   * idempotency key, so the SDK does not retry it. Authorization requires `automations:write`.
   */
  pause(automationId: UUID, options?: RequestOptions): AhaSendPromise<Automation>;

  /**
   * Make a `paused` or `stopped` automation `active` from now on. The runs that the pause held go
   * on, and an event from before the resume starts no run. An automation in another state answers
   * 409. The request takes no idempotency key, so the SDK does not retry it.
   * Authorization requires `automations:write`.
   */
  resume(automationId: UUID, options?: RequestOptions): AhaSendPromise<Automation>;

  /**
   * Make an `active` or `paused` automation `stopped`. No run starts, and the live runs go on to
   * their end. An automation in another state answers 409. The request takes no idempotency key,
   * so the SDK does not retry it. Authorization requires `automations:write`.
   */
  stop(automationId: UUID, options?: RequestOptions): AhaSendPromise<Automation>;

  /**
   * End every live run of the automation as `cancelled`, test runs included; the runs end shortly
   * after the answer, and the automation's state does not change. The request takes no idempotency
   * key, so the SDK does not retry it. Authorization requires `automations:write`.
   */
  cancelRuns(automationId: UUID, options?: RequestOptions): AhaSendPromise<SuccessResponse>;

  /**
   * Retrieve the numbers of each step of the automation, of its runs that are not test runs: the
   * visits by exit, outcome and cause, the runs in the step now, the runs that entered it, and the
   * email counts of a `send_email` step. A window of `from_time` and `to_time`, both included, bounds
   * every number but the runs in the step now; the email counts are kept by the hour.
   * Authorization requires `automations:read`.
   */
  getStats(
    automationId: UUID,
    params?: AutomationStatisticsParams,
    options?: RequestOptions,
  ): AhaSendPromise<AutomationStatistics>;

  /**
   * Start a test run of the draft or the published version for one contact of the account. A test
   * run acts for real on that contact, also when the automation is not `active`, and counts in no
   * entry rule and no usage. Its clock moves only with `runs.skipWait()`, and `runs.sendEvent()`
   * gives it the event that it waits for; a test run that stays in one step for 7 days ends as
   * `cancelled`. With `sandbox`, its emails are sandbox messages, which are not delivered. A test of
   * a marketing draft counts its emails against the account's daily test emails, shared with
   * campaign tests, unless it is a sandbox test, which counts no test email; a test that would go
   * over them answers 429 (`AhaSendRateLimitError`), which the SDK retries with the same key. A missing version, or a run that cannot start for the contact,
   * answers 409. Unlike most operations, a 4xx answer is not stored for the idempotency key, so a
   * retry with the same key runs again. Authorization requires `automations:write` and
   * `contacts:read`.
   */
  test(
    automationId: UUID,
    body: TestAutomationRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<AutomationRun>;

  /** Read the versions of an automation. */
  readonly versions: Readonly<AutomationVersionsClient>;

  /** Read an automation's runs, cancel one, and move a test run. */
  readonly runs: Readonly<AutomationRunsClient>;
}

/**
 * Take `ifRevision` out of the options of `update()` and `publish()`, and give the `If-Match` header
 * parameter that it stands for.
 */
function splitWriteOptions(options: AutomationWriteOptions): {
  readonly forwarded: ReturnType<typeof forwardOptions>;
  readonly header: { "If-Match"?: string };
} {
  assertPlainRecord(options, "request options");
  const { ifRevision, ...requestOptions } = options;
  if (
    ifRevision !== undefined &&
    (typeof ifRevision !== "number" || !Number.isSafeInteger(ifRevision) || ifRevision < 1)
  ) {
    throw new AhaSendConfigurationError(
      "AhaSend: `request options.ifRevision` must be a positive whole number.",
    );
  }
  return {
    forwarded: forwardOptions(requestOptions),
    header: ifRevision === undefined ? {} : { "If-Match": `"${ifRevision}"` },
  };
}

class AutomationsClientImplementation implements AutomationsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;
  readonly #versions: Readonly<AutomationVersionsClient>;
  readonly #runs: Readonly<AutomationRunsClient>;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
    this.#versions = createFrozenFacade(createAutomationVersionsClient(operations, accountId));
    this.#runs = createFrozenFacade(createAutomationRunsClient(operations, accountId));
  }

  list(
    params: ListAutomationsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<Automation>> {
    return this.#operations.execute(
      "getAutomations",
      { path: { account_id: this.#accountId }, query: params },
      forwardOptions(options),
    );
  }

  iterate(
    params: ListAutomationsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<Automation, void, undefined> {
    return paginate<Automation, ListAutomationsParams>((page) => this.list(page, options), params);
  }

  create(
    body: CreateAutomationRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<Automation> {
    return this.#operations.execute(
      "createAutomation",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  preview(
    body: PreviewAutomationRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<AutomationPreview> {
    return this.#operations.execute(
      "previewAutomation",
      { path: { account_id: this.#accountId }, body },
      forwardOptions(options),
    );
  }

  simulate(
    body: SimulateAutomationRequest,
    options: RequestOptions = {},
  ): AhaSendPromise<AutomationSimulation> {
    return this.#operations.execute(
      "simulateAutomation",
      { path: { account_id: this.#accountId }, body },
      forwardOptions(options),
    );
  }

  get(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<Automation> {
    return this.#operations.execute(
      "getAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  update(
    automationId: UUID,
    body: UpdateAutomationRequest,
    options: AutomationWriteOptions = {},
  ): AhaSendPromise<Automation> {
    const { forwarded, header } = splitWriteOptions(options);
    return this.#operations.execute(
      "updateAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId }, header, body },
      forwarded,
    );
  }

  delete(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "deleteAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  publish(automationId: UUID, options: AutomationWriteOptions = {}): AhaSendPromise<Automation> {
    const { forwarded, header } = splitWriteOptions(options);
    return this.#operations.execute(
      "publishAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId }, header },
      forwarded,
    );
  }

  pause(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<Automation> {
    return this.#operations.execute(
      "pauseAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  resume(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<Automation> {
    return this.#operations.execute(
      "resumeAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  stop(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<Automation> {
    return this.#operations.execute(
      "stopAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  cancelRuns(automationId: UUID, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "cancelAutomationRuns",
      { path: { account_id: this.#accountId, automation_id: automationId } },
      forwardOptions(options),
    );
  }

  getStats(
    automationId: UUID,
    params: AutomationStatisticsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<AutomationStatistics> {
    return this.#operations.execute(
      "getAutomationStatistics",
      { path: { account_id: this.#accountId, automation_id: automationId }, query: params },
      forwardOptions(options),
    );
  }

  test(
    automationId: UUID,
    body: TestAutomationRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<AutomationRun> {
    return this.#operations.execute(
      "testAutomation",
      { path: { account_id: this.#accountId, automation_id: automationId }, body },
      forwardWithIdempotency(options),
    );
  }

  /** Read the versions of an automation. */
  get versions(): Readonly<AutomationVersionsClient> {
    return this.#versions;
  }

  /** Read an automation's runs, cancel one, and move a test run. */
  get runs(): Readonly<AutomationRunsClient> {
    return this.#runs;
  }
}

/** @internal Construct the automations resource implementation for the root client. */
export function createAutomationsClient(
  operations: OperationExecutor,
  accountId: UUID,
): AutomationsClient {
  return new AutomationsClientImplementation(operations, accountId);
}
