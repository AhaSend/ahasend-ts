import { createHash, createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { digestJsonArtifact, digestYamlArtifact, sha256Hex } from "../scripts/digest-artifact.mjs";
import { parseWebhookContract } from "../scripts/generate-contracts.mjs";
import { generateSdkArtifacts } from "../scripts/generate-sdk.mjs";
import { WEBHOOK_SHA256 } from "../src/generated/contract-digests.js";
import type { components as WebhookComponents } from "../src/generated/webhook-types.js";
import {
  CANONICAL_WEBHOOK_EVENT_TYPES,
  DEPRECATED_WEBHOOK_EVENT_TYPES,
  KNOWN_COMPLAINT_REPORTERS,
  KNOWN_CONTACT_CHANGED_FIELDS,
  KNOWN_DELIVERY_ATTEMPT_CLASSIFICATIONS,
  KNOWN_DOMAIN_SENDING_TYPE_CHANGE_SOURCES,
  KNOWN_WEBHOOK_ORIGINS,
  WEBHOOK_CONTRACT_SHA256,
  WEBHOOK_SCHEMA_NAMES,
} from "../src/generated/webhook-types.js";
import {
  validateKnownWebhookEvent,
  validateUnknownWebhookEvent,
  validateWebhookEvent,
} from "../src/generated/webhook-validators.js";
import { isKnownWebhookEvent } from "../src/webhooks/events.js";
import {
  isKnownComplaintReporter,
  isKnownContactChangedField,
  isKnownDeliveryAttemptClassification,
  isKnownDomainSendingTypeChangeSource,
  isKnownWebhookOrigin,
  type AnyWebhookEvent,
  type ContactAddedToListEvent,
  type ContactComplainedEvent,
  type ContactCreatedEvent,
  type ContactDeletedEvent,
  type ContactEventData,
  type ContactListEventData,
  type ContactRemovedFromListEvent,
  type ContactSubscribedEvent,
  type ContactUnsubscribedEvent,
  type ContactUpdatedEvent,
  type ContactUpdatedEventData,
  type DeprecatedWebhookEventType,
  type DomainSendingTypeChangedEvent,
  type DomainSendingTypeChangedEventData,
  type KnownComplaintReporter,
  type KnownContactChangedField,
  type KnownDomainSendingTypeChangeSource,
  type KnownWebhookOrigin,
  type MessageComplainedEvent,
  type MessageUnsubscribedEvent,
  type SuppressionCreatedEvent,
  type SuppressionDeletedEvent,
  type WebhookComplaint,
  type WebhookContact,
  type WebhookJSONValue,
  type WebhookList,
  type WebhookListContact,
  type WebhookOrigin,
  type KnownDeliveryAttemptClassification,
  type MessageBouncedEvent,
  type MessageClickedEventData,
  type MessageDeliveredEvent,
  type MessageEventData,
  type MessageFailedEvent,
  type MessageOpenedEvent,
  type MessageReceptionEvent,
  type MessageSuppressedEvent,
  type MessageTransientErrorEvent,
  type WebhookDeliveryAttempt,
  type WebhookEventType,
} from "../src/webhooks/index.js";
import { AhaSendConfigurationError } from "../src/errors.js";
import { ACCOUNT_ID, captureFetch, makeClient } from "./helpers/resource-call.js";
import {
  AhaSendWebhookVerificationError,
  MAX_WEBHOOK_BODY_BYTES,
  WEBHOOK_TIMESTAMP_HEADER,
  WebhookVerifier,
  createWebhookVerifierWithClock,
  type WebhookVerificationReason,
} from "../src/webhooks/verifier.js";

// AhaSend webhook secrets are raw strings: the HMAC key is the literal
// UTF-8 bytes of the secret as the user pastes it from the dashboard.
// This matches the Go SDK at ahasend-go/webhooks/webhooks.go.
const SECRET = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const PREFIXED_SECRET = `aha-whsec-${SECRET}`;
const ROOT = process.cwd();
const OPENAPI_SOURCE = readFileSync(resolve(ROOT, "openapi.yaml"), "utf8");
const WEBHOOK_SOURCE = readFileSync(resolve(ROOT, "webhooks.yaml"), "utf8");
const CAPTURED_PATH = resolve(ROOT, "contracts/webhooks/captured");
const SYNTHETIC_PATH = resolve(ROOT, "contracts/webhooks/synthetic");
const BODY_WEBHOOK_ID = "9aaf3ea1-b6f8-42c9-a930-5601b530bdd1";
const IS_BOT_FIXTURE_EXPECTATIONS = new Map<string, boolean | "absent">([
  ["message-opened-bot-true", true],
  ["message-clicked-bot-false", false],
  ["message-opened-bot-absent", "absent"],
]);

// Literal body digests, held outside the corpus. `resign-fixtures.mjs rewrite`
// re-signs whatever bytes it finds, so a signature proves only that the body
// and the manifest agree — not that the body still says what it was written to
// say. Before the resigner learned this manifest, forging that agreement meant
// hand-computing a SHA-256 and an HMAC; now the documented recipe does it for
// you. These are what make a stray edit visible: change any synthetic body and
// this table goes red, naming the fixture.
//
// The content expectations below cover `delivery_attempt` and `is_bot`. These
// cover everything else — type, event, addresses, subject, ids, timestamps.
const SYNTHETIC_BODY_DIGESTS = new Map<string, string>([
  [
    "synthetic-message-delivered",
    "e716664557239cadf9addafa559f2de152af789e21a10bd6978276db3a64fce9",
  ],
  ["message-opened-bot-true", "e4f24352138738976fa72fc09a320b0d2c523b8ef69056157d1bd1bcbfb30b66"],
  ["message-clicked-bot-false", "72eaf192f091a89f5f6a6948e2b29ec83d1ec6d14d906ffea8462a9ce014673f"],
  ["message-opened-bot-absent", "848b754d6e4c964c3acb4d5b5f780377f11a44cd09a847d98e72084cf6603974"],
  [
    "message-bounced-with-attempt",
    "e73746cc39919d6dea0cf4a5eab3f1194a6daabf673ad1185a6a9e265b62ee87",
  ],
  [
    "message-transient-error-with-attempt",
    "5ab789676593e2da470e8323eff65b1c6e93a704f8c16d0fb447bfc359d0d71c",
  ],
  [
    "message-delivered-attempt-null",
    "8903881ce409cd16749517ac839f0d4bc23d0d283dedd646c8346e11fefa1929",
  ],
  [
    "message-bounced-attempt-zero-code",
    "9c3a5d83acade0c6652ba8a34ad9d2998f21546e138e6e92aa738cd0d83a98c2",
  ],
  [
    "message-bounced-attempt-uncategorized",
    "ef2c855378240598c3edbd21ec2cdb66b5403da4ef2a74b75e3cef62417d8e45",
  ],
  [
    "message-bounced-attempt-unknown-field",
    "2c2e088840fd30e11442fcf7383cb3556c1d5ad5245a205f2871c08d18a29e13",
  ],
  [
    "message-delivered-attempt-code-only",
    "1d37741a251d312629546d046b3fd105182f4e0b72dd3181e5e7c4e455ef2c25",
  ],
  [
    "message-bounced-attempt-with-description",
    "ceb338baba3678d9066395577a115c08ef9b5c55472e0819ddea32f951d047f9",
  ],
  ["message-unsubscribed-list", "4ecdb7e5340ca2b21c51b8c76985a87b88dee0cb12cf85071ae6b90a2b95b372"],
  [
    "message-complained-segment-unknown-reporter",
    "e96cf215880515c35a1d42950f2aebe7a86047d6ac01a5be5e2cfd9b15a2f2b8",
  ],
  [
    "message-clicked-campaign-without-list-and-segment",
    "82ab93b16c8419e6764b97b2c8d597d68db20e94e8d252400a5e3036bbd037d3",
  ],
  [
    "message-unsubscribed-automation",
    "d550791c5ec0b16cd2dbc750885fc63441cc32d5415fe58d5061e77153ac80e0",
  ],
  [
    "message-complained-transactional",
    "0f6c7c9a184fd714d54cfcb847e910cfcf8bbf16c1a9024617b1d248d64cca88",
  ],
  [
    "suppression-created-recipient",
    "f7e6fc144f51eb9d39c25ceabf738cb63efd336fd4fc7bdb504d71d796d6a6be",
  ],
  ["suppression-deleted", "e66eba104ae609a38a712ee2599d38bbc5c5d33970fd3e97be18896bc8920290"],
  [
    "domain-sending-type-changed",
    "5db5947eaf1d90d0fe206f7039c8f16808d72eeb7d0a20461c36e14f57e50247",
  ],
  [
    "contact-created-nested-attributes",
    "fada3eb104cb0d479b2ec332ff1ce6c8faeef5d8380baed1202d850d8f07bc67",
  ],
  [
    "contact-updated-unknown-changed-field",
    "933c3ff89184dc3f1f065752858826e16eebaa48de0238843171e1543cb11a30",
  ],
  [
    "contact-updated-unknown-contact-field",
    "d603ba2d2ae4f33f20f92cc44e7b4f8428a465354d740b94953935e091b59f36",
  ],
  ["contact-deleted", "b2d2b4441156ffda2f85a62c33995706771f3ce501caa980e2008484984e62b1"],
  ["contact-added-to-list", "64d795bd1da113c38caaa6e301d209f4744c1cad9c52ae87d71aa6cb8dfc823a"],
  ["contact-removed-from-list", "e08d4d0a25a8587086a08234284e70f275e68ac64a9afaca9afd9b0437740131"],
  [
    "contact-subscribed-all-lists",
    "3925227261140f99ded0445f7458d6849d6c69fa275f43cc2e914d7fccaaaae4",
  ],
  [
    "contact-unsubscribed-segment-campaign",
    "2dc54a38bdf51af3943c8f09f2443437151753c681136d60267252fdd1e97bb1",
  ],
  [
    "contact-unsubscribed-automation",
    "d82afd18c50a65344974247dbb09ee6ccf77708dae73a1bd7902e2f10029307e",
  ],
  ["contact-complained-list", "96e1d41e6001b07145ce9c6d454f8fa2e117e2a025be11090c7f3287fc7e5485"],
  [
    "contact-created-unknown-origin",
    "40ace1d3f98b0dde01f9b3da2fe7bbb583cffd728990fcffe0af3c741944620f",
  ],
]);

// A fixture id is a claim, and self-consistent evidence cannot check a claim:
// body, signature, and manifest are all regenerated together, so a fixture
// edited to drop the very field it is named for stays green through every
// digest assertion in this file. These are the out-of-band constants that make
// the names mean something — one per tolerance the corpus exists to pin.
const DELIVERY_ATTEMPT_FIXTURE_EXPECTATIONS = new Map<string, unknown>([
  ["synthetic-message-delivered", "absent"],
  // The is_bot fixtures predate this field and must stay free of it: they are
  // the corpus's evidence that an event carrying no attempt is ordinary.
  ["message-opened-bot-true", "absent"],
  ["message-clicked-bot-false", "absent"],
  ["message-opened-bot-absent", "absent"],
  [
    "message-bounced-with-attempt",
    {
      classification: "InvalidRecipient",
      smtp_code: 550,
      enhanced_status_code: "5.1.1",
      response: "The email account that you tried to reach does not exist",
      command: "RCPT TO",
    },
  ],
  [
    "message-transient-error-with-attempt",
    {
      classification: "QuotaIssues",
      smtp_code: 452,
      enhanced_status_code: "4.2.2",
      response: "The recipient's inbox is out of storage space",
      command: "RCPT TO",
    },
  ],
  ["message-delivered-attempt-null", null],
  [
    "message-bounced-attempt-zero-code",
    {
      classification: "RoutingErrors",
      smtp_code: 0,
      response: "internal: no route to host",
    },
  ],
  [
    "message-bounced-attempt-uncategorized",
    {
      classification: "Uncategorized",
      smtp_code: 550,
      response: "Message rejected",
    },
  ],
  [
    "message-bounced-attempt-unknown-field",
    {
      classification: "BadDomain",
      smtp_code: 550,
      response: "Domain not found",
      diagnostic_source: "future-producer-field",
    },
  ],
  // The structurally minimal attempt: a code and nothing else.
  ["message-delivered-attempt-code-only", { smtp_code: 250 }],
  // `description` lives here rather than in the captured corpus: the SDK
  // forwards it untouched, so what matters is that it parses, not that some
  // exact producer state emits it.
  [
    "message-bounced-attempt-with-description",
    {
      classification: "RoutingErrors",
      smtp_code: 451,
      response: "internal: no route to host",
      description: "A temporary problem inside AhaSend prevented delivery.",
    },
  ],
  // Unsubscribe, complaint, campaign, suppression, domain and contact events
  // carry no attempt; their content is pinned by EVENT_FIXTURE_EXPECTATIONS
  // below.
  ["message-unsubscribed-list", "absent"],
  ["message-complained-segment-unknown-reporter", "absent"],
  ["message-clicked-campaign-without-list-and-segment", "absent"],
  ["message-unsubscribed-automation", "absent"],
  ["message-complained-transactional", "absent"],
  ["suppression-created-recipient", "absent"],
  ["suppression-deleted", "absent"],
  ["domain-sending-type-changed", "absent"],
  ["contact-created-nested-attributes", "absent"],
  ["contact-updated-unknown-changed-field", "absent"],
  ["contact-updated-unknown-contact-field", "absent"],
  ["contact-deleted", "absent"],
  ["contact-added-to-list", "absent"],
  ["contact-removed-from-list", "absent"],
  ["contact-subscribed-all-lists", "absent"],
  ["contact-unsubscribed-segment-campaign", "absent"],
  ["contact-unsubscribed-automation", "absent"],
  ["contact-complained-list", "absent"],
  ["contact-created-unknown-origin", "absent"],
]);

// The claim each campaign, suppression, domain and contact fixture is named
// for: its type, the data it must carry, and the data keys it must not carry.
// `undefined` in `absent` means the key is not on the wire at all, which is
// what tells "absent" apart from an explicit `null`.
const EVENT_FIXTURE_EXPECTATIONS = new Map<
  string,
  { type: string; data: Record<string, unknown>; absent?: readonly string[] }
>([
  [
    "message-unsubscribed-list",
    {
      type: "message.unsubscribed",
      data: {
        event: "on_unsubscribed",
        unsubscribe: { method: "one_click" },
        campaign_id: "00000000-0000-4000-8000-000000000030",
        list_id: "00000000-0000-4000-8000-000000000020",
        segment_id: null,
      },
      absent: ["complaint", "delivery_attempt"],
    },
  ],
  [
    "message-complained-segment-unknown-reporter",
    {
      type: "message.complained",
      data: {
        event: "on_complained",
        complaint: { feedback_type: "abuse", reporter: "future-feedback-loop" },
        campaign_id: "00000000-0000-4000-8000-000000000030",
        list_id: null,
        segment_id: "00000000-0000-4000-8000-000000000040",
      },
      absent: ["unsubscribe"],
    },
  ],
  [
    "message-clicked-campaign-without-list-and-segment",
    {
      type: "message.clicked",
      data: { campaign_id: "00000000-0000-4000-8000-000000000030" },
      absent: ["list_id", "segment_id"],
    },
  ],
  [
    "message-unsubscribed-automation",
    {
      type: "message.unsubscribed",
      data: {
        event: "on_unsubscribed",
        id: "00000000-0000-4000-8000-000000000060",
        unsubscribe: { method: "link" },
        automation_id: "00000000-0000-4000-8000-000000000050",
        step_id: "welcome",
      },
      absent: ["complaint", "delivery_attempt", "campaign_id", "list_id", "segment_id"],
    },
  ],
  [
    "message-complained-transactional",
    {
      type: "message.complained",
      data: {
        event: "on_complained",
        id: "00000000-0000-4000-8000-000000000061",
        complaint: { feedback_type: "abuse", reporter: "yahoo" },
      },
      absent: ["unsubscribe", "campaign_id", "list_id", "segment_id", "automation_id", "step_id"],
    },
  ],
  [
    "suppression-created-recipient",
    { type: "suppression.created", data: { origin: "recipient", reason: "Unsubscribed" } },
  ],
  ["suppression-deleted", { type: "suppression.deleted", data: { origin: "api" } }],
  [
    "domain-sending-type-changed",
    {
      type: "domain.sending_type_changed",
      data: {
        account_id: "4cdd7bdd-294e-4762-892f-83d40abf5a87",
        domain: "example.com",
        previous_sending_type: "transactional",
        sending_type: "marketing",
        source: "customer",
      },
      absent: ["id", "origin"],
    },
  ],
  [
    "contact-created-nested-attributes",
    {
      type: "contact.created",
      data: {
        origin: "api",
        contact: {
          external_id: "user_1042",
          attributes: {
            plan: "pro",
            seats: 3,
            trial: false,
            note: null,
            tags: ["a", 1, null],
            address: { city: "Paris", geo: { lat: 48.85 } },
          },
        },
      },
      absent: ["campaign_id", "segment_id"],
    },
  ],
  [
    "contact-updated-unknown-changed-field",
    {
      type: "contact.updated",
      data: { origin: "dashboard", changed_fields: ["first_name", "future_field"] },
    },
  ],
  [
    "contact-updated-unknown-contact-field",
    {
      type: "contact.updated",
      data: { contact: { future_field: "added later" }, changed_fields: ["attributes"] },
    },
  ],
  ["contact-deleted", { type: "contact.deleted", data: { origin: "system" } }],
  [
    "contact-added-to-list",
    {
      type: "contact.added_to_list",
      data: {
        list: { id: "00000000-0000-4000-8000-000000000020", name: "Newsletter" },
        list_contact: { subscription_status: "confirmed", future_field: "added later" },
      },
      absent: ["previous_subscription_status", "complaint"],
    },
  ],
  [
    "contact-removed-from-list",
    {
      type: "contact.removed_from_list",
      data: { origin: "dashboard", list_contact: { subscription_status: "confirmed" } },
    },
  ],
  [
    "contact-subscribed-all-lists",
    {
      type: "contact.subscribed",
      data: { list: null, list_contact: null },
      absent: ["previous_subscription_status"],
    },
  ],
  [
    "contact-unsubscribed-segment-campaign",
    {
      type: "contact.unsubscribed",
      data: {
        origin: "recipient",
        campaign_id: "00000000-0000-4000-8000-000000000030",
        segment_id: "00000000-0000-4000-8000-000000000040",
        contact: { unsubscribed: true },
        list: null,
        list_contact: null,
      },
      absent: ["previous_subscription_status"],
    },
  ],
  [
    "contact-unsubscribed-automation",
    {
      type: "contact.unsubscribed",
      data: {
        origin: "recipient",
        automation_id: "00000000-0000-4000-8000-000000000050",
        list: { id: "00000000-0000-4000-8000-000000000020", name: "Newsletter" },
        list_contact: { subscription_status: "unsubscribed" },
        previous_subscription_status: "confirmed",
      },
      absent: ["campaign_id", "segment_id", "complaint"],
    },
  ],
  [
    "contact-complained-list",
    {
      type: "contact.complained",
      data: {
        origin: "recipient",
        campaign_id: "00000000-0000-4000-8000-000000000030",
        list_contact: { subscription_status: "complained" },
        previous_subscription_status: "confirmed",
        complaint: { feedback_type: "abuse", reporter: "yahoo" },
      },
      absent: ["segment_id"],
    },
  ],
  [
    "contact-created-unknown-origin",
    { type: "contact.created", data: { origin: "origin-added-later" } },
  ],
]);
const CONFIGURED_WEBHOOK_BODIES = [
  {
    type: "message.delivered",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:21.987654321Z",
    data: {
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      event: "on_delivered",
      from: "sender@example.com",
      recipient: "receiver@example.com",
      subject: "Test",
      message_id_header: "<delivery@example.com>",
      id: "message-1",
    },
  },
  {
    type: "message.clicked",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:22Z",
    data: {
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      event: "on_clicked",
      from: "sender@example.com",
      recipient: "receiver@example.com",
      subject: "Test",
      message_id_header: "<clicked@example.com>",
      url: "https://example.com/clicked",
      user_agent: "AhaSend test",
      ip: "192.0.2.1",
      id: "message-2",
    },
  },
  {
    type: "suppression.created",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:23Z",
    data: {
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      recipient: "receiver@example.com",
      created_at: "2026-07-14T15:03:23Z",
      expires_at: "2026-08-13T15:03:23Z",
      origin: "system",
      reason: "Too many hard bounces",
      sending_domain: "example.com",
    },
  },
  {
    type: "suppression.deleted",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:23Z",
    data: {
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      origin: "api",
      recipient: "receiver@example.com",
      created_at: "2026-07-14T15:03:23Z",
      expires_at: "2026-08-13T15:03:23Z",
      reason: "Too many hard bounces",
      sending_domain: "example.com",
    },
  },
  {
    type: "domain.dns_error",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:24Z",
    data: {
      domain: "example.com",
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      spf_valid: true,
      dkim_valid: false,
      dmarc_valid: true,
      dns_last_checked_at: "2026-07-14T15:03:24Z",
    },
  },
  {
    type: "domain.sending_type_changed",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2026-07-14T15:03:25Z",
    data: {
      account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
      domain: "example.com",
      previous_sending_type: "marketing",
      sending_type: "transactional",
      source: "admin",
    },
  },
] as const;

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("expected a record");
  }
  return value as Record<string, unknown>;
}

