/**
 * A step's ID: 1–64 characters of `a-z`, `0-9`, `_` and `-`, unique in the definition. The same ID
 * in a later version is the same step.
 */
export type AutomationStepID = string;

/**
 * A label for the step, in plain text, at most 100 characters. Spaces at either end are dropped,
 * and an empty name is no name. The name changes nothing that a run does: runs and numbers keep to
 * the step's ID, so a new name keeps the step's history.
 */
export type AutomationStepName = string;

/**
 * What the step is for, in plain text, at most 1,000 characters. Spaces at either end are dropped,
 * and an empty description is no description. It changes nothing that a run does.
 */
export type AutomationStepDescription = string;

/**
 * A whole number and one of `m`, `h`, `d` or `w`, from 1 minute to 365 days, such as `15m`, `6h`,
 * `3d` or `2w`.
 */
export type AutomationDuration = string;

/** A custom event name, as `events.send()` takes it, such as `order.created`. */
export type AutomationEventName = string;

/** The type of a trigger: what starts a run. */
export type AutomationTriggerType = "event" | "list" | "segment" | "contact";

/**
 * The value of an `event.data` condition in the filter of a `wait_for_event` step that compares
 * the incoming event's data with the run data, such as `{ path: "trigger.data.order_id" }`. In an
 * `update_contact` step, the value at that path in the run data.
 */
export interface AutomationPathValue {
  /** A path in the run data. */
  path?: string | undefined;
}

/**
 * The value of a `campaign_count` condition, as a segment's (`SegmentCampaignCount`). A draft
 * can lack `count` or `since`, which its `problems` name.
 */
export interface AutomationCampaignCount {
  /** The number of campaigns, a whole number from 1 to 1000, or from 2 for `received_fewer_than`. */
  count?: number | undefined;
  /**
   * When the window starts: a relative time of the form `M days ago`, `M weeks ago`, `M months ago`
   * or `M years ago`, with M from 1 to 365 days, 52 weeks, 12 months or 1 year. It starts at the
   * beginning of its day in the automation's time zone.
   */
  since?: string | undefined;
}

/**
 * The value a condition's operator compares with: a string, a number, a boolean, `null` for an
 * operator that takes none, an {@link AutomationCampaignCount} for `campaign_count`, or an
 * {@link AutomationPathValue} in the filter of a `wait_for_event` step.
 */
export type AutomationConditionValue =
  | string
  | number
  | boolean
  | null
  | AutomationCampaignCount
  | AutomationPathValue;

/**
 * One rule. `field` names what it reads:
 *
 * - A contact field, `list`, `campaign`, `any_campaign` or `campaign_count`: a segment condition
 *   (`SegmentCondition`), with its operators and values. It reads the run's contact as it is
 *   when the step runs.
 * - `segment` with `in` or `not_in` and a segment ID: whether the contact is a member of the
 *   segment.
 * - A path in the run data: `trigger.type`, `trigger.event`, `trigger.event_id`,
 *   `trigger.occurred_at` or a path under `trigger.data`; `events.<step_id>.<path>`, the event that
 *   a `wait_for_event` step received; or `steps.<step_id>.<path>`, what a step returned.
 * - `event.data.<path>`: the data of the incoming event. Only the filter of an event trigger or of
 *   a `wait_for_event` step holds these conditions, and a filter holds no others.
 *
 * A run-data or `event.data` condition takes the operators for the JSON type of its value: for a
 * text `equal`, `not_equal`, `contains`, `not_contains`, `begins_with`, `not_begins_with`,
 * `ends_with` and `not_ends_with`; for a number `equal`, `not_equal`, `less`, `less_or_equal`,
 * `greater` and `greater_or_equal`; and with no value `is_true`, `is_false`, `is_null` and
 * `is_not_null`. A date in the data is a text. `is_null` holds for a path that is missing or
 * `null`. Under any other operator, a path that is missing, or that holds a value of another JSON
 * type, makes a `not_equal`, `not_contains`, `not_begins_with` or `not_ends_with` condition true and
 * every other condition false.
 */
