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
import { forwardOptions, forwardWithIdempotency } from "./_helpers.js";

/** The language of a form's own texts and of its pages. */
export type FormLanguage =
  | "en"
  | "bg"
  | "cs"
  | "da"
  | "de"
  | "el"
  | "es"
  | "et"
  | "fi"
  | "fr"
  | "hr"
  | "hu"
  | "it"
  | "lt"
  | "lv"
  | "nb"
  | "nl"
  | "pl"
  | "pt"
  | "ro"
  | "sk"
  | "sl"
  | "sv";

/**
 * `live` shows the published version; `off` says that sign-ups are closed. Only a publish, a turn
 * on or off and a block by an admin change it.
 */
export type FormState = "off" | "live";

/**
 * `double` sends a confirmation email after a sign-up; `single` adds people at once, on a paid
 * plan only.
 */
export type FormOptIn = "double" | "single";

/** What follows a sign-up: the thank-you text, or a redirect to `redirect_url`. */
export type FormAfter = "message" | "redirect";

/** Where the answer of a field goes: the email address, the first or last name, or a contact field. */
export type FormFieldSource = "email" | "first_name" | "last_name" | "contact_field";

/**
 * How a field asks: `select` shows `options` as a list of choices; `number`, `boolean` and `date`
 * follow from the type of the contact field.
 */
export type FormFieldType = "text" | "select" | "number" | "boolean" | "date";

/**
 * The status of a form's last publish, or `blocked`:
 *
 * - `publishing`: the content check runs.
 * - `failed`: the form did not pass the check.
 * - `not_run`: the check could not run.
 * - `changed`: the form changed while it was checked, so nothing went online.
 * - `blocked`: an admin blocked the form, which can't be published or turned on.
 */
export type FormPublishStatus = "publishing" | "failed" | "not_run" | "changed" | "blocked";

/** The sender of the confirmation email. */
export interface FormSender {
  /**
   * The address that the confirmation email comes from, on a verified domain of the account; it
   * sets the form's domain.
   */
  email: string;
  /** The name that the confirmation email comes from. */
  name: string;
}

/** A field of a form. */
export interface FormField {
  source: FormFieldSource;
  /** The key of the contact field, for the source `contact_field`; absent for the other sources. */
  key?: string;
  label: string;
  /** The text in the empty field. */
  placeholder: string;
  type: FormFieldType;
  /** Whether the field must be filled in; the email address is always required. */
  required: boolean;
  /** The choices of a `select` field. */
  options: string[];
}

/** A link at the foot of a form's page. */
export interface FormFooterLink {
  label: string;
  url: string;
}

/** What people see on the form itself. */
export interface FormContent {
  /** Whether the form shows the logo of the design. */
  show_logo: boolean;
  /** The short text above the heading. */
  overline: string;
  heading: string;
  /** The text below the heading. */
  text: string;
  /** The fields of the form, in order; the email address field is always one of them. */
  fields: FormField[];
  /** The text of the button. */
  button: string;
  /** The consent text that the form shows and that a consent record keeps. */
  consent: string;
  /** Whether people tick a box to agree to the consent text. */
  consent_box: boolean;
  /** The link to the privacy policy, which a publish needs. */
  privacy_url: string;
  /** The small text below the button. */
  notes: string;
  /** The links at the foot of the page. */
  footer: FormFooterLink[];
}