describe("generated webhook schema", () => {
  it("binds generated artifacts to the pinned webhook contract digest", async () => {
    const lock = JSON.parse(readFileSync(resolve(ROOT, "contracts.lock.json"), "utf8")) as {
      artifactHashes: Record<string, string>;
    };
    const digest = digestYamlArtifact(Buffer.from(WEBHOOK_SOURCE, "utf8"));

    expect(digest).toBe(lock.artifactHashes["webhooks.yaml"]);
    expect(WEBHOOK_CONTRACT_SHA256).toBe(digest);
    expect(WEBHOOK_SHA256).toBe(digest);
  });

  it(
    "regenerates webhook output deterministically and passes clean check mode",
    { timeout: 120_000 },
    async () => {
      const first = await generateSdkArtifacts(OPENAPI_SOURCE, WEBHOOK_SOURCE);
      const second = await generateSdkArtifacts(OPENAPI_SOURCE, WEBHOOK_SOURCE);
      const generatedPaths = [
        "src/generated/webhook-types.ts",
        "src/generated/webhook-validators.ts",
      ] as const;

      for (const path of generatedPaths) {
        expect(first.get(path), path).toBe(second.get(path));
        expect(readFileSync(resolve(ROOT, path), "utf8"), path).toBe(first.get(path));
      }

      const beforeCheck = generatedPaths.map((path) => readFileSync(resolve(ROOT, path), "utf8"));
      const check = spawnSync(process.execPath, ["scripts/generate-sdk.mjs", "--check"], {
        cwd: ROOT,
        encoding: "utf8",
      });
      expect(check.stderr).toBe("");
      expect(check.status).toBe(0);
      expect(generatedPaths.map((path) => readFileSync(resolve(ROOT, path), "utf8"))).toEqual(
        beforeCheck,
      );
    },
  );

  it("models canonical routing, deprecated input compatibility, and optional is_bot", async () => {
    expect(CANONICAL_WEBHOOK_EVENT_TYPES).toContain("message.routing");
    expect(CANONICAL_WEBHOOK_EVENT_TYPES).not.toContain("route.message");
    expect(DEPRECATED_WEBHOOK_EVENT_TYPES).toEqual(["route.message"]);

    expectTypeOf<{
      account_id: string;
      event: "on_opened";
      from: string;
      recipient: string;
      subject: string;
      message_id_header: string;
      id: string;
    }>().toExtend<WebhookComponents["schemas"]["MessageWebhookData"]>();
    expectTypeOf<WebhookComponents["schemas"]["MessageWebhookData"]["is_bot"]>().toEqualTypeOf<
      boolean | undefined
    >();
    // The spec names only the canonical type; the SDK keeps accepting route.message on its own.
    expectTypeOf<
      WebhookComponents["schemas"]["RouteWebhookPayload"]["type"]
    >().toEqualTypeOf<"message.routing">();
    expectTypeOf<DeprecatedWebhookEventType>().toEqualTypeOf<"route.message">();
    expectTypeOf<"route.message">().toExtend<WebhookEventType>();
  });

  it("tolerates the values it forwards and rejects what is not an attempt", () => {
    const base = {
      type: "message.bounced",
      webhook_id: "abe11757-2886-4b55-96f1-0e0afc95795a",
      timestamp: "2024-05-06T10:05:16.687031577Z",
      data: {
        account_id: "4cdd7bdd-294e-4762-892f-83d40abf5a87",
        event: "on_bounced",
        from: "sender@example.com",
        recipient: "recipient@example.com",
        subject: "Welcome to our service",
        message_id_header: "<message-id-12345@localhost>",
        id: "019a0c3e-7c3e-7b2a-9d4e-5f6a7b8c9d0e",
      },
    };
    const withAttempt = (delivery_attempt: unknown): unknown => ({
      ...base,
      data: { ...base.data, delivery_attempt },
    });

    // Structure is enforced, values are tolerated. Everything on the left is a
    // value the SDK forwards untouched, so rejecting any of it would drop mail
    // and — past 100 consecutive 400s — disable the customer's webhook.
    const tolerated: Array<[string, unknown]> = [
      ["absent", base],
      ["explicit null", withAttempt(null)],
      ["smtp_code 0", withAttempt({ smtp_code: 0 })],
      ["negative smtp_code", withAttempt({ smtp_code: -1 })],
      [
        "unknown classification",
        withAttempt({ classification: "BucketAddedLater", smtp_code: 550 }),
      ],
      ["unknown extra field", withAttempt({ smtp_code: 550, future_field: "added later" })],
    ];
    for (const [label, event] of tolerated) {
      expect(validateKnownWebhookEvent(event), label).toBe(true);
    }

    // Everything here is malformed rather than surprising: an attempt always
    // carries a code, so one without a code is not an attempt at all.
    const rejected: Array<[string, unknown]> = [
      ["missing smtp_code", withAttempt({ classification: "BadDomain" })],
      ["string smtp_code", withAttempt({ smtp_code: "550" })],
      ["fractional smtp_code", withAttempt({ smtp_code: 550.5 })],
      ["attempt is a string", withAttempt("not-an-object")],
      ["attempt is an array", withAttempt([])],
    ];
    for (const [label, event] of rejected) {
      expect(validateKnownWebhookEvent(event), label).toBe(false);
    }
  });

  it("covers every declared webhook schema and canonical event example", async () => {
    const document = parseWebhookContract(WEBHOOK_SOURCE);
    const schemas = record(record(document["components"])["schemas"]);
    const webhooks = record(document["webhooks"]);

    expect(WEBHOOK_SCHEMA_NAMES).toEqual(Object.keys(schemas));
    expect(WEBHOOK_SCHEMA_NAMES).toHaveLength(43);
    expect(CANONICAL_WEBHOOK_EVENT_TYPES).toEqual(Object.keys(webhooks));
    expect(CANONICAL_WEBHOOK_EVENT_TYPES).toHaveLength(23);

    for (const [eventType, webhookValue] of Object.entries(webhooks)) {
      const post = record(record(webhookValue)["post"]);
      const requestBody = record(post["requestBody"]);
      const content = record(requestBody["content"]);
      const mediaType = record(content["application/json"]);
      expect(validateKnownWebhookEvent(mediaType["example"]), eventType).toBe(true);
    }
  });

  it("validates complete known envelopes and nested payload fields", async () => {
    const clicked = {
      type: "message.clicked",
      webhook_id: BODY_WEBHOOK_ID,
      timestamp: "2024-05-06T09:49:16.687031577Z",
      data: {
        account_id: "4cdd7bdd-294e-4762-892f-83d40abf5a87",
        event: "on_clicked",
        from: "sender@example.com",
        recipient: "recipient@example.com",
        subject: "Hello",
        message_id_header: "<message@example.com>",
        url: "https://example.com",
        user_agent: "AhaSend test",
        ip: "192.0.2.1",
        id: "message-1",
        is_bot: false,
      },
    };

    expect(validateKnownWebhookEvent(clicked)).toBe(true);
    const withoutOptionalBoolean = structuredClone(clicked);
    Reflect.deleteProperty(withoutOptionalBoolean.data, "is_bot");
    expect(validateKnownWebhookEvent(withoutOptionalBoolean)).toBe(true);
    expect(
      validateKnownWebhookEvent({
        ...clicked,
        data: { ...clicked.data, is_bot: "false" },
      }),
    ).toBe(false);
    const withoutUrl = structuredClone(clicked);
    Reflect.deleteProperty(withoutUrl.data, "url");
    expect(validateKnownWebhookEvent(withoutUrl)).toBe(false);
  });

  it("requires webhook_id on every configured-webhook envelope", async () => {
    // Every configured-webhook envelope always carries webhook_id, so
    // the key is always on the wire. It was optional only because the fixture
    // it was aligned against omitted it, and that fixture was generated rather
    // than captured. Routed messages are the exception and carry route_id.
    for (const payload of CONFIGURED_WEBHOOK_BODIES) {
      expect(validateKnownWebhookEvent(payload), `${payload.type} with webhook_id`).toBe(true);

      const { webhook_id: _omitted, ...withoutWebhookId } = payload;
      expect(
        validateKnownWebhookEvent(withoutWebhookId),
        `${payload.type} without webhook_id`,
      ).toBe(false);
    }
  });

  it("validates RFC 3339 date-times and the complete UUID format", async () => {
    const clicked = {
      type: "message.clicked",
      webhook_id: BODY_WEBHOOK_ID,
      timestamp: "2024-05-06t09:49:16.687031577z",
      data: {
        account_id: "00000000-0000-0000-0000-000000000000",
        event: "on_clicked",
        from: "sender@example.com",
        recipient: "recipient@example.com",
        subject: "Hello",
        message_id_header: "<message@example.com>",
        url: "https://example.com",
        user_agent: "AhaSend test",
        ip: "192.0.2.1",
        id: "message-1",
      },
    };

    expect(validateKnownWebhookEvent(clicked)).toBe(true);
    expect(
      validateKnownWebhookEvent({
        ...clicked,
        data: { ...clicked.data, account_id: "ffffffff-ffff-ffff-ffff-ffffffffffff" },
      }),
    ).toBe(true);
    for (const timestamp of [
      "2024-02-29T09:49:16Z",
      "1990-12-31T23:59:60Z",
      "1990-12-31T15:59:60-08:00",
      "1991-01-01T08:59:60+09:00",
      "2024-05-06T09:49:16+23:59",
    ]) {
      expect(validateKnownWebhookEvent({ ...clicked, timestamp }), timestamp).toBe(true);
    }
    for (const timestamp of [
      "2024-99-99T99:99:99Z",
      "2023-02-29T09:49:16Z",
      "2024-04-31T09:49:16Z",
      "2024-05-06T24:00:00Z",
      "2024-05-06T09:60:00Z",
      "2024-05-06T09:49:61Z",
      "2024-05-06T09:49:60Z",
      "2024-05-06T09:49:16+24:00",
      "2024-05-06T09:49:16+00:60",
      "2024-05-06 09:49:16Z",
    ]) {
      expect(validateKnownWebhookEvent({ ...clicked, timestamp }), timestamp).toBe(false);
    }
    expect(
      validateKnownWebhookEvent({
        ...clicked,
        data: { ...clicked.data, account_id: "00000000000000000000000000000000" },
      }),
    ).toBe(false);
  });

  it("does not reject address fields on their shape", async () => {
    // Previously these fields were validated as strict RFC 5321 mailboxes.
    // That rejected shapes AhaSend actually sends (campaign display-name
    // mailboxes) and shapes arbitrary inbound senders use (SMTPUTF8), and a
    // rejection costs the customer their whole webhook. Address fields are
    // now carried through verbatim; consumers parse them as they see fit.
    const clicked = {
      type: "message.clicked",
      webhook_id: BODY_WEBHOOK_ID,
      timestamp: "2024-05-06T09:49:16Z",
      data: {
        account_id: "4cdd7bdd-294e-4762-892f-83d40abf5a87",
        event: "on_clicked",
        from: "sender@example.com",
        recipient: "recipient@example.com",
        subject: "Hello",
        message_id_header: "<message@example.com>",
        url: "https://example.com",
        user_agent: "AhaSend test",
        ip: "192.0.2.1",
        id: "message-1",
      },
    };

    for (const email of [
      // Shapes the old RFC 5321 check accepted.
      '\"a@b\"@example.com',
      "postbox@mailserver1",
      "user@[127.0.0.1]",
      "user@[IPv6:2001:db8::1]",
      // Shapes it rejected that AhaSend or an inbound sender really sends.
      "Acme Campaigns <news@example.com>",
      "dörte@example.com",
      "sender@bad_domain.com",
      "sender..name@example.com",
      "a,b@example.com",
    ]) {
      expect(
        validateKnownWebhookEvent({ ...clicked, data: { ...clicked.data, from: email } }),
        email,
      ).toBe(true);
    }

    // The field must still be a string — a structural mismatch is not an
    // address-shape question.
    for (const notAString of [42, null, { address: "sender@example.com" }]) {
      expect(
        validateKnownWebhookEvent({ ...clicked, data: { ...clicked.data, from: notAString } }),
        JSON.stringify(notAString),
      ).toBe(false);
    }
  });

  it("accepts canonical and deprecated routing inputs against the same full schema", async () => {
    const routing = {
      type: "message.routing",
      route_id: "abe11757-2886-4b55-96f1-0e0afc95795a",
      timestamp: "2024-05-06T13:15:46Z",
      data: {
        id: "019a0c3f-1d2e-7f3a-8b4c-5d6e7f8a9b0c",
        from: "sender@example.com",
        reply_to: "sender@example.com",
        to: "support@example.com",
        subject: "Help",
        message_id: "<route@example.com>",
        size: 512,
        spam_score: 0,
        bounce: false,
        cc: "",
        date: "Mon, 06 May 2024 13:15:46 +0000",
        in_reply_to: "",
        references: "",
        auto_submitted: "",
        html_body: "<p>Help</p>",
        plain_body: "Help",
        reply_from_plain_body: "",
        attachments: [
          {
            filename: "note.txt",
            content_type: "text/plain",
            content_id: "",
            disposition: "attachment",
            data: "SGVsbG8=",
          },
        ],
        headers: { "X-Mailer": "AhaSend test" },
      },
    } as const;

    expect(validateKnownWebhookEvent(routing)).toBe(true);
    expect(validateKnownWebhookEvent({ ...routing, type: "route.message" })).toBe(true);
    for (const from of [
      "sender@example.com",
      "<sender@example.com>",
      '"AhaSend Support" <sender@example.com>',
      "Dörte Beispiel <sender@example.com>",
    ]) {
      expect(validateKnownWebhookEvent({ ...routing, data: { ...routing.data, from } }), from).toBe(
        true,
      );
    }
    const withoutRouteId = structuredClone(routing);
    Reflect.deleteProperty(withoutRouteId, "route_id");
    expect(validateKnownWebhookEvent(withoutRouteId)).toBe(false);
    expect(
      validateKnownWebhookEvent({
        ...routing,
        data: { ...routing.data, attachments: [{ filename: "note.txt" }] },
      }),
    ).toBe(false);
  });

  it("validates future event types only against the schema-defined common envelope", async () => {
    const future = {
      type: "message.future_event",
      timestamp: "2026-07-22T12:00:00Z",
      data: { future_field: true },
      future_envelope_field: "preserved",
    };

    expect(validateUnknownWebhookEvent(future)).toBe(true);
    expect(validateWebhookEvent(future)).toBe(true);
    expect(validateUnknownWebhookEvent({ ...future, data: "not-an-object" })).toBe(false);
    expect(validateUnknownWebhookEvent({ type: future.type, timestamp: future.timestamp })).toBe(
      false,
    );
    expect(
      validateUnknownWebhookEvent({
        type: "message.clicked",
        timestamp: future.timestamp,
        data: {},
      }),
    ).toBe(false);
  });
});