export interface AutomationCondition {
  /**
   * A contact field, `list`, `campaign`, `any_campaign`, `campaign_count`, `segment`, a run-data
   * path or `event.data.<path>`.
   */
  field?: string | undefined;
  /** The operator, one that applies to `field`. */
  op?: string | undefined;
  /**
   * The value that the operator compares with. Left out, or `null`, for an operator that takes
   * none.
   */
  value?: AutomationConditionValue | undefined;
}

/** A nested group of conditions. A group cannot hold another group. */
export interface AutomationNestedConditionGroup {
  /** Whether all of the group's conditions must hold or any of them. */
  match?: "all" | "any" | undefined;
  conditions?: readonly AutomationCondition[] | undefined;
}

/**
 * A group of conditions. It holds conditions and groups, and a group holds conditions only, so
 * groups nest one level deep. It has the limits of a segment definition
 * (`SegmentDefinition`).
 */
export interface AutomationConditionGroup {
  /** Whether all of the conditions must hold or any of them. */
  match?: "all" | "any" | undefined;
  conditions?: readonly (AutomationCondition | AutomationNestedConditionGroup)[] | undefined;
}

/** A custom event of the contact starts a run, when the event's data matches `filter`. */
export interface AutomationEventTrigger {
  type: "event";
  event?: AutomationEventName | undefined;
  /**
   * Conditions on the event's data, `event.data.<path>` only. No filter starts a run for every such
   * event.
   */
  filter?: AutomationConditionGroup | null | undefined;
}

/**
 * A change of the contact's membership of a list starts a run: `subscribed` when the contact gets
 * a `confirmed` membership, as a new membership or by a confirmation; `unsubscribed` when the
 * membership becomes `unsubscribed`; `removed` when the membership is removed. Changes by the API,
 * the dashboard, a recipient and AhaSend start runs; an import and a list copy start none.
 */
export interface AutomationListTrigger {
  type: "list";
  /** The list's ID. */
  list_id?: string | undefined;
  on?: "subscribed" | "unsubscribed" | "removed" | undefined;
}

/**
 * The contact entering or leaving a segment starts a run. A segment that is `building` starts no
 * runs, and a run starts as late as the segment's members follow its rules.
 */
export interface AutomationSegmentTrigger {
  type: "segment";
  /** The segment's ID. */
  segment_id?: string | undefined;
  on?: "entered" | "exited" | undefined;
}

/** A new contact starts a run. A contact made by an import starts none. */
export interface AutomationContactTrigger {
  type: "contact";
  on?: "created" | undefined;
}

/** What starts a run. `type` decides the trigger's fields. */
export type AutomationTrigger =
  | AutomationEventTrigger
  | AutomationListTrigger
  | AutomationSegmentTrigger
  | AutomationContactTrigger;

/**
 * Whether a trigger starts a run. A run belongs to its contact and its key, and a contact has at
 * most one live run of the automation per key.
 */
export interface AutomationEntry {
  /**
   * - `once`: one run ever per contact and key.
   * - `every_time`: a new run whenever the contact has no live run with the key.
   * - `after`: a new run when the contact's last run with the key ended at least `duration` ago.
   */
  mode?: "once" | "every_time" | "after" | undefined;
  duration?: AutomationDuration | undefined;
  /**
   * Where the run's key comes from: `trigger.event_id`, for one run per event, or a path under
   * `trigger.data`, such as `trigger.data.order_id` for one run per order. A text or a number there
   * is the key. Without `key`, and when the trigger has no text or number at the path, the key is
   * empty. A key of more than 255 characters starts no run.
   */
  key?: string | undefined;
}

/** A custom event of the contact ends the contact's live runs. */
export interface AutomationEventExitRule {
  type: "event";
  event?: AutomationEventName | undefined;
}

/** The contact entering or leaving a segment ends the contact's live runs. */
export interface AutomationSegmentExitRule {
  type: "segment";
  /** The segment's ID. */
  segment_id?: string | undefined;
  on?: "entered" | "exited" | undefined;
}

/** A rule that ends the contact's live runs of the automation as `exited`. */
export type AutomationExitRule = AutomationEventExitRule | AutomationSegmentExitRule;