/** How the form and its pages look. Colors are `#rrggbb`. */
export interface FormDesign {
  /** The color of the page. */
  background: string;
  /**
   * The address in the account's media library of the picture of the page, or `null` for none. A
   * picture that was deleted from the media library shows `null`, but the draft keeps it, and each
   * update and publish refuses it at `design.image` until an update names another picture or
   * `null`.
   */
  image: string | null;
  /** Where the picture is: behind the form or beside it. */
  image_place: "behind" | "beside";
  /** How much the background color covers the picture behind the form, in percent (0–90). */
  image_shade: number;
  /** The address in the account's media library of the logo, or `null` for none, as `image`. */
  logo: string | null;
  /** Whether the form is on a card. */
  card: boolean;
  card_color: string;
  /** The color of the text. */
  text: string;
  /** The color of the links and of the focus. */
  accent: string;
  /** The color of the button. */
  button: string;
  /** The color of the text of the button. */
  button_text: string;
  /** The color of the fields. */
  field_background: string;
  /** The color of the border of the fields. */
  field_border: string;
  /** The key of the font of the heading; the font must have the letters of the form's language. */
  heading_font: string;
  /** The key of the font of the other texts, as `heading_font`. */
  body_font: string;
  heading_size: "s" | "m" | "l";
  logo_size: "s" | "m" | "l";
  /** How the texts are aligned. */
  align: "center" | "left";
  /** The radius of the corners, in pixels (0–28). */
  corners: number;
  /** Where the button is next to the email address field. */
  button_place: "inside" | "beside" | "below";
  /** The layout of the form in an embed. */
  embed_layout: "full" | "compact";
  /** Whether an embed has no background of its own. */
  embed_clear: boolean;
}

/** The texts of the steps after a sign-up. */
export interface FormTexts {
  /** The heading of the page that asks people to confirm in their inbox. */
  inbox_heading: string;
  /** The text of that page. */
  inbox_text: string;
  /** The subject of the confirmation email. */
  email_subject: string;
  /** The text of the confirmation email. */
  email_text: string;
  /** The text of the button of the confirmation email. */
  email_button: string;
  /** The heading of the thank-you page. */
  thanks_heading: string;
  /** The text of the thank-you page. */
  thanks_text: string;
}

/** The addresses of the form's page and of its embed script. */
export interface FormURLs {
  page: string;
  embed_script: string;
}

/**
 * The status of a form's last publish, or `blocked`, with the text that the editor shows about
 * it. The text names no reason of a check.
 */
export interface FormPublish {
  status: FormPublishStatus;
  message: string;
}

/**
 * A sign-up form: its draft, the link and the codes of the version that a website shows, and the
 * status of its last publish.
 */