describe("message ID in webhook data", () => {
  const MESSAGE_ID = "019a0c3e-7c3e-7b2a-9d4e-5f6a7b8c9d0e";
  const delivered = {
    type: "message.delivered",
    webhook_id: BODY_WEBHOOK_ID,
    timestamp: "2024-05-06T10:05:16.687031577Z",
    data: {
      account_id: "4cdd7bdd-294e-4762-892f-83d40abf5a87",
      event: "on_delivered",
      from: "sender@example.com",
      recipient: "recipient@example.com",
      subject: "Welcome to our service",
      message_id_header: "<message-id-12345@localhost>",
      id: MESSAGE_ID,
    },
  } satisfies MessageDeliveredEvent;

  it("validates a message event whose id is a UUID or the older 32-hex form", () => {
    expect(validateKnownWebhookEvent(delivered)).toBe(true);
    // Events sent before the id became the message's ID are still in flight.
    expect(
      validateKnownWebhookEvent({
        ...delivered,
        data: { ...delivered.data, id: "407926766d2711f09b30960002cafe7c" },
      }),
    ).toBe(true);
  });

  it("passes a delivered event's id to messages.get() unchanged", async () => {
    const { fetch, calls } = captureFetch();
    const client = makeClient(fetch);

    await client.messages.get(delivered.data.id).catch(() => undefined);

    expect(calls[0]!.operationId).toBe("getMessage");
    expect(calls[0]!.url).toBe(`https://api.test/v2/accounts/${ACCOUNT_ID}/messages/${MESSAGE_ID}`);
  });

  it("validates the spec's message.routing example and passes its id to messages.get()", async () => {
    const document = parseWebhookContract(WEBHOOK_SOURCE);
    const post = record(record(record(document["webhooks"])["message.routing"])["post"]);
    const content = record(record(post["requestBody"])["content"]);
    const routing = record(content["application/json"])["example"];
    expect(validateKnownWebhookEvent(routing)).toBe(true);
    const routedId = record(record(routing)["data"])["id"];
    expect(routedId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

    const { fetch, calls } = captureFetch();
    const client = makeClient(fetch);
    await client.messages.get(routedId as string).catch(() => undefined);

    expect(calls[0]!.url).toBe(
      `https://api.test/v2/accounts/${ACCOUNT_ID}/messages/${routedId as string}`,
    );
  });

  it("carries a hyphenated UUID as data.id in every message event example of the spec", () => {
    const document = parseWebhookContract(WEBHOOK_SOURCE);
    const ids = Object.entries(record(document["webhooks"]))
      .filter(([eventType]) => eventType.startsWith("message."))
      .map(([eventType, webhook]) => {
        const post = record(record(webhook)["post"]);
        const content = record(record(post["requestBody"])["content"]);
        const example = record(record(content["application/json"])["example"]);
        return [eventType, record(example["data"])["id"]] as const;
      });

    expect(ids.map(([eventType]) => eventType)).toEqual(
      expect.arrayContaining(["message.delivered", "message.unsubscribed", "message.complained"]),
    );
    for (const [eventType, id] of ids) {
      expect(id, eventType).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    }
  });
});

// Decision 8: the package root already exports an unrelated `DeliveryAttempt`
// (the per-hop log on `Message.delivery_attempts`), so two different shapes
// must never be reachable under one name.
//
// This has to be a compile-time assertion. A type export leaves no trace in
// the module namespace, so no amount of `Object.keys()` on the entry can see
// one. The suppression directive below IS the assertion: the import fails
// today, and the moment the entry exports that name in any form — type,
// interface, class, const, or namespace re-export — the import succeeds, the
// suppression becomes unnecessary, and TypeScript reports TS2578. Nothing else
// here is load-bearing; do not add a second construct that only looks like one.
//
// Do not spell the directive's own token in this prose: TypeScript honours it
// in any comment, which would move the assertion to whatever line follows.
// @ts-expect-error the webhooks entry must not export a bare DeliveryAttempt
import type { DeliveryAttempt as ReservedCollisionName } from "../src/webhooks/index.js";

describe("delivery attempt public surface", () => {
  it("exports the classification guard as a callable from the entry point", () => {
    // The two type exports are asserted by this file's own type imports under
    // `npm run typecheck`; only the guard has a runtime identity to check.
    expect(typeof isKnownDeliveryAttemptClassification).toBe("function");
  });

  it("narrows every classification the classifier emits today, and nothing else", () => {
    for (const classification of KNOWN_DELIVERY_ATTEMPT_CLASSIFICATIONS) {
      expect(isKnownDeliveryAttemptClassification(classification), classification).toBe(true);
    }

    // A bucket added after this release is ordinary data, not an error. This is
    // the guard's whole reason for existing: it lets a caller branch on what it
    // knows without rejecting what it does not.
    for (const unknown of ["BrandNewBucket", "", "uncategorized", "Uncategorized "]) {
      expect(isKnownDeliveryAttemptClassification(unknown), unknown).toBe(false);
    }
  });

  it("narrows at the type level without closing the value space", () => {
    const classification: string = "InvalidRecipient";
    if (isKnownDeliveryAttemptClassification(classification)) {
      expectTypeOf(classification).toEqualTypeOf<KnownDeliveryAttemptClassification>();
    }

    // The union documents; it does not constrain. An attempt carrying a value
    // outside it is still a well-formed attempt.
    expectTypeOf<WebhookDeliveryAttempt["classification"]>().toEqualTypeOf<string | undefined>();

    // NonNullable is the point of the alias: the wire type admits null, the
    // public name does not, so it can be written in a helper signature.
    expectTypeOf<WebhookDeliveryAttempt>().not.toEqualTypeOf<
      WebhookComponents["schemas"]["DeliveryAttempt"]
    >();
    expectTypeOf<
      NonNullable<WebhookComponents["schemas"]["DeliveryAttempt"]>
    >().toEqualTypeOf<WebhookDeliveryAttempt>();
    expectTypeOf<WebhookDeliveryAttempt["smtp_code"]>().toEqualTypeOf<number>();
  });

  it("attaches the attempt to the shared message data and nowhere else", () => {
    expectTypeOf<MessageEventData["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();

    // Assert each of the seven separately rather than trusting that they all
    // still funnel through one alias: decision 1 explicitly contemplates
    // per-event data schemas, and the day one event gets its own, an
    // assertion on the shared alias would stay green while that event
    // quietly lost the field.
    expectTypeOf<MessageReceptionEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageDeliveredEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageTransientErrorEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageFailedEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageBouncedEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageSuppressedEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();
    expectTypeOf<MessageOpenedEvent["data"]["delivery_attempt"]>().toEqualTypeOf<
      WebhookDeliveryAttempt | null | undefined
    >();

    // Clicked, suppression, domain, and routing events have their own data
    // shapes and never carry one.
    expectTypeOf<MessageClickedEventData>().not.toHaveProperty("delivery_attempt");
    expectTypeOf<WebhookComponents["schemas"]["SuppressionWebhookData"]>().not.toHaveProperty(
      "delivery_attempt",
    );
    expectTypeOf<WebhookComponents["schemas"]["DomainWebhookData"]>().not.toHaveProperty(
      "delivery_attempt",
    );
    expectTypeOf<DomainSendingTypeChangedEventData>().not.toHaveProperty("delivery_attempt");
    expectTypeOf<WebhookComponents["schemas"]["RouteWebhookData"]>().not.toHaveProperty(
      "delivery_attempt",
    );
  });

  it("generates the classification tuple from the contract rather than a hand-written list", () => {
    const document = parseWebhookContract(WEBHOOK_SOURCE);
    const schemas = record(record(document["components"])["schemas"]);
    const classification = record(
      record(record(schemas["DeliveryAttempt"])["properties"])["classification"],
    );

    expect(KNOWN_DELIVERY_ATTEMPT_CLASSIFICATIONS).toEqual(classification["x-known-values"]);
    expect(classification["enum"]).toBeUndefined();
  });
});

const NEW_EVENT_TYPES = [
  "message.unsubscribed",
  "message.complained",
  "suppression.deleted",
  "contact.created",
  "contact.updated",
  "contact.deleted",
  "contact.added_to_list",
  "contact.removed_from_list",
  "contact.subscribed",
  "contact.unsubscribed",
  "contact.complained",
] as const;

function specExample(eventType: string): Record<string, unknown> {
  const webhooks = record(parseWebhookContract(WEBHOOK_SOURCE)["webhooks"]);
  const post = record(record(webhooks[eventType])["post"]);
  const content = record(record(post["requestBody"])["content"]);
  return structuredClone(record(record(content["application/json"])["example"]));
}

function withData(
  event: Record<string, unknown>,
  change: (data: Record<string, unknown>) => void,
): Record<string, unknown> {
  const copy = structuredClone(event);
  change(record(copy["data"]));
  return copy;
}

function specKnownValues(schemaName: string, propertyKey: string): unknown {
  const schemas = record(record(parseWebhookContract(WEBHOOK_SOURCE)["components"])["schemas"]);
  const schema = record(schemas[schemaName]);
  const parts = Array.isArray(schema["allOf"]) ? (schema["allOf"] as unknown[]) : [schema];
  for (const part of parts) {
    const properties = record(part)["properties"];
    if (properties !== undefined && Object.hasOwn(record(properties), propertyKey)) {
      return record(record(properties)[propertyKey])["x-known-values"];
    }
  }
  throw new TypeError(`${schemaName}.${propertyKey} not found`);
}

describe("campaign, suppression, and contact events", () => {
  it("validates the spec example of every new event and keeps its type", () => {
    expect(CANONICAL_WEBHOOK_EVENT_TYPES).toEqual(expect.arrayContaining([...NEW_EVENT_TYPES]));
    for (const eventType of NEW_EVENT_TYPES) {
      const example = specExample(eventType);
      expect(example["type"], eventType).toBe(eventType);
      expect(validateKnownWebhookEvent(example), eventType).toBe(true);
      expect(isKnownWebhookEvent(example as AnyWebhookEvent), eventType).toBe(true);
    }
  });

  it("narrows each new event type to its own event and data", () => {
    function assertNarrowing(event: AnyWebhookEvent): void {
      if (!isKnownWebhookEvent(event)) return;
      switch (event.type) {
        case "message.unsubscribed":
          expectTypeOf(event).toEqualTypeOf<MessageUnsubscribedEvent>();
          expectTypeOf(event.data).toEqualTypeOf<MessageEventData>();
          break;
        case "message.complained":
          expectTypeOf(event).toEqualTypeOf<MessageComplainedEvent>();
          expectTypeOf(event.data.complaint).toEqualTypeOf<WebhookComplaint | undefined>();
          break;
        case "suppression.created":
          expectTypeOf(event).toEqualTypeOf<SuppressionCreatedEvent>();
          break;
        case "suppression.deleted":
          expectTypeOf(event).toEqualTypeOf<SuppressionDeletedEvent>();
          expectTypeOf(event.data.origin).toEqualTypeOf<WebhookOrigin>();
          break;
        case "contact.created":
          expectTypeOf(event).toEqualTypeOf<ContactCreatedEvent>();
          expectTypeOf(event.data).toEqualTypeOf<ContactEventData>();
          break;
        case "contact.updated":
          expectTypeOf(event).toEqualTypeOf<ContactUpdatedEvent>();
          expectTypeOf(event.data).toEqualTypeOf<ContactUpdatedEventData>();
          break;
        case "contact.deleted":
          expectTypeOf(event).toEqualTypeOf<ContactDeletedEvent>();
          break;
        case "contact.added_to_list":
          expectTypeOf(event).toEqualTypeOf<ContactAddedToListEvent>();
          expectTypeOf(event.data).toEqualTypeOf<ContactListEventData>();
          break;
        case "contact.removed_from_list":
          expectTypeOf(event).toEqualTypeOf<ContactRemovedFromListEvent>();
          break;
        case "contact.subscribed":
          expectTypeOf(event).toEqualTypeOf<ContactSubscribedEvent>();
          break;
        case "contact.unsubscribed":
          expectTypeOf(event).toEqualTypeOf<ContactUnsubscribedEvent>();
          break;
        case "contact.complained":
          expectTypeOf(event).toEqualTypeOf<ContactComplainedEvent>();
          break;
      }
    }
    expectTypeOf(assertNarrowing).parameter(0).toEqualTypeOf<AnyWebhookEvent>();

    // The two suppression events share one payload schema; each still has a
    // single literal type, so a switch tells them apart.
    expectTypeOf<SuppressionCreatedEvent["type"]>().toEqualTypeOf<"suppression.created">();
    expectTypeOf<SuppressionDeletedEvent["type"]>().toEqualTypeOf<"suppression.deleted">();
    expectTypeOf<ContactCreatedEvent["type"]>().toEqualTypeOf<"contact.created">();
    expectTypeOf<ContactComplainedEvent["type"]>().toEqualTypeOf<"contact.complained">();
  });

  it("types the nullable, absent, and open fields as the spec declares them", () => {
    expectTypeOf<MessageEventData["campaign_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<MessageEventData["list_id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<MessageEventData["segment_id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<MessageClickedEventData["list_id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<MessageClickedEventData["segment_id"]>().toEqualTypeOf<
      string | null | undefined
    >();
    // The automation IDs are absent, never null.
    expectTypeOf<MessageEventData["automation_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<MessageEventData["step_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<MessageClickedEventData["automation_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<MessageClickedEventData["step_id"]>().toEqualTypeOf<string | undefined>();
    // On contact data, campaign_id, segment_id and automation_id are absent, never null.
    expectTypeOf<ContactEventData["campaign_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ContactEventData["segment_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ContactEventData["automation_id"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<ContactListEventData["list"]>().toEqualTypeOf<WebhookList | null>();
    expectTypeOf<ContactListEventData["list_contact"]>().toEqualTypeOf<WebhookListContact | null>();
    expectTypeOf<WebhookContact["attributes"]>().toEqualTypeOf<{
      [key: string]: WebhookJSONValue;
    }>();
    expectTypeOf<WebhookContact["unsubscribed_at"]>().toEqualTypeOf<string | null>();
    expectTypeOf<WebhookContact["external_id"]>().toEqualTypeOf<string | null>();

    // Open sets are plain strings; the known values are a narrowing, not a
    // constraint on what a delivery can carry.
    expectTypeOf<WebhookComplaint["reporter"]>().toEqualTypeOf<string>();
    expectTypeOf<WebhookOrigin>().toEqualTypeOf<string>();
    expectTypeOf<KnownWebhookOrigin>().toEqualTypeOf<
      "recipient" | "api" | "dashboard" | "system"
    >();
    expectTypeOf<ContactUpdatedEventData["changed_fields"]>().toEqualTypeOf<Array<string>>();
    expectTypeOf<KnownComplaintReporter>().toEqualTypeOf<
      "yahoo" | "microsoft" | "comcast" | "telenet" | "validity"
    >();
    expectTypeOf<KnownContactChangedField>().toEqualTypeOf<
      | "email"
      | "external_id"
      | "first_name"
      | "last_name"
      | "language"
      | "status"
      | "status_reason"
      | "attributes"
    >();
  });

  it("treats null and absent list_id and segment_id the same on message data", () => {
    for (const eventType of [
      "message.unsubscribed",
      "message.complained",
      "message.clicked",
    ] as const) {
      const example = withData(specExample(eventType), (data) => {
        data["campaign_id"] = "8b0f4c2e-5d1a-4f6b-9c3e-2a7d1e9f0b44";
      });
      for (const key of ["list_id", "segment_id"]) {
        const asNull = withData(example, (data) => {
          data[key] = null;
        });
        const asAbsent = withData(example, (data) => {
          Reflect.deleteProperty(data, key);
        });
        const asUuid = withData(example, (data) => {
          data[key] = "c3e1a9d2-7f4b-4e8a-b5c6-1d2e3f4a5b6c";
        });
        const asNumber = withData(example, (data) => {
          data[key] = 1;
        });
        expect(validateKnownWebhookEvent(asNull), `${eventType} ${key} null`).toBe(true);
        expect(validateKnownWebhookEvent(asAbsent), `${eventType} ${key} absent`).toBe(true);
        expect(validateKnownWebhookEvent(asUuid), `${eventType} ${key} uuid`).toBe(true);
        expect(validateKnownWebhookEvent(asNumber), `${eventType} ${key} number`).toBe(false);
      }
    }
  });

  it("accepts the automation IDs absent or as strings, automation_id only as a UUID", () => {
    const wrongValues = [
      ["automation_id", null],
      ["automation_id", 1],
      ["automation_id", "not-a-uuid"],
      ["step_id", null],
      ["step_id", 1],
    ] as const;
    for (const eventType of [
      "message.delivered",
      "message.unsubscribed",
      "message.complained",
      "message.clicked",
      "contact.unsubscribed",
      "contact.complained",
    ] as const) {
      const isContactEvent = eventType.startsWith("contact.");
      const example = withData(specExample(eventType), (data) => {
        data["automation_id"] = "7d3c2b1a-0f9e-4d8c-b7a6-5f4e3d2c1b0a";
        if (!isContactEvent) data["step_id"] = "welcome";
      });
      expect(validateKnownWebhookEvent(example), `${eventType} with the IDs`).toBe(true);
      const withoutIds = withData(example, (data) => {
        Reflect.deleteProperty(data, "automation_id");
        Reflect.deleteProperty(data, "step_id");
      });
      expect(validateKnownWebhookEvent(withoutIds), `${eventType} without the IDs`).toBe(true);
      for (const [key, value] of wrongValues) {
        // Contact data has no step_id; only automation_id is typed there.
        if (isContactEvent && key === "step_id") continue;
        const wrong = withData(example, (data) => {
          data[key] = value;
        });
        expect(validateKnownWebhookEvent(wrong), `${eventType} ${key} ${String(value)}`).toBe(
          false,
        );
      }
    }
  });

  it("accepts null list and list_contact on the events about all lists", () => {
    for (const eventType of [
      "contact.subscribed",
      "contact.unsubscribed",
      "contact.complained",
    ] as const) {
      const allLists = withData(specExample(eventType), (data) => {
        data["list"] = null;
        data["list_contact"] = null;
        Reflect.deleteProperty(data, "previous_subscription_status");
        data["campaign_id"] = "3af77d52-096f-42a2-8cc7-b6eccdccff8e";
        data["segment_id"] = "5bf2c0d4-8a1e-4c3b-9d7f-6e5a4b3c2d1e";
      });
      expect(validateKnownWebhookEvent(allLists), eventType).toBe(true);

      // `list` and `list_contact` are required: absent is not the same as null here.
      const withoutList = withData(allLists, (data) => {
        Reflect.deleteProperty(data, "list");
      });
      expect(validateKnownWebhookEvent(withoutList), `${eventType} without list`).toBe(false);
      const stringMembership = withData(allLists, (data) => {
        data["list_contact"] = "membership";
      });
      expect(validateKnownWebhookEvent(stringMembership), `${eventType} string`).toBe(false);
    }
  });

  it("keeps the complaint reporter an open set", () => {
    for (const eventType of ["message.complained", "contact.complained"] as const) {
      const unknownReporter = withData(specExample(eventType), (data) => {
        data["complaint"] = { feedback_type: "fraud", reporter: "feedback-loop-added-later" };
      });
      expect(validateKnownWebhookEvent(unknownReporter), eventType).toBe(true);
      const withoutReporter = withData(specExample(eventType), (data) => {
        data["complaint"] = { feedback_type: "abuse" };
      });
      expect(validateKnownWebhookEvent(withoutReporter), `${eventType} no reporter`).toBe(false);
    }

    for (const reporter of KNOWN_COMPLAINT_REPORTERS) {
      expect(isKnownComplaintReporter(reporter), reporter).toBe(true);
    }
    expect(isKnownComplaintReporter("feedback-loop-added-later")).toBe(false);
    expect(isKnownComplaintReporter("Yahoo")).toBe(false);
    expect(KNOWN_COMPLAINT_REPORTERS).toEqual(specKnownValues("WebhookComplaint", "reporter"));

    const reporter: string = "yahoo";
    if (isKnownComplaintReporter(reporter)) {
      expectTypeOf(reporter).toEqualTypeOf<KnownComplaintReporter>();
    }
  });

  it("keeps origin an open set", () => {
    for (const eventType of ["contact.created", "suppression.deleted"] as const) {
      const unknownOrigin = withData(specExample(eventType), (data) => {
        data["origin"] = "origin-added-later";
      });
      expect(validateKnownWebhookEvent(unknownOrigin), eventType).toBe(true);
      const numericOrigin = withData(specExample(eventType), (data) => {
        data["origin"] = 1;
      });
      expect(validateKnownWebhookEvent(numericOrigin), `${eventType} numeric`).toBe(false);
    }

    for (const origin of KNOWN_WEBHOOK_ORIGINS) {
      expect(isKnownWebhookOrigin(origin), origin).toBe(true);
    }
    expect(isKnownWebhookOrigin("origin-added-later")).toBe(false);
    const schemas = record(record(parseWebhookContract(WEBHOOK_SOURCE)["components"])["schemas"]);
    const originSchema = record(schemas["WebhookOrigin"]);
    expect(originSchema["enum"]).toBeUndefined();
    expect(KNOWN_WEBHOOK_ORIGINS).toEqual(originSchema["x-known-values"]);

    const origin: string = "api";
    if (isKnownWebhookOrigin(origin)) {
      expectTypeOf(origin).toEqualTypeOf<KnownWebhookOrigin>();
    }
  });

  it("keeps changed_fields an open set", () => {
    const unknownField = withData(specExample("contact.updated"), (data) => {
      data["changed_fields"] = ["first_name", "field_added_later"];
    });
    expect(validateKnownWebhookEvent(unknownField)).toBe(true);
    const withoutChangedFields = withData(specExample("contact.updated"), (data) => {
      Reflect.deleteProperty(data, "changed_fields");
    });
    expect(validateKnownWebhookEvent(withoutChangedFields)).toBe(false);
    const nonStringField = withData(specExample("contact.updated"), (data) => {
      data["changed_fields"] = [1];
    });
    expect(validateKnownWebhookEvent(nonStringField)).toBe(false);

    for (const field of KNOWN_CONTACT_CHANGED_FIELDS) {
      expect(isKnownContactChangedField(field), field).toBe(true);
    }
    expect(isKnownContactChangedField("field_added_later")).toBe(false);
    // The unsubscribe from all lists sends its own events, never contact.updated.
    expect(isKnownContactChangedField("unsubscribed")).toBe(false);
    expect(KNOWN_CONTACT_CHANGED_FIELDS).toEqual(
      specKnownValues("ContactUpdatedWebhookData", "changed_fields"),
    );
  });

  it("accepts any JSON value as a contact attribute and fields added later", () => {
    const nested = withData(specExample("contact.created"), (data) => {
      record(data["contact"])["attributes"] = {
        plan: "pro",
        seats: 3,
        ratio: 0.5,
        trial: false,
        note: null,
        tags: ["a", 1, null, { deep: [true] }],
        address: { city: "Paris", geo: { lat: 48.85, lng: 2.35 } },
      };
    });
    expect(validateKnownWebhookEvent(nested)).toBe(true);

    const contactField = withData(specExample("contact.updated"), (data) => {
      record(data["contact"])["field_added_later"] = "value";
    });
    expect(validateKnownWebhookEvent(contactField)).toBe(true);
    const membershipField = withData(specExample("contact.added_to_list"), (data) => {
      record(data["list_contact"])["field_added_later"] = "value";
    });
    expect(validateKnownWebhookEvent(membershipField)).toBe(true);

    const attributesArray = withData(specExample("contact.created"), (data) => {
      record(data["contact"])["attributes"] = ["not", "an", "object"];
    });
    expect(validateKnownWebhookEvent(attributesArray)).toBe(false);
  });

  it("enforces the closed values and required fields the spec declares", () => {
    const rejected: Array<[string, Record<string, unknown>]> = [
      [
        "suppression without origin",
        withData(specExample("suppression.deleted"), (data) => {
          Reflect.deleteProperty(data, "origin");
        }),
      ],
      [
        "unknown unsubscribe method",
        withData(specExample("message.unsubscribed"), (data) => {
          data["unsubscribe"] = { method: "email" };
        }),
      ],
      [
        "unknown previous subscription status",
        withData(specExample("contact.subscribed"), (data) => {
          data["previous_subscription_status"] = "pending";
        }),
      ],
      [
        "contact without email",
        withData(specExample("contact.deleted"), (data) => {
          Reflect.deleteProperty(record(data["contact"]), "email");
        }),
      ],
    ];
    for (const [label, event] of rejected) {
      expect(validateKnownWebhookEvent(event), label).toBe(false);
    }
  });

  it("keeps an event type this release does not know an unknown event", () => {
    const future = { ...specExample("contact.updated"), type: "contact.merged" };
    expect(validateKnownWebhookEvent(future)).toBe(false);
    expect(validateUnknownWebhookEvent(future)).toBe(true);
    expect(isKnownWebhookEvent(future as AnyWebhookEvent)).toBe(false);
  });
});

describe("domain.sending_type_changed", () => {
  it("validates the spec example and narrows it to its own event and data", () => {
    const example = specExample("domain.sending_type_changed");
    expect(example["type"]).toBe("domain.sending_type_changed");
    expect(validateKnownWebhookEvent(example)).toBe(true);
    expect(isKnownWebhookEvent(example as AnyWebhookEvent)).toBe(true);

    function assertNarrowing(event: AnyWebhookEvent): void {
      if (!isKnownWebhookEvent(event)) return;
      if (event.type === "domain.sending_type_changed") {
        expectTypeOf(event).toEqualTypeOf<DomainSendingTypeChangedEvent>();
        expectTypeOf(event.data).toEqualTypeOf<DomainSendingTypeChangedEventData>();
      }
    }
    expectTypeOf(assertNarrowing).parameter(0).toEqualTypeOf<AnyWebhookEvent>();
    expectTypeOf<
      DomainSendingTypeChangedEvent["type"]
    >().toEqualTypeOf<"domain.sending_type_changed">();
  });

  it("types source as an open string and the sending types as closed", () => {
    expectTypeOf<DomainSendingTypeChangedEventData["source"]>().toEqualTypeOf<string>();
    expectTypeOf<KnownDomainSendingTypeChangeSource>().toEqualTypeOf<
      "customer" | "admin" | "automatic"
    >();
    expectTypeOf<DomainSendingTypeChangedEventData["previous_sending_type"]>().toEqualTypeOf<
      "transactional" | "marketing"
    >();
    expectTypeOf<DomainSendingTypeChangedEventData["sending_type"]>().toEqualTypeOf<
      "transactional" | "marketing"
    >();
    // The event has no origin: `source` says who made the change.
    expectTypeOf<DomainSendingTypeChangedEventData>().not.toHaveProperty("origin");
  });

  it("keeps source an open set", () => {
    const unknownSource = withData(specExample("domain.sending_type_changed"), (data) => {
      data["source"] = "source-added-later";
    });
    expect(validateKnownWebhookEvent(unknownSource)).toBe(true);
    expect(isKnownWebhookEvent(unknownSource as AnyWebhookEvent)).toBe(true);
    const numericSource = withData(specExample("domain.sending_type_changed"), (data) => {
      data["source"] = 1;
    });
    expect(validateKnownWebhookEvent(numericSource)).toBe(false);

    for (const source of ["customer", "admin", "automatic"]) {
      expect(isKnownDomainSendingTypeChangeSource(source), source).toBe(true);
    }
    expect(isKnownDomainSendingTypeChangeSource("source-added-later")).toBe(false);
    expect(isKnownDomainSendingTypeChangeSource("Customer")).toBe(false);

    const schemas = record(record(parseWebhookContract(WEBHOOK_SOURCE)["components"])["schemas"]);
    const sourceSchema = record(
      record(record(schemas["DomainSendingTypeChangedData"])["properties"])["source"],
    );
    expect(sourceSchema["enum"]).toBeUndefined();
    expect(KNOWN_DOMAIN_SENDING_TYPE_CHANGE_SOURCES).toEqual(
      specKnownValues("DomainSendingTypeChangedData", "source"),
    );

    const source: string = "automatic";
    if (isKnownDomainSendingTypeChangeSource(source)) {
      expectTypeOf(source).toEqualTypeOf<KnownDomainSendingTypeChangeSource>();
    }
  });

  it("enforces the closed sending types and the required fields", () => {
    const rejected: Array<[string, Record<string, unknown>]> = [
      [
        "unknown sending_type",
        withData(specExample("domain.sending_type_changed"), (data) => {
          data["sending_type"] = "broadcast";
        }),
      ],
      [
        "unknown previous_sending_type",
        withData(specExample("domain.sending_type_changed"), (data) => {
          data["previous_sending_type"] = "broadcast";
        }),
      ],
    ];
    for (const key of ["account_id", "domain", "previous_sending_type", "sending_type", "source"]) {
      rejected.push([
        `without ${key}`,
        withData(specExample("domain.sending_type_changed"), (data) => {
          Reflect.deleteProperty(data, key);
        }),
      ]);
    }
    for (const [label, event] of rejected) {
      expect(validateKnownWebhookEvent(event), label).toBe(false);
    }

    const schemas = record(record(parseWebhookContract(WEBHOOK_SOURCE)["components"])["schemas"]);
    const properties = record(record(schemas["DomainSendingTypeChangedData"])["properties"]);
    for (const key of ["previous_sending_type", "sending_type"]) {
      expect(record(properties[key])["enum"], key).toEqual(["transactional", "marketing"]);
    }
  });
});

describe("captured TypeScript verification results", () => {
  const manifest = JSON.parse(readFileSync(resolve(CAPTURED_PATH, "manifest.json"), "utf8")) as {
    headerRecordFormat: string;
    captures: Array<{
      fixtureId: string;
      bodyPath: string;
      rawBodySha256: string;
      signingResource: {
        type: "configured-webhook" | "route";
        id: string;
        keyPath: string;
        keySha256: string;
      };
      webhookId: string;
      webhookTimestamp: string;
      signature: string;
      headersSha256: string;
    }>;
  };
  const results = JSON.parse(
    readFileSync(resolve(CAPTURED_PATH, "typescript-results.json"), "utf8"),
  ) as {
    version: number;
    implementation: string;
    manifestSha256: string;
    results: unknown[];
  };

  it("binds canonical result rows to the manifest with a detached digest", async () => {
    expect(results).toMatchObject({
      version: 1,
      implementation: "@ahasend/sdk",
      manifestSha256: digestJsonArtifact(manifest),
    });
    expect(readFileSync(resolve(CAPTURED_PATH, "typescript-results.sha256"), "utf8")).toBe(
      `${digestJsonArtifact(results)}\n`,
    );

    expect(results.results).toEqual(
      manifest.captures.map((capture) => ({
        fixture: capture.fixtureId,
        signingResource: {
          type: capture.signingResource.type,
          id: capture.signingResource.id,
        },
        keySha256: capture.signingResource.keySha256,
        captureSha256: digestJsonArtifact(capture),
        webhookId: capture.webhookId,
        webhookTimestamp: capture.webhookTimestamp,
        signature: capture.signature,
        bodySha256: capture.rawBodySha256,
        headersSha256: capture.headersSha256,
        result: "valid",
      })),
    );
  });

  it("reproduces every HMAC and header hash from exact persisted strings and matching keys", async () => {
    for (const capture of manifest.captures) {
      const rawBody = readFileSync(resolve(ROOT, capture.bodyPath));
      const keyFile = readFileSync(resolve(ROOT, capture.signingResource.keyPath));
      const key = keyFile.subarray(0, keyFile.length - 1);
      const headerRecord = manifest.headerRecordFormat
        .replaceAll("{webhookId}", capture.webhookId)
        .replaceAll("{webhookTimestamp}", capture.webhookTimestamp)
        .replaceAll("{signature}", capture.signature);

      expect(sha256Hex(rawBody), capture.fixtureId).toBe(capture.rawBodySha256);
      expect(sha256Hex(key), capture.fixtureId).toBe(capture.signingResource.keySha256);
      expect(createHash("sha256").update(headerRecord).digest("hex"), capture.fixtureId).toBe(
        capture.headersSha256,
      );
      expect(
        sign(key.toString("utf8"), capture.webhookId, capture.webhookTimestamp, rawBody),
        capture.fixtureId,
      ).toBe(capture.signature);

      const verifier = createWebhookVerifierWithClock(
        key.toString("utf8"),
        () => Number(capture.webhookTimestamp) * 1000,
      );
      await expect(
        verifier.verify(
          {
            "webhook-id": capture.webhookId,
            "webhook-timestamp": capture.webhookTimestamp,
            "webhook-signature": capture.signature,
          },
          rawBody,
        ),
      ).resolves.toBeUndefined();
    }
  });

  it("rejects altered exact headers, reserialized bodies, and swapped resource keys", async () => {
    for (const capture of manifest.captures) {
      const rawBody = readFileSync(resolve(ROOT, capture.bodyPath));
      const keyFile = readFileSync(resolve(ROOT, capture.signingResource.keyPath));
      const key = keyFile.subarray(0, keyFile.length - 1).toString("utf8");
      // Pick a capture whose key genuinely differs rather than the next one in
      // order: two captures can share one signing resource — the transactional
      // and campaign deliveries to the same configured webhook do — and
      // "swapping" a key for itself asserts nothing.
      const otherCapture = manifest.captures.find(
        (candidate) => candidate.signingResource.keyPath !== capture.signingResource.keyPath,
      );
      if (otherCapture === undefined) throw new Error("corpus has only one signing key");
      const otherKeyFile = readFileSync(resolve(ROOT, otherCapture.signingResource.keyPath));
      const otherKey = otherKeyFile.subarray(0, otherKeyFile.length - 1).toString("utf8");
      const verifier = createWebhookVerifierWithClock(
        key,
        () => Number(capture.webhookTimestamp) * 1000,
      );
      const headers = {
        "webhook-id": capture.webhookId,
        "webhook-timestamp": capture.webhookTimestamp,
        "webhook-signature": capture.signature,
      };

      expect(
        await reasonFrom(() =>
          verifier.verify({ ...headers, "webhook-id": `${capture.webhookId}x` }, rawBody),
        ),
      ).toBe("signature_mismatch");
      expect(
        await reasonFrom(() =>
          verifier.verify(
            {
              ...headers,
              "webhook-timestamp": String(Number(capture.webhookTimestamp) + 1),
            },
            rawBody,
          ),
        ),
      ).toBe("signature_mismatch");
      expect(
        await reasonFrom(() =>
          verifier.verify(
            { ...headers, "webhook-signature": capture.signature.replace("v1,", "v1,x") },
            rawBody,
          ),
        ),
      ).toBe("signature_mismatch");
      expect(
        await reasonFrom(() =>
          verifier.verify(headers, Buffer.from(JSON.stringify(JSON.parse(rawBody.toString())))),
        ),
      ).toBe("signature_mismatch");
      expect(
        await reasonFrom(() =>
          createWebhookVerifierWithClock(
            otherKey,
            () => Number(capture.webhookTimestamp) * 1000,
          ).verify(headers, rawBody),
        ),
      ).toBe("signature_mismatch");
    }
  });
});

function sign(secret: string, id: string, timestamp: string, body: string | Buffer): string {
  const hmac = createHmac("sha256", Buffer.from(secret, "utf-8"))
    .update(id, "utf-8")
    .update(".", "utf-8")
    .update(timestamp, "utf-8")
    .update(".", "utf-8")
    .update(body);
  return `v1,${hmac.digest("base64")}`;
}

function buildEnvelope(
  secret: string,
  body: object,
  options: { id?: string; timestamp?: number | string } = {},
): { headers: Record<string, string>; body: string } {
  const id = options.id ?? "msg_test_123";
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(body);
  const signature = sign(secret, id, timestamp, rawBody);
  return {
    headers: {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signature,
    },
    body: rawBody,
  };
}

const validDelivery = {
  type: "message.delivered" as const,
  webhook_id: BODY_WEBHOOK_ID,
  timestamp: "2026-07-14T15:03:21.987654321Z",
  data: {
    account_id: "835d2a9f-2c7e-4e8f-96f6-5b7d4b8521aa",
    event: "on_delivered" as const,
    from: "sender@example.com",
    recipient: "receiver@example.com",
    subject: "Test",
    message_id_header: "<delivery@example.com>",
    id: "message-1",
  },
};

/**
 * A routed-message envelope carrying every field the producer emits. Only
 * `headers` has `omitempty` on the Go struct, so everything else is present on
 * every delivery — including the empty strings.
 */
function routeEventWithAttachments(
  attachments: Array<Partial<WebhookComponents["schemas"]["RouteAttachment"]>>,
): { type: "message.routing"; route_id: string; timestamp: string; data: RouteEventDataFixture } {
  return {
    type: "message.routing",
    route_id: "b33c56aa-4bb8-4796-a44e-e204c2a9cb49",
    timestamp: "2026-07-14T15:04:07.123456789Z",
    data: {
      id: "019a0c3f-1d2e-7f3a-8b4c-5d6e7f8a9b0c",
      from: "Customer <customer@example.net>",
      reply_to: "customer@example.net",
      to: "inbound@example.com",
      subject: "Attachment test",
      message_id: "<routing@example.net>",
      size: 2048,
      spam_score: 0.1,
      bounce: false,
      cc: "",
      date: "Tue, 14 Jul 2026 15:04:05 +0000",
      in_reply_to: "",
      references: "",
      auto_submitted: "",
      html_body: '<p><img src="cid:logo-123"></p>',
      plain_body: "see attached",
      reply_from_plain_body: "",
      // Deliberately NOT defaulted: a caller that omits a key must produce a
      // payload that omits it, or absence cannot be tested at all.
      attachments: attachments.map((attachment) => ({ ...attachment })),
    },
  };
}

interface RouteEventDataFixture {
  id: string;
  from: string;
  reply_to: string;
  to: string;
  subject: string;
  message_id: string;
  size: number;
  spam_score: number;
  bounce: boolean;
  cc: string;
  date: string;
  in_reply_to: string;
  references: string;
  auto_submitted: string;
  html_body: string;
  plain_body: string;
  reply_from_plain_body: string;
  attachments: Array<Partial<WebhookComponents["schemas"]["RouteAttachment"]>>;
}

async function reasonFrom(
  run: () => unknown | Promise<unknown>,
): Promise<WebhookVerificationReason> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(AhaSendWebhookVerificationError);
    return (error as AhaSendWebhookVerificationError).reason;
  }
  throw new Error("expected webhook verification to fail");
}

describe("WebhookVerifier", () => {
  it("verifies a correctly signed payload", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: { id: "msg_1" },
    });
    await expect(verifier.verify(headers, body)).resolves.toBeUndefined();
  });

  it("parses verified payload as a typed event", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, validDelivery);
    const event = await verifier.parse(headers, body);
    expect(event.type).toBe("message.delivered");
    expect(isKnownWebhookEvent(event)).toBe(true);
    if (isKnownWebhookEvent(event) && event.type === "message.delivered") {
      expect(event.data.recipient).toBe("receiver@example.com");
    }
  });

  it("parses the same byte snapshot that it verifies", async () => {
    const signedPayload = {
      ...validDelivery,
      data: { ...validDelivery.data, subject: "Signed" },
    };
    const forgedPayload = {
      ...signedPayload,
      data: { ...signedPayload.data, subject: "Forged" },
    };
    const { headers, body } = buildEnvelope(SECRET, signedPayload);
    const forgedBody = Buffer.from(JSON.stringify(forgedPayload), "utf8");
    const bytes = Uint8Array.from(Buffer.from(body, "utf8"));
    expect(forgedBody.byteLength).toBe(bytes.byteLength);

    const verifier = new WebhookVerifier(SECRET);
    await verifier.verify(headers, bytes);

    const pending = verifier.parse(headers, bytes);
    queueMicrotask(() => bytes.set(forgedBody));

    await expect(pending).resolves.toEqual(signedPayload);
    expect(bytes).toEqual(Uint8Array.from(forgedBody));
  });

  it("parses signed configured-webhook bodies with absent or present webhook IDs", async () => {
    const verifier = new WebhookVerifier(SECRET);

    for (const payload of CONFIGURED_WEBHOOK_BODIES) {
      for (const bodyPayload of [payload, { ...payload, webhook_id: BODY_WEBHOOK_ID }]) {
        const { headers, body } = buildEnvelope(SECRET, bodyPayload);
        expect(await verifier.parse(headers, body)).toEqual(bodyPayload);
      }
    }
  });

  it("validates every signed synthetic body and preserves is_bot compatibility cases", async () => {
    const manifest = JSON.parse(readFileSync(resolve(SYNTHETIC_PATH, "manifest.json"), "utf8")) as {
      fixtures: Array<{
        fixtureId: string;
        bodyPath: string;
        rawBodySha256: string;
        keyPath: string;
        keySha256: string;
        webhookId: string;
        webhookTimestamp: string;
        signature: string;
        expectedResult: "valid";
      }>;
    };

    expect(
      manifest.fixtures
        .map(({ fixtureId }) => fixtureId)
        .filter((fixtureId) => IS_BOT_FIXTURE_EXPECTATIONS.has(fixtureId)),
    ).toEqual([...IS_BOT_FIXTURE_EXPECTATIONS.keys()]);

    // Every fixture carries both an expectation and a digest, so a new one
    // cannot join the corpus with nothing but self-consistent evidence behind
    // it. Compared as sets: the order these tables are written in is not a
    // requirement, and pinning it would mean reordering two tables to insert a
    // fixture anywhere but the end.
    const fixtureIds = manifest.fixtures.map(({ fixtureId }) => fixtureId).sort();
    expect([...DELIVERY_ATTEMPT_FIXTURE_EXPECTATIONS.keys()].sort()).toEqual(fixtureIds);
    expect([...SYNTHETIC_BODY_DIGESTS.keys()].sort()).toEqual(fixtureIds);
    expect(
      [...EVENT_FIXTURE_EXPECTATIONS.keys()].filter((fixtureId) => !fixtureIds.includes(fixtureId)),
    ).toEqual([]);

    for (const fixture of manifest.fixtures) {
      const rawBody = readFileSync(resolve(ROOT, fixture.bodyPath));
      const keyFile = readFileSync(resolve(ROOT, fixture.keyPath));
      const key = keyFile.subarray(0, keyFile.length - 1);
      const payload = JSON.parse(rawBody.toString("utf8")) as unknown;

      expect(sha256Hex(rawBody), fixture.fixtureId).toBe(fixture.rawBodySha256);
      // Against the literal, not just against the manifest the same run wrote.
      expect(fixture.rawBodySha256, fixture.fixtureId).toBe(
        SYNTHETIC_BODY_DIGESTS.get(fixture.fixtureId),
      );
      expect(sha256Hex(key), fixture.fixtureId).toBe(fixture.keySha256);
      expect(
        sign(key.toString("utf8"), fixture.webhookId, fixture.webhookTimestamp, rawBody),
        fixture.fixtureId,
      ).toBe(fixture.signature);
      expect(validateKnownWebhookEvent(payload), fixture.fixtureId).toBe(true);

      const event = await createWebhookVerifierWithClock(
        key.toString("utf8"),
        () => Number(fixture.webhookTimestamp) * 1000,
      ).parse(
        {
          "webhook-id": fixture.webhookId,
          "webhook-timestamp": fixture.webhookTimestamp,
          "webhook-signature": fixture.signature,
        },
        rawBody,
      );
      expect(event, fixture.fixtureId).toEqual(payload);

      const expectedAttempt = DELIVERY_ATTEMPT_FIXTURE_EXPECTATIONS.get(fixture.fixtureId);
      const eventData = record(event.data);
      if (expectedAttempt === "absent") {
        expect(Object.hasOwn(eventData, "delivery_attempt"), fixture.fixtureId).toBe(false);
      } else {
        expect(eventData["delivery_attempt"], fixture.fixtureId).toEqual(expectedAttempt);
      }

      // A campaign, suppression, contact or sending-type fixture cannot join
      // the corpus without the claim its name makes.
      const payloadType = String(record(payload)["type"]);
      if (
        /^(contact|suppression)\./.test(payloadType) ||
        payloadType === "domain.sending_type_changed" ||
        payloadType === "message.unsubscribed" ||
        payloadType === "message.complained" ||
        Object.hasOwn(record(record(payload)["data"]), "campaign_id")
      ) {
        expect(
          EVENT_FIXTURE_EXPECTATIONS.has(fixture.fixtureId),
          `${fixture.fixtureId} has no EVENT_FIXTURE_EXPECTATIONS entry`,
        ).toBe(true);
      }

      const expectedEvent = EVENT_FIXTURE_EXPECTATIONS.get(fixture.fixtureId);
      if (expectedEvent !== undefined) {
        expect(event.type, fixture.fixtureId).toBe(expectedEvent.type);
        expect(isKnownWebhookEvent(event), fixture.fixtureId).toBe(true);
        expect(eventData, fixture.fixtureId).toMatchObject(expectedEvent.data);
        for (const key of expectedEvent.absent ?? []) {
          expect(Object.hasOwn(eventData, key), `${fixture.fixtureId} ${key}`).toBe(false);
        }
      }

      const expectedIsBot = IS_BOT_FIXTURE_EXPECTATIONS.get(fixture.fixtureId);
      if (expectedIsBot !== undefined) {
        const data = record(event.data);
        if (expectedIsBot === "absent") {
          expect(Object.hasOwn(data, "is_bot"), fixture.fixtureId).toBe(false);
        } else {
          expect(data["is_bot"], fixture.fixtureId).toBe(expectedIsBot);
        }
      }
    }
  });

  it("rejects a tampered body", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    const tamperedBody = body.replace("message.delivered", "message.opened");
    try {
      await verifier.verify(headers, tamperedBody);
      throw new Error("expected to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(AhaSendWebhookVerificationError);
      expect((err as AhaSendWebhookVerificationError).reason).toBe("signature_mismatch");
    }
  });

  it("rejects a wrong secret", async () => {
    const verifier = new WebhookVerifier("a-different-secret-entirely");
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    await expect(verifier.verify(headers, body)).rejects.toBeInstanceOf(
      AhaSendWebhookVerificationError,
    );
  });

  it("rejects an outdated timestamp (replay attack)", async () => {
    const verifier = new WebhookVerifier(SECRET, { toleranceSeconds: 300 });
    const oldTs = Math.floor(Date.now() / 1000) - 1000;
    const { headers, body } = buildEnvelope(
      SECRET,
      { type: "message.delivered", timestamp: "2020-01-01T00:00:00Z", data: {} },
      { timestamp: oldTs },
    );
    try {
      await verifier.verify(headers, body);
      throw new Error("expected to throw");
    } catch (err) {
      expect((err as AhaSendWebhookVerificationError).reason).toBe("timestamp_outside_tolerance");
    }
  });

  it("rejects when required headers are missing", async () => {
    const verifier = new WebhookVerifier(SECRET);
    await expect(verifier.verify({}, "{}")).rejects.toThrow(/missing_webhook_id/);
  });

  it("treats the aha-whsec- prefix as part of the secret bytes (matches Go SDK)", async () => {
    // AhaSend's secret format is `aha-whsec-<key>`. The Go SDK uses the
    // entire string (prefix included) as the HMAC key bytes, and so does
    // the AhaSend server. The TS verifier must do the same.
    const verifier = new WebhookVerifier(PREFIXED_SECRET);
    const { headers, body } = buildEnvelope(PREFIXED_SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    await expect(verifier.verify(headers, body)).resolves.toBeUndefined();
  });

  it("CROSS-SDK FIXTURE: accepts a base64-legal raw secret without decoding it", async () => {
    // `MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw` is 32 alphanumeric characters —
    // it is base64-legal (length % 4 == 0, only base64 alphabet). The
    // previous verifier base64-decoded it, producing different key bytes
    // from what the Go SDK and the AhaSend server produce, and rejected
    // every webhook with signature_mismatch. This test pins the fix.
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    await expect(verifier.verify(headers, body)).resolves.toBeUndefined();
  });

  it("accepts a Buffer body", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    await expect(verifier.verify(headers, Buffer.from(body, "utf-8"))).resolves.toBeUndefined();
  });

  it("accepts a plain Uint8Array body and decodes it as UTF-8", async () => {
    // A Buffer passes either way, because `Buffer#toString("utf-8")` honours
    // its argument. A plain Uint8Array is the case the published type now
    // admits, and it is the one that breaks under `rawBody.toString("utf-8")`:
    // `Uint8Array#toString` ignores every argument and returns comma-joined
    // byte values, so a valid webhook reaches JSON.parse as "123,34,116,..."
    // and is rejected as invalid_json. The non-ASCII subject additionally pins
    // UTF-8 decoding rather than one character per byte.
    const payload = {
      ...validDelivery,
      data: { ...validDelivery.data, subject: "Grüße 🎉" },
    };
    const { headers, body } = buildEnvelope(SECRET, payload);
    const bytes = Uint8Array.from(Buffer.from(body, "utf-8"));
    expect(Buffer.isBuffer(bytes)).toBe(false);
    expect(bytes.byteLength).toBeGreaterThan(body.length);

    const verifier = new WebhookVerifier(SECRET);
    await expect(verifier.verify(headers, bytes)).resolves.toBeUndefined();
    expect(await verifier.parse(headers, bytes)).toEqual(payload);
  });

  it("keeps a leading byte-order mark in the decoded body", async () => {
    // Decoding moved from `Buffer#toString("utf-8")` to a TextDecoder, which
    // strips a leading U+FEFF by default. That would quietly start accepting
    // bodies that were previously rejected, so the decoder is constructed with
    // `ignoreBOM: true` and this pins the result. The signature covers the raw
    // bytes either way, so nothing here is load-bearing for verification —
    // only for which bodies reach JSON.parse intact.
    const json = JSON.stringify(validDelivery);
    const bytes = Uint8Array.from(
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json, "utf-8")]),
    );
    const id = "msg_bom";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": sign(SECRET, id, timestamp, Buffer.from(bytes)),
    };

    const verifier = new WebhookVerifier(SECRET);
    await expect(verifier.verify(headers, bytes)).resolves.toBeUndefined();
    await expect(verifier.parse(headers, bytes)).rejects.toThrowError(
      expect.objectContaining({ reason: "invalid_json" }),
    );
  });

  it("accepts multiple signatures separated by spaces (key rotation)", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const ts = Math.floor(Date.now() / 1000);
    const id = "msg_1";
    const body = JSON.stringify({ type: "message.delivered", data: {} });
    const validSig = sign(SECRET, id, String(ts), body);
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": String(ts),
      "webhook-signature": `v1,wrong-signature ${validSig} v1,another-wrong`,
    };
    await expect(verifier.verify(headers, body)).resolves.toBeUndefined();
  });

  it("imports one non-extractable HMAC key lazily and reuses it", async () => {
    const { headers, body } = buildEnvelope(SECRET, validDelivery);
    const importKey = vi.spyOn(globalThis.crypto.subtle, "importKey");
    try {
      const verifier = new WebhookVerifier(SECRET);
      expect(importKey).not.toHaveBeenCalled();

      await verifier.verify(headers, body);
      await verifier.verify(headers, body);

      expect(importKey).toHaveBeenCalledOnce();
      expect(importKey).toHaveBeenCalledWith(
        "raw",
        expect.any(Uint8Array),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
    } finally {
      importKey.mockRestore();
    }
  });

  it("rejects malformed non-ASCII signatures with the closed mismatch reason", async () => {
    const { headers, body } = buildEnvelope(SECRET, validDelivery);
    headers["webhook-signature"] = "é".repeat(headers["webhook-signature"]!.length);

    expect(await reasonFrom(() => new WebhookVerifier(SECRET).verify(headers, body))).toBe(
      "signature_mismatch",
    );
  });

  it("accepts a Headers instance", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const { headers, body } = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: new Date().toISOString(),
      data: {},
    });
    const h = new Headers(headers);
    await expect(verifier.verify(h, body)).resolves.toBeUndefined();
  });

  it("accepts a Headers that is not the realm's global one", async () => {
    // A separately installed undici or node-fetch, an edge runtime, or any
    // value that crossed a realm boundary is not `instanceof` the realm's
    // global Headers. Detecting by class sent those down the plain-record
    // path, where Object.entries returns [] because the headers live in
    // internal slots — so every header read as missing, the adapters answered
    // 400, and 100 consecutive errors disabled the webhook. Nothing here
    // inherits from the global Headers.
    const { headers, body } = buildEnvelope(SECRET, validDelivery);

    class ForeignHeaders {
      readonly #entries = new Map<string, string>();
      constructor(init: Record<string, string>) {
        for (const [name, value] of Object.entries(init)) {
          this.#entries.set(name.toLowerCase(), value);
        }
      }
      get(name: string): string | null {
        return this.#entries.get(name.toLowerCase()) ?? null;
      }
    }

    const foreign = new ForeignHeaders(headers);
    expect(foreign).not.toBeInstanceOf(Headers);
    expect(await new WebhookVerifier(SECRET).parse(foreign, body)).toEqual(validDelivery);

    // A bare getter object — the minimum a header source can offer.
    const minimal = { get: (name: string) => headers[name] };
    await expect(new WebhookVerifier(SECRET).verify(minimal, body)).resolves.toBeUndefined();

    // Case-insensitive lookup remains the header source's responsibility, as
    // it is for the global Headers.
    const map = new Map(Object.entries(headers));
    await expect(new WebhookVerifier(SECRET).verify(map, body)).resolves.toBeUndefined();
  });

  it("keeps reading a plain record that happens to carry a get header", async () => {
    // Capability detection must not misread a header literally named `get`.
    // A plain record's values are strings or string arrays, never functions,
    // so the two shapes stay distinguishable.
    const { headers, body } = buildEnvelope(SECRET, validDelivery);
    const withGetHeader = { ...headers, get: "max-age=0" };

    expect(await new WebhookVerifier(SECRET).parse(withGetHeader, body)).toEqual(validDelivery);
  });

  it("treats a record whose get is a function as a header getter", async () => {
    // The one shape whose behaviour the capability check actually changed, and
    // the boundary of the guarantee above: a *function* under `get` wins over
    // the sibling header keys. TypeScript cannot produce this from the
    // documented record type, but an untyped caller can, so pin it as intended
    // rather than accidental. Delegating to the record makes it verify;
    // ignoring the record makes every header missing.
    const { headers, body } = buildEnvelope(SECRET, validDelivery);

    const delegating = { ...headers, get: (name: string) => headers[name] };
    expect(await new WebhookVerifier(SECRET).parse(delegating, body)).toEqual(validDelivery);

    const ignoring = { ...headers, get: () => undefined };
    expect(await reasonFrom(() => new WebhookVerifier(SECRET).verify(ignoring, body))).toBe(
      "missing_webhook_id",
    );
  });

  it("treats a non-string header value as absent, from either header shape", async () => {
    // A header source is caller supplied: a foreign Headers is not bound by
    // the WHATWG return contract, and a JavaScript caller can put anything in
    // a plain record. Both must report a missing header rather than handing a
    // number to node:crypto, which throws a bare ERR_INVALID_ARG_TYPE from
    // inside sign(). Failing closed is correct on the signature path.
    const { headers, body } = buildEnvelope(SECRET, validDelivery);
    const numericTimestamp = Number(headers[WEBHOOK_TIMESTAMP_HEADER]);

    const foreign = {
      get: (name: string) =>
        name === WEBHOOK_TIMESTAMP_HEADER ? (numericTimestamp as unknown as string) : headers[name],
    };
    expect(await reasonFrom(() => new WebhookVerifier(SECRET).verify(foreign, body))).toBe(
      "missing_webhook_timestamp",
    );

    const record = {
      ...headers,
      [WEBHOOK_TIMESTAMP_HEADER]: numericTimestamp as unknown as string,
    };
    expect(await reasonFrom(() => new WebhookVerifier(SECRET).verify(record, body))).toBe(
      "missing_webhook_timestamp",
    );
  });

  it("constructor throws on empty secret", async () => {
    expect(() => new WebhookVerifier("")).toThrow(/secret/);
  });

  it("PINNED CROSS-SDK FIXTURE: signature byte-stability under decodeSecret refactors", async () => {
    // (secret, id, timestamp, body) tuple. The expected signature is
    // computed once using the byte-exact algorithm the Go SDK
    // (ahasend-go/webhooks/webhooks.go) and the AhaSend server use,
    // then hardcoded so that any future change to `decodeSecret` —
    // including a well-intentioned base64 reintroduction or an attempt
    // to strip a prefix — will fail this test loudly.
    const secret = "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
    const id = "msg_2KbAaY8M";
    const timestamp = 1700000000;
    const body = '{"type":"message.delivered","data":{}}';

    // The expected signature is independently computed so a secret decoding,
    // prefix stripping, timestamp reconstruction, or raw-byte regression fails.
    const expectedDigest = createHmac("sha256", Buffer.from(secret, "utf-8"))
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
    const expectedSignature = `v1,${expectedDigest}`;

    const verifier = createWebhookVerifierWithClock(secret, () => timestamp * 1000);
    await expect(
      verifier.verify(
        {
          "webhook-id": id,
          "webhook-timestamp": String(timestamp),
          "webhook-signature": expectedSignature,
        },
        body,
      ),
    ).resolves.toBeUndefined();
  });

  it("normalizes deprecated route.message input after full validation", async () => {
    const payload = {
      type: "route.message",
      route_id: "abe11757-2886-4b55-96f1-0e0afc95795a",
      timestamp: "2026-07-14T15:04:07Z",
      data: {
        id: "019a0c3f-1d2e-7f3a-8b4c-5d6e7f8a9b0c",
        from: "sender@example.com",
        reply_to: "sender@example.com",
        to: "support@example.com",
        subject: "Help",
        message_id: "<route@example.com>",
        size: 512,
        spam_score: 0,
        bounce: false,
        cc: "",
        date: "Tue, 14 Jul 2026 15:04:05 +0000",
        in_reply_to: "",
        references: "",
        auto_submitted: "",
        reply_from_plain_body: "",
        html_body: "<p>Help</p>",
        plain_body: "Help",
        // Emitted even when a route does not include attachments: the Go
        // slice is initialised to empty rather than left nil.
        attachments: [],
      },
    };
    const { headers, body } = buildEnvelope(SECRET, payload);

    const event = await new WebhookVerifier(SECRET).parse(headers, body);

    expect(event).toEqual({ ...payload, type: "message.routing" });
    expect(isKnownWebhookEvent(event)).toBe(true);
  });

  it("parses a campaign message event whose from carries the sender's name", async () => {
    const delivered = {
      ...validDelivery,
      data: { ...validDelivery.data, from: "Acme News <news@example.com>" },
    };
    const clicked = {
      type: "message.clicked" as const,
      webhook_id: BODY_WEBHOOK_ID,
      timestamp: validDelivery.timestamp,
      data: {
        ...validDelivery.data,
        event: "on_clicked" as const,
        from: '"Acme, Inc." <news@example.com>',
        url: "https://example.com/offer",
        user_agent: "Mozilla/5.0",
        ip: "192.0.2.10",
      },
    };
    const verifier = new WebhookVerifier(SECRET);

    for (const payload of [delivered, clicked]) {
      const { headers, body } = buildEnvelope(SECRET, payload);
      const event = await verifier.parse(headers, body);
      expect(event, payload.type).toEqual(payload);
      expect(isKnownWebhookEvent(event), payload.type).toBe(true);
    }
  });

  it("parses route to and reply_to headers with display names and several addresses", async () => {
    const verifier = new WebhookVerifier(SECRET);
    for (const [to, replyTo] of [
      ['"Support" <support@example.com>, Sales <sales@example.com>', ""],
      [
        "inbound@example.com",
        'Customer <customer@example.net>, "Billing, Team" <billing@example.net>',
      ],
    ] as const) {
      const payload = routeEventWithAttachments([]);
      payload.data.to = to;
      payload.data.reply_to = replyTo;
      const { headers, body } = buildEnvelope(SECRET, payload);

      const event = await verifier.parse(headers, body);

      expect(event, to).toEqual(payload);
      expect(isKnownWebhookEvent(event), to).toBe(true);
    }
  });

  it.each([-1.5, 12.25])("parses a route spam_score of %s outside 0 to 10", async (spamScore) => {
    const payload = routeEventWithAttachments([]);
    payload.data.spam_score = spamScore;
    const { headers, body } = buildEnvelope(SECRET, payload);

    const event = await new WebhookVerifier(SECRET).parse(headers, body);

    expect(event).toEqual(payload);
    expect(isKnownWebhookEvent(event) && event.type === "message.routing").toBe(true);
  });

  it("validates complete known payloads and complete unknown envelopes", async () => {
    const invalidKnown = buildEnvelope(SECRET, {
      type: "message.delivered",
      timestamp: validDelivery.timestamp,
      data: { id: "incomplete" },
    });
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).parse(invalidKnown.headers, invalidKnown.body),
      ),
    ).toBe("invalid_event");

    const future = {
      type: "message.future_event",
      timestamp: "2026-07-22T12:00:00Z",
      data: { future_field: true },
      future_envelope_field: "preserved",
    };
    const validUnknown = buildEnvelope(SECRET, future);
    expect(
      await new WebhookVerifier(SECRET).parse(validUnknown.headers, validUnknown.body),
    ).toEqual(future);

    const incompleteUnknown = buildEnvelope(SECRET, {
      type: "message.future_event",
      timestamp: future.timestamp,
      data: "not-an-object",
    });
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).parse(incompleteUnknown.headers, incompleteUnknown.body),
      ),
    ).toBe("invalid_payload");
  });

  it("accepts sender and recipient mailboxes that are not bare RFC 5321 addresses", async () => {
    // Campaign deliveries carry a display-name mailbox built from the
    // campaign's from-name, and inbound routes carry whatever an arbitrary
    // external sender used. Rejecting these returns 400 to AhaSend, and 100
    // consecutive 400s disable the webhook — including its transactional
    // events. A receiver must be liberal about address shape.
    const mailboxes = [
      "Acme Campaigns <news@example.com>",
      '"Doe, John" <john@example.com>',
      "josé@example.com",
      "user@localhost",
    ];

    for (const mailbox of mailboxes) {
      const payload = {
        ...validDelivery,
        data: { ...validDelivery.data, from: mailbox, recipient: mailbox },
      };
      const { headers, body } = buildEnvelope(SECRET, payload);
      expect(await new WebhookVerifier(SECRET).parse(headers, body), mailbox).toEqual(payload);
    }
  });

  it("carries attachment disposition through to the parsed route event", async () => {
    // Route attachments mix conventional attachments, inline `cid:` parts, and
    // filename-bearing parts with no Content-Disposition header. Without
    // `disposition` a receiver cannot tell an embedded image from a real
    // attachment, and the field was present on the wire but absent from the
    // type. The field is always serialized, even when empty.
    const payload = routeEventWithAttachments([
      {
        filename: "logo.png",
        content_type: "image/png",
        content_id: "logo-123",
        disposition: "inline",
        data: "AAAA",
      },
      {
        filename: "invoice.pdf",
        content_type: "application/pdf",
        content_id: "",
        disposition: "attachment",
        data: "BBBB",
      },
    ]);

    const { headers, body } = buildEnvelope(SECRET, payload);
    const event = await new WebhookVerifier(SECRET).parse(headers, body);

    expect(event).toEqual(payload);
    if (isKnownWebhookEvent(event) && event.type === "message.routing") {
      const attachments = event.data.attachments ?? [];
      expect(attachments.map((attachment) => attachment.disposition)).toEqual([
        "inline",
        "attachment",
      ]);
      expect(
        attachments.filter((attachment) => attachment.disposition === "inline")[0]?.content_id,
      ).toBe("logo-123");
    } else {
      throw new Error("expected a routing event");
    }
  });

  it("separates a Content-Disposition-less embedded image from a real attachment", async () => {
    // The shape Gmail and Outlook actually produce: a multipart/related part
    // with a Content-ID and NO Content-Disposition header. Verified against
    // the MIME parser the sender uses, which emits it as disposition "" with a
    // populated content_id. `content_id` is "" rather than absent when there is
    // no Content-ID, because the field is always serialized.
    //
    // This is why the documented split keys off content_id: a
    // `disposition === "inline"` filter files this embedded image under real
    // attachments, which is the exact confusion `disposition` was added to
    // resolve.
    const payload = routeEventWithAttachments([
      {
        filename: "logo.png",
        content_type: "image/png",
        content_id: "logo-123",
        disposition: "",
        data: "AAAA",
      },
      {
        filename: "invoice.pdf",
        content_type: "application/pdf",
        content_id: "",
        disposition: "attachment",
        data: "BBBB",
      },
    ]);
    const { headers, body } = buildEnvelope(SECRET, payload);
    const event = await new WebhookVerifier(SECRET).parse(headers, body);

    if (!isKnownWebhookEvent(event) || event.type !== "message.routing") {
      throw new Error("expected a routing event");
    }
    const attachments = event.data.attachments ?? [];

    const embedded = new Map(
      attachments.filter((attachment) => attachment.content_id).map((a) => [a.content_id, a]),
    );
    const files = attachments.filter(
      (attachment) =>
        !(attachment.content_id && event.data.html_body.includes(`cid:${attachment.content_id}`)),
    );

    expect([...embedded.keys()]).toEqual(["logo-123"]);
    expect(files.map((file) => file.filename)).toEqual(["invoice.pdf"]);

    // The naive disposition-only split gets this wrong, which is why the
    // documentation steers away from it.
    expect(attachments.filter((attachment) => attachment.disposition === "inline")).toHaveLength(0);
  });

  it("accepts any disposition token the sending server wrote", async () => {
    // The divergence from the upstream spec is on the ENUM, not on presence.
    // `disposition` is parsed from an inbound message's Content-Disposition
    // header, and an application/octet-stream part carries any RFC 2183
    // extension token through verbatim, so constraining the value would let a
    // stranger's email return 400 and disable the route webhook after 100 of
    // them. Presence is a different question and is mirrored from the producer
    // — see the required-key coverage below.
    const attachment = {
      filename: "f.bin",
      content_type: "application/octet-stream",
      data: "AAAA",
    };
    for (const disposition of ["attachment", "inline", "", "form-data", "x-vendor-thing"]) {
      const payload = routeEventWithAttachments([{ ...attachment, content_id: "", disposition }]);
      const { headers, body } = buildEnvelope(SECRET, payload);
      expect(await new WebhookVerifier(SECRET).parse(headers, body), disposition).toEqual(payload);
    }

    // Still a string, though — a receiver that reads it must not get an object.
    const wrongType = routeEventWithAttachments([
      { ...attachment, content_id: "", disposition: "" },
    ]);
    (wrongType.data.attachments[0] as Record<string, unknown>)["disposition"] = 1;
    const bad = buildEnvelope(SECRET, wrongType);
    expect(await reasonFrom(() => new WebhookVerifier(SECRET).parse(bad.headers, bad.body))).toBe(
      "invalid_event",
    );
  });

  it("requires every key the route producer emits unconditionally", async () => {
    // `required` mirrors the producer's struct tags: in MessageData and
    // MessageAttachmentsPayload only `headers` carries `omitempty`, so every
    // other key is on the wire for every delivery.
    //
    // Without these assertions the only thing holding the required lists in
    // place is the artifact-vs-source regeneration check, which a spec resync
    // satisfies trivially — it compares the generated files to the YAML, not
    // the YAML to the producer. That is exactly the path by which upstream's
    // `disposition` enum could come back.
    const complete = routeEventWithAttachments([
      {
        filename: "logo.png",
        content_type: "image/png",
        content_id: "logo-123",
        disposition: "",
        data: "AAAA",
      },
    ]);
    expect(validateKnownWebhookEvent(complete)).toBe(true);

    const dataKeys = [
      "id",
      "from",
      "reply_to",
      "to",
      "subject",
      "message_id",
      "size",
      "spam_score",
      "bounce",
      "cc",
      "date",
      "in_reply_to",
      "references",
      "auto_submitted",
      "html_body",
      "plain_body",
      "reply_from_plain_body",
      "attachments",
    ] as const;
    for (const key of dataKeys) {
      const missing = structuredClone(complete);
      Reflect.deleteProperty(missing.data, key);
      expect(validateKnownWebhookEvent(missing), `data.${key}`).toBe(false);
    }

    for (const key of ["filename", "content_type", "content_id", "disposition", "data"] as const) {
      const missing = structuredClone(complete);
      Reflect.deleteProperty(missing.data.attachments[0]!, key);
      expect(validateKnownWebhookEvent(missing), `attachment.${key}`).toBe(false);
    }

    // `headers` is the one field the producer marks omitempty, and `complete`
    // already omits it — so the passing assertion above is also the proof that
    // it stayed optional.
    expect(Object.hasOwn(complete.data, "headers")).toBe(false);
  });

  it("keeps enforcing structural formats that discriminate the envelope", async () => {
    // Relaxing address formats must not relax uuid or date-time, which
    // identify the account and order the event stream.
    const badAccountId = buildEnvelope(SECRET, {
      ...validDelivery,
      data: { ...validDelivery.data, account_id: "not-a-uuid" },
    });
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).parse(badAccountId.headers, badAccountId.body),
      ),
    ).toBe("invalid_event");

    const badTimestamp = buildEnvelope(SECRET, { ...validDelivery, timestamp: "last Tuesday" });
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).parse(badTimestamp.headers, badTimestamp.body),
      ),
    ).toBe("invalid_event");
  });

  it("accepts is_bot as a boolean or absent, matching the wire contract", async () => {
    // Optional here covers both producers. The open event declares
    // `IsBot *bool` with omitempty, so the wire carries `true`, `false`, or
    // nothing; the click event declares a bare `bool` and always sends it. A
    // contract rule (scripts/generate-contracts.mjs) forbids ever requiring
    // this field, because a campaign producer has shipped a `string` zero
    // value here and failing closed on it costs the whole webhook. Pinned so a
    // producer regression to a non-boolean is caught here rather than by a
    // disabled webhook.
    const opened = {
      ...validDelivery,
      type: "message.opened" as const,
      data: {
        ...validDelivery.data,
        event: "on_opened" as const,
        user_agent: "Mozilla/5.0",
        ip: "192.0.2.1",
      },
    };

    for (const isBot of [true, false]) {
      const payload = { ...opened, data: { ...opened.data, is_bot: isBot } };
      const { headers, body } = buildEnvelope(SECRET, payload);
      expect(await new WebhookVerifier(SECRET).parse(headers, body), String(isBot)).toEqual(
        payload,
      );
    }

    const absent = buildEnvelope(SECRET, opened);
    expect(await new WebhookVerifier(SECRET).parse(absent.headers, absent.body)).toEqual(opened);

    const stringified = buildEnvelope(SECRET, {
      ...opened,
      data: { ...opened.data, is_bot: "" },
    });
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).parse(stringified.headers, stringified.body),
      ),
    ).toBe("invalid_event");
  });

  it("reports malformed JSON separately from invalid envelopes", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const id = "msg-json";
    const malformed = "{";
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": sign(SECRET, id, timestamp, malformed),
    };
    expect(await reasonFrom(() => new WebhookVerifier(SECRET).parse(headers, malformed))).toBe(
      "invalid_json",
    );

    for (const body of ["null", "[]", '{"type":1,"data":{}}']) {
      headers["webhook-signature"] = sign(SECRET, id, timestamp, body);
      expect(await reasonFrom(() => new WebhookVerifier(SECRET).parse(headers, body))).toBe(
        "invalid_payload",
      );
    }
  });

  it("looks up plain header records case-insensitively without changing signed values", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const id = "Case-Sensitive-Value";
    const body = JSON.stringify(validDelivery);
    const signature = sign(SECRET, id, timestamp, body);
    const headers = {
      "WebHook-ID": [id],
      "WEBHOOK-TIMESTAMP": timestamp,
      "Webhook-Signature": signature,
    };

    await expect(new WebhookVerifier(SECRET).verify(headers, body)).resolves.toBeUndefined();
    await expect(
      new WebhookVerifier(SECRET).verify({ ...headers, "WebHook-ID": [id.toLowerCase()] }, body),
    ).rejects.toThrow(/signature_mismatch/);
  });

  it("signs the exact body bytes and rejects JSON reserialization", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const id = "msg-raw-body";
    const body = '{"type":"future.event", "timestamp":"2026-07-22T12:00:00Z","data":{}}';
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": sign(SECRET, id, timestamp, Buffer.from(body, "utf-8")),
    };

    await expect(
      new WebhookVerifier(SECRET).verify(headers, Buffer.from(body)),
    ).resolves.toBeUndefined();
    expect(
      await reasonFrom(() =>
        new WebhookVerifier(SECRET).verify(headers, JSON.stringify(JSON.parse(body))),
      ),
    ).toBe("signature_mismatch");
  });

  it("preserves the exact timestamp header string when calculating the HMAC", async () => {
    const timestamp = "01784041401";
    const id = "msg-exact-timestamp";
    const body = "{}";
    const verifier = createWebhookVerifierWithClock(SECRET, () => Number(timestamp) * 1000);
    const headers = {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": sign(SECRET, id, timestamp, body),
    };

    await expect(verifier.verify(headers, body)).resolves.toBeUndefined();
    expect(headers["webhook-signature"]).not.toBe(
      sign(SECRET, id, String(Number(timestamp)), body),
    );
  });

  it("accepts the tolerance boundary and rejects ancient and future timestamps", async () => {
    const nowSeconds = 1_800_000_000;
    const verifier = createWebhookVerifierWithClock(SECRET, () => nowSeconds * 1000, {
      toleranceSeconds: 300,
    });
    const body = "{}";
    for (const timestamp of [nowSeconds - 300, nowSeconds + 300]) {
      const value = String(timestamp);
      await expect(
        verifier.verify(
          {
            "webhook-id": "msg-boundary",
            "webhook-timestamp": value,
            "webhook-signature": sign(SECRET, "msg-boundary", value, body),
          },
          body,
        ),
      ).resolves.toBeUndefined();
    }
    for (const timestamp of [nowSeconds - 301, nowSeconds + 301]) {
      const value = String(timestamp);
      expect(
        await reasonFrom(() =>
          verifier.verify(
            {
              "webhook-id": "msg-outside",
              "webhook-timestamp": value,
              "webhook-signature": sign(SECRET, "msg-outside", value, body),
            },
            body,
          ),
        ),
      ).toBe("timestamp_outside_tolerance");
    }
  });

  it("rejects non-integer, nonfinite, negative, and unsafe timestamp values", async () => {
    const verifier = new WebhookVerifier(SECRET);
    for (const timestamp of ["NaN", "Infinity", "1.5", "-1", String(Number.MAX_SAFE_INTEGER + 1)]) {
      expect(
        await reasonFrom(() =>
          verifier.verify(
            {
              "webhook-id": "msg-invalid-time",
              "webhook-timestamp": timestamp,
              "webhook-signature": "v1,invalid",
            },
            "{}",
          ),
        ),
        timestamp,
      ).toBe("invalid_timestamp");
    }
  });

  it("accepts safe-integer timestamp endpoints before applying the time window", async () => {
    const verifier = createWebhookVerifierWithClock(SECRET, () => 0, {
      toleranceSeconds: Number.MAX_SAFE_INTEGER,
    });
    const body = "{}";
    for (const timestamp of ["0", String(Number.MAX_SAFE_INTEGER)]) {
      await expect(
        verifier.verify(
          {
            "webhook-id": "msg-safe-endpoint",
            "webhook-timestamp": timestamp,
            "webhook-signature": sign(SECRET, "msg-safe-endpoint", timestamp, body),
          },
          body,
        ),
      ).resolves.toBeUndefined();
    }
  });

  it("requires a finite positive safe-integer tolerance and a valid clock", async () => {
    for (const toleranceSeconds of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(
        () => new WebhookVerifier(SECRET, { toleranceSeconds }),
        String(toleranceSeconds),
      ).toThrow(AhaSendConfigurationError);
    }
    expect(
      () => new WebhookVerifier(SECRET, { toleranceSeconds: Number.MAX_SAFE_INTEGER }),
    ).not.toThrow();

    const envelope = buildEnvelope(SECRET, validDelivery);
    for (const nowMs of [Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
      await expect(
        createWebhookVerifierWithClock(SECRET, () => nowMs).verify(envelope.headers, envelope.body),
      ).rejects.toBeInstanceOf(AhaSendConfigurationError);
    }
  });

  it("returns the closed missing-header reasons", async () => {
    const verifier = new WebhookVerifier(SECRET);
    expect(await reasonFrom(() => verifier.verify({}, "{}"))).toBe("missing_webhook_id");
    expect(await reasonFrom(() => verifier.verify({ "webhook-id": "msg" }, "{}"))).toBe(
      "missing_webhook_timestamp",
    );
    expect(
      await reasonFrom(() =>
        verifier.verify({ "webhook-id": "msg", "webhook-timestamp": "1" }, "{}"),
      ),
    ).toBe("missing_webhook_signature");
  });

  it("encodes a string body once across parsing and verification", async () => {
    const envelope = buildEnvelope(SECRET, validDelivery);
    const encode = vi.spyOn(TextEncoder.prototype, "encode");

    await expect(
      new WebhookVerifier(SECRET).parse(envelope.headers, envelope.body),
    ).resolves.toEqual(validDelivery);

    expect(encode.mock.calls.filter(([value]) => value === envelope.body)).toHaveLength(1);
  });

  it("accepts the 30 MB boundary and bounds bodies by their actual byte length", async () => {
    const verifier = new WebhookVerifier(SECRET, { toleranceSeconds: Number.MAX_SAFE_INTEGER });
    const timestamp = "1";
    const id = "msg-body-limit";
    const atLimit = Buffer.alloc(MAX_WEBHOOK_BODY_BYTES, 0x61);
    await expect(
      verifier.verify(
        {
          "webhook-id": id,
          "webhook-timestamp": timestamp,
          "webhook-signature": sign(SECRET, id, timestamp, atLimit),
        },
        atLimit,
      ),
    ).resolves.toBeUndefined();

    expect(
      await reasonFrom(() => verifier.verify({}, Buffer.alloc(MAX_WEBHOOK_BODY_BYTES + 1))),
    ).toBe("body_too_large");
    expect(
      await reasonFrom(() => verifier.verify({}, "é".repeat(MAX_WEBHOOK_BODY_BYTES / 2 + 1))),
    ).toBe("body_too_large");
  });

  it("rejects an oversized body before importing an HMAC key", async () => {
    const verifier = new WebhookVerifier(SECRET);
    const importKey = vi.spyOn(globalThis.crypto.subtle, "importKey");
    const encode = vi.spyOn(TextEncoder.prototype, "encode");
    try {
      expect(
        await reasonFrom(() => verifier.verify({}, new Uint8Array(MAX_WEBHOOK_BODY_BYTES + 1))),
      ).toBe("body_too_large");
      const oversizedAscii = "a".repeat(MAX_WEBHOOK_BODY_BYTES + 1);
      expect(await reasonFrom(() => verifier.verify({}, oversizedAscii))).toBe("body_too_large");
      expect(encode.mock.calls.filter(([value]) => value === oversizedAscii)).toHaveLength(0);

      const oversizedUnicode = "é".repeat(MAX_WEBHOOK_BODY_BYTES / 2 + 1);
      expect(await reasonFrom(() => verifier.verify({}, oversizedUnicode))).toBe("body_too_large");
      expect(importKey).not.toHaveBeenCalled();
      expect(encode.mock.calls.filter(([value]) => value === oversizedUnicode)).toHaveLength(1);
    } finally {
      importKey.mockRestore();
      encode.mockRestore();
    }
  });

  it("keeps secret, tolerance, and clock state out of reflection", async () => {
    const verifier = createWebhookVerifierWithClock(SECRET, () => 0, {
      toleranceSeconds: 1,
    });
    expect(Object.keys(verifier)).toEqual([]);
    expect(Reflect.ownKeys(verifier)).toEqual([]);
    expect(verifier).not.toHaveProperty("key");
    expect(verifier).not.toHaveProperty("toleranceSeconds");
    expect(verifier).not.toHaveProperty("nowMs");
    expect(verifier).not.toHaveProperty("sign");
  });
});