/**
 * The email of a `send_email` step.
 *
 * - A `marketing` automation sends a campaign template. Publish copies its design into the version,
 *   so a later change of the template reaches the automation at its next publish. The step needs
 *   `subject` and `preview_text`, and the design needs an unsubscribe link; a design with the
 *   view-in-browser link is refused.
 * - A `transactional` automation sends the published version of a transactional template at the
 *   time of the send. `subject` and `preview_text` replace the template's. A run whose template
 *   needs a variable that the email does not get ends as `failed`.
 * - Either can send an email that was made in the dashboard for this automation. Publish copies its
 *   design into the version, and the step needs `subject`.
 *
 * The email gets the variables of the contact that a campaign email gets, and the run data as
 * `trigger`, `events` and `steps`, such as `{{ trigger.data.order_id }}`. No value can be blank or
 * start or end with a space or a line break; leave an optional key out instead.
 */
export interface AutomationSendEmailConfig {
  /**
   * A campaign template in a `marketing` automation, a transactional template in a `transactional`
   * one, or an email that was made in the dashboard for this automation.
   */
  template_id?: string | undefined;
  /** The ID of the sender domain, a verified domain of the account. */
  domain_id?: string | undefined;
  /** The part of the sender's address before the `@`, such as `hello`. */
  from?: string | undefined;
  /** The sender's name. */
  from_name?: string | undefined;
  /** A reply-to address, such as `replies@example.com`. */
  reply_to?: string | undefined;
  /** The name of `reply_to`, which it needs. */
  reply_to_name?: string | undefined;
  /** The subject. Required in a `marketing` automation, and for an email made in the dashboard. */
  subject?: string | undefined;
  /** The preview text. Required in a `marketing` automation. */
  preview_text?: string | undefined;
}

/**
 * Sends one email to the run's contact. The step leaves by `default` when the email is sent, and by
 * `not_sent` when the contact cannot get it; with no `not_sent` step the run then ends as `exited`.
 */
export interface AutomationSendEmailStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "send_email";
  config?: AutomationSendEmailConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        default?: AutomationStepID | undefined;
        not_sent?: AutomationStepID | undefined;
      }
    | undefined;
}

/** How long a `delay` step waits. */
export interface AutomationDelayConfig {
  duration?: AutomationDuration | undefined;
}

/** Waits `duration` from when the run reached the step, and leaves by `default`. */
export interface AutomationDelayStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "delay";
  config?: AutomationDelayConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        default?: AutomationStepID | undefined;
      }
    | undefined;
}

/** The conditions of a `condition` step, on the contact, its segments and the run data. */
export type AutomationConditionConfig = AutomationConditionGroup;

/** Checks its conditions once, when the run reaches it, and leaves by `true` or `false`. */
export interface AutomationConditionStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "condition";
  config?: AutomationConditionConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        true?: AutomationStepID | undefined;
        false?: AutomationStepID | undefined;
      }
    | undefined;
}

/** The event that a `wait_for_event` step waits for, and how long. */
export interface AutomationWaitForEventConfig {
  event?: AutomationEventName | undefined;
  timeout?: AutomationDuration | undefined;
  /**
   * Conditions on the event's data, `event.data.<path>` only, whose values may be an
   * {@link AutomationPathValue}.
   */
  filter?: AutomationConditionGroup | null | undefined;
}

/**
 * Waits for a custom event of the run's contact. The step leaves by `received` when such an event
 * comes and matches `filter`, with the event in the run data as `events.<step_id>`, and by
 * `timeout` when the time is up.
 */
export interface AutomationWaitForEventStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "wait_for_event";
  config?: AutomationWaitForEventConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        received?: AutomationStepID | undefined;
        timeout?: AutomationStepID | undefined;
      }
    | undefined;
}

/**
 * The value that an `update_contact` step writes: a string, a number, a boolean, `null` to clear an
 * attribute, or an {@link AutomationPathValue} for the value at that path in the run data.
 */
export type AutomationUpdateContactValue = string | number | boolean | null | AutomationPathValue;

/** The fields that an `update_contact` step writes. */
export interface AutomationUpdateContactConfig {
  /**
   * The fields to write, at least one, each with its value: `first_name` and `last_name` with a
   * text, and `attributes.<key>`, for a contact field of the account, with a value of the field's
   * type or `null` to clear it.
   */
  fields?: Record<string, AutomationUpdateContactValue> | undefined;
}