export interface Form {
  object: "form";
  id: UUID;
  /**
   * The name of the form's page in its address on the domain's own subscription host; a new form
   * gets one from its name.
   */
  page_name: string;
  /** The name of the form, which only the account sees. */
  name: string;
  language: FormLanguage;
  state: FormState;
  /** The lists that a sign-up joins, at most 50. */
  list_ids: UUID[];
  /** Whether the form shows its lists and people tick the ones they want. */
  let_choose: boolean;
  from: FormSender;
  content: FormContent;
  design: FormDesign;
  opt_in: FormOptIn;
  /**
   * The name of the person, or the label of the API key, that turned single opt-in on; empty for
   * double opt-in.
   */
  single_accepted_by: string;
  /** When single opt-in was turned on; `null` for double opt-in. */
  single_accepted_at: ISODateTime | null;
  texts: FormTexts;
  after: FormAfter;
  /** The address that people go to after a sign-up, for `after` `redirect`. */
  redirect_url: string;
  /** The addresses of the published version, and of the draft before the first publish. */
  urls: FormURLs;
  /** The script that shows the form on a website. */
  embed_code: string;
  /** The HTML of the form, which posts to its page. */
  html_code: string;
  /** Whether the draft has changes that are not published; always true before the first publish. */
  unpublished_changes: boolean;
  /** When the form was last published; `null` before the first publish. */
  published_at: ISODateTime | null;
  /**
   * The status of the last publish, or `blocked` for a form that an admin blocked; `null` when the
   * last publish went through, there was none, or the form was turned off since, and the form is
   * not blocked.
   */
  publish: FormPublish | null;
  /** The number of sign-ups since the form was made. */
  signups: number;
  /** The number of sign-ups that were confirmed. */
  confirmations: number;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** The sender of the confirmation email. An omitted property keeps its value. */
export interface FormSenderInput {
  /** An address on a verified domain of the account; it sets the form's domain. */
  email?: string | null | undefined;
  /** `null` empties the name. */
  name?: string | null | undefined;
}

/**
 * A field of a form in a request. A property that an item leaves out is empty. An array of fields
 * is replaced as a whole.
 */
export interface FormFieldInput {
  source?: FormFieldSource | undefined;
  /** The key of the contact field, for the source `contact_field`. */
  key?: string | undefined;
  label?: string | undefined;
  placeholder?: string | undefined;
  type?: FormFieldType | undefined;
  required?: boolean | undefined;
  /** The choices of a `select` field, at most 50. */
  options?: readonly string[] | undefined;
}

/** A link at the foot of a form's page in a request. A property that it leaves out is empty. */
export interface FormFooterLinkInput {
  label?: string | undefined;
  url?: string | undefined;
}

/**
 * What people see on the form itself. An omitted property keeps its value; `null` empties a text
 * or an array, and an array is replaced as a whole. A boolean cannot be `null`.
 */
export interface FormContentInput {
  show_logo?: boolean | undefined;
  overline?: string | null | undefined;
  heading?: string | null | undefined;
  text?: string | null | undefined;
  /** At most 10 fields; the email address field is always one of them. */
  fields?: readonly FormFieldInput[] | null | undefined;
  button?: string | null | undefined;
  consent?: string | null | undefined;
  consent_box?: boolean | undefined;
  /** The link to the privacy policy, which a publish needs. */
  privacy_url?: string | null | undefined;
  notes?: string | null | undefined;
  /** At most 10 links. */
  footer?: readonly FormFooterLinkInput[] | null | undefined;
}

/**
 * How the form and its pages look. An omitted property keeps its value; `null` empties a text, a
 * number or a picture. A boolean and a choice cannot be `null`. A picture is named by its address
 * in the account's media library; upload pictures in the dashboard.
 */
export interface FormDesignInput {
  background?: string | null | undefined;
  /** The picture of the page; `null` removes it. */
  image?: string | null | undefined;
  image_place?: "behind" | "beside" | undefined;
  image_shade?: number | null | undefined;
  /** The logo; `null` removes it. */
  logo?: string | null | undefined;
  card?: boolean | undefined;
  card_color?: string | null | undefined;
  text?: string | null | undefined;
  accent?: string | null | undefined;
  button?: string | null | undefined;
  button_text?: string | null | undefined;
  field_background?: string | null | undefined;
  field_border?: string | null | undefined;
  heading_font?: string | null | undefined;
  body_font?: string | null | undefined;
  heading_size?: "s" | "m" | "l" | undefined;
  logo_size?: "s" | "m" | "l" | undefined;
  align?: "center" | "left" | undefined;
  corners?: number | null | undefined;
  button_place?: "inside" | "beside" | "below" | undefined;
  embed_layout?: "full" | "compact" | undefined;
  embed_clear?: boolean | undefined;
}

/** The texts of the steps after a sign-up. An omitted property keeps its value; `null` empties it. */
export interface FormTextsInput {
  inbox_heading?: string | null | undefined;
  inbox_text?: string | null | undefined;
  email_subject?: string | null | undefined;
  email_text?: string | null | undefined;
  email_button?: string | null | undefined;
  thanks_heading?: string | null | undefined;
  thanks_text?: string | null | undefined;
}

/**
 * A new form. The fields that the request leaves out come from the account's Branding and the
 * first texts of the form's language, which is the account's recipient language when the request
 * names none.
 */
export interface CreateFormRequest {
  /** The name of the form's page in its address; a new form gets one from its name. */
  page_name?: string | null | undefined;
  /** The name of the form, which only the account sees. */
  name: string;
  language?: FormLanguage | undefined;
  /** The lists that a sign-up joins, at most 50. */
  list_ids: readonly UUID[];
  let_choose?: boolean | undefined;
  /** The sender of the confirmation email; `email` is on a verified domain of the account. */
  from: FormSenderInput;
  content?: FormContentInput | undefined;
  design?: FormDesignInput | undefined;
  /** `single` on a paid plan turns single opt-in on; without a paid plan it answers 403. */
  opt_in?: FormOptIn | undefined;
  texts?: FormTextsInput | undefined;
  after?: FormAfter | undefined;
  redirect_url?: string | null | undefined;
}

/**
 * The fields of the draft that an update changes. An omitted property keeps its value. Each field
 * of an object changes on its own and an array is replaced as a whole; `null` empties a text, a
 * number, an array or a picture. A new `language` first changes the texts that are still the first
 * texts of the old language into those of the new one, and then the texts that the request names
 * take their place.
 */
export interface UpdateFormRequest {
  page_name?: string | null | undefined;
  name?: string | null | undefined;
  language?: FormLanguage | undefined;
  list_ids?: readonly UUID[] | null | undefined;
  let_choose?: boolean | undefined;
  from?: FormSenderInput | undefined;
  content?: FormContentInput | undefined;
  design?: FormDesignInput | undefined;
  /** `single` on a paid plan turns single opt-in on; without a paid plan it answers 403. */
  opt_in?: FormOptIn | undefined;
  texts?: FormTextsInput | undefined;
  after?: FormAfter | undefined;
  redirect_url?: string | null | undefined;
}

/** Cursor controls accepted by the form list operation, which takes no filters. */
export type ListFormsParams = PaginationParams;

/**
 * Manage the account's sign-up forms. A form has a draft and, after its first publish, a published
 * version, which its page and its embed show. `create()` and `update()` change the draft only;
 * `publish()` puts it online. A form that is being changed answers a write with 409
 * (`AhaSendConflictError`); nothing was changed, so try again in a moment. The keyed writes store
 * and replay a 2xx only: a 4xx is not stored and releases the idempotency key.
 */
export interface FormsClient {
  /**
   * Fetch one newest-first page of forms using mutually exclusive cursors.
   * Authorization requires `forms:read`.
   */
  list(params?: ListFormsParams, options?: RequestOptions): AhaSendPromise<PaginatedResponse<Form>>;