/**
 * Writes fields of the run's contact, as a contact update does, and leaves by `default`. The change
 * sends its contact webhooks and updates the contact's segments.
 */
export interface AutomationUpdateContactStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "update_contact";
  config?: AutomationUpdateContactConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        default?: AutomationStepID | undefined;
      }
    | undefined;
}

/** The list that an `add_to_list` step adds the contact to. */
export interface AutomationAddToListConfig {
  /** The list's ID. */
  list_id?: string | undefined;
}

/**
 * Adds the run's contact to a list as `confirmed`, with no confirmation email, also on a `double`
 * list; a contact already on the list keeps its status. Leaves by `default`.
 */
export interface AutomationAddToListStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "add_to_list";
  config?: AutomationAddToListConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        default?: AutomationStepID | undefined;
      }
    | undefined;
}

/** The list that a `remove_from_list` step removes the contact from. */
export interface AutomationRemoveFromListConfig {
  /** The list's ID. */
  list_id?: string | undefined;
}

/**
 * Removes the run's contact from a list, and leaves by `default`. A contact that unsubscribed from
 * the list, or reported it as spam, stays on it, so that the list keeps their choice: the visit is
 * `skipped`.
 */
export interface AutomationRemoveFromListStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "remove_from_list";
  config?: AutomationRemoveFromListConfig | undefined;
  /** The next step of each exit. */
  next?:
    | {
        default?: AutomationStepID | undefined;
      }
    | undefined;
}

/** The reason that an `exit` step gives the run. */
export interface AutomationExitConfig {
  /** The run's reason, 1–255 characters. */
  reason?: string | undefined;
}

/** Ends the run as `exited`, with `reason`. It has no exits. */
export interface AutomationExitStep {
  id: AutomationStepID;
  name?: AutomationStepName | undefined;
  description?: AutomationStepDescription | undefined;
  type: "exit";
  config?: AutomationExitConfig | undefined;
}

/** One step of a definition. `type` decides its `config` and the exits of its `next`. */
export type AutomationStep =
  | AutomationSendEmailStep
  | AutomationDelayStep
  | AutomationConditionStep
  | AutomationWaitForEventStep
  | AutomationUpdateContactStep
  | AutomationAddToListStep
  | AutomationRemoveFromListStep
  | AutomationExitStep;

/**
 * The steps of an automation version, and what starts and ends its runs. Any one of the triggers
 * starts a run, at the step `start`. Each step names the next step of each of its exits in `next`;
 * an exit with no next step ends the run as `completed`. Steps cannot form a loop. A definition is
 * at most 262,144 bytes of JSON as stored.
 *
 * A definition with a fault of structure is refused with 400 and a message that names each fault
 * by its path, such as `steps[2].next.timeout`: a key that its object does not have, a value of the
 * wrong JSON type, a group nested deeper than one level, a missing or unknown `schema_version` or
 * `type`, an exit that the step's type does not have, a step `id` that is not valid or is used
 * twice, a `start` or a `next` that names no step, a loop, a definition over its size, more steps,
 * triggers or exit rules than allowed, or a step name or description over its length. A part
 * given as `null` is a part left out.
 *
 * Any other definition is saved as a draft, an unfinished one too: the automation's `problems` name
 * what it lacks and what a publish refuses. A list, segment, campaign, template, domain or contact
 * field that a draft or a published version uses cannot be deleted. The SDK checks none of this;
 * the API names each problem by its path.
 */
export interface AutomationDefinition {
  /** The version of this format. */
  schema_version: 1;
  /** At most 5 triggers. */
  triggers?: readonly AutomationTrigger[] | undefined;
  entry?: AutomationEntry | undefined;
  /** At most 5 rules that end the contact's live runs of the automation as `exited`. */
  exit_on?: readonly AutomationExitRule[] | undefined;
  /** The step that a run starts at. */
  start?: AutomationStepID | undefined;
  /** At most 100 steps. */
  steps?: readonly AutomationStep[] | undefined;
}