  /** Iterate through every form, fetching cursor pages lazily. */
  iterate(
    params?: ListFormsParams,
    options?: RequestOptions,
  ): AsyncGenerator<Form, void, undefined>;

  /**
   * Create a form from `name`, `list_ids` and `from`, and the other fields the request names. The
   * form is `off` and not published. A form that the checks refuse answers 400 with a message that
   * names every problem by its path; `opt_in: "single"` without a paid plan answers 403; an
   * account with 100 forms answers 409. Authorization requires `forms:write`.
   */
  create(body: CreateFormRequest, options?: IdempotencyRequestOptions): AhaSendPromise<Form>;

  /**
   * Retrieve one form by UUID: its draft, the link and the codes of the version that a website
   * shows, the status of its last publish, and its numbers of sign-ups and confirmations.
   * Authorization requires `forms:read`.
   */
  get(formId: UUID, options?: RequestOptions): AhaSendPromise<Form>;

  /**
   * Change the fields of the draft that the request names; visitors see the change after the next
   * publish. A form with single opt-in keeps who turned it on. `opt_in: "single"` without a paid
   * plan answers 403 and saves nothing. Authorization requires `forms:write`.
   */
  update(
    formId: UUID,
    body: UpdateFormRequest,
    options?: IdempotencyRequestOptions,
  ): AhaSendPromise<Form>;

  /**
   * Delete one form. A form that a list uses for double opt-in answers 409 until the list changes.
   * A sign-up of the form can still be confirmed after the delete.
   * Authorization requires `forms:delete`.
   */
  delete(formId: UUID, options?: RequestOptions): AhaSendPromise<SuccessResponse>;

  /**
   * Put the draft online. A form that needs no content check, such as after a change of a color
   * only, goes online at once. When its content failed the last check, the answer shows
   * `publish.status` `failed` at once, and no new check runs until the content changes. Otherwise
   * the answer shows `publish.status` `publishing`, and the form goes online when the check passes;
   * no webhook marks its end, so read the form again with `get()`. A draft that the checks of a publish refuse, such as one without a privacy link,
   * answers 400; a form that an admin blocked answers 409. Authorization requires `forms:write`.
   */
  publish(formId: UUID, options?: IdempotencyRequestOptions): AhaSendPromise<Form>;

  /**
   * Make a published form `live` again, with its published version. A form that was never
   * published, or that an admin blocked, answers 409. A published version that the checks of a
   * publish refuse answers 400, with a message that names its problems; fix them in the draft and
   * publish again. Authorization requires `forms:write`.
   */
  turnOn(formId: UUID, options?: IdempotencyRequestOptions): AhaSendPromise<Form>;

  /**
   * Turn a form `off`: its page and its embed say that sign-ups are closed. A form that a list
   * uses for double opt-in answers 409 until the list changes. Authorization requires
   * `forms:write`.
   */
  turnOff(formId: UUID, options?: IdempotencyRequestOptions): AhaSendPromise<Form>;
}

class FormsClientImplementation implements FormsClient {
  readonly #operations: OperationExecutor;
  readonly #accountId: UUID;

  constructor(operations: OperationExecutor, accountId: UUID) {
    this.#operations = operations;
    this.#accountId = accountId;
  }

  list(
    params: ListFormsParams = {},
    options: RequestOptions = {},
  ): AhaSendPromise<PaginatedResponse<Form>> {
    return this.#operations.execute(
      "getForms",
      { path: { account_id: this.#accountId }, query: params },
      forwardOptions(options),
    );
  }

  iterate(
    params: ListFormsParams = {},
    options: RequestOptions = {},
  ): AsyncGenerator<Form, void, undefined> {
    return paginate<Form, ListFormsParams>((page) => this.list(page, options), params);
  }

  create(body: CreateFormRequest, options: IdempotencyRequestOptions = {}): AhaSendPromise<Form> {
    return this.#operations.execute(
      "createForm",
      { path: { account_id: this.#accountId }, body },
      forwardWithIdempotency(options),
    );
  }

  get(formId: UUID, options: RequestOptions = {}): AhaSendPromise<Form> {
    return this.#operations.execute(
      "getForm",
      { path: { account_id: this.#accountId, form_id: formId } },
      forwardOptions(options),
    );
  }

  update(
    formId: UUID,
    body: UpdateFormRequest,
    options: IdempotencyRequestOptions = {},
  ): AhaSendPromise<Form> {
    return this.#operations.execute(
      "updateForm",
      { path: { account_id: this.#accountId, form_id: formId }, body },
      forwardWithIdempotency(options),
    );
  }

  delete(formId: UUID, options: RequestOptions = {}): AhaSendPromise<SuccessResponse> {
    return this.#operations.execute(
      "deleteForm",
      { path: { account_id: this.#accountId, form_id: formId } },
      forwardOptions(options),
    );
  }

  publish(formId: UUID, options: IdempotencyRequestOptions = {}): AhaSendPromise<Form> {
    return this.#operations.execute(
      "publishForm",
      { path: { account_id: this.#accountId, form_id: formId } },
      forwardWithIdempotency(options),
    );
  }

  turnOn(formId: UUID, options: IdempotencyRequestOptions = {}): AhaSendPromise<Form> {
    return this.#operations.execute(
      "turnOnForm",
      { path: { account_id: this.#accountId, form_id: formId } },
      forwardWithIdempotency(options),
    );
  }

  turnOff(formId: UUID, options: IdempotencyRequestOptions = {}): AhaSendPromise<Form> {
    return this.#operations.execute(
      "turnOffForm",
      { path: { account_id: this.#accountId, form_id: formId } },
      forwardWithIdempotency(options),
    );
  }
}

/** @internal Construct the forms resource implementation for the root client. */
export function createFormsClient(operations: OperationExecutor, accountId: UUID): FormsClient {
  return new FormsClientImplementation(operations, accountId);
}
