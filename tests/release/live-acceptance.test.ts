import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import Ajv from "ajv";
import { afterAll, describe, expect, expectTypeOf, it, vi } from "vitest";
import { canonicalizeJson, digestJsonArtifact, sha256Hex } from "../../scripts/digest-artifact.mjs";
import type { AhaSendClient } from "../../src/client.js";
import { AhaSendIdempotencyConflictError } from "../../src/errors.js";
import { RESOURCE_AUTHORIZATION } from "../../src/generated/operations.js";
import {
  createAccountScenarioRegistry,
  createAPIKeyScenarioRegistry,
  createAutomationScenarioRegistry,
  createCampaignScenarioRegistry,
  createCleanupRegistry,
  createContactFieldScenarioRegistry,
  createFormScenarioRegistry,
  createContactScenarioRegistry,
  createDomainScenarioRegistry,
  createEventScenarioRegistry,
  createListScenarioRegistry,
  createLiveReport,
  createMessageScenarioRegistry,
  createRouteScenarioRegistry,
  createScenarioRegistry,
  createSegmentScenarioRegistry,
  createSMTPCredentialScenarioRegistry,
  createStatisticsScenarioRegistry,
  createSubAccountAPIKeyScenarioRegistry,
  createSubAccountScenarioRegistry,
  createSuppressionScenarioRegistry,
  createTemplateScenarioRegistry,
  createWebhookScenarioRegistry,
  inspectLiveCandidate,
  installLiveCandidate,
  loadLiveCandidate,
  runAccountLiveScenarios,
  runAutomationLiveScenarios,
  runContactFieldLiveScenarios,
  runFormLiveScenarios,
  runContactLiveScenarios,
  runDomainLiveScenarios,
  runEventLiveScenarios,
  runAPIKeyLiveScenarios,
  runCampaignLiveScenarios,
  runListLiveScenarios,
  runMessageLiveScenarios,
  runRouteLiveScenarios,
  runSegmentLiveScenarios,
  runSMTPCredentialLiveScenarios,
  runStatisticsLiveScenarios,
  runSubAccountAndAPIKeyLiveScenarios,
  runSubAccountAPIKeyLiveScenarios,
  runSubAccountLiveScenarios,
  runSuppressionLiveScenarios,
  runTemplateLiveScenarios,
  runWebhookLiveScenarios,
  runWithCleanup,
  validateLiveReportArtifacts,
  validatePackagedLiveProfile,
  writeLiveReport,
  type APIKeyLiveClient,
  type AccountLiveClient,
  type AutomationLiveClient,
  type CampaignLiveClient,
  type ContactFieldLiveClient,
  type ContactLiveClient,
  type DomainLiveClient,
  type EventLiveClient,
  type FormLiveClient,
  type LiveCandidate,
  type LiveCandidateManifest,
  type ListLiveClient,
  type LiveProfile,
  type MessageLiveClient,
  type RouteLiveClient,
  type SegmentLiveClient,
  type SMTPCredentialLiveClient,
  type StatisticsLiveClient,
  type SubAccountAPIKeyLiveClient,
  type SubAccountLiveClient,
  type SuppressionLiveClient,
  type TemplateLiveClient,
  type WebhookLiveClient,
} from "../../scripts/live-acceptance.mjs";
import {
  parseLiveConfig,
  persistLiveAcceptanceEvidence,
} from "../../scripts/run-live-acceptance.mjs";
import liveReportSchema from "../../scripts/live-report.schema.json";

interface OperationProfileSource {
  version: number;
  operations: Array<{ operationId: string; facade: string; method: string }>;
  iterators: Array<{ operationId: string; facade: string; method: string }>;
}

type IsAssignable<Source, Target> = Source extends Target ? true : false;

const repositoryRoot = process.cwd();
const profileFixture = JSON.parse(
  readFileSync(resolve(repositoryRoot, "src/generated/operation-profile.json"), "utf8"),
) as OperationProfileSource;
const temporaryDirectories: string[] = [];
const zeroHash = "0".repeat(64);

function profileArtifacts(profile: OperationProfileSource = profileFixture) {
  const source = Buffer.from(`${JSON.stringify(profile, null, 2)}\n`, "utf8");
  const digest = digestJsonArtifact(profile);
  return { source, digest, sidecar: Buffer.from(`${digest}\n`, "utf8") };
}

function manifestFor(tarball: Buffer, profileSha256: string): LiveCandidateManifest {
  return {
    version: 1,
    commit: "1".repeat(40),
    sourceReportSha256: "2".repeat(64),
    contractSha256: {
      "contracts.lock.json": "3".repeat(64),
      "openapi.yaml": "4".repeat(64),
      "webhooks.yaml": "5".repeat(64),
    },
    captureSha256: "6".repeat(64),
    keysSha256: {
      "contracts/webhooks/captured/keys/configured-webhook.key": "7".repeat(64),
      "contracts/webhooks/captured/keys/route.key": "8".repeat(64),
    },
    profileSha256,
    tarballSha256: sha256Hex(tarball),
  };
}

function candidateArtifacts() {
  const tarball = Buffer.from("verified candidate tarball fixture", "utf8");
  const profile = profileArtifacts();
  const manifest = manifestFor(tarball, profile.digest);
  const manifestSource = canonicalizeJson(manifest);
  const manifestSidecar = Buffer.from(`${sha256Hex(manifestSource)}\n`, "utf8");
  const packageManifestSource = canonicalizeJson({
    name: "@ahasend/sdk",
    version: "0.1.0-live-test",
  });
  return {
    tarball,
    profile,
    manifest,
    manifestSource,
    manifestSidecar,
    packageManifestSource,
  };
}

function inspectFixture(): LiveCandidate {
  const fixture = candidateArtifacts();
  return inspectLiveCandidate({
    manifestSource: fixture.manifestSource,
    manifestSidecar: fixture.manifestSidecar,
    tarballSource: fixture.tarball,
    profileSource: fixture.profile.source,
    profileSidecar: fixture.profile.sidecar,
    packageManifestSource: fixture.packageManifestSource,
  });
}

function completeLiveResults(candidate: LiveCandidate) {
  const operations = candidate.profile.operations.map(({ operationId }) => ({
    operationId,
    status: "passed" as const,
    evidence: {} as Record<string, unknown>,
  }));
  const byId = new Map(operations.map((result) => [result.operationId, result]));
  for (const { operationId } of candidate.profile.iterators) {
    byId.get(operationId)!.evidence = {
      direction: "forward",
      limit: 1,
      pageItems: 0,
    };
  }
  byId.get("createMessage")!.evidence = {
    senderAuthorization: { source: "body.from.email" },
    sandbox: {
      verified: { accepted: true, results: 1 },
      neverRegistered: {
        reason: "domain_not_registered",
        rejected: true,
        status: 400,
      },
      dnsless: { reason: "dns_not_verified", rejected: true, status: 400 },
    },
  };
  byId.get("createConversationMessage")!.evidence = {
    senderAuthorization: { source: "body.from.email" },
  };
  byId.get("batchUpsertContacts")!.evidence = {
    created: 1,
    updated: 1,
    failed: 0,
    fullSuccessObjects: 2,
  };
  byId.get("deleteContact")!.evidence = { cleanupVerified: true, deleted: true };
  byId.get("getDomains")!.evidence = {
    ...byId.get("getDomains")!.evidence,
    sendingTypeFilterVerified: true,
  };
  byId.get("listTemplates")!.evidence = {
    ...byId.get("listTemplates")!.evidence,
    templateFound: true,
  };
  byId.get("getTemplate")!.evidence = { matched: true };
  byId.get("createTemplateMessage")!.evidence = {
    templateSend: { accepted: true, requiredVariables: 1, results: 1 },
    templateSenderSend: { accepted: true, results: 1 },
  };
  byId.get("createTemplate")!.evidence = {
    cleanupRegistered: true,
    editor: "html",
    hasDraft: false,
  };
  byId.get("updateTemplate")!.evidence = { hasDraft: true };
  byId.get("getPublishedTemplate")!.evidence = { matched: true };
  byId.get("publishTemplate")!.evidence = { published: true };
  byId.get("listTemplateVersions")!.evidence = { publishedBy: "api_key", versions: 2 };
  byId.get("getTemplateVersion")!.evidence = { matched: true, version: 1 };
  byId.get("restoreTemplateVersion")!.evidence = { hasDraft: true };
  byId.get("discardTemplateDraft")!.evidence = { discarded: true };
  byId.get("deleteTemplate")!.evidence = { cleanupVerified: true, deleted: true };
  byId.get("createCampaignTemplate")!.evidence = { cleanupRegistered: true, editor: "html" };
  byId.get("listCampaignTemplates")!.evidence = {
    ...byId.get("listCampaignTemplates")!.evidence,
    templateFound: true,
  };
  byId.get("getCampaignTemplate")!.evidence = { matched: true };
  byId.get("updateCampaignTemplate")!.evidence = { contentKept: true, renamed: true };
  byId.get("createCampaign")!.evidence = {
    cleanupRegistered: true,
    fromTemplate: true,
    ready: true,
    status: "draft",
  };
  byId.get("listCampaigns")!.evidence = {
    ...byId.get("listCampaigns")!.evidence,
    campaignFound: true,
    statusFilterVerified: true,
  };
  byId.get("getCampaign")!.evidence = { matched: true, ready: true };
  byId.get("updateCampaign")!.evidence = { ready: true, updated: true };
  byId.get("testCampaign")!.evidence = {
    issues: [
      "sender_missing",
      "lists_missing",
      "subject_missing",
      "preheader_missing",
      "design_missing",
    ],
    refused: true,
    status: 400,
    statusAfter: "draft",
  };
  byId.get("duplicateCampaign")!.evidence = {
    copiedDesign: true,
    copiedLists: true,
    status: "draft",
  };
  byId.get("sendCampaign")!.evidence = {
    issues: [
      "sender_missing",
      "lists_missing",
      "subject_missing",
      "preheader_missing",
      "design_missing",
    ],
    refused: true,
    status: 400,
    statusAfter: "draft",
  };
  byId.get("unscheduleCampaign")!.evidence = { refused: true, status: 409, statusAfter: "draft" };
  byId.get("getCampaignStats")!.evidence = { delivered: 0, matched: true, recipients: 0 };
  byId.get("listCampaignRecipients")!.evidence = {
    ...byId.get("listCampaignRecipients")!.evidence,
    empty: true,
  };
  byId.get("deleteCampaign")!.evidence = { cleanupVerified: true, deleted: true };
  byId.get("deleteCampaignTemplate")!.evidence = { cleanupVerified: true, deleted: true };
  byId.get("createDomain")!.evidence = {
    created: true,
    paused: false,
    sendingType: "transactional",
  };
  byId.get("updateDomain")!.evidence = { matched: true, sendingType: "marketing" };
  byId.get("unpauseSubAccountDomain")!.evidence = { absentDomainNotFound: true, status: 404 };
  for (const operationId of ["getLists", "getListContacts", "getContactLists"]) {
    byId.get(operationId)!.evidence = {
      ...byId.get(operationId)!.evidence,
      iteratorCrossedPage: true,
    };
  }
  byId.get("upsertListContact")!.evidence = {
    createdStatus: "confirmed",
    updatedStatus: "unsubscribed",
  };
  byId.get("batchAddListContacts")!.evidence = {
    added: 1,
    skipped: 1,
    failed: 1,
    outcomes: ["already_member", "added", "not_found"],
    unsubscribePreserved: true,
  };
  byId.get("deleteListContact")!.evidence = { removed: true, repeatNotFound: true };
  byId.get("deleteList")!.evidence = { cleanupVerified: true, deleted: true };
  for (const operationId of [
    "getDeliverabilityStatistics",
    "getBounceStatistics",
    "getDeliveryTimeStatistics",
    "getEmailStatistics",
  ]) {
    byId.get(operationId)!.evidence = {
      ...byId.get(operationId)!.evidence,
      senderAuthorization: {
        source: "query.sender_domain",
        quantifier: "every",
        singleDomain: { authorized: true, domainCount: 1, resultBuckets: 0 },
        unauthorizedDomain: { authorized: false, domainCount: 1, status: 400 },
        multiDomain: { authorized: false, domainCount: 2, status: 400 },
      },
    };
  }
  byId.get("getRoutes")!.evidence = {
    ...byId.get("getRoutes")!.evidence,
    scopedAuthorization: { domainFilterSupplied: true, source: "query.domain" },
  };
  byId.get("createRoute")!.evidence = {
    recipientAuthorization: {
      controlled: true,
      quantifier: "one",
      source: "body.recipient",
    },
  };
  byId.get("updateRoute")!.evidence = {
    recipientAuthorization: {
      existingControlled: true,
      quantifier: "every",
      replacementControlled: true,
      sources: ["existing.recipient", "body.recipient"],
    },
  };
  byId.get("createWebhook")!.evidence = {
    scopedAuthorization: {
      controlled: true,
      domainsVerified: 1,
      quantifier: "every",
      source: "body.domains",
    },
  };
  byId.get("updateWebhook")!.evidence = {
    domainAuthorization: {
      existingAssociationsVerified: 1,
      existingSource: "existing.domains",
      globalRoleRequired: true,
      newDomainsVerified: 1,
      newSource: "body.domains",
      quantifier: "every",
      scopeSource: "body.scope",
    },
    globalTransitionVerified: true,
    scopedClearingVerified: true,
  };
  byId.get("createSMTPCredential")!.evidence = {
    globalAuthorization: {
      domainsSupplied: 1,
      globalRoleRequired: true,
      scopeSource: "body.scope",
      suppliedDomainsIgnored: true,
    },
    scopedAuthorization: {
      controlled: true,
      domainsVerified: 1,
      quantifier: "every",
      source: "body.domains",
    },
  };
  const iterators = candidate.profile.iterators.map(({ operationId }) => ({
    operationId,
    status: "passed" as const,
    evidence: { direction: "forward", items: 0, limit: 1 },
  }));
  return { operations, iterators };
}

function domainClientFixture(
  options: {
    cleanupFailure?: unknown;
    failGet?: boolean;
    getFailure?: unknown;
    oldShape?: boolean;
  } = {},
) {
  const calls: string[] = [];
  let exists = false;
  let sendingType = "transactional";
  const domain = "live-domain.example";
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const result = () =>
    options.oldShape === true
      ? { domain }
      : { domain, sending_type: sendingType, paused: false, paused_at: null, pause_reason: null };
  const client: DomainLiveClient = {
    domains: {
      list: vi.fn(async (params) => {
        calls.push(`list:${JSON.stringify(params)}`);
        return {
          object: "list",
          data: exists ? [result()] : [],
          pagination: { has_more: false },
        };
      }),
      iterate: vi.fn(async function* (params) {
        calls.push(`iterate:${JSON.stringify(params)}`);
        if (exists) yield { domain };
      }),
      create: vi.fn(async (request?: { sending_type?: string }) => {
        calls.push("create");
        exists = true;
        sendingType = request?.sending_type ?? "transactional";
        return result();
      }),
      get: vi.fn(async () => {
        calls.push("get");
        if (!exists) {
          if (Object.hasOwn(options, "cleanupFailure")) throw options.cleanupFailure;
          throw notFound();
        }
        if (Object.hasOwn(options, "getFailure")) throw options.getFailure;
        if (options.failGet === true) {
          throw Object.assign(new Error("later scenario failed"), { status: 500 });
        }
        return result();
      }),
      update: vi.fn(async (_domain?: string, request?: { sending_type?: string }) => {
        calls.push("update");
        if (!exists) throw notFound();
        sendingType = request?.sending_type ?? sendingType;
        return result();
      }),
      delete: vi.fn(async () => {
        calls.push("delete");
        if (!exists) throw notFound();
        exists = false;
        return { message: "deleted" };
      }),
      checkDns: vi.fn(async () => {
        calls.push("checkDns");
        if (!exists) throw notFound();
        return result();
      }),
    },
  };
  return { calls, client, domain };
}

function templateClientFixture(
  options: {
    from?: { email: string; name?: string } | null;
    replyTo?: { email: string } | null;
    getTemplateId?: string;
    listed?: boolean;
    variables?: ReadonlyArray<{ name: string; required: boolean }>;
    loseCreateResponse?: "send" | "disposable";
    versionPublisher?: "user" | "api_key";
  } = {},
) {
  const sendTemplateId = "0a1b2c3d-0000-4000-8000-0000000000aa";
  const disposableId = "0a1b2c3d-0000-4000-8000-0000000000bb";
  const calls: string[] = [];
  const sends: Array<Record<string, unknown>> = [];
  const writes: Array<[string, ...unknown[]]> = [];
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const template = (id: string) => ({
    object: "template" as const,
    id,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    name: `Template ${id}`,
    subject: "",
    preheader: "",
    variables: [{ name: "email", required: false }],
    from: null,
    reply_to: null,
    editor: "advanced" as const,
    has_draft: false,
  });
  const others = [
    "0a1b2c3d-0000-4000-8000-000000000001",
    "0a1b2c3d-0000-4000-8000-000000000002",
  ].map(template);
  const sendTemplateRequest = {
    name: "SDK live send template",
    subject: "SDK live send template",
    editor: "html" as const,
    content: { html: "<p>Hello {{ first_name }}</p>" },
    from: { email: "templates@verified.example" },
    reply_to: { email: "reply@verified.example" },
  };
  const createRequest = {
    name: "SDK live template",
    subject: "SDK live template",
    content: { html: "<p>SDK live template</p>" },
  };
  const updateRequest = { subject: "SDK live template v2" };
  const content = {
    html: "<p>SDK live template</p>",
    text: "SDK live template",
    text_is_custom: false,
  };

  // The template the read and send scenarios create.
  const sendTemplate = { exists: false };
  const sendTemplateView = () => ({
    ...template(sendTemplateId),
    name: sendTemplateRequest.name,
    subject: sendTemplateRequest.subject,
    variables: options.variables ?? [
      { name: "email", required: false },
      { name: "first_name", required: true },
    ],
    from: options.from === undefined ? sendTemplateRequest.from : options.from,
    reply_to: options.replyTo === undefined ? sendTemplateRequest.reply_to : options.replyTo,
    editor: "html" as const,
    content: { ...content, html: sendTemplateRequest.content.html },
  });

  // The disposable template the write scenarios create: its published subject,
  // its draft subject, and its versions, newest first.
  const disposable = {
    exists: false,
    name: "",
    published: "",
    draft: null as string | null,
    versions: [] as Array<{ id: string; version: number; subject: string }>,
  };
  // The published copy, which getPublished() answers.
  const disposableView = () => ({
    ...template(disposableId),
    name: disposable.name,
    subject: disposable.published,
    editor: "html" as const,
    has_draft: disposable.draft !== null,
    content,
  });
  // The working copy, the draft while one exists, which get() and the writes answer.
  const workingView = () => ({
    ...disposableView(),
    subject: disposable.draft ?? disposable.published,
  });
  const requireSendTemplate = (id: string) => {
    if (id !== sendTemplateId || !sendTemplate.exists) throw notFound();
  };
  const requireDisposable = (id: string) => {
    if (id !== disposableId || !disposable.exists) throw notFound();
  };
  const publishVersion = (subject: string) => {
    const version = disposable.versions.length + 1;
    disposable.versions.unshift({
      id: `0a1b2c3d-0000-4000-8000-00000000010${version}`,
      version,
      subject,
    });
    disposable.published = subject;
    disposable.draft = null;
  };
  const versionView = (entry: { id: string; version: number }) => ({
    object: "template_version" as const,
    id: entry.id,
    version: entry.version,
    published_at: "2026-10-01T00:00:00Z",
    published_by: {
      type: options.versionPublisher ?? "api_key",
      id: "0a1b2c3d-0000-4000-8000-0000000000cc",
    },
  });
  // Newest first, as the API lists them.
  const listed = () => [
    ...(disposable.exists ? [disposableView()] : []),
    ...(sendTemplate.exists && options.listed !== false ? [sendTemplateView()] : []),
    ...others,
  ];

  const client: TemplateLiveClient = {
    templates: {
      list: vi.fn(async (params: { limit: number }) => {
        calls.push(`list:${JSON.stringify(params)}`);
        const all = listed();
        return {
          object: "list",
          data: all.slice(0, params.limit),
          pagination: { has_more: all.length > params.limit },
        };
      }),
      iterate: vi.fn(async function* (params: { limit: number }) {
        calls.push(`iterate:${JSON.stringify(params)}`);
        for (const entry of listed()) yield entry;
      }),
      get: vi.fn(async (id: string) => {
        calls.push(`get:${id}`);
        if (id === disposableId) {
          requireDisposable(id);
          return workingView();
        }
        requireSendTemplate(id);
        return { ...sendTemplateView(), id: options.getTemplateId ?? id };
      }),
      create: vi.fn(async (body: { name: string; subject: string }) => {
        writes.push(["create", body]);
        if (body.name === sendTemplateRequest.name) {
          sendTemplate.exists = true;
          if (options.loseCreateResponse === "send") throw new Error("connection reset");
          return sendTemplateView();
        }
        disposable.exists = true;
        disposable.name = body.name;
        publishVersion(body.subject);
        if (options.loseCreateResponse === "disposable") throw new Error("connection reset");
        return workingView();
      }),
      update: vi.fn(async (id: string, body: { subject: string }) => {
        writes.push(["update", id, body]);
        requireDisposable(id);
        disposable.draft = body.subject;
        return workingView();
      }),
      delete: vi.fn(async (id: string) => {
        writes.push(["delete", id]);
        if (id === sendTemplateId) {
          requireSendTemplate(id);
          sendTemplate.exists = false;
        } else {
          requireDisposable(id);
          disposable.exists = false;
        }
        return { message: "template deleted" };
      }),
      getPublished: vi.fn(async (id: string) => {
        requireDisposable(id);
        return disposableView();
      }),
      discardDraft: vi.fn(async (id: string) => {
        writes.push(["discardDraft", id]);
        requireDisposable(id);
        disposable.draft = null;
        return workingView();
      }),
      publish: vi.fn(async (id: string) => {
        writes.push(["publish", id]);
        requireDisposable(id);
        if (disposable.draft !== null) publishVersion(disposable.draft);
        return workingView();
      }),
      listVersions: vi.fn(async (id: string) => {
        requireDisposable(id);
        return { object: "list", data: disposable.versions.map(versionView) };
      }),
      getVersion: vi.fn(async (id: string, versionId: string) => {
        requireDisposable(id);
        const entry = disposable.versions.find((version) => version.id === versionId);
        if (entry === undefined) throw notFound();
        return {
          ...versionView(entry),
          subject: entry.subject,
          preheader: "",
          variables: [],
          from: null,
          reply_to: null,
          content,
        };
      }),
      restoreVersion: vi.fn(async (id: string, versionId: string) => {
        writes.push(["restoreVersion", id, versionId]);
        requireDisposable(id);
        const entry = disposable.versions.find((version) => version.id === versionId);
        if (entry === undefined) throw notFound();
        disposable.draft = entry.subject === disposable.published ? null : entry.subject;
        return workingView();
      }),
    },
    messages: {
      sendTemplate: vi.fn(async (request: Record<string, unknown>) => {
        calls.push("sendTemplate");
        sends.push(request);
        return { object: "list", data: [{ object: "message", id: "msg-1", status: "queued" }] };
      }),
    },
  };
  const sendRequest = {
    from: { email: "sender@verified.example" },
    recipients: [{ email: "live@example.test" }],
    sandbox: true as const,
  };
  return {
    calls,
    client,
    createRequest,
    disposable,
    disposableId,
    sendRequest,
    sendTemplate,
    sendTemplateId,
    sendTemplateRequest,
    sends,
    updateRequest,
    writes,
  };
}

function templateRegistry(
  fixture: ReturnType<typeof templateClientFixture>,
  overrides: Partial<Parameters<typeof createTemplateScenarioRegistry>[0]> = {},
) {
  return createTemplateScenarioRegistry({
    profile: inspectFixture().profile,
    client: fixture.client,
    sendTemplateRequest: fixture.sendTemplateRequest,
    sendRequest: fixture.sendRequest,
    createRequest: fixture.createRequest,
    updateRequest: fixture.updateRequest,
    ...overrides,
  });
}

function campaignClientFixture(
  options: {
    loseTemplateCreate?: boolean;
    acceptSend?: boolean;
    acceptDraftUnschedule?: boolean;
    loseCampaignCreate?: boolean;
    loseDuplicateResponse?: boolean;
    holdForReview?: boolean;
    failCampaignSearch?: boolean;
    loseListCreate?: boolean;
    acceptTest?: boolean;
  } = {},
) {
  const templateId = "0a1b2c3d-0000-4000-8000-0000000000c1";
  const listId = "0a1b2c3d-0000-4000-8000-0000000000c2";
  const campaignIds = [
    "0a1b2c3d-0000-4000-8000-0000000000d1",
    "0a1b2c3d-0000-4000-8000-0000000000d2",
    "0a1b2c3d-0000-4000-8000-0000000000d3",
  ];
  const testRecipient = "live@example.test";
  const writes: Array<[string, ...unknown[]]> = [];
  const tests: Array<[string, unknown]> = [];
  const failure = (status: number, code: string, body: Record<string, unknown>) =>
    Object.assign(new Error(String(body["message"])), { status, code, body });
  const notFound = () => failure(404, "not_found_error", { message: "not found" });
  const content = {
    html: '<p>SDK live campaign</p><a href="{{ unsubscribe_url }}">Unsubscribe</a>',
    text: "SDK live campaign",
    text_is_custom: false,
  };
  const templateCreateRequest = {
    name: "SDK live campaign template",
    content: { html: content.html },
  };
  const templateUpdateRequest = { name: "SDK live campaign template v2" };
  const listCreateRequest = { name: "SDK live campaign list" };
  const createRequest = {
    name: "SDK live campaign",
    subject: "SDK live campaign",
    preheader: "SDK live preview",
    from: { email: "campaigns@verified.example", name: "SDK" },
  };
  const updateRequest = { subject: "SDK live campaign v2" };

  const templates = new Map<string, { name: string }>();
  const lists = new Map<string, string>();
  interface CampaignState {
    name: string;
    status: string;
    subject: string | null;
    preheader: string | null;
    from: { email: string; name: string } | null;
    list_ids: string[];
    designed: boolean;
    send_at: string | null;
  }
  const campaigns = new Map<string, CampaignState>();
  const otherTemplate = {
    object: "campaign_template" as const,
    id: "0a1b2c3d-0000-4000-8000-0000000000c9",
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    name: "Another campaign template",
    editor: "advanced" as const,
  };
  const templateView = (id: string) => ({
    object: "campaign_template" as const,
    id,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    name: templates.get(id)!.name,
    editor: "html" as const,
    content,
  });
  const listedTemplates = () => [
    ...[...templates.keys()].map((id) => {
      const { content: _content, ...item } = templateView(id);
      return item;
    }),
    otherTemplate,
  ];
  const issuesOf = (campaign: CampaignState) =>
    [
      campaign.from === null ? "sender_missing" : null,
      campaign.list_ids.length === 0 ? "lists_missing" : null,
      campaign.subject === null ? "subject_missing" : null,
      campaign.preheader === null ? "preheader_missing" : null,
      campaign.designed ? null : "design_missing",
    ]
      .filter((code): code is string => code !== null)
      .map((code) => ({ code, message: `Fix ${code}.` }));
  const listItemView = (id: string) => {
    const campaign = campaigns.get(id)!;
    return {
      object: "campaign" as const,
      id,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-10-01T00:00:00Z",
      name: campaign.name,
      subject: campaign.subject,
      preheader: campaign.preheader,
      from: campaign.from,
      reply_to: null,
      status: campaign.status,
      status_reason: null,
      send_at: campaign.send_at,
      send_resumes_at: null,
      finished_at: null,
    };
  };
  const campaignView = (id: string) => {
    const campaign = campaigns.get(id)!;
    const draft = campaign.status === "draft";
    const issues = issuesOf(campaign);
    return {
      ...listItemView(id),
      list_ids: [...campaign.list_ids],
      editor: campaign.designed ? ("html" as const) : null,
      content: campaign.designed ? content : null,
      ready: draft ? issues.length === 0 : null,
      issues: draft ? issues : null,
    };
  };
  const requireCampaign = (id: string) => {
    if (!campaigns.has(id)) throw notFound();
    return campaigns.get(id)!;
  };
  const addCampaign = (state: CampaignState) => {
    const id = campaignIds[campaigns.size]!;
    campaigns.set(id, state);
    return id;
  };
  const listedCampaigns = (status?: string) =>
    [...campaigns.keys()]
      .reverse()
      .filter((id) => status === undefined || campaigns.get(id)!.status === status)
      .map(listItemView);

  const client: CampaignLiveClient = {
    campaignTemplates: {
      list: vi.fn(async (params: { limit: number }) => {
        const all = listedTemplates();
        return {
          object: "list",
          data: all.slice(0, params.limit),
          pagination: { has_more: all.length > params.limit },
        };
      }),
      iterate: vi.fn(async function* () {
        for (const entry of listedTemplates()) yield entry;
      }),
      create: vi.fn(async (body: { name: string }) => {
        writes.push(["createTemplate", body]);
        templates.set(templateId, { name: body.name });
        if (options.loseTemplateCreate === true) throw new Error("connection reset");
        return templateView(templateId);
      }),
      get: vi.fn(async (id: string) => {
        if (!templates.has(id)) throw notFound();
        return templateView(id);
      }),
      update: vi.fn(async (id: string, body: { name: string }) => {
        writes.push(["updateTemplate", id, body]);
        if (!templates.has(id)) throw notFound();
        templates.set(id, { name: body.name });
        return templateView(id);
      }),
      delete: vi.fn(async (id: string) => {
        writes.push(["deleteTemplate", id]);
        if (!templates.delete(id)) throw notFound();
        return { message: "campaign template deleted" };
      }),
    },
    campaigns: {
      list: vi.fn(async (params: { limit: number; status?: string }) => {
        const all = listedCampaigns(params.status);
        return {
          object: "list",
          data: all.slice(0, params.limit),
          pagination: { has_more: all.length > params.limit },
        };
      }),
      iterate: vi.fn(async function* (params: { status?: string }) {
        // Only cleanup searches without a status filter.
        if (options.failCampaignSearch === true && params.status === undefined) {
          throw new Error("campaign search failed");
        }
        for (const entry of listedCampaigns(params.status)) yield entry;
      }),
      create: vi.fn(
        async (body: {
          name: string;
          subject?: string;
          preheader?: string;
          from?: { email: string; name?: string };
          list_ids?: string[];
          template_id?: string;
        }) => {
          writes.push(["create", body]);
          const id = addCampaign({
            name: body.name,
            status: "draft",
            subject: body.subject ?? null,
            preheader: body.preheader ?? null,
            from: body.from === undefined ? null : { name: "", ...body.from },
            list_ids: [...(body.list_ids ?? [])],
            designed: body.template_id !== undefined,
            send_at: null,
          });
          if (options.loseCampaignCreate === true && body.template_id !== undefined) {
            throw new Error("connection reset");
          }
          return campaignView(id);
        },
      ),
      get: vi.fn(async (id: string) => {
        requireCampaign(id);
        return campaignView(id);
      }),
      update: vi.fn(async (id: string, body: { subject: string }) => {
        writes.push(["update", id, body]);
        requireCampaign(id).subject = body.subject;
        return campaignView(id);
      }),
      delete: vi.fn(async (id: string) => {
        writes.push(["delete", id]);
        if (requireCampaign(id).status !== "draft") {
          throw failure(409, "conflict_error", { message: "campaign is not a draft" });
        }
        campaigns.delete(id);
        return { message: "campaign deleted" };
      }),
      duplicate: vi.fn(async (id: string, body: { name: string }) => {
        writes.push(["duplicate", id, body]);
        const copy = addCampaign({
          ...requireCampaign(id),
          name: body.name,
          status: "draft",
          send_at: null,
        });
        if (options.loseDuplicateResponse === true) throw new Error("connection reset");
        return campaignView(copy);
      }),
      send: vi.fn(async (id: string, body: { send_at: string }) => {
        writes.push(["send", id, body]);
        const campaign = requireCampaign(id);
        const issues = issuesOf(campaign);
        if (options.acceptSend !== true && issues.length > 0) {
          throw failure(400, "bad_request_error", {
            message: "campaign is not ready to send",
            issues,
          });
        }
        campaign.status = options.holdForReview === true ? "waiting_for_review" : "validating";
        campaign.send_at = body.send_at;
        return { ...campaignView(id), warnings: [] };
      }),
      unschedule: vi.fn(async (id: string) => {
        writes.push(["unschedule", id]);
        const campaign = requireCampaign(id);
        const allowed =
          ["validating", "scheduled"].includes(campaign.status) ||
          options.acceptDraftUnschedule === true;
        if (!allowed) {
          throw failure(409, "conflict_error", {
            message: `campaign cannot be unscheduled in status ${campaign.status}`,
          });
        }
        campaign.status = "draft";
        campaign.send_at = null;
        return campaignView(id);
      }),
      test: vi.fn(async (id: string, body: { to: string[] }) => {
        tests.push([id, body]);
        const issues = issuesOf(requireCampaign(id));
        if (options.acceptTest !== true && issues.length > 0) {
          throw failure(400, "bad_request_error", {
            message: "campaign is not ready to send",
            issues,
          });
        }
        return {
          object: "campaign_test",
          sent_to: [...body.to],
          failed: [],
          result_unknown: false,
        };
      }),
      getStats: vi.fn(async (id: string) => {
        requireCampaign(id);
        return {
          object: "campaign_stats",
          campaign_id: id,
          recipients: 0,
          delivered: 0,
          opens: 0,
          clicks: 0,
          unsubscribes: 0,
          complaints: 0,
          report: null,
          rates: { open_rate: null, click_rate: null, bounce_rate: null, deferral_rate: null },
          recount_failed: false,
        };
      }),
      recipients: {
        list: vi.fn(async (id: string) => {
          requireCampaign(id);
          return { object: "list", data: [], pagination: { has_more: false } };
        }),
        iterate: vi.fn(async function* (id: string) {
          requireCampaign(id);
        }),
      },
    },
    lists: {
      list: vi.fn(async (params: { name: string; limit: number }) => {
        const data = [...lists]
          .filter(([, name]) => name.includes(params.name))
          .map(([id, name]) => ({ object: "contact_list", id, name }));
        return { object: "list", data, pagination: { has_more: false } };
      }),
      create: vi.fn(async (body: { name: string }) => {
        writes.push(["createList", body]);
        lists.set(listId, body.name);
        if (options.loseListCreate === true) throw new Error("connection reset");
        return { object: "contact_list", id: listId, name: body.name };
      }),
      get: vi.fn(async (id: string) => {
        if (!lists.has(id)) throw notFound();
        return { object: "contact_list", id };
      }),
      delete: vi.fn(async (id: string) => {
        writes.push(["deleteList", id]);
        if (!lists.delete(id)) throw notFound();
        return { message: "list deleted" };
      }),
    },
  };
  return {
    campaignIds,
    campaigns,
    client,
    createRequest,
    listCreateRequest,
    listId,
    lists,
    templateCreateRequest,
    templateId,
    templates,
    templateUpdateRequest,
    testRecipient,
    tests,
    updateRequest,
    writes,
  };
}

function campaignRegistry(
  fixture: ReturnType<typeof campaignClientFixture>,
  overrides: Partial<Parameters<typeof createCampaignScenarioRegistry>[0]> = {},
) {
  return createCampaignScenarioRegistry({
    profile: inspectFixture().profile,
    client: fixture.client,
    templateCreateRequest: fixture.templateCreateRequest,
    templateUpdateRequest: fixture.templateUpdateRequest,
    listCreateRequest: fixture.listCreateRequest,
    createRequest: fixture.createRequest,
    updateRequest: fixture.updateRequest,
    testRecipient: fixture.testRecipient,
    ...overrides,
  });
}

function messageClientFixture(
  options: { absentDomainRegistered?: boolean; dnslessDnsValid?: boolean } = {},
) {
  const calls: string[] = [];
  const sendRequests: Array<{ from: { email: string }; [key: string]: unknown }> = [];
  const verifiedDomain = "verified.example";
  const neverRegisteredDomain = "absent.example";
  const dnslessDomain = "dnsless.example";
  const messageId = "<live-message-id@ahasend.test>";
  const registeredDomains = new Map<string, boolean>();
  if (options.absentDomainRegistered === true) {
    registeredDomains.set(neverRegisteredDomain, false);
  }
  const scheduledMessageIds = new Set<string>();
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const rejected = () => Object.assign(new Error("sandbox sender rejected"), { status: 400 });
  const success = (status: "queued" | "scheduled" = "queued") => ({
    object: "list",
    data: [{ id: messageId, status }],
  });
  const client: MessageLiveClient = {
    ping: vi.fn(async () => {
      calls.push("ping");
      return { message: "pong" };
    }),
    messages: {
      send: vi.fn(async (request: { from: { email: string }; [key: string]: unknown }) => {
        calls.push("send");
        sendRequests.push(request);
        const domain = request.from.email.split("@").at(-1);
        const dnsValid =
          domain === verifiedDomain
            ? true
            : domain === undefined
              ? undefined
              : registeredDomains.get(domain);
        if (dnsValid !== true) throw rejected();
        const firstAttempt = (request.schedule as { first_attempt?: unknown } | undefined)
          ?.first_attempt;
        if (typeof firstAttempt !== "string" || Date.parse(firstAttempt) <= Date.now()) {
          throw new Error("verified sandbox send must be scheduled in the future");
        }
        scheduledMessageIds.add(messageId);
        return success("scheduled");
      }),
      sendConversation: vi.fn(
        async (request: { from: { email: string }; [key: string]: unknown }) => {
          calls.push("sendConversation");
          sendRequests.push(request);
          return success();
        },
      ),
      list: vi.fn(async (params: unknown) => {
        calls.push(`list:${JSON.stringify(params)}`);
        return {
          object: "list",
          data: [{ id: messageId, template_id: null }],
          pagination: { has_more: false },
        };
      }),
      iterate: vi.fn(async function* (params: unknown) {
        calls.push(`iterate:${JSON.stringify(params)}`);
        yield { id: messageId, template_id: null };
      }),
      get: vi.fn(async (id: string) => {
        calls.push(`get:${id}`);
        return { id: messageId, template_id: null };
      }),
      cancel: vi.fn(async (id: string) => {
        calls.push(`cancel:${id}`);
        if (!scheduledMessageIds.delete(id)) {
          throw new Error("only scheduled messages can be cancelled");
        }
        return { message: "cancelled" };
      }),
    },
    domains: {
      create: vi.fn(async (request: { domain: string }) => {
        calls.push("createDomain");
        const dnsValid = options.dnslessDnsValid ?? false;
        registeredDomains.set(request.domain, dnsValid);
        return { domain: request.domain, dns_valid: dnsValid };
      }),
      get: vi.fn(async (domain: string) => {
        calls.push("getDomain");
        if (!registeredDomains.has(domain)) throw notFound();
        return { domain, dns_valid: registeredDomains.get(domain) };
      }),
      delete: vi.fn(async (domain: string) => {
        calls.push("deleteDomain");
        if (!registeredDomains.delete(domain)) throw notFound();
        return { message: "deleted" };
      }),
    },
  };
  const verifiedRequest = {
    from: { email: `sender@${verifiedDomain}` },
    recipients: [{ email: "recipient@example.net" }],
    subject: "live message subject",
    text_content: "live message content",
    sandbox: true as const,
    schedule: {
      first_attempt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    },
  };
  const conversationRequest = {
    from: { email: `sender@${verifiedDomain}` },
    to: [{ email: "recipient@example.net" }],
    subject: "live conversation subject",
    text_content: "live conversation content",
    sandbox: true as const,
  };
  return {
    calls,
    client,
    conversationRequest,
    dnslessDomain,
    messageId,
    neverRegisteredDomain,
    registeredDomains,
    sendRequests,
    verifiedDomain,
    verifiedRequest,
  };
}

interface EmailStatisticsFixtureParams {
  sender_domain?: string;
  breakdown?: string;
  limit?: number;
  after?: string | undefined;
}

function statisticsClientFixture(
  options: { checkEveryDomain?: boolean; flatEmailPages?: boolean } = {},
) {
  const firstDomain = "statistics-one.example";
  const secondDomain = "statistics-two.example";
  const authorizedDomains = new Set([firstDomain]);
  const breakdownDomains = [firstDomain, secondDomain];
  const zeroCounts = {
    reception_count: 0,
    delivered_count: 0,
    bounced_count: 0,
    suppressed_count: 0,
    complained_count: 0,
    unsubscribed_count: 0,
    deferred_count: 0,
    opened_count: 0,
    clicked_count: 0,
  };
  const emailStatisticsPage = (params: EmailStatisticsFixtureParams) => {
    // A breakdown of every domain, one domain per page: the cursor is the index of the next one.
    const index = params.after === undefined ? 0 : Number(params.after);
    const breakdown = options.flatEmailPages === true ? null : "domain";
    const hasMore = index + 1 < breakdownDomains.length;
    return {
      object: "email_statistics" as const,
      from_time: "2026-10-12T00:00:00Z",
      to_time: "2026-11-12T00:00:00Z",
      group_by: "day" as const,
      breakdown,
      totals: zeroCounts,
      data: [
        {
          from_timestamp: "2026-11-01T00:00:00Z",
          to_timestamp: "2026-11-02T00:00:00Z",
          sender_domain: breakdown === null ? null : breakdownDomains[index]!,
          ...zeroCounts,
        },
      ],
      pagination: hasMore
        ? { has_more: true, next_cursor: String(index + 1) }
        : { has_more: false },
    };
  };
  const emailStatistics = async (params: EmailStatisticsFixtureParams) => {
    if (params.breakdown === "domain" && params.sender_domain === undefined) {
      return emailStatisticsPage(params);
    }
    await request(params);
    return { ...emailStatisticsPage({}), breakdown: null, pagination: { has_more: false } };
  };
  const request = async (params: { sender_domain?: string }) => {
    const domains = (params.sender_domain ?? "")
      .split(",")
      .map((domain) => domain.trim().toLowerCase())
      .filter((domain) => domain !== "");
    const checkedDomains = options.checkEveryDomain === false ? domains.slice(0, 1) : domains;
    if (
      checkedDomains.length === 0 ||
      !checkedDomains.every((domain) => authorizedDomains.has(domain))
    ) {
      // Mirrors production seen through the broad release key: the per-domain
      // permission check passes for any domain, and one that is not on the
      // account fails the existence lookup as 400 invalid sender_domain.
      throw Object.assign(new Error("invalid sender_domain, provide a valid sender_domain value"), {
        status: 400,
        url: `https://api.example.test/statistics?sender_domain=${params.sender_domain}`,
      });
    }
    return { object: "list" as const, data: [{ bucket: "redacted fixture" }] };
  };
  const client: StatisticsLiveClient = {
    statistics: {
      deliverability: vi.fn(request),
      bounces: vi.fn(request),
      deliveryTimes: vi.fn(request),
      emails: vi.fn(emailStatistics),
      emailsPages: vi.fn(async function* (params: EmailStatisticsFixtureParams) {
        let page = await emailStatistics(params);
        yield page;
        while (page.pagination.has_more) {
          page = await emailStatistics({ ...params, after: page.pagination.next_cursor });
          yield page;
        }
      }),
    },
  };
  return {
    client,
    firstDomain,
    secondDomain,
    senderDomains: {
      authorized: firstDomain,
      unauthorized: secondDomain,
    },
  };
}

function listClientFixture(
  options: { loseCreateResponse?: boolean; overwriteUnsubscribe?: boolean } = {},
) {
  interface ListRecord {
    object: "contact_list";
    id: string;
    created_at: string;
    updated_at: string;
    name: string;
    description: string;
    tags: string[];
  }
  interface MembershipRecord {
    object: "list_contact";
    list_id: string;
    contact_id: string;
    email: string;
    subscription_status: "unconfirmed" | "confirmed" | "unsubscribed" | "complained";
    subscribed_at: string | null;
    unsubscribed_at: string | null;
    created_at: string;
    updated_at: string;
  }

  const timestamp = "2026-09-27T00:00:00Z";
  const listId = "33333333-3333-4333-8333-333333333333";
  const memberEmails = ["sdk+list@example.com", "sdk+list-batch@example.com"] as const;
  const unknownEmail = "sdk+absent@example.com";
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const lists = new Map<string, ListRecord>();
  const contacts = new Map<string, { object: "contact"; id: string; email: string }>();
  const memberships = new Map<string, MembershipRecord>();
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const requireList = (id: string) => {
    const list = lists.get(id);
    if (list === undefined) throw notFound();
    return list;
  };
  const requireContact = (idOrEmail: string) => {
    const contact = [...contacts.values()].find(
      ({ id, email }) => id === idOrEmail || email === idOrEmail,
    );
    if (contact === undefined) throw notFound();
    return contact;
  };
  const withCount = (list: ListRecord) => ({
    ...list,
    tags: [...list.tags],
    contact_count: [...memberships.values()].filter(
      (membership) =>
        membership.list_id === list.id && membership.subscription_status === "confirmed",
    ).length,
  });
  // Offset cursors, so a limit-1 walk has to follow `next_cursor` like the API.
  const page = <T>(data: T[], params: Record<string, unknown> = {}) => {
    const start = typeof params["after"] === "string" ? Number(params["after"]) : 0;
    const limit = typeof params["limit"] === "number" ? params["limit"] : 100;
    const hasMore = start + limit < data.length;
    return {
      object: "list",
      data: data.slice(start, start + limit),
      pagination: {
        has_more: hasMore,
        next_cursor: hasMore ? String(start + limit) : null,
        previous_cursor: null,
      },
    };
  };
  async function* walk<T>(
    method: string,
    params: Record<string, unknown>,
    fetchPage: (params: Record<string, unknown>) => ReturnType<typeof page<T>>,
    ...args: unknown[]
  ) {
    let current = { ...params };
    while (true) {
      record(method, ...args, current);
      const result = fetchPage(current);
      yield* result.data;
      if (!result.pagination.has_more) return;
      current = { ...current, after: result.pagination.next_cursor };
    }
  }
  let listSequence = 0;
  const membersOf = (id: string, params: Record<string, unknown> = {}) =>
    [...memberships.values()]
      .filter(
        (membership) =>
          membership.list_id === id &&
          (params["subscription_status"] === undefined ||
            membership.subscription_status === params["subscription_status"]) &&
          (params["email"] === undefined || membership.email === params["email"]),
      )
      .map((membership) => ({
        ...membership,
        ...(params["include_contacts"] === true
          ? { contact: { ...requireContact(membership.contact_id) } }
          : {}),
      }));
  const listPage = (params: Record<string, unknown>) => {
    const name = String(params["name"] ?? "").toLowerCase();
    return page(
      [...lists.values()].filter((list) => list.name.toLowerCase().includes(name)).map(withCount),
      params,
    );
  };
  const listsOfContact = (idOrEmail: string) => {
    const contact = requireContact(idOrEmail);
    return [...memberships.values()]
      .filter(({ contact_id, list_id }) => contact_id === contact.id && lists.has(list_id))
      .map((membership) => ({ ...membership, list: { ...lists.get(membership.list_id)! } }));
  };

  const client: ListLiveClient = {
    lists: {
      list: async (params: Record<string, unknown>) => {
        record("lists.list", params);
        return listPage(params);
      },
      iterate: (params: Record<string, unknown>) => walk("lists.iterate", params, listPage),
      create: async (body: { name: string; description?: string | null; tags?: string[] }) => {
        record("lists.create", body);
        const list: ListRecord = {
          object: "contact_list",
          id: listSequence++ === 0 ? listId : `55555555-5555-4555-8555-55555555555${listSequence}`,
          created_at: timestamp,
          updated_at: timestamp,
          name: body.name,
          description: body.description ?? "",
          tags: [...(body.tags ?? [])],
        };
        lists.set(list.id, list);
        if (options.loseCreateResponse === true) throw new Error("socket hang up");
        return withCount(list);
      },
      get: async (id: string) => {
        record("lists.get", id);
        return withCount(requireList(id));
      },
      update: async (
        id: string,
        body: { name?: string | null; description?: string | null; tags?: string[] | null },
      ) => {
        record("lists.update", id, body);
        const list = requireList(id);
        if (body.name != null) list.name = body.name;
        if (body.description != null) list.description = body.description;
        if (body.tags != null) list.tags = [...body.tags];
        return withCount(list);
      },
      delete: async (id: string) => {
        record("lists.delete", id);
        requireList(id);
        lists.delete(id);
        return { message: "list deleted" };
      },
      contacts: {
        list: async (id: string, params: Record<string, unknown>) => {
          record("lists.contacts.list", id, params);
          requireList(id);
          return page(membersOf(id, params), params);
        },
        iterate: (id: string, params: Record<string, unknown>) =>
          walk(
            "lists.contacts.iterate",
            params,
            (current) => page(membersOf(requireList(id).id, current), current),
            id,
          ),
        upsert: async (
          id: string,
          idOrEmail: string,
          body?: { subscription_status?: MembershipRecord["subscription_status"] },
        ) => {
          record("lists.contacts.upsert", id, idOrEmail, body);
          requireList(id);
          const contact = requireContact(idOrEmail);
          const key = `${id}:${contact.id}`;
          const existing = memberships.get(key);
          const status = body?.subscription_status ?? existing?.subscription_status ?? "confirmed";
          const membership: MembershipRecord = {
            object: "list_contact",
            list_id: id,
            contact_id: contact.id,
            email: contact.email,
            subscription_status: status,
            subscribed_at: status === "confirmed" ? timestamp : (existing?.subscribed_at ?? null),
            unsubscribed_at: status === "unsubscribed" ? timestamp : null,
            created_at: existing?.created_at ?? timestamp,
            updated_at: timestamp,
          };
          memberships.set(key, membership);
          return { ...membership };
        },
        delete: async (id: string, idOrEmail: string) => {
          record("lists.contacts.delete", id, idOrEmail);
          requireList(id);
          const key = `${id}:${requireContact(idOrEmail).id}`;
          if (!memberships.delete(key)) throw notFound();
          return { message: "contact removed from list" };
        },
        batchAdd: async (id: string, body: { data: Array<{ email: string }> }) => {
          record("lists.contacts.batchAdd", id, body);
          requireList(id);
          let added = 0;
          let skipped = 0;
          let failed = 0;
          const data = body.data.map(({ email }, position) => {
            const contact = [...contacts.values()].find((entry) => entry.email === email);
            if (contact === undefined) {
              failed += 1;
              return {
                position,
                email,
                outcome: "not_found",
                reason: "no contact in this account matches this identifier",
              };
            }
            const key = `${id}:${contact.id}`;
            const existing = memberships.get(key);
            if (existing !== undefined) {
              skipped += 1;
              if (options.overwriteUnsubscribe === true) {
                existing.subscription_status = "confirmed";
              }
              return { position, email, outcome: "already_member", membership: { ...existing } };
            }
            added += 1;
            const membership: MembershipRecord = {
              object: "list_contact",
              list_id: id,
              contact_id: contact.id,
              email,
              subscription_status: "confirmed",
              subscribed_at: timestamp,
              unsubscribed_at: null,
              created_at: timestamp,
              updated_at: timestamp,
            };
            memberships.set(key, membership);
            return { position, email, outcome: "added", membership: { ...membership } };
          });
          return { object: "list", added, skipped, failed, data };
        },
      },
    },
    contacts: {
      create: async (body: { email: string }) => {
        record("contacts.create", body);
        const contact = {
          object: "contact" as const,
          id: `4444444${contacts.size}-4444-4444-8444-444444444444`,
          email: body.email,
        };
        contacts.set(body.email, contact);
        return { ...contact };
      },
      get: async (email: string) => {
        record("contacts.get", email);
        const contact = contacts.get(email);
        if (contact === undefined) throw notFound();
        return { ...contact };
      },
      delete: async (email: string) => {
        record("contacts.delete", email);
        const contact = contacts.get(email);
        if (contact === undefined) throw notFound();
        contacts.delete(email);
        for (const [key, membership] of memberships) {
          if (membership.contact_id === contact.id) memberships.delete(key);
        }
        return { message: "contact deleted" };
      },
      lists: {
        list: async (idOrEmail: string, params: Record<string, unknown>) => {
          record("contacts.lists.list", idOrEmail, params);
          return page(listsOfContact(idOrEmail), params);
        },
        iterate: (idOrEmail: string, params: Record<string, unknown>) =>
          walk(
            "contacts.lists.iterate",
            params,
            (current) => page(listsOfContact(idOrEmail), current),
            idOrEmail,
          ),
      },
    },
  };

  return {
    calls,
    client,
    contacts,
    createRequest: { name: "SDK live list", description: "Live list", tags: ["sdk-live"] },
    lists,
    memberEmails,
    memberships,
    unknownEmail,
    updateRequest: { name: "Updated SDK live list", description: "", tags: [] } as const,
  };
}

function listRegistry(fixture: ReturnType<typeof listClientFixture>) {
  return createListScenarioRegistry({
    profile: inspectFixture().profile,
    client: fixture.client,
    createRequest: fixture.createRequest,
    updateRequest: fixture.updateRequest,
    memberEmails: fixture.memberEmails,
    unknownEmail: fixture.unknownEmail,
  });
}

function segmentClientFixture(
  options: { busyUpdates?: number; busyDeletes?: number; updateFailure?: unknown } = {},
) {
  interface SegmentRecord {
    object: "segment";
    id: string;
    created_at: string;
    updated_at: string;
    name: string;
    description: string;
    definition: unknown;
    timezone: string;
    state: "building";
    failure_reason: null;
    member_count: number;
    last_evaluated_at: null;
  }

  const timestamp = "2026-10-25T00:00:00Z";
  const segmentId = "66666666-6666-4666-8666-666666666666";
  const contactId = "77777777-7777-4777-8777-777777777777";
  const contactEmail = "SDK+Segment@Example.com";
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const sleeps: number[] = [];
  const segments = new Map<string, SegmentRecord>();
  const contacts = new Map<string, { object: "contact"; id: string; email: string }>();
  let busyUpdates = options.busyUpdates ?? 0;
  let busyDeletes = options.busyDeletes ?? 0;
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const busy = () =>
    Object.assign(new Error("The segment is being updated. Try again in a minute."), {
      status: 409,
    });
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const page = <T>(data: T[]) => ({
    object: "list" as const,
    data,
    pagination: { has_more: false, next_cursor: null, previous_cursor: null },
  });
  const requireSegment = (id: string) => {
    const segment = segments.get(id);
    if (segment === undefined) throw notFound();
    return segment;
  };
  const requireContact = (email: string) => {
    const contact = contacts.get(email.toLowerCase());
    if (contact === undefined) throw notFound();
    return contact;
  };

  const client: SegmentLiveClient = {
    segments: {
      list: vi.fn(async (params) => {
        record("segments.list", params);
        return page([...segments.values()].map((segment) => ({ ...segment })));
      }),
      iterate: vi.fn(async function* (params) {
        record("segments.iterate", params);
        for (const segment of segments.values()) yield { ...segment };
      }),
      create: vi.fn(
        async (request: { name: string; definition: unknown; timezone?: string | null }) => {
          record("segments.create", request);
          const segment: SegmentRecord = {
            object: "segment",
            id: segmentId,
            created_at: timestamp,
            updated_at: timestamp,
            name: request.name,
            description: "",
            definition: request.definition,
            timezone: request.timezone ?? "UTC",
            state: "building",
            failure_reason: null,
            member_count: 0,
            last_evaluated_at: null,
          };
          segments.set(segmentId, segment);
          return { ...segment };
        },
      ),
      preview: vi.fn(async (request: unknown) => {
        record("segments.preview", request);
        return {
          object: "segment_preview",
          count: null,
          contacts: [...contacts.values()].map(({ id, email }) => ({ contact_id: id, email })),
        };
      }),
      get: vi.fn(async (id: string) => {
        record("segments.get", id);
        return { ...requireSegment(id), marketable_count: null };
      }),
      update: vi.fn(async (id: string, request: { name?: string }) => {
        record("segments.update", id, request);
        if (Object.hasOwn(options, "updateFailure")) throw options.updateFailure;
        if (busyUpdates > 0) {
          busyUpdates -= 1;
          throw busy();
        }
        const segment = requireSegment(id);
        if (request.name !== undefined) segment.name = request.name;
        return { ...segment };
      }),
      delete: vi.fn(async (id: string) => {
        record("segments.delete", id);
        if (busyDeletes > 0) {
          busyDeletes -= 1;
          throw busy();
        }
        requireSegment(id);
        segments.delete(id);
        return { message: "Segment deleted" };
      }),
      contacts: {
        // The segment is still building, so it has no members yet.
        list: vi.fn(async (id: string, params: unknown) => {
          record("segments.contacts.list", id, params);
          requireSegment(id);
          return page([]);
        }),
        iterate: vi.fn(async function* (id: string, params: unknown) {
          record("segments.contacts.iterate", id, params);
          requireSegment(id);
        }),
      },
    },
    contacts: {
      create: vi.fn(async (request: { email: string }) => {
        record("contacts.create", request);
        const contact = {
          object: "contact" as const,
          id: contactId,
          email: request.email.toLowerCase(),
        };
        contacts.set(contact.email, contact);
        return { ...contact };
      }),
      get: vi.fn(async (email: string) => {
        record("contacts.get", email);
        return { ...requireContact(email) };
      }),
      delete: vi.fn(async (email: string) => {
        record("contacts.delete", email);
        requireContact(email);
        contacts.delete(email.toLowerCase());
        return { message: "Contact deleted" };
      }),
      segments: {
        list: vi.fn(async (email: string, params: unknown) => {
          record("contacts.segments.list", email, params);
          requireContact(email);
          return page([...segments.values()].map((segment) => ({ ...segment })));
        }),
        iterate: vi.fn(async function* (email: string, params: unknown) {
          record("contacts.segments.iterate", email, params);
          requireContact(email);
          for (const segment of segments.values()) yield { ...segment };
        }),
      },
    },
  };
  const sleep = vi.fn(async (ms: number) => {
    sleeps.push(ms);
  });
  return { calls, client, contactEmail, contacts, segments, sleep, sleeps };
}

function segmentRegistry(fixture: ReturnType<typeof segmentClientFixture>) {
  return createSegmentScenarioRegistry({
    profile: inspectFixture().profile,
    client: fixture.client,
    contactEmail: fixture.contactEmail,
    segmentName: "SDK live segment",
    updatedSegmentName: "Updated SDK live segment",
    timezone: "Europe/Berlin",
    sleep: fixture.sleep,
  });
}

type LiveCall = { method: string; args: unknown[] };

function liveError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function unpagedList<T>(data: T[]) {
  return { object: "list" as const, data };
}

function cursorPage<T>(data: T[]) {
  return {
    object: "list" as const,
    data,
    pagination: { has_more: false, next_cursor: null, previous_cursor: null },
  };
}

function formClientFixture(
  options: {
    publishingReads?: number;
    publishEnd?: "failed" | "not_run" | "changed";
    turnOffFailure?: unknown;
    loseCreateResponse?: "list" | "form";
    ignoredUpdateField?: "translations" | "unsubscribe_page";
    signups?: readonly unknown[];
  } = {},
) {
  interface FormRecord {
    object: "form";
    id: string;
    page_name: string;
    name: string;
    language: string;
    state: "off" | "live";
    list_ids: string[];
    from: { email: string; name: string };
    content: Record<string, unknown>;
    design: Record<string, unknown>;
    urls: { page: string; embed_script: string };
    translations: Record<
      string,
      {
        content: Record<string, unknown>;
        texts: Record<string, unknown>;
        unsubscribe_page: { texts: Record<string, string> };
      }
    >;
    unsubscribe_page: { enabled: boolean; texts: Record<string, string> };
    unpublished_changes: boolean;
    publish: { status: string; message: string } | null;
    created_at: string;
    updated_at: string;
  }
  interface RecordEntry {
    object: "consent_record";
    id: string;
    source: "api";
    email: string;
    consent_text: string;
    signed_up_at: string;
    lists: Array<{ list_id: string; list_name: string; ended_at: null; end_reason: null }>;
    created_at: string;
  }

  const timestamp = "2026-12-01T09:00:00Z";
  const formId = "abababab-abab-4bab-8bab-abababababab";
  const listId = "88888888-8888-4888-8888-888888888888";
  const contactId = "77777777-7777-4777-8777-777777777777";
  const recordId = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
  const contactEmail = "SDK+Consent@Example.com";
  const calls: LiveCall[] = [];
  const sleeps: number[] = [];
  const forms = new Map<string, FormRecord>();
  const lists = new Map<string, Record<string, unknown>>();
  const contacts = new Map<string, { object: "contact"; id: string; email: string }>();
  const records = new Map<string, RecordEntry>();
  let publishingReads = options.publishingReads ?? 2;
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const requireForm = (id: string) => {
    const form = forms.get(id);
    if (form === undefined) throw liveError(404, "Form not found");
    return form;
  };
  const requireList = (id: string) => {
    const list = lists.get(id);
    if (list === undefined) throw liveError(404, "List not found");
    return list;
  };
  const requireContact = (email: string) => {
    const contact = contacts.get(email.toLowerCase());
    if (contact === undefined) throw liveError(404, "Contact not found");
    return contact;
  };
  const recordsOf = (params: { email?: string } | undefined) =>
    [...records.values()].filter(
      (entry) => params?.email === undefined || entry.email === params.email.toLowerCase(),
    );

  const client: FormLiveClient = {
    forms: {
      list: vi.fn(async (params: unknown) => {
        record("forms.list", params);
        return cursorPage([...forms.values()].map((form) => ({ ...form })));
      }),
      iterate: vi.fn(async function* (params: unknown) {
        record("forms.iterate", params);
        for (const form of forms.values()) yield { ...form };
      }),
      create: vi.fn(
        async (request: {
          name: string;
          language: string;
          list_ids: string[];
          from: { email: string };
        }) => {
          record("forms.create", request);
          const form: FormRecord = {
            object: "form",
            id: formId,
            page_name: "sdk-live",
            name: request.name,
            language: request.language,
            state: "off",
            list_ids: [...request.list_ids],
            from: { email: request.from.email, name: "" },
            content: {},
            design: {},
            urls: { page: "https://forms.example.test/p", embed_script: "https://e.test/e.js" },
            translations: {},
            unsubscribe_page: { enabled: false, texts: {} },
            unpublished_changes: true,
            publish: null,
            created_at: timestamp,
            updated_at: timestamp,
          };
          forms.set(formId, form);
          if (options.loseCreateResponse === "form") throw liveError(502, "bad gateway");
          return { ...form };
        },
      ),
      get: vi.fn(async (id: string) => {
        record("forms.get", id);
        const form = requireForm(id);
        if (form.publish?.status === "publishing") {
          if (publishingReads > 0) {
            publishingReads -= 1;
          } else if (options.publishEnd !== undefined) {
            form.publish = { status: options.publishEnd, message: "The check refused it." };
          } else {
            form.publish = null;
            form.state = "live";
            form.unpublished_changes = false;
          }
        }
        return { ...form };
      }),
      update: vi.fn(
        async (
          id: string,
          request: {
            name?: string;
            translations?: Record<string, { content?: Record<string, unknown> }>;
            unsubscribe_page?: { enabled: boolean; texts: Record<string, string> };
          },
        ) => {
          record("forms.update", id, request);
          const form = requireForm(id);
          if (request.name !== undefined) form.name = request.name;
          if (options.ignoredUpdateField !== "translations") {
            for (const [language, { content }] of Object.entries(request.translations ?? {})) {
              form.translations[language] = {
                content: { heading: "AhaSend's heading", button: "AhaSend's button", ...content },
                texts: {},
                unsubscribe_page: { texts: {} },
              };
            }
          }
          if (
            options.ignoredUpdateField !== "unsubscribe_page" &&
            request.unsubscribe_page !== undefined
          ) {
            form.unsubscribe_page = structuredClone(request.unsubscribe_page);
          }
          form.unpublished_changes = true;
          return { ...form };
        },
      ),
      delete: vi.fn(async (id: string) => {
        record("forms.delete", id);
        requireForm(id);
        forms.delete(id);
        return { message: "Form deleted." };
      }),
      publish: vi.fn(async (id: string) => {
        record("forms.publish", id);
        const form = requireForm(id);
        form.publish = { status: "publishing", message: "" };
        return { ...form };
      }),
      turnOn: vi.fn(async (id: string) => {
        record("forms.turnOn", id);
        const form = requireForm(id);
        form.state = "live";
        return { ...form };
      }),
      turnOff: vi.fn(async (id: string) => {
        record("forms.turnOff", id);
        if (Object.hasOwn(options, "turnOffFailure")) throw options.turnOffFailure;
        const form = requireForm(id);
        form.state = "off";
        return { ...form };
      }),
      signups: {
        list: vi.fn(async (id: string, params: unknown) => {
          record("forms.signups.list", id, params);
          requireForm(id);
          return cursorPage([...(options.signups ?? [])]);
        }),
        iterate: vi.fn(async function* (id: string, params: unknown) {
          record("forms.signups.iterate", id, params);
          requireForm(id);
          yield* options.signups ?? [];
        }),
      },
    },
    consentRecords: {
      list: vi.fn(async (params: { email?: string }) => {
        record("consentRecords.list", params);
        return cursorPage(recordsOf(params).map((entry) => ({ ...entry })));
      }),
      iterate: vi.fn(async function* (params: { email?: string }) {
        record("consentRecords.iterate", params);
        for (const entry of recordsOf(params)) yield { ...entry };
      }),
      get: vi.fn(async (id: string) => {
        record("consentRecords.get", id);
        const entry = records.get(id);
        if (entry === undefined) throw liveError(404, "Consent record not found");
        return { ...entry };
      }),
    },
    lists: {
      list: vi.fn(async (params: { name?: string }) => {
        record("lists.list", params);
        return cursorPage(
          [...lists.values()]
            .filter((list) => params?.name === undefined || list.name === params.name)
            .map((list) => ({ ...list })),
        );
      }),
      create: vi.fn(async (request: { name: string; opt_in?: string }) => {
        record("lists.create", request);
        const list = {
          object: "contact_list",
          id: listId,
          created_at: timestamp,
          updated_at: timestamp,
          name: request.name,
          description: "",
          tags: [],
          contact_count: 0,
          opt_in: request.opt_in ?? "single",
          form_id: null,
        };
        lists.set(listId, list);
        if (options.loseCreateResponse === "list") throw liveError(502, "bad gateway");
        return { ...list };
      }),
      get: vi.fn(async (id: string) => {
        record("lists.get", id);
        return { ...requireList(id) };
      }),
      delete: vi.fn(async (id: string) => {
        record("lists.delete", id);
        requireList(id);
        if ([...forms.values()].some((form) => form.list_ids.includes(id))) {
          throw liveError(409, "A sign-up form uses the list.");
        }
        lists.delete(id);
        return { message: "List deleted" };
      }),
      contacts: {
        upsert: vi.fn(
          async (
            id: string,
            email: string,
            request: { subscription_status: string; consent: { given_at: string; text: string } },
          ) => {
            record("lists.contacts.upsert", id, email, request);
            const list = requireList(id);
            const contact = requireContact(email);
            records.set(recordId, {
              object: "consent_record",
              id: recordId,
              source: "api",
              email: contact.email,
              consent_text: request.consent.text,
              signed_up_at: request.consent.given_at,
              lists: [
                { list_id: id, list_name: String(list.name), ended_at: null, end_reason: null },
              ],
              created_at: timestamp,
            });
            return {
              object: "list_contact",
              list_id: id,
              contact_id: contact.id,
              email: contact.email,
              subscription_status: request.subscription_status,
              confirmation_email: false,
              consent_record_id: recordId,
            };
          },
        ),
      },
    },
    contacts: {
      create: vi.fn(async (request: { email: string }) => {
        record("contacts.create", request);
        const contact = {
          object: "contact" as const,
          id: contactId,
          email: request.email.toLowerCase(),
        };
        contacts.set(contact.email, contact);
        return { ...contact };
      }),
      get: vi.fn(async (email: string) => {
        record("contacts.get", email);
        return { ...requireContact(email) };
      }),
      delete: vi.fn(async (email: string) => {
        record("contacts.delete", email);
        requireContact(email);
        contacts.delete(email.toLowerCase());
        return { message: "Contact deleted" };
      }),
    },
  };
  const sleep = vi.fn(async (ms: number) => {
    sleeps.push(ms);
  });
  return { calls, client, contactEmail, contacts, forms, lists, records, sleep, sleeps };
}

function formRegistry(fixture: ReturnType<typeof formClientFixture>) {
  return createFormScenarioRegistry({
    profile: inspectFixture().profile,
    client: fixture.client,
    senderEmail: "sdk-live-form@verified.example.test",
    privacyUrl: "https://verified.example.test/privacy",
    listName: "SDK live form list",
    formName: "SDK live form",
    updatedFormName: "Updated SDK live form",
    contactEmail: fixture.contactEmail,
    consentText: "Yes, send me SDK live mail.",
    sleep: fixture.sleep,
  });
}

function contactFieldClientFixture(options: { listFailure?: unknown } = {}) {
  interface FieldRecord {
    object: "contact_field";
    key: string;
    label: string;
    type: string;
  }

  const calls: LiveCall[] = [];
  const fields = new Map<string, FieldRecord>();
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const requireField = (key: string) => {
    const field = fields.get(key);
    if (field === undefined) throw liveError(404, "Contact field not found");
    return field;
  };
  const client: ContactFieldLiveClient = {
    contactFields: {
      list: vi.fn(async () => {
        record("contactFields.list");
        if (Object.hasOwn(options, "listFailure")) throw options.listFailure;
        return unpagedList([...fields.values()].map((field) => ({ ...field })));
      }),
      create: vi.fn(async (request: { key: string; label?: string | null; type: string }) => {
        record("contactFields.create", request);
        const field: FieldRecord = {
          object: "contact_field",
          key: request.key,
          label: request.label ?? request.key,
          type: request.type,
        };
        fields.set(field.key, field);
        return { ...field };
      }),
      get: vi.fn(async (key: string) => {
        record("contactFields.get", key);
        return { ...requireField(key) };
      }),
      update: vi.fn(async (key: string, request: { label: string }) => {
        record("contactFields.update", key, request);
        const field = requireField(key);
        field.label = request.label;
        return { ...field };
      }),
      delete: vi.fn(async (key: string) => {
        record("contactFields.delete", key);
        requireField(key);
        fields.delete(key);
        return { message: "Contact field deleted" };
      }),
    },
  };
  return { calls, client, fields };
}

function contactFieldRegistry(
  fixture: ReturnType<typeof contactFieldClientFixture>,
  profile: LiveProfile = inspectFixture().profile,
) {
  return createContactFieldScenarioRegistry({
    profile,
    client: fixture.client,
    key: "sdk_live_field",
    label: "SDK live field",
    updatedLabel: "SDK live field renamed",
  });
}

function eventClientFixture(
  options: { listedCounts?: number[]; getNameFailures?: unknown[] } = {},
) {
  interface EventRecord {
    object: "event";
    id: string;
    event: string;
    contact_id: string;
    source: "api";
    occurred_at: string;
    received_at: string;
    data: null;
  }
  interface EventNameRecord {
    object: "event_name";
    name: string;
    fields: Record<string, string>;
    last_event_on: string | null;
  }

  const timestamp = "2026-12-13T10:00:00Z";
  const contactId = "88888888-8888-4888-8888-888888888888";
  const contactEmail = "SDK-Live-Event+1@Example.com";
  const calls: LiveCall[] = [];
  const sleeps: number[] = [];
  const contacts = new Map<string, { object: "contact"; id: string; email: string }>();
  const events: EventRecord[] = [];
  const names = new Map<string, EventNameRecord>();
  // How many of the stored events each list read returns, read by read; the
  // reads after the last count return them all.
  const listedCounts = [...(options.listedCounts ?? [])];
  const getNameFailures = [...(options.getNameFailures ?? [])];
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const store = (input: { event: string; email?: string | null; contact_id?: string | null }) => {
    let contact = [...contacts.values()].find(({ id }) => id === input.contact_id);
    if (contact === undefined && typeof input.email === "string") {
      const email = input.email.toLowerCase();
      contact = contacts.get(email) ?? { object: "contact", id: contactId, email };
      contacts.set(email, contact);
    }
    if (contact === undefined) throw liveError(404, "Contact not found");
    const event: EventRecord = {
      object: "event",
      id: `99999999-9999-4999-8999-${String(events.length + 1).padStart(12, "0")}`,
      event: input.event,
      contact_id: contact.id,
      source: "api",
      occurred_at: timestamp,
      received_at: timestamp,
      data: null,
    };
    events.push(event);
    const eventName = names.get(input.event) ?? {
      object: "event_name",
      name: input.event,
      fields: {},
      last_event_on: null,
    };
    eventName.last_event_on = "2026-12-13";
    names.set(input.event, eventName);
    return event;
  };
  const requireName = (name: string) => {
    const eventName = names.get(name);
    if (eventName === undefined) throw liveError(404, "Event name not found");
    return eventName;
  };
  const client: EventLiveClient = {
    events: {
      list: vi.fn(async (params: { email?: string; event?: string; limit?: number }) => {
        record("events.list", params);
        // A new event can take a few seconds to show in the list.
        const listed = listedCounts.length > 0 ? listedCounts.shift() : events.length;
        return cursorPage(events.slice(0, listed).map((event) => ({ ...event })));
      }),
      iterate: vi.fn(async function* (params: unknown) {
        record("events.iterate", params);
        for (const event of events) yield { ...event };
      }),
      send: vi.fn(async (request: { event: string; email?: string }) => {
        record("events.send", request);
        const event = store(request);
        return {
          object: "event_receipt",
          id: event.id,
          contact_id: event.contact_id,
          dispatched: true,
        };
      }),
      sendBatch: vi.fn(
        async (request: {
          data: ReadonlyArray<{ event: string; email?: string; contact_id?: string }>;
        }) => {
          record("events.sendBatch", request);
          const data = request.data.map((input, position) => ({
            position,
            outcome: "stored",
            id: store(input).id,
          }));
          return { object: "list", stored: data.length, failed: 0, data };
        },
      ),
      names: {
        list: vi.fn(async () => {
          record("events.names.list");
          return unpagedList([...names.values()].map((name) => ({ ...name })));
        }),
        get: vi.fn(async (name: string) => {
          record("events.names.get", name);
          if (getNameFailures.length > 0) throw getNameFailures.shift();
          return { ...requireName(name) };
        }),
        save: vi.fn(async (name: string, request: { fields: Record<string, string> }) => {
          record("events.names.save", name, request);
          const saved: EventNameRecord = {
            object: "event_name",
            name,
            fields: { ...request.fields },
            last_event_on: names.get(name)?.last_event_on ?? null,
          };
          names.set(name, saved);
          return { ...saved };
        }),
        delete: vi.fn(async (name: string) => {
          record("events.names.delete", name);
          if (requireName(name).last_event_on !== null) {
            throw liveError(409, "The event name has events.");
          }
          names.delete(name);
          return { message: "Event name deleted" };
        }),
      },
    },
    contacts: {
      get: vi.fn(async (email: string) => {
        record("contacts.get", email);
        const contact = contacts.get(email.toLowerCase());
        if (contact === undefined) throw liveError(404, "Contact not found");
        return { ...contact };
      }),
      delete: vi.fn(async (email: string) => {
        record("contacts.delete", email);
        if (!contacts.delete(email.toLowerCase())) throw liveError(404, "Contact not found");
        // The stored events go in the background; the name stays.
        events.length = 0;
        return { message: "Contact deleted" };
      }),
    },
  };
  const sleep = vi.fn(async (ms: number) => {
    sleeps.push(ms);
  });
  return { calls, client, contactEmail, contacts, events, names, sleep, sleeps };
}

function eventRegistry(
  fixture: ReturnType<typeof eventClientFixture>,
  profile: LiveProfile = inspectFixture().profile,
) {
  return createEventScenarioRegistry({
    profile,
    client: fixture.client,
    contactEmail: fixture.contactEmail,
    eventName: "sdk-live.event",
    savedEventName: "sdk-live.saved.1",
    sleep: fixture.sleep,
  });
}

type AutomationFixtureMethod =
  | "create"
  | "update"
  | "publish"
  | "pause"
  | "resume"
  | "stop"
  | "cancelRuns"
  | "delete"
  | "test"
  | "runs.cancel"
  | "runs.skipWait"
  | "runs.sendEvent";

function automationClientFixture(
  options: {
    failures?: Partial<Record<AutomationFixtureMethod, unknown[]>>;
    loseCreateAnswer?: boolean;
    // The name that a create whose answer is lost stores, in place of the request's.
    lostCreateName?: string;
    otherAutomations?: Array<{ id: string; name: string }>;
    runLag?: number;
  } = {},
) {
  interface AutomationRecord {
    object: "automation";
    id: string;
    created_at: string;
    updated_at: string;
    name: string;
    type: string;
    state: string;
    timezone: string;
    revision: number;
    active_since: string | null;
    published: Record<string, unknown> | null;
    draft: Record<string, unknown> | null;
    problems: unknown[];
    problems_total: number;
  }
  interface RunRecord {
    object: "automation_run";
    id: string;
    automation_id: string;
    version_id: string;
    contact_id: string;
    status: string;
    reason: string | null;
    step_id: string;
    test: boolean;
    sandbox: boolean;
    clock_wake_at: string | null;
    visits: unknown[];
    // The step that the runner moves the run to, and the reads before it does.
    moving: { stepId: string; reads: number } | null;
  }

  const timestamp = "2026-12-13T10:00:00Z";
  const automationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const runId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const contactId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const contactEmail = "SDK-Live-Automation+1@Example.com";
  const calls: LiveCall[] = [];
  const sleeps: number[] = [];
  const automations = new Map<string, AutomationRecord>();
  const runs = new Map<string, RunRecord>();
  const contacts = new Map<string, { object: "contact"; id: string; email: string }>();
  const failures = new Map(
    Object.entries(options.failures ?? {}).map(([method, errors]) => [method, [...errors]]),
  );
  const runLag = options.runLag ?? 0;
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const failNext = (method: AutomationFixtureMethod) => {
    const queued = failures.get(method);
    if (queued !== undefined && queued.length > 0) throw queued.shift();
  };
  const version = (number: number, status: string) => ({
    object: "automation_version",
    id: `dddddddd-dddd-4ddd-8ddd-${String(number).padStart(12, "0")}`,
    number,
    status,
    check_note: null,
    created_at: timestamp,
    published_at: status === "published" ? timestamp : null,
  });
  const automationRecord = (id: string, name: string, type: string, timezone: string) => ({
    object: "automation" as const,
    id,
    created_at: timestamp,
    updated_at: timestamp,
    name,
    type,
    state: "draft",
    timezone,
    revision: 1,
    active_since: null,
    published: null,
    draft: version(1, "draft"),
    problems: [],
    problems_total: 0,
  });
  for (const other of options.otherAutomations ?? []) {
    automations.set(other.id, automationRecord(other.id, other.name, "marketing", "UTC"));
  }
  const requireAutomation = (id: string) => {
    const automation = automations.get(id);
    if (automation === undefined) throw liveError(404, "Automation not found");
    return automation;
  };
  const requireRun = (id: string, run: string) => {
    requireAutomation(id);
    const found = runs.get(run);
    if (found === undefined) throw liveError(404, "Automation run not found");
    return found;
  };
  const copyRun = ({ moving: _moving, ...run }: RunRecord) => ({ ...run });
  const move = (run: RunRecord, stepId: string, reads = runLag) => {
    run.clock_wake_at = null;
    run.moving = { stepId, reads };
  };
  const stateChange = (method: AutomationFixtureMethod, nextState: string) =>
    vi.fn(async (id: string) => {
      record(`automations.${method}`, id);
      failNext(method);
      const automation = requireAutomation(id);
      automation.state = nextState;
      return { ...automation };
    });
  const client: AutomationLiveClient = {
    automations: {
      list: vi.fn(async (params: unknown) => {
        record("automations.list", params);
        return cursorPage([...automations.values()].map((automation) => ({ ...automation })));
      }),
      iterate: vi.fn(async function* (params: unknown) {
        record("automations.iterate", params);
        for (const automation of automations.values()) yield { ...automation };
      }),
      create: vi.fn(async (request: { name: string; type: string; timezone?: string }) => {
        record("automations.create", request);
        failNext("create");
        const lost = options.loseCreateAnswer === true;
        const automation: AutomationRecord = automationRecord(
          automationId,
          lost ? (options.lostCreateName ?? request.name) : request.name,
          request.type,
          request.timezone ?? "UTC",
        );
        automations.set(automationId, automation);
        if (lost) throw liveError(502, "The answer was lost.");
        return { ...automation };
      }),
      preview: vi.fn(async (request: unknown) => {
        record("automations.preview", request);
        return {
          object: "automation_preview",
          from_time: timestamp,
          to_time: timestamp,
          triggers: [{ position: 0, events: 0, runs: 0 }],
        };
      }),
      simulate: vi.fn(async (request: unknown) => {
        record("automations.simulate", request);
        return {
          object: "automation_simulation",
          status: "exited",
          reason: "SDK live acceptance",
          steps: ["wait", "await", "done"].map((step_id) => ({ step_id })),
          data: {},
        };
      }),
      get: vi.fn(async (id: string) => {
        record("automations.get", id);
        return { ...requireAutomation(id) };
      }),
      update: vi.fn(async (id: string, request: { name?: string }, writeOptions: unknown) => {
        record("automations.update", id, request, writeOptions);
        failNext("update");
        const automation = requireAutomation(id);
        if (request.name !== undefined) automation.name = request.name;
        automation.revision += 1;
        return { ...automation };
      }),
      delete: vi.fn(async (id: string) => {
        record("automations.delete", id);
        failNext("delete");
        requireAutomation(id);
        automations.delete(id);
        return { message: "Automation deleted" };
      }),
      publish: vi.fn(async (id: string, writeOptions: unknown) => {
        record("automations.publish", id, writeOptions);
        failNext("publish");
        const automation = requireAutomation(id);
        automation.state = "active";
        automation.published = version(1, "published");
        automation.draft = null;
        automation.revision += 1;
        return { ...automation };
      }),
      pause: stateChange("pause", "paused"),
      resume: stateChange("resume", "active"),
      stop: stateChange("stop", "stopped"),
      cancelRuns: vi.fn((id: string) => {
        record("automations.cancelRuns", id);
        const answer = (async () => {
          failNext("cancelRuns");
          requireAutomation(id);
          for (const run of runs.values()) {
            if (run.status === "active") run.status = "cancelled";
          }
          return { message: "Runs cancelled" };
        })();
        return Object.assign(answer, {
          withResponse: async () => ({
            data: await answer,
            response: new Response(null, { status: 202 }),
          }),
        });
      }),
      getStats: vi.fn(async (id: string, params: unknown) => {
        record("automations.getStats", id, params);
        requireAutomation(id);
        return {
          object: "automation_statistics",
          automation_id: id,
          steps: ["wait", "await", "hold", "done"].map((step_id) => ({
            step_id,
            step_type: null,
            entered: 0,
            in_step: 0,
            exits: [],
            messages: null,
          })),
        };
      }),
      test: vi.fn(async (id: string, request: { email: string; sandbox?: boolean }) => {
        record("automations.test", id, request);
        failNext("test");
        requireAutomation(id);
        const run: RunRecord = {
          object: "automation_run",
          id: runId,
          automation_id: id,
          version_id: "dddddddd-dddd-4ddd-8ddd-000000000001",
          contact_id: contactId,
          status: "active",
          reason: null,
          step_id: "wait",
          test: true,
          sandbox: request.sandbox === true,
          clock_wake_at: null,
          visits: [],
          moving: null,
        };
        move(run, "wait");
        runs.set(run.id, run);
        return copyRun(run);
      }),
      versions: {
        list: vi.fn(async (id: string, params: unknown) => {
          record("automations.versions.list", id, params);
          const automation = requireAutomation(id);
          return cursorPage([automation.draft ?? automation.published]);
        }),
        iterate: vi.fn(async function* (id: string, params: unknown) {
          record("automations.versions.iterate", id, params);
          const automation = requireAutomation(id);
          yield automation.draft ?? automation.published;
        }),
      },
      runs: {
        list: vi.fn(async (id: string, params: unknown) => {
          record("automations.runs.list", id, params);
          requireAutomation(id);
          return cursorPage([...runs.values()].map(copyRun));
        }),
        iterate: vi.fn(async function* (id: string, params: unknown) {
          record("automations.runs.iterate", id, params);
          requireAutomation(id);
          for (const run of runs.values()) yield copyRun(run);
        }),
        get: vi.fn(async (id: string, run: string) => {
          const found = requireRun(id, run);
          // The runner moves the run after its lag.
          if (found.moving !== null) {
            if (found.moving.reads > 0) {
              found.moving.reads -= 1;
            } else {
              found.step_id = found.moving.stepId;
              found.clock_wake_at = timestamp;
              found.moving = null;
            }
          }
          record("automations.runs.get", id, run, found.step_id, found.clock_wake_at);
          return copyRun(found);
        }),
        cancel: vi.fn(async (id: string, run: string) => {
          record("automations.runs.cancel", id, run);
          failNext("runs.cancel");
          const found = requireRun(id, run);
          found.status = "cancelled";
          found.moving = null;
          return { message: "automation run cancelled" };
        }),
        skipWait: vi.fn(async (id: string, run: string, request: { step_id: string }) => {
          record("automations.runs.skipWait", id, run, request);
          failNext("runs.skipWait");
          const found = requireRun(id, run);
          if (found.step_id !== request.step_id || found.clock_wake_at === null) {
            throw liveError(409, "The run does not wait on its clock at that step.");
          }
          move(found, "await");
          return { message: "the run's clock moved to the end of its wait" };
        }),
        sendEvent: vi.fn(async (id: string, run: string, request: { step_id: string }) => {
          record("automations.runs.sendEvent", id, run, request);
          failNext("runs.sendEvent");
          const found = requireRun(id, run);
          if (found.step_id !== request.step_id) {
            throw liveError(409, "The run is not at that step.");
          }
          move(found, "hold");
          return { message: "the run received the event" };
        }),
      },
    },
    contacts: {
      create: vi.fn(async (request: { email: string }) => {
        record("contacts.create", request);
        const contact = {
          object: "contact" as const,
          id: contactId,
          email: request.email.toLowerCase(),
        };
        contacts.set(contact.email, contact);
        return { ...contact };
      }),
      get: vi.fn(async (email: string) => {
        record("contacts.get", email);
        const contact = contacts.get(email.toLowerCase());
        if (contact === undefined) throw liveError(404, "Contact not found");
        return { ...contact };
      }),
      delete: vi.fn(async (email: string) => {
        record("contacts.delete", email);
        if (!contacts.delete(email.toLowerCase())) throw liveError(404, "Contact not found");
        // A contact's delete also removes its automation runs.
        runs.clear();
        return { message: "Contact deleted" };
      }),
      automationRuns: {
        list: vi.fn(async (email: string, params: unknown) => {
          record("contacts.automationRuns.list", email, params);
          return cursorPage([...runs.values()].map(copyRun));
        }),
        iterate: vi.fn(async function* (email: string, params: unknown) {
          record("contacts.automationRuns.iterate", email, params);
          for (const run of runs.values()) yield copyRun(run);
        }),
      },
    },
  };
  const sleep = vi.fn(async (ms: number) => {
    sleeps.push(ms);
  });
  return { automations, calls, client, contactEmail, contacts, runs, sleep, sleeps };
}

function automationRegistry(
  fixture: ReturnType<typeof automationClientFixture>,
  profile: LiveProfile = inspectFixture().profile,
) {
  return createAutomationScenarioRegistry({
    profile,
    client: fixture.client,
    contactEmail: fixture.contactEmail,
    automationName: "SDK live automation",
    updatedAutomationName: "Updated SDK live automation",
    triggerEvent: "sdk-live.automation.1",
    waitEvent: "sdk-live.automation.1.done",
    sleep: fixture.sleep,
  });
}

type EditableMapping = { operationId: string; facade: string; method: string };

/** The sorted operationIds whose registry entry has a `run` function. */
function executableOperationIds(registry: ReturnType<typeof createScenarioRegistry>) {
  return [...registry.primary.values()]
    .filter(({ run }) => typeof run === "function")
    .map(({ operationId }) => operationId)
    .sort();
}

/** A copy of the packaged profile whose mappings `edit` changed. */
function profileWith(
  edit: (profile: { operations: EditableMapping[]; iterators: EditableMapping[] }) => void,
): LiveProfile {
  const base = inspectFixture().profile;
  const profile = {
    ...base,
    operations: base.operations.map((mapping) => ({ ...mapping })),
    iterators: base.iterators.map((mapping) => ({ ...mapping })),
  };
  edit(profile);
  return profile;
}

function contactClientFixture(
  options: { cleanupFailure?: unknown; omitBatchContact?: boolean } = {},
) {
  interface ContactRecord {
    object: "contact";
    id: string;
    created_at: string;
    updated_at: string;
    email: string;
    first_name: string;
    last_name: string;
    status: "enabled";
    status_reason: string;
    unsubscribed: boolean;
    unsubscribed_at: string | null;
    attributes: Record<string, string | number | boolean>;
    validation_status: "unvalidated";
    last_validated_at: null;
  }

  const calls: Array<{ method: string; args: unknown[] }> = [];
  const primaryEmail = "sdk+primary@example.com";
  const batchEmail = "sdk+batch@example.com";
  const records = new Map<string, ContactRecord>();
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const createRecord = (
    email: string,
    request: {
      first_name?: string | null;
      last_name?: string | null;
      unsubscribed?: boolean | null;
    },
  ): ContactRecord => ({
    object: "contact",
    id:
      email === primaryEmail
        ? "11111111-1111-4111-8111-111111111111"
        : "22222222-2222-4222-8222-222222222222",
    created_at: "2026-09-11T00:00:00Z",
    updated_at: "2026-09-11T00:00:00Z",
    email,
    first_name: request.first_name ?? "",
    last_name: request.last_name ?? "",
    status: "enabled",
    status_reason: "",
    unsubscribed: request.unsubscribed ?? false,
    unsubscribed_at: request.unsubscribed === true ? "2026-09-11T00:00:00Z" : null,
    attributes: {},
    validation_status: "unvalidated",
    last_validated_at: null,
  });
  const applyUpdate = (
    record: ContactRecord,
    request: {
      first_name?: string | null;
      last_name?: string | null;
      unsubscribed?: boolean | null;
    },
  ) => {
    if (request.first_name !== undefined && request.first_name !== null) {
      record.first_name = request.first_name;
    }
    if (request.last_name !== undefined && request.last_name !== null) {
      record.last_name = request.last_name;
    }
    if (request.unsubscribed !== undefined && request.unsubscribed !== null) {
      record.unsubscribed = request.unsubscribed;
      record.unsubscribed_at = request.unsubscribed ? "2026-09-11T00:00:00Z" : null;
    }
    return { ...record };
  };
  const client: ContactLiveClient = {
    contacts: {
      list: vi.fn(async (params) => {
        calls.push({ method: "list", args: [params] });
        return {
          object: "list",
          data: [...records.values()].map((record) => ({ ...record })),
          pagination: { has_more: false },
        };
      }),
      iterate: vi.fn(async function* (params) {
        calls.push({ method: "iterate", args: [params] });
        for (const record of records.values()) yield { ...record };
      }),
      create: vi.fn(
        async (request: {
          email: string;
          first_name?: string | null;
          last_name?: string | null;
          unsubscribed?: boolean | null;
        }) => {
          calls.push({ method: "create", args: [request] });
          const record = createRecord(request.email, request);
          records.set(request.email, record);
          return { ...record };
        },
      ),
      get: vi.fn(async (email: string) => {
        calls.push({ method: "get", args: [email] });
        const record = records.get(email);
        if (record === undefined) {
          if (email === batchEmail && Object.hasOwn(options, "cleanupFailure")) {
            throw options.cleanupFailure;
          }
          throw notFound();
        }
        return { ...record };
      }),
      update: vi.fn(
        async (
          email: string,
          request: {
            first_name?: string | null;
            last_name?: string | null;
            unsubscribed?: boolean | null;
          },
        ) => {
          calls.push({ method: "update", args: [email, request] });
          const record = records.get(email);
          if (record === undefined) throw notFound();
          return applyUpdate(record, request);
        },
      ),
      batchUpsert: vi.fn(
        async (request: {
          data: Array<{
            email: string;
            first_name?: string | null;
            last_name?: string | null;
            unsubscribed?: boolean | null;
          }>;
        }) => {
          calls.push({ method: "batchUpsert", args: [request] });
          let created = 0;
          let updated = 0;
          const data = request.data.map((input, position) => {
            const existing = records.get(input.email);
            const outcome = existing === undefined ? "created" : "updated";
            const contact =
              existing === undefined
                ? createRecord(input.email, input)
                : applyUpdate(existing, input);
            if (existing === undefined) {
              created += 1;
              records.set(input.email, contact);
            } else {
              updated += 1;
            }
            return {
              position,
              email: input.email,
              outcome,
              ...(options.omitBatchContact === true && position === 1 ? {} : { contact }),
            };
          });
          return { object: "list", created, updated, failed: 0, data };
        },
      ),
      delete: vi.fn(async (email: string) => {
        calls.push({ method: "delete", args: [email] });
        if (!records.has(email)) throw notFound();
        records.delete(email);
        return { message: "deleted" };
      }),
    },
  };
  return {
    batchEmail,
    batchRequest: {
      data: [
        { email: primaryEmail, last_name: "Batch updated" },
        { email: batchEmail, first_name: "Batch created" },
      ] as const,
    },
    calls,
    client,
    createRequest: { email: primaryEmail, first_name: "Primary" },
    primaryEmail,
    records,
    updateRequest: { first_name: "Updated", unsubscribed: true },
  };
}

function apiKeyClientFixture(options: { malformedSecondarySecret?: boolean } = {}) {
  const primaryId = "11111111-1111-4111-8111-111111111111";
  const secondaryId = "22222222-2222-4222-8222-222222222222";
  const primarySecret = `aha-sk-${"P".repeat(64)}`;
  const secondarySecret = `aha-sk-${"S".repeat(64)}`;
  const records = new Map<
    string,
    { id: string; label: string; scopes: string[]; ip_allow_list: string[] }
  >();
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  let createCount = 0;
  const list = vi.fn(async (params: { limit: number; after?: string; before?: string }) => ({
    object: "list" as const,
    data: [...records.values()],
    pagination: { has_more: false, next_cursor: null, prev_cursor: null },
    params,
  }));
  const iterate = vi.fn(async function* (params: {
    limit: number;
    after?: string;
    before?: string;
  }) {
    for (const record of records.values()) yield { ...record, params };
  });
  const create = vi.fn(
    async (request: { label: string; scopes: readonly string[]; ip_allow_list: readonly [] }) => {
      createCount += 1;
      const id = createCount === 1 ? primaryId : secondaryId;
      const record = {
        id,
        label: request.label,
        scopes: [...request.scopes],
        ip_allow_list: [],
      };
      records.set(id, record);
      if (createCount === 2 && options.malformedSecondarySecret === true) return { ...record };
      return {
        ...record,
        secret_key: createCount === 1 ? primarySecret : secondarySecret,
      };
    },
  );
  const get = vi.fn(async (id: string) => {
    const record = records.get(id);
    if (record === undefined) throw notFound();
    return { ...record, ip_allow_list: [...record.ip_allow_list] };
  });
  const update = vi.fn(
    async (id: string, request: { label?: string; ip_allow_list?: readonly string[] | null }) => {
      const record = records.get(id);
      if (record === undefined) throw notFound();
      if (request.label !== undefined) record.label = request.label;
      if (Array.isArray(request.ip_allow_list)) {
        record.ip_allow_list = [
          ...new Set(
            request.ip_allow_list.map((entry) => (entry.includes("/") ? entry : `${entry}/32`)),
          ),
        ];
      }
      return { ...record, ip_allow_list: [...record.ip_allow_list] };
    },
  );
  const deleteKey = vi.fn(async (id: string) => {
    if (!records.delete(id)) throw notFound();
    return { message: "deleted" };
  });
  const client: APIKeyLiveClient = {
    apiKeys: { list, iterate, create, get, update, delete: deleteKey },
  };
  const selfUpdate = vi.fn(async (_id: string, _request: { ip_allow_list: readonly string[] }) => {
    throw Object.assign(new Error("self-lockout prevented"), { status: 409 });
  });
  const createSecondaryClient = vi.fn(
    (_secret: string): APIKeyLiveClient => ({
      apiKeys: {
        ...client.apiKeys,
        update: selfUpdate,
      },
    }),
  );
  return {
    client,
    createSecondaryClient,
    primaryId,
    primarySecret,
    records,
    secondaryId,
    secondarySecret,
    selfUpdate,
  };
}

function routeClientFixture(options: { malformedSecret?: boolean } = {}) {
  const existingDomain = "route-existing.example";
  const replacementDomain = "route-replacement.example";
  const existingRecipient = `inbound@${existingDomain}`;
  const replacementRecipient = `replacement@${replacementDomain}`;
  const routeId = "33333333-3333-4333-8333-333333333333";
  const routeSecret = `aha-route-${"R".repeat(64)}`;
  const authorizationChecks: string[] = [];
  let record:
    | {
        id: string;
        name: string;
        url: string;
        recipient: string;
      }
    | undefined;
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const list = vi.fn(
    async (params: { domain: string; limit: number; after?: string; before?: string }) => {
      if (params.domain !== existingDomain) {
        throw Object.assign(new Error("scoped route list requires domain"), { status: 403 });
      }
      authorizationChecks.push("list:query.domain");
      return {
        object: "list" as const,
        data: record === undefined ? [] : [record],
        pagination: { has_more: false, next_cursor: null, prev_cursor: null },
      };
    },
  );
  const iterate = vi.fn(async function* (params: {
    domain: string;
    limit: number;
    after?: string;
    before?: string;
  }) {
    if (params.domain !== existingDomain) {
      throw Object.assign(new Error("scoped route iterator requires domain"), { status: 403 });
    }
    if (record !== undefined) yield { ...record };
  });
  const create = vi.fn(async (request: { name: string; url: string; recipient: string }) => {
    if (!request.recipient.endsWith(`@${existingDomain}`)) {
      throw Object.assign(new Error("route recipient is not authorized"), { status: 403 });
    }
    authorizationChecks.push("create:body.recipient");
    record = { id: routeId, ...request };
    return {
      ...record,
      ...(options.malformedSecret === true ? {} : { secret: routeSecret }),
    };
  });
  const get = vi.fn(async (id: string) => {
    if (record === undefined || id !== record.id) throw notFound();
    return { ...record };
  });
  const update = vi.fn(
    async (id: string, request: { name: string; url: string; recipient: string }) => {
      if (record === undefined || id !== record.id) throw notFound();
      if (
        !record.recipient.endsWith(`@${existingDomain}`) ||
        !request.recipient.endsWith(`@${replacementDomain}`)
      ) {
        throw Object.assign(new Error("route recipient transition is not authorized"), {
          status: 403,
        });
      }
      authorizationChecks.push("update:existing.recipient");
      authorizationChecks.push("update:body.recipient");
      record = { ...record, ...request };
      return { ...record };
    },
  );
  const deleteRoute = vi.fn(async (id: string) => {
    if (record === undefined || id !== record.id) throw notFound();
    record = undefined;
    return { message: "deleted" };
  });
  const client: RouteLiveClient = {
    routes: { list, iterate, create, get, update, delete: deleteRoute },
  };
  return {
    authorizationChecks,
    client,
    createRequest: {
      name: "Live route",
      url: "https://example.test/route",
      recipient: existingRecipient,
    },
    existingDomain,
    existingRecipient,
    getRoute: get,
    replacementDomain,
    replacementRecipient,
    routeId,
    routeSecret,
    updateRequest: {
      name: "Updated live route",
      url: "https://example.test/route-updated",
      recipient: replacementRecipient,
    },
  };
}

function webhookClientFixture(options: { malformedSecret?: boolean } = {}) {
  const existingDomains = ["webhook-existing.example", "webhook-second.example"] as const;
  const newlySuppliedDomains = ["webhook-new.example", "webhook-newer.example"] as const;
  const webhookId = "44444444-4444-4444-8444-444444444444";
  const webhookSecret = `aha-webhook-${"W".repeat(64)}`;
  const authorizationChecks: string[] = [];
  let record:
    | {
        id: string;
        name: string;
        url: string;
        scope: "global" | "scoped";
        domains: string[];
      }
    | undefined;
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const list = vi.fn(async (_params: { limit: number; after?: string; before?: string }) => ({
    object: "list" as const,
    data: record === undefined ? [] : [{ ...record, domains: [...record.domains] }],
    pagination: { has_more: false, next_cursor: null, prev_cursor: null },
  }));
  const iterate = vi.fn(async function* (_params: {
    limit: number;
    after?: string;
    before?: string;
  }) {
    if (record !== undefined) yield { ...record, domains: [...record.domains] };
  });
  const create = vi.fn(
    async (request: { name: string; url: string; scope: "scoped"; domains: readonly string[] }) => {
      for (const domain of request.domains) {
        if (!existingDomains.includes(domain as (typeof existingDomains)[number])) {
          throw Object.assign(new Error("webhook domain is not authorized"), { status: 403 });
        }
        authorizationChecks.push(`create:body.domains:${domain}`);
      }
      record = {
        id: webhookId,
        ...request,
        domains: [...request.domains],
      };
      return {
        ...record,
        ...(options.malformedSecret === true ? {} : { secret: webhookSecret }),
      };
    },
  );
  const get = vi.fn(async (id: string) => {
    if (record === undefined || id !== record.id) throw notFound();
    return { ...record, domains: [...record.domains] };
  });
  const update = vi.fn(
    async (
      id: string,
      request: {
        name?: string;
        url?: string;
        scope?: "global" | "scoped";
        domains?: readonly string[];
      },
    ) => {
      if (record === undefined || id !== record.id) throw notFound();
      for (const domain of record.domains) {
        authorizationChecks.push(`update:existing.domains:${domain}`);
      }
      if (request.scope === "global") {
        authorizationChecks.push("update:global-role");
        record = { ...record, ...request, scope: "global", domains: [] };
      } else {
        for (const domain of request.domains ?? []) {
          if (!newlySuppliedDomains.includes(domain as (typeof newlySuppliedDomains)[number])) {
            throw Object.assign(new Error("new webhook domain is not authorized"), { status: 403 });
          }
          authorizationChecks.push(`update:body.domains:${domain}`);
        }
        record = {
          ...record,
          ...request,
          domains: request.domains === undefined ? record.domains : [...request.domains],
        };
      }
      if (record === undefined) throw notFound();
      return { ...record, domains: [...record.domains] };
    },
  );
  const deleteWebhook = vi.fn(async (id: string) => {
    if (record === undefined || id !== record.id) throw notFound();
    record = undefined;
    return { message: "deleted" };
  });
  const client: WebhookLiveClient = {
    webhooks: { list, iterate, create, get, update, delete: deleteWebhook },
  };
  return {
    authorizationChecks,
    client,
    createRequest: {
      name: "Live configured webhook",
      url: "https://example.test/configured-webhook",
      scope: "scoped" as const,
      domains: existingDomains,
      on_delivered: true,
    },
    existingDomains,
    getWebhook: get,
    newlySuppliedDomains,
    updateRequest: {
      name: "Updated live configured webhook",
      scope: "scoped" as const,
      domains: newlySuppliedDomains,
    },
    webhookId,
    webhookSecret,
  };
}

function smtpCredentialClientFixture(
  options: {
    malformedPasswordScope?: "global" | "scoped";
    preserveGlobalDomains?: boolean;
  } = {},
) {
  const controlledDomains = ["smtp-one.example", "smtp-two.example"] as const;
  const scopedCredentialId = "55555555-5555-4555-8555-555555555555";
  const globalCredentialId = "66666666-6666-4666-8666-666666666666";
  const scopedPassword = `aha-smtp-${"S".repeat(64)}`;
  const globalPassword = `aha-smtp-${"G".repeat(64)}`;
  const authorizationChecks: string[] = [];
  const records = new Map<
    string,
    {
      id: string;
      name: string;
      sandbox: boolean;
      scope: "global" | "scoped";
      domains: string[];
    }
  >();
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const list = vi.fn(async (_params: { limit: number; after?: string; before?: string }) => ({
    object: "list" as const,
    data: [...records.values()].map((record) => ({ ...record, domains: [...record.domains] })),
    pagination: { has_more: false, next_cursor: null, prev_cursor: null },
  }));
  const iterate = vi.fn(async function* (_params: {
    limit: number;
    after?: string;
    before?: string;
  }) {
    for (const record of records.values()) {
      yield { ...record, domains: [...record.domains] };
    }
  });
  const create = vi.fn(
    async (request: {
      name: string;
      sandbox?: boolean;
      scope: "global" | "scoped";
      domains: readonly string[];
    }) => {
      if (request.scope === "scoped") {
        for (const domain of request.domains) {
          if (!controlledDomains.includes(domain as (typeof controlledDomains)[number])) {
            throw Object.assign(new Error("SMTP domain is not authorized"), { status: 403 });
          }
          authorizationChecks.push(`create:body.domains:${domain}`);
        }
      } else {
        authorizationChecks.push("create:global-role");
      }
      const id = request.scope === "scoped" ? scopedCredentialId : globalCredentialId;
      const domains =
        request.scope === "scoped" || options.preserveGlobalDomains === true
          ? [...request.domains]
          : [];
      const record = {
        id,
        name: request.name,
        sandbox: request.sandbox ?? false,
        scope: request.scope,
        domains,
      };
      records.set(id, record);
      const password = request.scope === "scoped" ? scopedPassword : globalPassword;
      return {
        ...record,
        ...(options.malformedPasswordScope === request.scope ? {} : { password }),
      };
    },
  );
  const get = vi.fn(async (id: string) => {
    const record = records.get(id);
    if (record === undefined) throw notFound();
    return { ...record, domains: [...record.domains] };
  });
  const deleteCredential = vi.fn(async (id: string) => {
    if (!records.delete(id)) throw notFound();
    return { message: "deleted" };
  });
  const client: SMTPCredentialLiveClient = {
    smtpCredentials: { list, iterate, create, get, delete: deleteCredential },
  };
  return {
    authorizationChecks,
    client,
    controlledDomains,
    getCredential: get,
    globalCredentialId,
    globalCreateRequest: {
      name: "Live global SMTP credential",
      sandbox: true,
      scope: "global" as const,
      domains: controlledDomains,
    },
    globalPassword,
    records,
    scopedCredentialId,
    scopedCreateRequest: {
      name: "Live scoped SMTP credential",
      sandbox: true,
      scope: "scoped" as const,
      domains: controlledDomains,
    },
    scopedPassword,
  };
}

function accountClientFixture(
  options: {
    failMutation?: boolean;
    failRestoration?: boolean;
    failMemberCleanup?: boolean;
    malformedMemberResult?: boolean;
  } = {},
) {
  const accountId = "77777777-7777-4777-8777-777777777777";
  const memberId = "88888888-8888-4888-8888-888888888888";
  const disposableMailbox = "sdk-live-disposable@example.test";
  const priorState = {
    name: "Disposable live account",
    website: "https://prior.example.test",
    about: "Prior disposable account state",
    track_opens: true,
    track_clicks: false,
    reject_bad_recipients: true,
    reject_mistyped_recipients: false,
    message_metadata_retention: 14,
    message_data_retention: 7,
  };
  const account = {
    object: "account" as const,
    id: accountId,
    parent_account_id: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    owner_id: "99999999-9999-4999-8999-999999999999",
    ...priorState,
  };
  const calls: string[] = [];
  const updateRequests: Array<Record<string, unknown>> = [];
  const members = new Map<
    string,
    {
      created_at: string;
      updated_at: string;
      user_id: string;
      account_id: string;
      role: "Developer" | "Analyst";
    }
  >();
  let updateCalls = 0;
  let removeCalls = 0;
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const get = vi.fn(async () => {
    calls.push("get");
    return { ...account };
  });
  const update = vi.fn(async (request: Record<string, unknown>) => {
    calls.push("update");
    updateCalls += 1;
    updateRequests.push({ ...request });
    if (options.failMutation === true && updateCalls === 1) {
      throw Object.assign(new Error("mutation failed"), { status: 500 });
    }
    if (options.failRestoration === true && updateCalls === 2) {
      throw Object.assign(new Error("restoration failed"), { status: 500 });
    }
    Object.assign(account, request);
    return { ...account };
  });
  const listMembers = vi.fn(async () => {
    calls.push("listMembers");
    return {
      object: "list" as const,
      data: [...members.values()].map((member) => ({ ...member })),
    };
  });
  const addMember = vi.fn(
    async (request: { email: string; name?: string; role: "Developer" | "Analyst" }) => {
      calls.push("addMember");
      if (request.email !== disposableMailbox) throw new Error("unexpected mailbox");
      const relationship = {
        created_at: "2026-01-02T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
        user_id: memberId,
        account_id: accountId,
        role: request.role,
      };
      members.set(memberId, relationship);
      return {
        ...relationship,
        ...(options.malformedMemberResult === true ? { role: "Analyst" as const } : {}),
      };
    },
  );
  const removeMember = vi.fn(async (userId: string) => {
    calls.push("removeMember");
    removeCalls += 1;
    if (options.failMemberCleanup === true && removeCalls === 2) {
      throw Object.assign(new Error("member cleanup failed"), { status: 500 });
    }
    if (!members.delete(userId)) throw notFound();
    return { message: "removed" };
  });
  const client: AccountLiveClient = {
    accountId,
    accounts: { get, update, listMembers, addMember, removeMember },
  };
  return {
    account,
    accountId,
    calls,
    client,
    disposableMailbox,
    memberId,
    memberRequest: {
      email: disposableMailbox,
      name: "Disposable SDK invite",
      role: "Developer" as const,
    },
    members,
    priorState,
    updateRequest: { track_opens: false, track_clicks: true },
    updateRequests,
  };
}

function suppressionClientFixture(
  options: { failCleanup?: boolean; malformedCreate?: "create" | "wipe" } = {},
) {
  const disposableDomain = "sdk-live-suppressions.example.test";
  const createRequest = {
    email: "delete-fixture@example.test",
    domain: disposableDomain,
    reason: "SDK live delete fixture",
    expires_at: "2030-01-01T00:00:00.000Z",
  };
  const wipeCreateRequest = {
    email: "wipe-fixture@example.test",
    domain: disposableDomain,
    reason: "SDK live wipe fixture",
    expires_at: "2030-01-02T00:00:00.000Z",
  };
  const outside = {
    object: "suppression" as const,
    id: "99999999-9999-4999-8999-999999999999",
    created_at: "2026-01-01T00:00:00.000Z",
    email: "outside@example.test",
    domain: "outside.example.test",
    reason: "Existing unrelated suppression",
    expires_at: "2030-01-03T00:00:00.000Z",
  };
  const records = new Map([[`${outside.email}|${outside.domain}`, outside]]);
  const calls: string[] = [];
  let createCalls = 0;
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const select = (params: { email?: string; domain?: string }) =>
    [...records.values()].filter(
      (entry) =>
        (params.email === undefined || entry.email === params.email) &&
        (params.domain === undefined || entry.domain === params.domain),
    );
  const list = vi.fn(
    async (params: {
      limit: number;
      after?: string;
      before?: string;
      email?: string;
      domain?: string;
    }) => {
      calls.push(`list:${JSON.stringify(params)}`);
      return {
        object: "list" as const,
        data: select(params).slice(0, params.limit),
        pagination: { has_more: false },
      };
    },
  );
  const iterate = vi.fn(async function* (params: {
    limit: number;
    after?: string;
    before?: string;
  }) {
    calls.push(`iterate:${JSON.stringify(params)}`);
    for (const entry of select({}).slice(0, params.limit)) yield entry;
  });
  const create = vi.fn(
    async (request: { email: string; domain?: string; reason?: string; expires_at: string }) => {
      calls.push(`create:${request.email}`);
      createCalls += 1;
      const record = {
        object: "suppression" as const,
        id: `${createCalls}1111111-1111-4111-8111-111111111111`.slice(0, 36),
        created_at: "2026-01-01T00:00:00.000Z",
        email: request.email,
        domain: request.domain ?? "",
        reason: request.reason ?? "",
        expires_at: request.expires_at,
      };
      records.set(`${record.email}|${record.domain}`, record);
      const malformed =
        (createCalls === 1 && options.malformedCreate === "create") ||
        (createCalls === 2 && options.malformedCreate === "wipe");
      return {
        object: "list" as const,
        data: malformed ? [] : [record],
      };
    },
  );
  const deleteSuppression = vi.fn(async (params: { email: string; domain?: string }) => {
    calls.push(`delete:${params.email}`);
    const key = `${params.email}|${params.domain ?? ""}`;
    if (
      !records.has(key) &&
      options.failCleanup === true &&
      params.email === wipeCreateRequest.email
    ) {
      throw Object.assign(new Error("cleanup verification failed"), { status: 500 });
    }
    if (!records.delete(key)) throw notFound();
    return { message: "deleted" };
  });
  const wipe = vi.fn(async (params: { domain?: string }) => {
    calls.push(`wipe:${params.domain ?? ""}`);
    for (const [key, entry] of records) {
      if (params.domain === undefined || entry.domain === params.domain) records.delete(key);
    }
    return { message: "wiped" };
  });
  const client: SuppressionLiveClient = {
    suppressions: { list, iterate, create, delete: deleteSuppression, wipe },
  };
  return {
    calls,
    client,
    createRequest,
    disposableDomain,
    outside,
    records,
    wipeCreateRequest,
  };
}

function subAccountClientFixture(
  options: {
    failCleanup?: boolean;
    malformedCreate?: boolean;
    unsafeUsage?: boolean;
    unpauseFailure?: unknown;
    unpauseResult?: unknown;
  } = {},
) {
  const accountId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const childId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const existingId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const createRequest = {
    name: "Disposable SDK child",
    website: "sdk-live-child.example.test",
    monthly_credit: 50_000,
  };
  const updateRequest = {
    name: "Updated disposable SDK child",
    monthly_credit: 75_000,
  };
  const suspendRequest = { reason: "SDK live lifecycle verification" };
  const absentDomain = "absent-child-domain.example.test";
  const record = (id: string, name: string, website: string) => ({
    object: "sub_account" as const,
    id,
    parent_account_id: accountId,
    created_at: "2026-01-01T00:00:00.000Z",
    name,
    website,
    status: "active" as "active" | "suspended",
    monthly_credit: 0,
    domain_count: 0,
    member_count: 0,
    last_activity_at: null,
  });
  const records = new Map([
    [existingId, record(existingId, "Existing child", "existing-child.example.test")],
  ]);
  const calls: string[] = [];
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const list = vi.fn(async (params: { limit: number; after?: string; before?: string }) => {
    calls.push(`list:${JSON.stringify(params)}`);
    return {
      object: "list" as const,
      data: [...records.values()].slice(0, params.limit).map((entry) => ({ ...entry })),
      pagination: { has_more: false },
    };
  });
  const iterate = vi.fn(async function* (params: {
    limit: number;
    after?: string;
    before?: string;
  }) {
    calls.push(`iterate:${JSON.stringify(params)}`);
    for (const entry of [...records.values()].slice(0, params.limit)) yield { ...entry };
  });
  const create = vi.fn(async (request: typeof createRequest) => {
    calls.push("create");
    const created = {
      ...record(childId, request.name, request.website),
      monthly_credit: request.monthly_credit,
      ...(options.malformedCreate === true ? { status: "suspended" as const } : {}),
    };
    records.set(childId, { ...created });
    return { ...created };
  });
  const usage = vi.fn(async () => {
    calls.push("usage");
    return {
      billing_period: {
        start: "2026-01-01T00:00:00.000Z",
        end: "2026-02-01T00:00:00.000Z",
      },
      currency: "usd",
      allocation_method: "proportional" as const,
      allocation_note: "Proportional pooled usage.",
      parent: {
        account_id: accountId,
        reception_count: options.unsafeUsage === true ? Number.MAX_SAFE_INTEGER + 1 : 10,
        allocated_cost: 1,
      },
      sub_accounts: [...records.values()].map((entry) => ({
        account_id: entry.id,
        name: entry.name,
        reception_count: 5,
        allocated_cost: 0.5,
      })),
      removed_sub_accounts: { reception_count: 0, allocated_cost: 0 },
      total: { reception_count: 15, allocated_cost: 1.5 },
    };
  });
  const get = vi.fn(async (id: string) => {
    calls.push("get");
    const child = records.get(id);
    if (child === undefined) throw notFound();
    return { ...child };
  });
  const update = vi.fn(async (id: string, request: typeof updateRequest) => {
    calls.push("update");
    const child = records.get(id);
    if (child === undefined) throw notFound();
    Object.assign(child, request);
    return { ...child };
  });
  const deleteSubAccount = vi.fn(async (id: string) => {
    calls.push("delete");
    if (!records.delete(id)) {
      if (options.failCleanup === true && id === childId) {
        throw Object.assign(new Error("cleanup failed"), { status: 500 });
      }
      throw notFound();
    }
    return { message: "deleted" };
  });
  const suspend = vi.fn(async (id: string, request: typeof suspendRequest) => {
    calls.push(`suspend:${request.reason}`);
    const child = records.get(id);
    if (child === undefined) throw notFound();
    child.status = "suspended";
    return { ...child };
  });
  const unsuspend = vi.fn(async (id: string) => {
    calls.push("unsuspend");
    const child = records.get(id);
    if (child === undefined) throw notFound();
    child.status = "active";
    return { ...child };
  });
  const unpauseDomain = vi.fn(async (id: string, domain: string) => {
    calls.push(`unpauseDomain:${domain}`);
    if (!records.has(id)) throw notFound();
    if (Object.hasOwn(options, "unpauseFailure")) throw options.unpauseFailure;
    if (Object.hasOwn(options, "unpauseResult")) return options.unpauseResult;
    throw Object.assign(new Error("domain not found"), {
      status: 404,
      body: { message: "domain not found" },
    });
  });
  const client: SubAccountLiveClient = {
    accountId,
    subAccounts: {
      list,
      iterate,
      create,
      usage,
      get,
      update,
      delete: deleteSubAccount,
      suspend,
      unsuspend,
      unpauseDomain,
    },
  };
  return {
    absentDomain,
    accountId,
    calls,
    childId,
    client,
    createRequest,
    records,
    suspendRequest,
    updateRequest,
  };
}

function subAccountAPIKeyClientFixture(
  options: {
    ignoredUpdateField?: "ip_allow_list" | "scopes";
    malformedSecret?: boolean;
    subAccountId?: string;
  } = {},
) {
  const subAccountId = options.subAccountId ?? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const keyId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const existingKeyId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const secret = "child-bootstrap-secret-material";
  const createRequest = {
    label: "Disposable child sender",
    scopes: ["messages:send:all"] as [string, ...string[]],
  };
  const updateRequest = { label: "Updated disposable child sender" };
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const scopeRecords = (id: string, scopes: readonly string[]) =>
    scopes.map((scope, index) => ({
      id: `scope-${index}`,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
      api_key_id: id,
      scope,
      domain_id: null,
    }));
  const record = (id: string, label: string, scopes: readonly string[]) => ({
    object: "api_key" as const,
    id,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    last_used_at: null,
    account_id: subAccountId,
    label,
    public_key: `public-${id}`,
    scopes: scopeRecords(id, scopes),
    ip_allow_list: [] as string[],
  });
  const records = new Map([
    [existingKeyId, record(existingKeyId, "Existing child key", ["messages:send:all"])],
  ]);
  const notFound = () => Object.assign(new Error("not found"), { status: 404 });
  const list = vi.fn(
    async (
      receivedSubAccountId: string,
      params: { limit: number; after?: string; before?: string },
    ) => {
      calls.push({ method: "list", args: [receivedSubAccountId, params] });
      return {
        object: "list" as const,
        data: [...records.values()].slice(0, params.limit).map((entry) => ({ ...entry })),
        pagination: { has_more: false },
      };
    },
  );
  const iterate = vi.fn(async function* (
    receivedSubAccountId: string,
    params: { limit: number; after?: string; before?: string },
  ) {
    calls.push({ method: "iterate", args: [receivedSubAccountId, params] });
    for (const entry of [...records.values()].slice(0, params.limit)) yield { ...entry };
  });
  const create = vi.fn(
    async (
      receivedSubAccountId: string,
      request: { label: string; scopes: readonly string[]; ip_allow_list?: readonly string[] },
    ) => {
      calls.push({ method: "create", args: [receivedSubAccountId, request] });
      const created = record(keyId, request.label, request.scopes);
      records.set(keyId, created);
      return {
        ...created,
        ...(options.malformedSecret === true ? {} : { secret_key: secret }),
      };
    },
  );
  const get = vi.fn(async (receivedSubAccountId: string, receivedKeyId: string) => {
    calls.push({ method: "get", args: [receivedSubAccountId, receivedKeyId] });
    const entry = records.get(receivedKeyId);
    if (entry === undefined) throw notFound();
    return { ...entry };
  });
  const update = vi.fn(
    async (
      receivedSubAccountId: string,
      receivedKeyId: string,
      request: {
        label?: string | null;
        scopes?: readonly string[] | null;
        ip_allow_list?: readonly string[] | null;
      },
    ) => {
      calls.push({ method: "update", args: [receivedSubAccountId, receivedKeyId, request] });
      const entry = records.get(receivedKeyId);
      if (entry === undefined) throw notFound();
      if (request.label !== undefined && request.label !== null) entry.label = request.label;
      if (
        request.scopes !== undefined &&
        request.scopes !== null &&
        options.ignoredUpdateField !== "scopes"
      ) {
        entry.scopes = scopeRecords(receivedKeyId, request.scopes);
      }
      if (
        request.ip_allow_list !== undefined &&
        request.ip_allow_list !== null &&
        options.ignoredUpdateField !== "ip_allow_list"
      ) {
        entry.ip_allow_list = [...request.ip_allow_list];
      }
      return { ...entry };
    },
  );
  const deleteKey = vi.fn(async (receivedSubAccountId: string, receivedKeyId: string) => {
    calls.push({ method: "delete", args: [receivedSubAccountId, receivedKeyId] });
    if (!records.delete(receivedKeyId)) throw notFound();
    return { message: "deleted" };
  });
  const client: SubAccountAPIKeyLiveClient = {
    subAccounts: { apiKeys: { list, iterate, create, get, update, delete: deleteKey } },
  };
  const ping = vi.fn(async () => ({ message: "pong" }));
  const createChildClient = vi.fn((receivedSecret: string, receivedAccountId: string) => ({
    accountId: receivedAccountId,
    ping,
  }));
  return {
    calls,
    client,
    createChildClient,
    createRequest,
    existingKeyId,
    keyId,
    ping,
    records,
    secret,
    subAccountId,
    updateRequest,
  };
}

afterAll(() => {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("live candidate foundation", () => {
  it("validates candidate and packaged profile artifacts without repository source inputs", () => {
    const fixture = candidateArtifacts();
    const candidate = inspectFixture();

    expect(candidate.manifest).toEqual(fixture.manifest);
    expect(candidate.manifestSha256).toBe(sha256Hex(fixture.manifestSource));
    expect(candidate.tarballSha256).toBe(sha256Hex(fixture.tarball));
    expect(candidate.package).toEqual({
      name: "@ahasend/sdk",
      version: "0.1.0-live-test",
    });
    expect(candidate.profile.operations).toHaveLength(154);
    expect(candidate.profile.iterators).toHaveLength(29);
    expect(candidate.registry.primary.size).toBe(154);
    expect(candidate.registry.iterators).toHaveLength(29);
    expect(Object.isFrozen(candidate.manifest)).toBe(true);
    expect(Object.isFrozen(candidate.manifest.contractSha256)).toBe(true);
    expect(Object.isFrozen(candidate.manifest.keysSha256)).toBe(true);
    expect(() => {
      (candidate.manifest.contractSha256 as Record<string, string>)["openapi.yaml"] = "a".repeat(
        64,
      );
    }).toThrow(TypeError);
    expect(() => {
      (candidate.manifest.keysSha256 as Record<string, string>)[
        "contracts/webhooks/captured/keys/route.key"
      ] = "b".repeat(64);
    }).toThrow(TypeError);
  });

  it("rejects changed candidate, profile, or detached digest bytes", () => {
    const fixture = candidateArtifacts();
    const inspect = (overrides: Partial<Parameters<typeof inspectLiveCandidate>[0]> = {}) =>
      inspectLiveCandidate({
        manifestSource: fixture.manifestSource,
        manifestSidecar: fixture.manifestSidecar,
        tarballSource: fixture.tarball,
        profileSource: fixture.profile.source,
        profileSidecar: fixture.profile.sidecar,
        packageManifestSource: fixture.packageManifestSource,
        ...overrides,
      });

    expect(() => inspect({ tarballSource: Buffer.from("changed") })).toThrow(
      "tarball does not match",
    );
    expect(() => inspect({ manifestSidecar: `${zeroHash}\n` })).toThrow(
      "manifest does not match its detached sidecar",
    );
    expect(() => inspect({ profileSidecar: `${zeroHash}\n` })).toThrow(
      "profile does not match its detached sidecar",
    );

    const otherProfile = structuredClone(profileFixture);
    otherProfile.operations[0]!.method = "changed";
    const otherArtifacts = profileArtifacts(otherProfile);
    expect(() =>
      inspect({
        profileSource: otherArtifacts.source,
        profileSidecar: otherArtifacts.sidecar,
      }),
    ).toThrow("profile does not match the candidate manifest");
  });

  it("extracts the operation profile and package identity from verified tarball bytes", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-archive-"));
    temporaryDirectories.push(directory);
    const packageRoot = resolve(directory, "staging/package");
    const metadataRoot = resolve(packageRoot, "dist/_metadata");
    mkdirSync(metadataRoot, { recursive: true });
    const profile = profileArtifacts();
    const packageManifestSource = canonicalizeJson({
      name: "@ahasend/sdk",
      version: "0.1.0-archive-test",
    });
    writeFileSync(resolve(metadataRoot, "operation-profile.json"), profile.source);
    writeFileSync(resolve(metadataRoot, "operation-profile.sha256"), profile.sidecar);
    writeFileSync(resolve(packageRoot, "package.json"), packageManifestSource);
    const tarballPath = resolve(directory, "candidate.tgz");
    execFileSync("tar", ["-czf", tarballPath, "-C", resolve(directory, "staging"), "package"]);

    const tarball = readFileSync(tarballPath);
    const manifestSource = canonicalizeJson(manifestFor(tarball, profile.digest));
    const manifestPath = resolve(directory, "candidate-manifest.json");
    const sidecarPath = resolve(directory, "candidate-manifest.sha256");
    writeFileSync(manifestPath, manifestSource);
    writeFileSync(sidecarPath, `${sha256Hex(manifestSource)}\n`);

    const candidate = await loadLiveCandidate({
      manifestPath,
      manifestSidecarPath: sidecarPath,
      tarballPath,
    });

    expect(candidate.package.version).toBe("0.1.0-archive-test");
    expect(candidate.profileSource).toEqual(profile.source);
    expect(candidate.profileSidecar).toEqual(profile.sidecar);
    expect(candidate.profile.operations).toHaveLength(154);
    expect(candidate.profile.iterators).toHaveLength(29);
  });

  it("installs an immutable copy only after all candidate artifacts verify", async () => {
    const fixture = candidateArtifacts();
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-install-"));
    temporaryDirectories.push(directory);
    const manifestPath = join(directory, "candidate-manifest.json");
    const sidecarPath = join(directory, "candidate-manifest.sha256");
    const tarballPath = join(directory, "candidate.tgz");
    const installDirectory = join(directory, "installed");
    writeFileSync(manifestPath, fixture.manifestSource);
    writeFileSync(sidecarPath, fixture.manifestSidecar);
    writeFileSync(tarballPath, fixture.tarball);

    const extractArchiveFile = vi.fn((_tarballPath: string, archivePath: string) => {
      if (archivePath === "dist/_metadata/operation-profile.json") return fixture.profile.source;
      if (archivePath === "dist/_metadata/operation-profile.sha256") return fixture.profile.sidecar;
      if (archivePath === "package.json") return fixture.packageManifestSource;
      throw new TypeError(`Unexpected archive path ${archivePath}`);
    });
    const runCommand = vi.fn(
      (_command: string, args: readonly string[], options: { cwd: string }) => {
        expect(options.cwd).toBe(resolve(installDirectory));
        expect(args.slice(-5)).toEqual([
          "install",
          "--ignore-scripts",
          "--no-package-lock",
          "--no-save",
          resolve(installDirectory, basename(tarballPath)),
        ]);
        const installedRoot = resolve(installDirectory, "node_modules/@ahasend/sdk");
        mkdirSync(resolve(installedRoot, "dist/_metadata"), { recursive: true });
        writeFileSync(resolve(installedRoot, "package.json"), fixture.packageManifestSource);
        writeFileSync(
          resolve(installedRoot, "dist/_metadata/operation-profile.json"),
          fixture.profile.source,
        );
        writeFileSync(
          resolve(installedRoot, "dist/_metadata/operation-profile.sha256"),
          fixture.profile.sidecar,
        );
      },
    );

    const installed = await installLiveCandidate({
      manifestPath,
      manifestSidecarPath: sidecarPath,
      tarballPath,
      installDirectory,
      extractArchiveFile,
      runCommand,
    });

    expect(runCommand).toHaveBeenCalledOnce();
    expect(readFileSync(resolve(installDirectory, basename(tarballPath)))).toEqual(fixture.tarball);
    expect(installed.profile.operations).toHaveLength(154);

    const badDirectory = join(directory, "bad-install");
    writeFileSync(tarballPath, Buffer.from("substituted after candidate creation"));
    const rejectedRunCommand = vi.fn();
    const extractionCalls = extractArchiveFile.mock.calls.length;
    await expect(
      installLiveCandidate({
        manifestPath,
        manifestSidecarPath: sidecarPath,
        tarballPath,
        installDirectory: badDirectory,
        extractArchiveFile,
        runCommand: rejectedRunCommand,
      }),
    ).rejects.toThrow("tarball does not match");
    expect(rejectedRunCommand).not.toHaveBeenCalled();
    expect(extractArchiveFile).toHaveBeenCalledTimes(extractionCalls);
  });
});

describe("live scenario inventory", () => {
  it("creates 154 primary scenarios and 29 attached iterator subcases from the profile", () => {
    const profile = inspectFixture().profile;
    const registry = createScenarioRegistry(
      profile,
      profile.operations.map(({ operationId }) => ({
        operationId,
        request: { fixture: operationId },
      })),
    );

    expect(registry.primary.size).toBe(154);
    expect(registry.iterators).toHaveLength(29);
    expect(new Set(registry.iterators.map(({ operationId }) => operationId))).toHaveLength(29);
    for (const iterator of registry.iterators) {
      // A list operation's iterator yields its items; email statistics yields whole pages.
      const expected =
        iterator.operationId === "getEmailStatistics"
          ? { primaryMethod: "emails", method: "emailsPages" }
          : { primaryMethod: "list", method: "iterate" };
      expect(iterator.method).toBe(expected.method);
      expect(iterator.primary).toBe(registry.primary.get(iterator.operationId));
      expect(iterator.primary.method).toBe(expected.primaryMethod);
      expect(iterator.primary.iterator).toMatchObject({
        operationId: iterator.operationId,
        method: expected.method,
      });
    }

    const mutablePrimary = registry.primary as unknown as Map<string, unknown>;
    expect(Object.isFrozen(registry.primary)).toBe(true);
    expect(() => mutablePrimary.delete(profile.operations[0]!.operationId)).toThrow();
    expect(() => mutablePrimary.set("orphan", {})).toThrow();
    expect(registry.primary.size).toBe(154);
  });

  it("rejects missing, orphaned, duplicate, and mapping-redefining scenarios", () => {
    const profile = inspectFixture().profile;
    const scenarios = profile.operations.map(({ operationId }) => ({ operationId }));

    expect(() => createScenarioRegistry(profile, scenarios.slice(1))).toThrow(
      "registry mismatch: missing",
    );
    expect(() =>
      createScenarioRegistry(profile, [...scenarios.slice(1), { operationId: "orphan" }]),
    ).toThrow(/missing .+ orphaned/u);
    expect(() => createScenarioRegistry(profile, [...scenarios, scenarios[0]!])).toThrow(
      "duplicate operationId",
    );
    expect(() =>
      createScenarioRegistry(profile, [
        { ...scenarios[0]!, facade: "substituted" },
        ...scenarios.slice(1),
      ]),
    ).toThrow("cannot redefine facade mappings");
  });

  it("rejects duplicate and incorrectly linked iterator mappings", () => {
    const duplicate = structuredClone(profileFixture);
    duplicate.iterators[1] = structuredClone(duplicate.iterators[0]!);
    const duplicateArtifacts = profileArtifacts(duplicate);
    expect(() =>
      validatePackagedLiveProfile({
        profileSource: duplicateArtifacts.source,
        profileSidecar: duplicateArtifacts.sidecar,
        expectedProfileSha256: duplicateArtifacts.digest,
      }),
    ).toThrow("duplicate operationId");

    const detached = structuredClone(profileFixture);
    detached.iterators[0]!.facade = "domains";
    const detachedArtifacts = profileArtifacts(detached);
    expect(() =>
      validatePackagedLiveProfile({
        profileSource: detachedArtifacts.source,
        profileSidecar: detachedArtifacts.sidecar,
        expectedProfileSha256: detachedArtifacts.digest,
      }),
    ).toThrow("must attach to its corresponding list-operation");

    const pagesOfList = structuredClone(profileFixture);
    pagesOfList.iterators[0]!.method = "listPages";
    const pagesOfListArtifacts = profileArtifacts(pagesOfList);
    expect(() =>
      validatePackagedLiveProfile({
        profileSource: pagesOfListArtifacts.source,
        profileSidecar: pagesOfListArtifacts.sidecar,
        expectedProfileSha256: pagesOfListArtifacts.digest,
      }),
    ).toThrow("must attach to its corresponding list-operation");

    const misnamedPages = structuredClone(profileFixture);
    const emailsPages = misnamedPages.iterators.find(
      ({ operationId }) => operationId === "getEmailStatistics",
    )!;
    emailsPages.method = "iterate";
    const misnamedPagesArtifacts = profileArtifacts(misnamedPages);
    expect(() =>
      validatePackagedLiveProfile({
        profileSource: misnamedPagesArtifacts.source,
        profileSidecar: misnamedPagesArtifacts.sidecar,
        expectedProfileSha256: misnamedPagesArtifacts.digest,
      }),
    ).toThrow("or to its primary mapping as emailsPages");
  });

  it("registers exactly one executable scenario for every packaged domain primary", () => {
    const profile = inspectFixture().profile;
    const fixture = domainClientFixture();
    const registry = createDomainScenarioRegistry({
      profile,
      client: fixture.client,
      createRequest: { domain: fixture.domain },
    });
    const domainEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "domains",
    );

    expect(domainEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "checkDomainDNS",
        "createDomain",
        "deleteDomain",
        "getDomain",
        "getDomains",
        "updateDomain",
      ].sort(),
    );
    expect(domainEntries).toHaveLength(6);
    expect(domainEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, DomainLiveClient>>().toEqualTypeOf<true>();
  });

  it("dispatches domain lifecycle calls through the authenticated packaged mappings", async () => {
    const candidate = inspectFixture();
    const fixture = domainClientFixture();
    const domains = fixture.client.domains;
    const packagedMethods = {
      packagedCreate: vi.fn(() => domains.create()),
      packagedGet: vi.fn(() => domains.get()),
      packagedUpdate: vi.fn(() => domains.update()),
      packagedCheckDns: vi.fn(() => domains.checkDns()),
      packagedDelete: vi.fn(() => domains.delete()),
    };
    Object.assign(domains, packagedMethods);
    const mappedMethods = new Map([
      ["createDomain", "packagedCreate"],
      ["getDomain", "packagedGet"],
      ["updateDomain", "packagedUpdate"],
      ["checkDomainDNS", "packagedCheckDns"],
      ["deleteDomain", "packagedDelete"],
    ]);
    const profile = {
      ...candidate.profile,
      operations: candidate.profile.operations.map((mapping) => ({
        ...mapping,
        method: mappedMethods.get(mapping.operationId) ?? mapping.method,
      })),
    };
    const registry = createDomainScenarioRegistry({
      profile,
      client: fixture.client,
      createRequest: { domain: fixture.domain },
    });

    const result = await runDomainLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(packagedMethods.packagedCreate).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedGet).toHaveBeenCalledTimes(2);
    expect(packagedMethods.packagedUpdate).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedCheckDns).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedDelete).toHaveBeenCalledTimes(2);
  });

  it("records the domain iterator as one linked subcase without a second primary", async () => {
    const candidate = inspectFixture();
    const fixture = domainClientFixture();
    const registry = createDomainScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      createRequest: { domain: fixture.domain },
    });

    const result = await runDomainLiveScenarios(registry);
    const listResults = result.operationResults.filter(
      ({ operationId }) => operationId === "getDomains",
    );

    expect(result.failure).toBeNull();
    expect(listResults).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getDomains",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 1 },
      },
    ]);
    expect(registry.primary.get("getDomains")?.iterator).toMatchObject({
      operationId: "getDomains",
      method: "iterate",
    });
  });

  it("uses a positive limit and only the selected domain cursor direction", async () => {
    const fixture = domainClientFixture();
    const registry = createDomainScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createRequest: { domain: fixture.domain },
      pagination: { limit: 2, after: "next-page" },
    });

    await runDomainLiveScenarios(registry);

    expect(fixture.client.domains.list).toHaveBeenCalledWith({
      limit: 2,
      after: "next-page",
    });
    expect(fixture.client.domains.iterate).toHaveBeenCalledWith({
      limit: 2,
      after: "next-page",
    });
    expect(fixture.client.domains.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ before: expect.anything() }),
    );
  });

  it("checks the sending type and pause state the domain lifecycle reads back", async () => {
    const fixture = domainClientFixture();
    const result = await runDomainLiveScenarios(
      createDomainScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: { domain: fixture.domain },
        updateRequest: { tracking_subdomain: "live", sending_type: "marketing" },
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.domains.update).toHaveBeenCalledWith(fixture.domain, {
      tracking_subdomain: "live",
      sending_type: "marketing",
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createDomain"),
    ).toMatchObject({
      evidence: { created: true, paused: false, sendingType: "transactional" },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "updateDomain"),
    ).toMatchObject({ evidence: { matched: true, sendingType: "marketing" } });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "getDomains"),
    ).toMatchObject({ evidence: { sendingTypeFilterVerified: true } });
    expect(fixture.client.domains.list).toHaveBeenCalledWith({
      limit: 1,
      sending_type: "transactional",
    });

    expect(() =>
      createDomainScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: { domain: fixture.domain },
        updateRequest: { sending_type: "bulk" as "marketing" },
      }),
    ).toThrow("sending_type must be transactional or marketing");
  });

  it("fails the domain lifecycle against a server that does not return the sending type", async () => {
    const fixture = domainClientFixture({ oldShape: true });
    const result = await runDomainLiveScenarios(
      createDomainScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: { domain: fixture.domain },
      }),
    );

    expect(result.failure).toEqual({ phase: "operation", operationId: "createDomain" });
    expect((result.failure as unknown as { error: unknown }).error).toMatchObject({
      message: "Domain create scenario response must report sending_type transactional.",
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify domain fixture", status: "passed" },
    ]);
  });

  it("registers every contact primary and links its iterator to the packaged list mapping", () => {
    const fixture = contactClientFixture();
    const registry = createContactScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      batchRequest: fixture.batchRequest,
    });
    const contactEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "contacts",
    );

    expect(contactEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "batchUpsertContacts",
        "createContact",
        "deleteContact",
        "getContact",
        "getContacts",
        "updateContact",
      ].sort(),
    );
    expect(contactEntries).toHaveLength(6);
    expect(contactEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.iterators.filter(({ facade }) => facade === "contacts")).toHaveLength(1);
    expect(registry.primary.get("getContacts")?.iterator).toMatchObject({
      operationId: "getContacts",
      method: "iterate",
    });
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, ContactLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the disposable contact lifecycle in order and records mixed batch evidence", async () => {
    const fixture = contactClientFixture();
    const result = await runContactLiveScenarios(
      createContactScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        batchRequest: fixture.batchRequest,
      }),
    );

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "getContacts",
      "createContact",
      "getContact",
      "updateContact",
      "batchUpsertContacts",
      "deleteContact",
    ]);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getContacts",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 1 },
      },
    ]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "batchUpsertContacts"),
    ).toMatchObject({
      status: "passed",
      evidence: { created: 1, updated: 1, failed: 0, fullSuccessObjects: 2 },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "deleteContact"),
    ).toMatchObject({
      status: "passed",
      evidence: { cleanupVerified: true, deleted: true },
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify batch-created contact fixture", status: "passed" },
      { label: "delete and verify primary contact fixture", status: "passed" },
    ]);
    expect(fixture.records.size).toBe(0);
    expect(fixture.calls.map(({ method }) => method)).toEqual([
      "list",
      "iterate",
      "create",
      "get",
      "update",
      "batchUpsert",
      "delete",
      "get",
      "delete",
      "get",
      "delete",
      "get",
    ]);
    const pathEmails = fixture.calls
      .filter(({ method }) => ["get", "update", "delete"].includes(method))
      .flatMap(({ args }) => args.slice(0, 1));
    expect(pathEmails).toContain(fixture.primaryEmail);
    expect(pathEmails).toContain(fixture.batchEmail);
    expect(pathEmails.some((email) => String(email).includes("%2B"))).toBe(false);
    expect(fixture.primaryEmail).toContain("+");
  });

  it("rejects partial batch success objects while still cleaning both disposable contacts", async () => {
    const fixture = contactClientFixture({ omitBatchContact: true });
    const result = await runContactLiveScenarios(
      createContactScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        batchRequest: fixture.batchRequest,
      }),
    );

    expect(result.failure).toEqual({
      phase: "operation",
      operationId: "batchUpsertContacts",
    });
    expect(result.operationResults.at(-1)).toEqual({
      operationId: "batchUpsertContacts",
      status: "failed",
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify batch-created contact fixture", status: "passed" },
      { label: "delete and verify primary contact fixture", status: "passed" },
    ]);
    expect(fixture.records.size).toBe(0);
  });

  it("reports contact cleanup verification failures after completing the lifecycle", async () => {
    const cleanupFailure = Object.assign(new Error("cleanup lookup failed"), { status: 500 });
    const fixture = contactClientFixture({ cleanupFailure });
    const result = await runContactLiveScenarios(
      createContactScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        batchRequest: fixture.batchRequest,
      }),
    );

    expect(result.operationResults).toHaveLength(6);
    expect(result.failure).toEqual({ phase: "cleanup" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify batch-created contact fixture", status: "failed" },
      { label: "delete and verify primary contact fixture", status: "passed" },
    ]);
  });

  it("accepts the live configuration without a template key and refuses a templateId", () => {
    const config = {
      verifiedDomain: "mail.example.com",
      replacementVerifiedDomain: "mail2.example.com",
      neverRegisteredDomain: "never-registered.example.com",
      dnslessDomain: "no-dns.example.com",
      lifecycleDomain: "lifecycle.example.com",
      suppressionDomain: "suppression.example.com",
      disposableMailbox: "sdk-live@example.com",
      webhookUrl: "https://webhook.example.com/ahasend",
    };

    expect(parseLiveConfig(JSON.stringify(config))).toEqual({
      ...config,
      webhookUrl: "https://webhook.example.com/ahasend",
    });
    expect(() =>
      parseLiveConfig(
        JSON.stringify({ ...config, templateId: "0a1b2c3d-0000-4000-8000-0000000000aa" }),
      ),
    ).toThrow('unexpected ["templateId"]');
  });

  it("registers the template primaries and the template send, and links the template iterator", () => {
    const fixture = templateClientFixture();
    const registry = templateRegistry(fixture);
    const entries = [...registry.primary.values()].filter(
      ({ facade, operationId }) =>
        facade === "templates" || operationId === "createTemplateMessage",
    );

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual([
      "createTemplate",
      "createTemplateMessage",
      "deleteTemplate",
      "discardTemplateDraft",
      "getPublishedTemplate",
      "getTemplate",
      "getTemplateVersion",
      "listTemplateVersions",
      "listTemplates",
      "publishTemplate",
      "restoreTemplateVersion",
      "updateTemplate",
    ]);
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.get("listTemplates")?.iterator).toMatchObject({
      operationId: "listTemplates",
      method: "iterate",
    });
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, TemplateLiveClient>>().toEqualTypeOf<true>();
  });

  it("creates the send template, finds it through the iterator, reads it, and sends it sandboxed with and without a sender", async () => {
    const fixture = templateClientFixture();
    const result = await runTemplateLiveScenarios(templateRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.slice(0, 3)).toEqual([
      {
        operationId: "listTemplates",
        status: "passed",
        evidence: { direction: "forward", limit: 1, pageItems: 1, templateFound: true },
      },
      { operationId: "getTemplate", status: "passed", evidence: { matched: true } },
      {
        operationId: "createTemplateMessage",
        status: "passed",
        evidence: {
          templateSend: { accepted: true, requiredVariables: 1, results: 1 },
          templateSenderSend: { accepted: true, results: 1 },
        },
      },
    ]);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "listTemplates",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
    ]);
    expect(fixture.writes[0]).toEqual([
      "create",
      { ...fixture.sendTemplateRequest, publish: true },
    ]);
    // Each send names the created template and fills its required variable.
    // The second send leaves the sender to the template.
    const request = {
      ...fixture.sendRequest,
      template_id: fixture.sendTemplateId,
      recipients: fixture.sendRequest.recipients.map((recipient) => ({
        ...recipient,
        substitutions: { first_name: "AhaSend SDK live acceptance" },
      })),
    };
    const { from: _from, ...withoutSender } = request;
    expect(fixture.sends).toEqual([request, withoutSender]);
    expect(fixture.sends[1]).not.toHaveProperty("from");
    expect(fixture.writes.at(-1)).toEqual(["delete", fixture.sendTemplateId]);
    expect(fixture.sendTemplate.exists).toBe(false);
  });

  it("creates, drafts, publishes, restores, discards and deletes a disposable template", async () => {
    const fixture = templateClientFixture();
    const result = await runTemplateLiveScenarios(templateRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.slice(3)).toEqual([
      {
        operationId: "createTemplate",
        status: "passed",
        evidence: { cleanupRegistered: true, editor: "html", hasDraft: false },
      },
      { operationId: "updateTemplate", status: "passed", evidence: { hasDraft: true } },
      { operationId: "getPublishedTemplate", status: "passed", evidence: { matched: true } },
      { operationId: "publishTemplate", status: "passed", evidence: { published: true } },
      {
        operationId: "listTemplateVersions",
        status: "passed",
        evidence: { publishedBy: "api_key", versions: 2 },
      },
      {
        operationId: "getTemplateVersion",
        status: "passed",
        evidence: { matched: true, version: 1 },
      },
      { operationId: "restoreTemplateVersion", status: "passed", evidence: { hasDraft: true } },
      { operationId: "discardTemplateDraft", status: "passed", evidence: { discarded: true } },
      {
        operationId: "deleteTemplate",
        status: "passed",
        evidence: { cleanupVerified: true, deleted: true },
      },
    ]);
    const firstVersionId = "0a1b2c3d-0000-4000-8000-000000000101";
    expect(fixture.writes).toEqual([
      ["create", { ...fixture.sendTemplateRequest, publish: true }],
      ["create", { ...fixture.createRequest, publish: true }],
      ["update", fixture.disposableId, fixture.updateRequest],
      ["publish", fixture.disposableId],
      ["restoreVersion", fixture.disposableId, firstVersionId],
      ["discardDraft", fixture.disposableId],
      ["delete", fixture.disposableId],
      // Cleanup deletes again and accepts the 404, then deletes the send template.
      ["delete", fixture.disposableId],
      ["delete", fixture.sendTemplateId],
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable template", status: "passed" },
      { label: "delete and verify send template", status: "passed" },
    ]);
    expect(fixture.disposable.exists).toBe(false);
    expect(fixture.sendTemplate.exists).toBe(false);
  });

  it("finds and deletes the send template by name when its create response is lost", async () => {
    const fixture = templateClientFixture({ loseCreateResponse: "send" });
    const result = await runTemplateLiveScenarios(templateRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "listTemplates" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify send template", status: "passed" },
    ]);
    expect(fixture.writes).toEqual([
      ["create", { ...fixture.sendTemplateRequest, publish: true }],
      ["delete", fixture.sendTemplateId],
    ]);
    expect(fixture.sendTemplate.exists).toBe(false);
    expect(fixture.sends).toEqual([]);
  });

  it("finds and deletes the disposable template by name when its create response is lost", async () => {
    const fixture = templateClientFixture({ loseCreateResponse: "disposable" });
    const result = await runTemplateLiveScenarios(templateRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createTemplate" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable template", status: "passed" },
      { label: "delete and verify send template", status: "passed" },
    ]);
    expect(fixture.writes.slice(-2)).toEqual([
      ["delete", fixture.disposableId],
      ["delete", fixture.sendTemplateId],
    ]);
    expect(fixture.disposable.exists).toBe(false);
    expect(fixture.sendTemplate.exists).toBe(false);
  });

  it("fails the versions scenario when the API key is not named as the publisher, and still deletes both templates", async () => {
    const fixture = templateClientFixture({ versionPublisher: "user" });
    const registry = templateRegistry(fixture);
    const result = await runTemplateLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "listTemplateVersions" });
    expect(fixture.disposable.exists).toBe(false);
    expect(fixture.sendTemplate.exists).toBe(false);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable template", status: "passed" },
      { label: "delete and verify send template", status: "passed" },
    ]);
  });

  it("refuses template requests the scenarios cannot check", () => {
    const fixture = templateClientFixture();
    const { from: _from, ...withoutFrom } = fixture.sendTemplateRequest;
    const { reply_to: _replyTo, ...withoutReplyTo } = fixture.sendTemplateRequest;

    expect(() =>
      templateRegistry(fixture, {
        createRequest: { ...fixture.createRequest, publish: true } as never,
      }),
    ).toThrow("Template live create request must not set publish");
    expect(() =>
      templateRegistry(fixture, { createRequest: { name: "x", subject: "x" } as never }),
    ).toThrow("content must be an object");
    expect(() =>
      templateRegistry(fixture, { updateRequest: { subject: fixture.createRequest.subject } }),
    ).toThrow("must differ from the create subject");
    expect(() =>
      templateRegistry(fixture, {
        sendTemplateRequest: { ...fixture.sendTemplateRequest, publish: true } as never,
      }),
    ).toThrow("Template live send template request must not set publish");
    expect(() =>
      templateRegistry(fixture, {
        sendTemplateRequest: { ...fixture.sendTemplateRequest, name: fixture.createRequest.name },
      }),
    ).toThrow("name must differ from the create request name");
    expect(() => templateRegistry(fixture, { sendTemplateRequest: withoutFrom as never })).toThrow(
      "send template request from must be an object",
    );
    expect(() =>
      templateRegistry(fixture, { sendTemplateRequest: withoutReplyTo as never }),
    ).toThrow("send template request reply_to must be an object");
  });

  it("supplies each recipient a placeholder for every variable the template requires", async () => {
    const fixture = templateClientFixture({
      variables: [
        { name: "first_name", required: true },
        { name: "nickname", required: false },
        { name: "order_id", required: true },
      ],
    });
    const result = await runTemplateLiveScenarios(templateRegistry(fixture));

    expect(result.failure).toBeNull();
    const substitutions = {
      first_name: "AhaSend SDK live acceptance",
      order_id: "AhaSend SDK live acceptance",
    };
    const request = {
      ...fixture.sendRequest,
      template_id: fixture.sendTemplateId,
      recipients: fixture.sendRequest.recipients.map((recipient) => ({
        ...recipient,
        substitutions,
      })),
    };
    const { from: _from, ...withoutSender } = request;
    expect(fixture.sends).toEqual([request, withoutSender]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createTemplateMessage"),
    ).toMatchObject({ evidence: { templateSend: { requiredVariables: 2 } } });
  });

  it.each([
    ["the listing does not reach the template", { listed: false }, "listTemplates"],
    [
      "the read returns another template",
      { getTemplateId: "0a1b2c3d-0000-4000-8000-000000000002" },
      "getTemplate",
    ],
    ["the template has no default sender", { from: null }, "getTemplate"],
    [
      "the default sender is not the one created",
      { from: { email: "templates@other.example" } },
      "getTemplate",
    ],
    ["the template has no reply-to", { replyTo: null }, "getTemplate"],
    [
      "the reply-to is not the one created",
      { replyTo: { email: "other@verified.example" } },
      "getTemplate",
    ],
    ["the template requires no variable", { variables: [] }, "getTemplate"],
  ] as const)(
    "fails the template scenarios when %s, and still deletes the send template",
    async (_case, options, operationId) => {
      const fixture = templateClientFixture(options);
      const result = await runTemplateLiveScenarios(templateRegistry(fixture));

      expect(result.failure).toEqual({ phase: "operation", operationId });
      expect(fixture.sends).toEqual([]);
      expect(result.cleanupResults).toEqual([
        { label: "delete and verify send template", status: "passed" },
      ]);
      expect(fixture.sendTemplate.exists).toBe(false);
    },
  );

  // The run reports a failed operation without its error, so these call the
  // scenarios directly to see which check refused the template.
  async function readSendTemplate(registry: ReturnType<typeof templateRegistry>) {
    const run = (operationId: string) =>
      registry.primary.get(operationId)!["run"] as (context: {
        cleanup: ReturnType<typeof createCleanupRegistry>;
      }) => Promise<unknown>;
    await run("listTemplates")({ cleanup: createCleanupRegistry() });
    return run("getTemplate")({ cleanup: createCleanupRegistry() });
  }

  it.each([
    [{ from: null }, "must return the default sender the template was created with"],
    [
      { from: { email: "templates@other.example" } },
      "must return the default sender the template was created with",
    ],
    [{ replyTo: null }, "must return the reply-to the template was created with"],
    [{ variables: [] }, "must mark the variable the send template's design uses as required"],
  ] as const)("names the check the template read fails for %j", async (options, message) => {
    const fixture = templateClientFixture(options);

    await expect(readSendTemplate(templateRegistry(fixture))).rejects.toThrow(message);
    expect(fixture.sends).toEqual([]);
  });

  it.each([
    ["no from key", { from: undefined }, "must carry from"],
    ["a sender without an email", { from: { name: "Example" } }, "from.email"],
    ["no reply_to key", { reply_to: undefined }, "must carry reply_to"],
    [
      "a reply_to that is a string",
      { reply_to: "support@verified.example" },
      "reply_to must be an object",
    ],
    ["a reply_to without an email", { reply_to: { name: "" } }, "reply_to.email"],
  ] as const)("fails the template read when it carries %s", async (_case, override, message) => {
    const fixture = templateClientFixture();
    vi.spyOn(fixture.client.templates, "get").mockImplementationOnce(async () => {
      const template: Record<string, unknown> = {
        object: "template",
        id: fixture.sendTemplateId,
        created_at: "2026-10-01T00:00:00Z",
        updated_at: "2026-10-01T00:00:00Z",
        name: fixture.sendTemplateRequest.name,
        subject: fixture.sendTemplateRequest.subject,
        preheader: "",
        variables: [{ name: "first_name", required: true }],
        from: fixture.sendTemplateRequest.from,
        reply_to: fixture.sendTemplateRequest.reply_to,
        editor: "html",
        has_draft: false,
        ...override,
      };
      if (template["from"] === undefined) delete template["from"];
      if (template["reply_to"] === undefined) delete template["reply_to"];
      return template;
    });

    await expect(readSendTemplate(templateRegistry(fixture))).rejects.toThrow(message);
    expect(fixture.sends).toEqual([]);
  });

  it("refuses a template send that is not sandboxed, names a template or carries its own content", () => {
    const fixture = templateClientFixture();
    const create = (sendRequest: Record<string, unknown>) =>
      templateRegistry(fixture, { sendRequest: sendRequest as never });

    expect(() => create({ ...fixture.sendRequest, sandbox: false })).toThrow(
      "sandbox must be true",
    );
    expect(() => create({ ...fixture.sendRequest, html_content: "<p>x</p>" })).toThrow(
      "must not set html_content",
    );
    expect(() => create({ ...fixture.sendRequest, substitutions: { first_name: "Ada" } })).toThrow(
      "must not set substitutions",
    );
    expect(() => create({ ...fixture.sendRequest, recipients: [] })).toThrow(
      "recipients must be a non-empty array",
    );
    expect(() =>
      create({ ...fixture.sendRequest, template_id: "0a1b2c3d-0000-4000-8000-000000000001" }),
    ).toThrow("must not set template_id");
  });

  it("registers the campaign primaries across three facades and links their three iterators", () => {
    const registry = campaignRegistry(campaignClientFixture());
    const entries = [...registry.primary.values()].filter(({ facade }) =>
      ["campaignTemplates", "campaigns", "campaigns.recipients"].includes(facade),
    );

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual([
      "createCampaign",
      "createCampaignTemplate",
      "deleteCampaign",
      "deleteCampaignTemplate",
      "duplicateCampaign",
      "getCampaign",
      "getCampaignStats",
      "getCampaignTemplate",
      "listCampaignRecipients",
      "listCampaignTemplates",
      "listCampaigns",
      "sendCampaign",
      "testCampaign",
      "unscheduleCampaign",
      "updateCampaign",
      "updateCampaignTemplate",
    ]);
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    for (const operationId of [
      "listCampaignTemplates",
      "listCampaigns",
      "listCampaignRecipients",
    ]) {
      expect(registry.primary.get(operationId)?.iterator).toMatchObject({
        operationId,
        method: "iterate",
      });
    }
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, CampaignLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the campaign lifecycle, refuses the test and the send, and leaves nothing behind", async () => {
    const fixture = campaignClientFixture();
    const before = Date.now();
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults).toEqual([
      {
        operationId: "createCampaignTemplate",
        status: "passed",
        evidence: { cleanupRegistered: true, editor: "html" },
      },
      {
        operationId: "listCampaignTemplates",
        status: "passed",
        evidence: { direction: "forward", limit: 1, pageItems: 1, templateFound: true },
      },
      { operationId: "getCampaignTemplate", status: "passed", evidence: { matched: true } },
      {
        operationId: "updateCampaignTemplate",
        status: "passed",
        evidence: { contentKept: true, renamed: true },
      },
      {
        operationId: "createCampaign",
        status: "passed",
        evidence: { cleanupRegistered: true, fromTemplate: true, ready: true, status: "draft" },
      },
      {
        operationId: "listCampaigns",
        status: "passed",
        evidence: {
          campaignFound: true,
          direction: "forward",
          limit: 1,
          pageItems: 1,
          statusFilterVerified: true,
        },
      },
      { operationId: "getCampaign", status: "passed", evidence: { matched: true, ready: true } },
      { operationId: "updateCampaign", status: "passed", evidence: { ready: true, updated: true } },
      {
        operationId: "testCampaign",
        status: "passed",
        evidence: {
          issues: [
            "sender_missing",
            "lists_missing",
            "subject_missing",
            "preheader_missing",
            "design_missing",
          ],
          refused: true,
          status: 400,
          statusAfter: "draft",
        },
      },
      {
        operationId: "duplicateCampaign",
        status: "passed",
        evidence: { copiedDesign: true, copiedLists: true, status: "draft" },
      },
      {
        operationId: "sendCampaign",
        status: "passed",
        evidence: {
          issues: [
            "sender_missing",
            "lists_missing",
            "subject_missing",
            "preheader_missing",
            "design_missing",
          ],
          refused: true,
          status: 400,
          statusAfter: "draft",
        },
      },
      {
        operationId: "unscheduleCampaign",
        status: "passed",
        evidence: { refused: true, status: 409, statusAfter: "draft" },
      },
      {
        operationId: "getCampaignStats",
        status: "passed",
        evidence: { delivered: 0, matched: true, recipients: 0 },
      },
      {
        operationId: "listCampaignRecipients",
        status: "passed",
        evidence: { direction: "forward", empty: true, limit: 1, pageItems: 0 },
      },
      {
        operationId: "deleteCampaign",
        status: "passed",
        evidence: { cleanupVerified: true, deleted: true },
      },
      {
        operationId: "deleteCampaignTemplate",
        status: "passed",
        evidence: { cleanupVerified: true, deleted: true },
      },
    ]);
    expect(result.iteratorResults.map(({ operationId, status }) => [operationId, status])).toEqual([
      ["listCampaignTemplates", "passed"],
      ["listCampaigns", "passed"],
      ["listCampaignRecipients", "passed"],
    ]);

    // The unready campaign is made for the test, before the copy.
    const [campaignId, unreadyId, copyId] = fixture.campaignIds;
    // The only test and the only send name the campaign that has no sender,
    // list or design, so both are refused; the send names a time a week ahead.
    // The only unschedule names the draft.
    expect(fixture.tests).toEqual([[unreadyId, { to: [fixture.testRecipient] }]]);
    const sends = fixture.writes.filter(([action]) => action === "send");
    expect(sends).toEqual([["send", unreadyId, { send_at: expect.any(String) }]]);
    const sendAt = Date.parse((sends[0]![2] as { send_at: string }).send_at);
    expect(sendAt - before).toBeGreaterThanOrEqual(7 * 24 * 60 * 60 * 1000);
    expect(fixture.writes.filter(([action]) => action === "unschedule")).toEqual([
      ["unschedule", campaignId],
    ]);
    expect(fixture.writes.find(([action]) => action === "create")).toEqual([
      "create",
      {
        ...fixture.createRequest,
        list_ids: [fixture.listId],
        template_id: fixture.templateId,
      },
    ]);
    // Cleanup deletes every campaign the run made, accepting the 404 of the
    // one the scenario deleted, then the list, then the template again.
    expect(fixture.writes.slice(-5)).toEqual([
      ["delete", campaignId],
      ["delete", unreadyId],
      ["delete", copyId],
      ["deleteList", fixture.listId],
      ["deleteTemplate", fixture.templateId],
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify campaigns", status: "passed" },
      { label: "delete and verify campaign list fixture", status: "passed" },
      { label: "delete and verify campaign template", status: "passed" },
    ]);
    expect(fixture.campaigns.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.templates.size).toBe(0);
  });

  it("fails an accepted test of the unready campaign, and still cleans everything", async () => {
    const fixture = campaignClientFixture({ acceptTest: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "testCampaign" });
    expect(fixture.campaigns.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.templates.size).toBe(0);
    expect(result.cleanupResults.every(({ status }) => status === "passed")).toBe(true);
  });

  it("fails an accepted send, then unschedules and deletes the campaign in cleanup", async () => {
    const fixture = campaignClientFixture({ acceptSend: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));
    const [campaignId, unreadyId, copyId] = fixture.campaignIds;

    expect(result.failure).toEqual({ phase: "operation", operationId: "sendCampaign" });
    expect(fixture.writes.slice(-7)).toEqual([
      ["delete", campaignId],
      ["delete", unreadyId],
      ["unschedule", unreadyId],
      ["delete", unreadyId],
      ["delete", copyId],
      ["deleteList", fixture.listId],
      ["deleteTemplate", fixture.templateId],
    ]);
    expect(fixture.campaigns.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.templates.size).toBe(0);
    expect(result.cleanupResults.every(({ status }) => status === "passed")).toBe(true);
  });

  it("finds and deletes the list fixture by name when its create response is lost", async () => {
    const fixture = campaignClientFixture({ loseListCreate: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createCampaign" });
    expect(fixture.writes.filter(([action]) => action === "deleteList")).toEqual([
      ["deleteList", fixture.listId],
    ]);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.campaigns.size).toBe(0);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify campaign list fixture", status: "passed" },
      { label: "delete and verify campaign template", status: "passed" },
    ]);
  });

  it("finds and deletes a campaign by name when its create response is lost", async () => {
    const fixture = campaignClientFixture({ loseCampaignCreate: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));
    const [lostId] = fixture.campaignIds;

    expect(result.failure).toEqual({ phase: "operation", operationId: "createCampaign" });
    expect(fixture.writes.filter(([action]) => action === "delete")).toEqual([["delete", lostId]]);
    expect(fixture.campaigns.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
    expect(result.cleanupResults.every(({ status }) => status === "passed")).toBe(true);
  });

  it("finds and deletes the copy by name when the duplicate response is lost", async () => {
    const fixture = campaignClientFixture({ loseDuplicateResponse: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));
    const [campaignId, unreadyId, copyId] = fixture.campaignIds;

    expect(result.failure).toEqual({ phase: "operation", operationId: "duplicateCampaign" });
    // The known campaigns go first, then the copy the name search found.
    expect(fixture.writes.filter(([action]) => action === "delete")).toEqual([
      ["delete", campaignId],
      ["delete", unreadyId],
      ["delete", copyId],
    ]);
    expect(fixture.campaigns.size).toBe(0);
    expect(result.cleanupResults.every(({ status }) => status === "passed")).toBe(true);
  });

  it("still deletes the other campaigns when one is held for review, and reports it", async () => {
    const fixture = campaignClientFixture({ acceptSend: true, holdForReview: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));
    const [campaignId, unreadyId, copyId] = fixture.campaignIds;

    expect(result.failure).toEqual({ phase: "operation", operationId: "sendCampaign" });
    // The held campaign can be neither deleted nor unscheduled; the copy
    // after it is still deleted, and the name search does not retry it.
    expect(fixture.writes.filter(([action]) => ["delete", "unschedule"].includes(action))).toEqual([
      ["delete", campaignId],
      ["delete", unreadyId],
      ["unschedule", unreadyId],
      ["delete", copyId],
    ]);
    expect([...fixture.campaigns.keys()]).toEqual([unreadyId]);
    expect(fixture.campaigns.get(unreadyId!)?.status).toBe("waiting_for_review");
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify campaigns", status: "failed" },
      { label: "delete and verify campaign list fixture", status: "passed" },
      { label: "delete and verify campaign template", status: "passed" },
    ]);
  });

  it("deletes the known campaigns when the name search fails, and reports the failure", async () => {
    const fixture = campaignClientFixture({ failCampaignSearch: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));
    const [campaignId, unreadyId, copyId] = fixture.campaignIds;

    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.failure).toEqual({ phase: "cleanup" });
    expect(fixture.writes.filter(([action]) => action === "delete")).toEqual([
      ["delete", campaignId],
      ["delete", campaignId],
      ["delete", unreadyId],
      ["delete", copyId],
    ]);
    expect(fixture.campaigns.size).toBe(0);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify campaigns", status: "failed" },
      { label: "delete and verify campaign list fixture", status: "passed" },
      { label: "delete and verify campaign template", status: "passed" },
    ]);
  });

  it("fails the unschedule scenario when the API unschedules a draft", async () => {
    const fixture = campaignClientFixture({ acceptDraftUnschedule: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "unscheduleCampaign" });
    expect(fixture.campaigns.size).toBe(0);
  });

  it("finds and deletes the campaign template by name when its create response is lost", async () => {
    const fixture = campaignClientFixture({ loseTemplateCreate: true });
    const result = await runCampaignLiveScenarios(campaignRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createCampaignTemplate" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify campaign template", status: "passed" },
    ]);
    expect(fixture.writes).toEqual([
      ["createTemplate", fixture.templateCreateRequest],
      ["deleteTemplate", fixture.templateId],
    ]);
    expect(fixture.templates.size).toBe(0);
  });

  it("refuses campaign requests the scenarios cannot check", () => {
    const fixture = campaignClientFixture();

    expect(() =>
      campaignRegistry(fixture, {
        templateCreateRequest: { name: "x", content: { html: "<p>No link</p>" } },
      }),
    ).toThrow("must use {{ unsubscribe_url }}");
    expect(() =>
      campaignRegistry(fixture, {
        templateUpdateRequest: { name: fixture.templateCreateRequest.name },
      }),
    ).toThrow("name must differ from the create name");
    expect(() =>
      campaignRegistry(fixture, {
        createRequest: { ...fixture.createRequest, list_ids: [fixture.listId] } as never,
      }),
    ).toThrow("must not set list_ids");
    expect(() =>
      campaignRegistry(fixture, { updateRequest: { subject: fixture.createRequest.subject } }),
    ).toThrow("subject must differ from the create subject");
    expect(() =>
      campaignRegistry(fixture, {
        updateRequest: { ...fixture.updateRequest, list_ids: [] } as never,
      }),
    ).toThrow("must set only subject");
    expect(() => campaignRegistry(fixture, { testRecipient: "Live <live@example.test>" })).toThrow(
      "one bare email address",
    );
  });

  it("registers every list primary across its three facades and links all three iterators", () => {
    const registry = listRegistry(listClientFixture());
    const listEntries = [...registry.primary.values()].filter(({ facade }) =>
      ["lists", "lists.contacts", "contacts.lists"].includes(facade),
    );

    expect(listEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "batchAddListContacts",
        "createList",
        "deleteList",
        "deleteListContact",
        "getContactLists",
        "getList",
        "getListContacts",
        "getLists",
        "updateList",
        "upsertListContact",
      ].sort(),
    );
    expect(listEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(
      registry.iterators
        .filter(({ facade }) => ["lists", "lists.contacts", "contacts.lists"].includes(facade))
        .map(({ operationId, method }) => `${operationId}.${method}`),
    ).toEqual(["getLists.iterate", "getListContacts.iterate", "getContactLists.iterate"]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, ListLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the disposable list lifecycle in order and records membership evidence", async () => {
    const fixture = listClientFixture();
    const result = await runListLiveScenarios(listRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "createList",
      "updateList",
      "getLists",
      "upsertListContact",
      "batchAddListContacts",
      "getListContacts",
      "getContactLists",
      "getList",
      "deleteListContact",
      "deleteList",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults.map(({ operationId }) => operationId)).toEqual([
      "getLists",
      "getListContacts",
      "getContactLists",
    ]);
    const evidence = (operationId: string) =>
      result.operationResults.find((entry) => entry.operationId === operationId)?.evidence;
    expect(evidence("batchAddListContacts")).toEqual({
      added: 1,
      skipped: 1,
      failed: 1,
      outcomes: ["already_member", "added", "not_found"],
      unsubscribePreserved: true,
    });
    expect(evidence("upsertListContact")).toEqual({
      createdStatus: "confirmed",
      updatedStatus: "unsubscribed",
    });
    expect(evidence("getListContacts")).toMatchObject({
      contactEmbedded: true,
      statusFilterMatched: true,
      direction: "forward",
      limit: 1,
    });
    expect(evidence("getContactLists")).toMatchObject({
      contactCountOmitted: true,
      listEmbedded: true,
    });
    expect(evidence("deleteListContact")).toEqual({ removed: true, repeatNotFound: true });
    expect(evidence("deleteList")).toEqual({ cleanupVerified: true, deleted: true });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify list contact fixture", status: "passed" },
      { label: "delete and verify list contact fixture", status: "passed" },
      { label: "delete and verify disposable list", status: "passed" },
    ]);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
    expect(fixture.memberships.size).toBe(0);

    const upserts = fixture.calls.filter(({ method }) => method === "lists.contacts.upsert");
    const secondListId = "55555555-5555-4555-8555-555555555552";
    expect(upserts.map(({ args }) => args)).toEqual([
      ["33333333-3333-4333-8333-333333333333", fixture.memberEmails[0], undefined],
      [
        "33333333-3333-4333-8333-333333333333",
        fixture.memberEmails[0],
        { subscription_status: "unsubscribed" },
      ],
      [secondListId, fixture.memberEmails[0], undefined],
    ]);
    expect(fixture.calls.filter(({ method }) => method === "lists.create")).toHaveLength(2);
    // Each limit-1 iterator walks two pages, the second from the first page's cursor.
    for (const method of ["lists.iterate", "lists.contacts.iterate", "contacts.lists.iterate"]) {
      expect(
        fixture.calls
          .filter((call) => call.method === method)
          .map(({ args }) => (args.at(-1) as Record<string, unknown>)["after"]),
        method,
      ).toEqual([undefined, "1"]);
    }
    for (const operationId of ["getLists", "getListContacts", "getContactLists"]) {
      expect(evidence(operationId), operationId).toMatchObject({ iteratorCrossedPage: true });
    }
    expect(result.iteratorResults.map(({ evidence }) => evidence)).toEqual([
      { direction: "forward", items: 2, limit: 1 },
      { direction: "forward", items: 2, limit: 1 },
      { direction: "forward", items: 2, limit: 1 },
    ]);
    expect(
      fixture.calls.find(({ method }) => method === "lists.contacts.batchAdd")?.args[1],
    ).toEqual({
      data: [
        { email: fixture.memberEmails[0] },
        { email: fixture.memberEmails[1] },
        { email: fixture.unknownEmail },
      ],
    });
    expect(
      fixture.calls
        .filter(({ method }) => method === "lists.contacts.delete")
        .map(({ args }) => args[1]),
    ).toEqual([fixture.memberEmails[1], fixture.memberEmails[1]]);
    const pathEmails = fixture.calls
      .filter(
        ({ method }) => method.startsWith("lists.contacts.") || method.startsWith("contacts."),
      )
      .flatMap(({ args }) => args.filter((arg): arg is string => typeof arg === "string"));
    expect(pathEmails.some((value) => value.includes("%2B") || value.includes("%40"))).toBe(false);
    expect(fixture.memberEmails[0]).toContain("+");
  });

  it("fails the batch when an existing unsubscribe is overwritten and still cleans every fixture", async () => {
    const fixture = listClientFixture({ overwriteUnsubscribe: true });
    const result = await runListLiveScenarios(listRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "batchAddListContacts" });
    expect(result.operationResults.at(-1)).toEqual({
      operationId: "batchAddListContacts",
      status: "failed",
    });
    expect(result.cleanupResults.every(({ status }) => status === "passed")).toBe(true);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
  });

  it("finds and deletes a list whose create response was lost", async () => {
    const fixture = listClientFixture({ loseCreateResponse: true });
    const result = await runListLiveScenarios(listRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createList" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable list", status: "passed" },
    ]);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.calls.map(({ method }) => method)).toEqual([
      "lists.create",
      "lists.list",
      "lists.list",
      "lists.list",
      "lists.delete",
      "lists.get",
    ]);
  });

  it("rejects list update requests that do not rename and clear", () => {
    const fixture = listClientFixture();
    const build = (updateRequest: unknown) =>
      createListScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: updateRequest as typeof fixture.updateRequest,
        memberEmails: fixture.memberEmails,
        unknownEmail: fixture.unknownEmail,
      });

    expect(() => build({ ...fixture.updateRequest, name: fixture.createRequest.name })).toThrow(
      "must rename the list",
    );
    expect(() => build({ ...fixture.updateRequest, tags: null })).toThrow("clear the description");
    expect(() =>
      createListScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        memberEmails: fixture.memberEmails,
        unknownEmail: fixture.memberEmails[1],
      }),
    ).toThrow("must differ from both member emails");
  });

  it("registers exactly one executable scenario for ping and every message primary", () => {
    const fixture = messageClientFixture();
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });
    // The template scenarios own the template send, which needs the template they create.
    const messageEntries = [...registry.primary.values()].filter(
      ({ facade, operationId }) =>
        (facade === "messages" && operationId !== "createTemplateMessage") ||
        operationId === "ping",
    );

    expect(registry.primary.get("createTemplateMessage")).not.toHaveProperty("run");
    expect(messageEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "cancelMessage",
        "createConversationMessage",
        "createMessage",
        "getMessage",
        "getMessages",
        "ping",
      ].sort(),
    );
    expect(messageEntries).toHaveLength(6);
    expect(messageEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, MessageLiveClient>>().toEqualTypeOf<true>();
  });

  it("dispatches ping and message calls through the packaged mappings", async () => {
    const candidate = inspectFixture();
    const fixture = messageClientFixture();
    const messages = fixture.client.messages;
    const original = {
      send: messages.send as unknown as (request: unknown) => unknown,
      sendConversation: messages.sendConversation as unknown as (request: unknown) => unknown,
      get: messages.get as unknown as (messageId: unknown) => unknown,
      cancel: messages.cancel as unknown as (messageId: unknown) => unknown,
    };
    const packagedMethods = {
      packagedPing: vi.fn(() => fixture.client.ping()),
      packagedSend: vi.fn((request: unknown) => original.send(request)),
      packagedConversation: vi.fn((request: unknown) => original.sendConversation(request)),
      packagedGet: vi.fn((messageId: unknown) => original.get(messageId)),
      packagedCancel: vi.fn((messageId: unknown) => original.cancel(messageId)),
    };
    Object.assign(fixture.client, { packagedPing: packagedMethods.packagedPing });
    Object.assign(messages, packagedMethods);
    const mappedMethods = new Map([
      ["ping", "packagedPing"],
      ["createMessage", "packagedSend"],
      ["createConversationMessage", "packagedConversation"],
      ["getMessage", "packagedGet"],
      ["cancelMessage", "packagedCancel"],
    ]);
    const profile = {
      ...candidate.profile,
      operations: candidate.profile.operations.map((mapping) => ({
        ...mapping,
        method: mappedMethods.get(mapping.operationId) ?? mapping.method,
      })),
    };
    const registry = createMessageScenarioRegistry({
      profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(packagedMethods.packagedPing).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedSend).toHaveBeenCalledTimes(3);
    expect(packagedMethods.packagedConversation).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedGet).toHaveBeenCalledOnce();
    expect(packagedMethods.packagedCancel).toHaveBeenCalledOnce();
  });

  it("runs verified, never-registered, and newly registered DNS-less sandbox outcomes", async () => {
    const fixture = messageClientFixture();
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);
    const sendResult = result.operationResults.find(
      ({ operationId }) => operationId === "createMessage",
    );

    expect(result.failure).toBeNull();
    expect(sendResult).toMatchObject({
      status: "passed",
      evidence: {
        senderAuthorization: { source: "body.from.email" },
        sandbox: {
          verified: { accepted: true, results: 1 },
          neverRegistered: {
            reason: "domain_not_registered",
            rejected: true,
            status: 400,
          },
          dnsless: { reason: "dns_not_verified", rejected: true, status: 400 },
        },
      },
    });
    expect(fixture.sendRequests.map(({ from }) => from.email)).toEqual([
      `sender@${fixture.verifiedDomain}`,
      `live-acceptance@${fixture.neverRegisteredDomain}`,
      `live-acceptance@${fixture.dnslessDomain}`,
      `sender@${fixture.verifiedDomain}`,
    ]);
    expect(fixture.sendRequests.every((request) => request.sandbox === true)).toBe(true);
    expect(result.cleanupResults).toEqual([
      {
        label: "delete and verify DNS-less message domain fixture",
        status: "passed",
      },
    ]);
    expect(fixture.registeredDomains.size).toBe(0);
  });

  it("refuses to attribute a rejection to an absent domain that is registered", async () => {
    const fixture = messageClientFixture({ absentDomainRegistered: true });
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createMessage" });
    expect(fixture.client.domains.get).toHaveBeenCalledWith(fixture.neverRegisteredDomain);
    expect(fixture.sendRequests).toHaveLength(1);
    expect(fixture.client.domains.create).not.toHaveBeenCalled();
  });

  it("refuses to attribute a rejection to DNS when the new domain is DNS-valid", async () => {
    const fixture = messageClientFixture({ dnslessDnsValid: true });
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createMessage" });
    expect(fixture.client.domains.get).toHaveBeenCalledWith(fixture.neverRegisteredDomain);
    expect(fixture.client.domains.get).toHaveBeenCalledWith(fixture.dnslessDomain);
    expect(fixture.sendRequests).toHaveLength(2);
    expect(result.cleanupResults).toEqual([
      {
        label: "delete and verify DNS-less message domain fixture",
        status: "passed",
      },
    ]);
  });

  it("fails the verified sandbox outcome when a later recipient result has an error", async () => {
    const fixture = messageClientFixture();
    vi.spyOn(fixture.client.messages, "send").mockImplementationOnce(async () => ({
      object: "list",
      data: [
        { id: fixture.messageId, status: "scheduled" },
        { id: null, status: "error", error: "recipient rejected" },
      ],
    }));
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createMessage" });
    expect(result.operationResults).toEqual([
      { operationId: "ping", status: "passed", evidence: { authenticated: true } },
      { operationId: "createMessage", status: "failed" },
    ]);
    expect(fixture.client.messages.send).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "a listed message carries no template_id",
      "list",
      { object: "list", data: [{ id: "<listed@ahasend.test>" }], pagination: { has_more: false } },
      "getMessages",
    ],
    [
      "the inline message names a template",
      "get",
      { id: "<live-message-id@ahasend.test>", template_id: "0a1b2c3d-0000-4000-8000-0000000000aa" },
      "getMessage",
    ],
  ] as const)("fails the message reads when %s", async (_case, method, response, operationId) => {
    const fixture = messageClientFixture();
    vi.spyOn(fixture.client.messages, method).mockImplementationOnce(async () => response);
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });

    const result = await runMessageLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId });
  });

  it("requires a future scheduled verified sandbox message before cancellation", async () => {
    const fixture = messageClientFixture();
    const { schedule: _schedule, ...unscheduledRequest } = fixture.verifiedRequest;
    const createRegistry = (verifiedRequest: typeof fixture.verifiedRequest) =>
      createMessageScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        verifiedRequest,
        conversationRequest: fixture.conversationRequest,
        neverRegisteredDomain: fixture.neverRegisteredDomain,
        dnslessCreateRequest: { domain: fixture.dnslessDomain },
      });

    expect(() => createRegistry(unscheduledRequest as never)).toThrow(
      "Verified-domain sandbox request schedule must be an object",
    );
    expect(() =>
      createRegistry({
        ...fixture.verifiedRequest,
        schedule: { first_attempt: new Date(Date.now() - 60_000).toISOString() },
      }),
    ).toThrow(
      "Verified-domain sandbox request schedule.first_attempt must be a future RFC 3339 timestamp",
    );

    const result = await runMessageLiveScenarios(createRegistry(fixture.verifiedRequest));

    expect(result.failure).toBeNull();
    expect(fixture.client.messages.cancel).toHaveBeenCalledWith(fixture.messageId);
    expect(fixture.sendRequests[0]).toMatchObject({
      sandbox: true,
      schedule: { first_attempt: fixture.verifiedRequest.schedule.first_attempt },
    });
  });

  it("records one linked message iterator with positive single-direction pagination", async () => {
    const fixture = messageClientFixture();
    const registry = createMessageScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
      pagination: { limit: 2, before: "previous-page" },
    });

    const result = await runMessageLiveScenarios(registry);
    const listResults = result.operationResults.filter(
      ({ operationId }) => operationId === "getMessages",
    );

    expect(result.failure).toBeNull();
    expect(listResults).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getMessages",
        status: "passed",
        evidence: { direction: "backward", items: 1, limit: 2 },
      },
    ]);
    expect(fixture.client.messages.list).toHaveBeenCalledWith({
      limit: 2,
      before: "previous-page",
    });
    expect(fixture.client.messages.iterate).toHaveBeenCalledWith({
      limit: 2,
      before: "previous-page",
    });
    expect(fixture.client.messages.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ after: expect.anything() }),
    );
    expect(registry.primary.get("getMessages")?.iterator).toMatchObject({
      operationId: "getMessages",
      method: "iterate",
    });
  });

  it("keeps message content, addresses, IDs, and API errors out of report evidence", async () => {
    const candidate = inspectFixture();
    const fixture = messageClientFixture();
    const registry = createMessageScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      verifiedRequest: fixture.verifiedRequest,
      conversationRequest: fixture.conversationRequest,
      neverRegisteredDomain: fixture.neverRegisteredDomain,
      dnslessCreateRequest: { domain: fixture.dnslessDomain },
    });
    const result = await runMessageLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
      secrets: [
        fixture.verifiedDomain,
        fixture.neverRegisteredDomain,
        fixture.dnslessDomain,
        fixture.messageId,
      ],
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.verifiedRequest.subject);
    expect(source).not.toContain(fixture.verifiedRequest.text_content);
    expect(source).not.toContain(fixture.conversationRequest.subject);
    expect(source).not.toContain(fixture.conversationRequest.text_content);
    expect(source).not.toContain("sender@");
    expect(source).not.toContain("recipient@");
    expect(source).not.toContain(fixture.messageId);
    expect(source).not.toContain("sandbox sender rejected");
    expect(source).toContain('"source":"body.from.email"');
  });

  it("registers exactly one executable scenario for every packaged parent API-key primary", () => {
    const fixture = apiKeyClientFixture();
    const registry = createAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
    });
    const apiKeyEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "apiKeys",
    );

    expect(apiKeyEntries.map(({ operationId }) => operationId).sort()).toEqual(
      ["createAPIKey", "deleteAPIKey", "getAPIKey", "getAPIKeys", "updateAPIKey"].sort(),
    );
    expect(apiKeyEntries).toHaveLength(5);
    expect(apiKeyEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, APIKeyLiveClient>>().toEqualTypeOf<true>();
  });

  it("records the parent API-key iterator once with positive single-direction pagination", async () => {
    const fixture = apiKeyClientFixture();
    const registry = createAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
      pagination: { limit: 2, after: "next-page" },
    });

    const result = await runAPIKeyLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "getAPIKeys"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getAPIKeys",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 2 },
      },
    ]);
    expect(fixture.client.apiKeys.list).toHaveBeenCalledWith({
      limit: 2,
      after: "next-page",
    });
    expect(fixture.client.apiKeys.iterate).toHaveBeenCalledWith({
      limit: 2,
      after: "next-page",
    });
    expect(fixture.client.apiKeys.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ before: expect.anything() }),
    );
    expect(registry.primary.get("getAPIKeys")?.iterator).toMatchObject({
      operationId: "getAPIKeys",
      method: "iterate",
    });
  });

  it("covers omitted, restricted, null, and cleared parent API-key IP-list transitions", async () => {
    const fixture = apiKeyClientFixture();
    const registry = createAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
    });

    const result = await runAPIKeyLiveScenarios(registry);
    const updateResult = result.operationResults.find(
      ({ operationId }) => operationId === "updateAPIKey",
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.apiKeys.update).toHaveBeenNthCalledWith(1, fixture.primaryId, {
      label: "live-primary updated",
    });
    expect(fixture.client.apiKeys.update).toHaveBeenNthCalledWith(2, fixture.primaryId, {
      ip_allow_list: ["192.0.2.7", "192.0.2.7/32"],
    });
    expect(fixture.client.apiKeys.update).toHaveBeenNthCalledWith(3, fixture.primaryId, {
      label: "live-primary null-preserved",
      ip_allow_list: null,
    });
    expect(fixture.client.apiKeys.update).toHaveBeenNthCalledWith(4, fixture.primaryId, {
      ip_allow_list: [],
    });
    expect(updateResult).toMatchObject({
      status: "passed",
      evidence: {
        ipAllowList: {
          cleared: true,
          nullPreserved: true,
          omittedPreserved: true,
          restrictedCanonicalized: true,
        },
      },
    });
  });

  it("uses only the disposable secondary key for self-lockout and parent auth for cleanup", async () => {
    const fixture = apiKeyClientFixture();
    const registry = createAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
    });

    const result = await runAPIKeyLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(fixture.createSecondaryClient).toHaveBeenCalledOnce();
    expect(fixture.createSecondaryClient).toHaveBeenCalledWith(fixture.secondarySecret);
    expect(fixture.selfUpdate).toHaveBeenCalledWith(fixture.secondaryId, {
      ip_allow_list: ["192.0.2.1/32"],
    });
    expect(fixture.client.apiKeys.update).not.toHaveBeenCalledWith(
      fixture.secondaryId,
      expect.anything(),
    );
    expect(fixture.client.apiKeys.delete).toHaveBeenCalledWith(fixture.secondaryId);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify secondary API-key fixture", status: "passed" },
      { label: "delete and verify primary API-key fixture", status: "passed" },
    ]);
    expect(fixture.records.size).toBe(0);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "updateAPIKey"),
    ).toMatchObject({
      evidence: { selfLockout: { persisted: false, status: 409 } },
    });
  });

  it("retains immediate cleanup when a one-time secondary secret is malformed", async () => {
    const fixture = apiKeyClientFixture({ malformedSecondarySecret: true });
    const registry = createAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
    });

    const result = await runAPIKeyLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createAPIKey" });
    expect(result.operationResults).toEqual([
      {
        operationId: "getAPIKeys",
        status: "passed",
        evidence: { direction: "forward", limit: 1, pageItems: 0 },
      },
      { operationId: "createAPIKey", status: "failed" },
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify secondary API-key fixture", status: "passed" },
      { label: "delete and verify primary API-key fixture", status: "passed" },
    ]);
    expect(fixture.createSecondaryClient).not.toHaveBeenCalled();
    expect(fixture.records.size).toBe(0);
  });

  it("keeps parent API-key one-time secrets out of canonical live reports", async () => {
    const candidate = inspectFixture();
    const fixture = apiKeyClientFixture();
    const registry = createAPIKeyScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      createSecondaryClient: fixture.createSecondaryClient,
      createRequest: { label: "live-primary", scopes: ["api-keys:read"] },
      secondaryCreateRequest: {
        label: "live-self-lockout",
        scopes: ["api-keys:read", "api-keys:write"],
      },
    });
    const result = await runAPIKeyLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.primarySecret);
    expect(source).not.toContain(fixture.secondarySecret);
    expect(source).not.toContain("secret_key");
    expect(source).not.toContain("self-lockout prevented");
    expect(source).toContain('"secretsReported":false');
    expect(source).toContain('"selfLockout":{"persisted":false,"status":409}');
  });

  it("registers exactly one executable scenario for every packaged route primary", () => {
    const fixture = routeClientFixture();
    const registry = createRouteScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomain,
        replacement: fixture.replacementDomain,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });
    const routeEntries = [...registry.primary.values()].filter(({ facade }) => facade === "routes");

    expect(routeEntries.map(({ operationId }) => operationId).sort()).toEqual(
      ["createRoute", "deleteRoute", "getRoute", "getRoutes", "updateRoute"].sort(),
    );
    expect(routeEntries).toHaveLength(5);
    expect(routeEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, RouteLiveClient>>().toEqualTypeOf<true>();
  });

  it("records the route iterator once with scoped positive single-direction pagination", async () => {
    const fixture = routeClientFixture();
    const registry = createRouteScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomain,
        replacement: fixture.replacementDomain,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      pagination: { limit: 2, before: "previous-page" },
    });

    const result = await runRouteLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "getRoutes"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getRoutes",
        status: "passed",
        evidence: { direction: "backward", items: 0, limit: 2 },
      },
    ]);
    const expectedParams = {
      limit: 2,
      before: "previous-page",
      domain: fixture.existingDomain,
    };
    expect(fixture.client.routes.list).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.routes.iterate).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.routes.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ after: expect.anything() }),
    );
    expect(registry.primary.get("getRoutes")?.iterator).toMatchObject({
      operationId: "getRoutes",
      method: "iterate",
    });
  });

  it("requires the packaged scoped-list rule and supplies its controlled domain filter", async () => {
    const fixture = routeClientFixture();
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomain,
        replacement: fixture.replacementDomain,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    };
    const registry = createRouteScenarioRegistry(options);

    const result = await runRouteLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(fixture.authorizationChecks).toContain("list:query.domain");
    expect(result.operationResults.find(({ operationId }) => operationId === "getRoutes")).toEqual({
      operationId: "getRoutes",
      status: "passed",
      evidence: {
        direction: "forward",
        limit: 1,
        pageItems: 0,
        scopedAuthorization: {
          domainFilterSupplied: true,
          source: "query.domain",
        },
      },
    });
    expect(() =>
      createRouteScenarioRegistry({
        ...options,
        authorization: {
          ...RESOURCE_AUTHORIZATION,
          getRoutes: {
            ...RESOURCE_AUTHORIZATION.getRoutes,
            queryParameter: "sender_domain",
          },
        } as never,
      }),
    ).toThrow("must require the domain query for scoped access");
  });

  it("checks controlled create, existing, and replacement recipient domains", async () => {
    const fixture = routeClientFixture();
    const createRegistry = (
      overrides: Partial<Parameters<typeof createRouteScenarioRegistry>[0]> = {},
    ) =>
      createRouteScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        authorization: RESOURCE_AUTHORIZATION,
        controlledDomains: {
          existing: fixture.existingDomain,
          replacement: fixture.replacementDomain,
        },
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        ...overrides,
      });

    expect(() =>
      createRegistry({
        createRequest: {
          ...fixture.createRequest,
          recipient: "inbound@uncontrolled.example",
        },
      }),
    ).toThrow("create request recipient must use its controlled route domain");
    expect(() =>
      createRegistry({
        updateRequest: {
          ...fixture.updateRequest,
          recipient: "replacement@uncontrolled.example",
        },
      }),
    ).toThrow("update request recipient must use its controlled route domain");

    const result = await runRouteLiveScenarios(createRegistry());

    expect(result.failure).toBeNull();
    expect(fixture.client.routes.create).toHaveBeenCalledWith(fixture.createRequest);
    expect(fixture.client.routes.update).toHaveBeenCalledWith(
      fixture.routeId,
      fixture.updateRequest,
    );
    expect(fixture.authorizationChecks).toEqual([
      "list:query.domain",
      "create:body.recipient",
      "update:existing.recipient",
      "update:body.recipient",
    ]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createRoute"),
    ).toMatchObject({
      evidence: {
        recipientAuthorization: {
          controlled: true,
          quantifier: "one",
          source: "body.recipient",
        },
      },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "updateRoute"),
    ).toMatchObject({
      evidence: {
        recipientAuthorization: {
          existingControlled: true,
          quantifier: "every",
          replacementControlled: true,
          sources: ["existing.recipient", "body.recipient"],
        },
      },
    });
  });

  it("retains immediate route cleanup when the one-time secret is malformed", async () => {
    const fixture = routeClientFixture({ malformedSecret: true });
    const registry = createRouteScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomain,
        replacement: fixture.replacementDomain,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });

    const result = await runRouteLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createRoute" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify route fixture", status: "passed" },
    ]);
    expect(fixture.client.routes.delete).toHaveBeenCalledWith(fixture.routeId);
    await expect(fixture.getRoute(fixture.routeId)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps route secrets and controlled recipients out of canonical live reports", async () => {
    const candidate = inspectFixture();
    const fixture = routeClientFixture();
    const registry = createRouteScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomain,
        replacement: fixture.replacementDomain,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });
    const result = await runRouteLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.routeSecret);
    expect(source).not.toContain(fixture.existingRecipient);
    expect(source).not.toContain(fixture.replacementRecipient);
    expect(source).not.toContain(fixture.existingDomain);
    expect(source).not.toContain(fixture.replacementDomain);
    expect(source).not.toContain('"secret"');
    expect(source).toContain('"secretsReported":false');
    expect(source).toContain('"sources":["existing.recipient","body.recipient"]');
  });

  it("registers exactly one executable scenario for every packaged configured-webhook primary", () => {
    const fixture = webhookClientFixture();
    const registry = createWebhookScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });
    const webhookEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "webhooks",
    );

    expect(webhookEntries.map(({ operationId }) => operationId).sort()).toEqual(
      ["createWebhook", "deleteWebhook", "getWebhook", "getWebhooks", "updateWebhook"].sort(),
    );
    expect(webhookEntries).toHaveLength(5);
    expect(webhookEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, WebhookLiveClient>>().toEqualTypeOf<true>();
  });

  it("records the configured-webhook iterator once with positive single-direction pagination", async () => {
    const fixture = webhookClientFixture();
    const registry = createWebhookScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      pagination: { limit: 2, after: "next-page" },
    });

    const result = await runWebhookLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "getWebhooks"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getWebhooks",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 2 },
      },
    ]);
    const expectedParams = { limit: 2, after: "next-page" };
    expect(fixture.client.webhooks.list).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.webhooks.iterate).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.webhooks.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ before: expect.anything() }),
    );
    expect(registry.primary.get("getWebhooks")?.iterator).toMatchObject({
      operationId: "getWebhooks",
      method: "iterate",
    });
  });

  it("verifies every scoped creation domain and the existing webhook associations", async () => {
    const fixture = webhookClientFixture();
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    };

    expect(() =>
      createWebhookScenarioRegistry({
        ...options,
        createRequest: {
          ...fixture.createRequest,
          domains: [fixture.existingDomains[0], "uncontrolled.example"],
        },
      }),
    ).toThrow("domains must contain every controlled domain");

    const result = await runWebhookLiveScenarios(createWebhookScenarioRegistry(options));

    expect(result.failure).toBeNull();
    expect(fixture.client.webhooks.create).toHaveBeenCalledWith(fixture.createRequest);
    expect(fixture.authorizationChecks.slice(0, 2)).toEqual(
      fixture.existingDomains.map((domain) => `create:body.domains:${domain}`),
    );
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createWebhook"),
    ).toMatchObject({
      evidence: {
        scopedAuthorization: {
          controlled: true,
          domainsVerified: 2,
          quantifier: "every",
          source: "body.domains",
        },
      },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "getWebhook"),
    ).toMatchObject({
      evidence: { existingAssociationsVerified: 2 },
    });
  });

  it("checks existing and new domains, clears scoped domains, and requires global transition auth", async () => {
    const fixture = webhookClientFixture();
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    };

    expect(() =>
      createWebhookScenarioRegistry({
        ...options,
        authorization: {
          ...RESOURCE_AUTHORIZATION,
          updateWebhook: {
            ...RESOURCE_AUTHORIZATION.updateWebhook,
            transition: "scoped_only",
          },
        } as never,
      }),
    ).toThrow("require the global role for global transitions");

    const result = await runWebhookLiveScenarios(createWebhookScenarioRegistry(options));

    expect(result.failure).toBeNull();
    expect(fixture.client.webhooks.update).toHaveBeenNthCalledWith(
      1,
      fixture.webhookId,
      fixture.updateRequest,
    );
    expect(fixture.client.webhooks.update).toHaveBeenNthCalledWith(2, fixture.webhookId, {
      scope: "scoped",
      domains: [],
    });
    expect(fixture.client.webhooks.update).toHaveBeenNthCalledWith(3, fixture.webhookId, {
      scope: "global",
    });
    expect(fixture.authorizationChecks).toEqual([
      ...fixture.existingDomains.map((domain) => `create:body.domains:${domain}`),
      ...fixture.existingDomains.map((domain) => `update:existing.domains:${domain}`),
      ...fixture.newlySuppliedDomains.map((domain) => `update:body.domains:${domain}`),
      ...fixture.newlySuppliedDomains.map((domain) => `update:existing.domains:${domain}`),
      "update:global-role",
    ]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "updateWebhook"),
    ).toMatchObject({
      evidence: {
        domainAuthorization: {
          existingAssociationsVerified: 2,
          existingSource: "existing.domains",
          globalRoleRequired: true,
          newDomainsVerified: 2,
          newSource: "body.domains",
          quantifier: "every",
          scopeSource: "body.scope",
        },
        globalTransitionVerified: true,
        scopedClearingVerified: true,
      },
    });
  });

  it("retains immediate configured-webhook cleanup when its one-time secret is malformed", async () => {
    const fixture = webhookClientFixture({ malformedSecret: true });
    const registry = createWebhookScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });

    const result = await runWebhookLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "createWebhook" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify configured-webhook fixture", status: "passed" },
    ]);
    expect(fixture.client.webhooks.delete).toHaveBeenCalledWith(fixture.webhookId);
    await expect(fixture.getWebhook(fixture.webhookId)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps configured-webhook secrets and controlled domains out of canonical live reports", async () => {
    const candidate = inspectFixture();
    const fixture = webhookClientFixture();
    const registry = createWebhookScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: {
        existing: fixture.existingDomains,
        newlySupplied: fixture.newlySuppliedDomains,
      },
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });
    const result = await runWebhookLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.webhookSecret);
    for (const domain of [...fixture.existingDomains, ...fixture.newlySuppliedDomains]) {
      expect(source).not.toContain(domain);
    }
    expect(source).not.toContain('"secret"');
    expect(source).toContain('"secretsReported":false');
    expect(source).toContain('"globalRoleRequired":true');
  });

  it("registers each packaged SMTP-credential primary once and has no update scenario", () => {
    const fixture = smtpCredentialClientFixture();
    const registry = createSMTPCredentialScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: fixture.controlledDomains,
      scopedCreateRequest: fixture.scopedCreateRequest,
      globalCreateRequest: fixture.globalCreateRequest,
    });
    const smtpEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "smtpCredentials",
    );

    expect(smtpEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "createSMTPCredential",
        "deleteSMTPCredential",
        "getSMTPCredential",
        "getSMTPCredentials",
      ].sort(),
    );
    expect(smtpEntries).toHaveLength(4);
    expect(smtpEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(
      smtpEntries.some(
        ({ operationId, method }) => operationId.includes("update") || method === "update",
      ),
    ).toBe(false);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, SMTPCredentialLiveClient>>().toEqualTypeOf<true>();
  });

  it("records the SMTP iterator once with positive single-direction pagination", async () => {
    const fixture = smtpCredentialClientFixture();
    const registry = createSMTPCredentialScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: fixture.controlledDomains,
      scopedCreateRequest: fixture.scopedCreateRequest,
      globalCreateRequest: fixture.globalCreateRequest,
      pagination: { limit: 2, before: "previous-page" },
    });

    const result = await runSMTPCredentialLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "getSMTPCredentials"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getSMTPCredentials",
        status: "passed",
        evidence: { direction: "backward", items: 0, limit: 2 },
      },
    ]);
    const expectedParams = { limit: 2, before: "previous-page" };
    expect(fixture.client.smtpCredentials.list).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.smtpCredentials.iterate).toHaveBeenCalledWith(expectedParams);
    expect(fixture.client.smtpCredentials.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ after: expect.anything() }),
    );
    expect(registry.primary.get("getSMTPCredentials")?.iterator).toMatchObject({
      operationId: "getSMTPCredentials",
      method: "iterate",
    });
  });

  it("verifies every scoped SMTP domain and accepted global-domain behavior", async () => {
    const fixture = smtpCredentialClientFixture();
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: fixture.controlledDomains,
      scopedCreateRequest: fixture.scopedCreateRequest,
      globalCreateRequest: fixture.globalCreateRequest,
    };

    expect(() =>
      createSMTPCredentialScenarioRegistry({
        ...options,
        scopedCreateRequest: {
          ...fixture.scopedCreateRequest,
          domains: [fixture.controlledDomains[0], "uncontrolled.example"],
        },
      }),
    ).toThrow("domains must contain every controlled domain");

    const result = await runSMTPCredentialLiveScenarios(
      createSMTPCredentialScenarioRegistry(options),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.smtpCredentials.create).toHaveBeenNthCalledWith(
      1,
      fixture.scopedCreateRequest,
    );
    expect(fixture.client.smtpCredentials.create).toHaveBeenNthCalledWith(
      2,
      fixture.globalCreateRequest,
    );
    expect(fixture.authorizationChecks).toEqual([
      ...fixture.controlledDomains.map((domain) => `create:body.domains:${domain}`),
      "create:global-role",
    ]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createSMTPCredential"),
    ).toMatchObject({
      evidence: {
        cleanupRegistered: 2,
        globalAuthorization: {
          domainsSupplied: 2,
          globalRoleRequired: true,
          scopeSource: "body.scope",
          suppliedDomainsIgnored: true,
        },
        scopedAuthorization: {
          controlled: true,
          domainsVerified: 2,
          quantifier: "every",
          source: "body.domains",
        },
      },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "getSMTPCredential"),
    ).toMatchObject({
      evidence: { scopedDomainsVerified: 2 },
    });

    const invalidGlobalFixture = smtpCredentialClientFixture({
      preserveGlobalDomains: true,
    });
    const invalidGlobalResult = await runSMTPCredentialLiveScenarios(
      createSMTPCredentialScenarioRegistry({
        profile: inspectFixture().profile,
        client: invalidGlobalFixture.client,
        authorization: RESOURCE_AUTHORIZATION,
        controlledDomains: invalidGlobalFixture.controlledDomains,
        scopedCreateRequest: invalidGlobalFixture.scopedCreateRequest,
        globalCreateRequest: invalidGlobalFixture.globalCreateRequest,
      }),
    );
    expect(invalidGlobalResult.failure).toEqual({
      phase: "operation",
      operationId: "createSMTPCredential",
    });
  });

  it("registers SMTP cleanup before validating each one-time password", async () => {
    const fixture = smtpCredentialClientFixture({ malformedPasswordScope: "global" });
    const registry = createSMTPCredentialScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: fixture.controlledDomains,
      scopedCreateRequest: fixture.scopedCreateRequest,
      globalCreateRequest: fixture.globalCreateRequest,
    });

    const result = await runSMTPCredentialLiveScenarios(registry);

    expect(result.failure).toEqual({
      phase: "operation",
      operationId: "createSMTPCredential",
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify global SMTP-credential fixture", status: "passed" },
      { label: "delete and verify scoped SMTP-credential fixture", status: "passed" },
    ]);
    expect(fixture.client.smtpCredentials.delete).toHaveBeenCalledWith(fixture.globalCredentialId);
    expect(fixture.client.smtpCredentials.delete).toHaveBeenCalledWith(fixture.scopedCredentialId);
    expect(fixture.records.size).toBe(0);
  });

  it("keeps SMTP passwords and controlled domains out of canonical live reports", async () => {
    const candidate = inspectFixture();
    const fixture = smtpCredentialClientFixture();
    const registry = createSMTPCredentialScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      controlledDomains: fixture.controlledDomains,
      scopedCreateRequest: fixture.scopedCreateRequest,
      globalCreateRequest: fixture.globalCreateRequest,
    });
    const result = await runSMTPCredentialLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.scopedPassword);
    expect(source).not.toContain(fixture.globalPassword);
    for (const domain of fixture.controlledDomains) {
      expect(source).not.toContain(domain);
    }
    expect(source).not.toContain('"password"');
    expect(source).toContain('"secretsReported":false');
    expect(source).toContain('"suppliedDomainsIgnored":true');
  });

  it("registers exactly one executable scenario for every packaged account primary", () => {
    const fixture = accountClientFixture();
    const registry = createAccountScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      disposableAccountId: fixture.accountId,
      disposableMailbox: fixture.disposableMailbox,
      updateRequest: fixture.updateRequest,
      memberRequest: fixture.memberRequest,
    });
    const accountEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "accounts",
    );

    expect(accountEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "getAccount",
        "updateAccount",
        "getAccountMembers",
        "addAccountMember",
        "removeAccountMember",
      ].sort(),
    );
    expect(accountEntries).toHaveLength(5);
    expect(accountEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.iterators.filter(({ facade }) => facade === "accounts")).toHaveLength(0);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, AccountLiveClient>>().toEqualTypeOf<true>();
  });

  it("captures all mutable account state and restores and verifies it after the lifecycle", async () => {
    const fixture = accountClientFixture();
    const result = await runAccountLiveScenarios(
      createAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        disposableAccountId: fixture.accountId,
        disposableMailbox: fixture.disposableMailbox,
        updateRequest: fixture.updateRequest,
        memberRequest: fixture.memberRequest,
      }),
    );

    expect(result.failure).toBeNull();
    expect(result.operationResults).toHaveLength(5);
    expect(result.iteratorResults).toEqual([]);
    expect(fixture.updateRequests).toEqual([
      fixture.updateRequest,
      {
        track_opens: fixture.priorState.track_opens,
        track_clicks: fixture.priorState.track_clicks,
      },
    ]);
    expect(fixture.account).toMatchObject(fixture.priorState);
    expect(result.cleanupResults).toEqual([
      { label: "remove and verify disposable account member", status: "passed" },
      { label: "restore and verify disposable parent account", status: "passed" },
    ]);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "updateAccount"),
    ).toMatchObject({
      evidence: {
        priorStateCaptured: 9,
        restorationRegistered: true,
        updatedFields: 2,
      },
    });
    expect(fixture.calls.slice(-2)).toEqual(["update", "get"]);
  });

  it("registers account restoration before applying a mutation that can fail", async () => {
    const fixture = accountClientFixture({ failMutation: true });
    const result = await runAccountLiveScenarios(
      createAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        disposableAccountId: fixture.accountId,
        disposableMailbox: fixture.disposableMailbox,
        updateRequest: fixture.updateRequest,
        memberRequest: fixture.memberRequest,
      }),
    );

    expect(result.failure).toEqual({ phase: "operation", operationId: "updateAccount" });
    expect(fixture.updateRequests).toEqual([
      fixture.updateRequest,
      {
        track_opens: fixture.priorState.track_opens,
        track_clicks: fixture.priorState.track_clicks,
      },
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "restore and verify disposable parent account", status: "passed" },
    ]);
    expect(fixture.account).toMatchObject(fixture.priorState);
  });

  it("uses only the dedicated disposable account and mailbox for member mutation", async () => {
    const fixture = accountClientFixture({ malformedMemberResult: true });
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      disposableAccountId: fixture.accountId,
      disposableMailbox: fixture.disposableMailbox,
      updateRequest: fixture.updateRequest,
      memberRequest: fixture.memberRequest,
    };

    expect(() =>
      createAccountScenarioRegistry({
        ...options,
        disposableAccountId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    ).toThrow("disposable parent account");
    expect(() =>
      createAccountScenarioRegistry({
        ...options,
        memberRequest: { ...fixture.memberRequest, email: "someone-else@example.test" },
      }),
    ).toThrow("disposable member mailbox");

    const result = await runAccountLiveScenarios(createAccountScenarioRegistry(options));

    expect(result.failure).toEqual({ phase: "operation", operationId: "addAccountMember" });
    expect(fixture.client.accounts.addMember).toHaveBeenCalledWith(fixture.memberRequest);
    expect(fixture.client.accounts.removeMember).toHaveBeenCalledWith(fixture.memberId);
    expect(fixture.members.size).toBe(0);
    expect(result.cleanupResults).toEqual([
      { label: "remove and verify disposable account member", status: "passed" },
      { label: "restore and verify disposable parent account", status: "passed" },
    ]);
  });

  it("records restoration and member-removal failures as release-blocking cleanup failures", async () => {
    const restorationFixture = accountClientFixture({ failRestoration: true });
    const restorationResult = await runAccountLiveScenarios(
      createAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: restorationFixture.client,
        disposableAccountId: restorationFixture.accountId,
        disposableMailbox: restorationFixture.disposableMailbox,
        updateRequest: restorationFixture.updateRequest,
        memberRequest: restorationFixture.memberRequest,
      }),
    );
    expect(restorationResult.failure).toEqual({ phase: "cleanup" });
    expect(restorationResult.cleanupResults).toContainEqual({
      label: "restore and verify disposable parent account",
      status: "failed",
    });

    const memberFixture = accountClientFixture({ failMemberCleanup: true });
    const memberResult = await runAccountLiveScenarios(
      createAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: memberFixture.client,
        disposableAccountId: memberFixture.accountId,
        disposableMailbox: memberFixture.disposableMailbox,
        updateRequest: memberFixture.updateRequest,
        memberRequest: memberFixture.memberRequest,
      }),
    );
    expect(memberResult.failure).toEqual({ phase: "cleanup" });
    expect(memberResult.cleanupResults).toContainEqual({
      label: "remove and verify disposable account member",
      status: "failed",
    });
  });

  it("keeps account mutation and invitation data out of canonical live reports", async () => {
    const candidate = inspectFixture();
    const fixture = accountClientFixture();
    const result = await runAccountLiveScenarios(
      createAccountScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        disposableAccountId: fixture.accountId,
        disposableMailbox: fixture.disposableMailbox,
        updateRequest: fixture.updateRequest,
        memberRequest: fixture.memberRequest,
      }),
    );
    const source = canonicalizeJson(
      createLiveReport({
        candidate,
        operationResults: result.operationResults,
        cleanupResults: result.cleanupResults,
      }),
    ).toString("utf8");

    expect(source).not.toContain(fixture.disposableMailbox);
    expect(source).not.toContain(fixture.memberRequest.name);
    expect(source).not.toContain(fixture.memberId);
    expect(source).not.toContain(fixture.priorState.about);
    expect(source).not.toContain(fixture.priorState.website);
    expect(source).toContain('"disposableMailboxUsed":true');
    expect(source).toContain('"invitationDataReported":false');
  });

  it("registers exactly one executable scenario for every packaged suppression primary", () => {
    const fixture = suppressionClientFixture();
    const registry = createSuppressionScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      disposableDomain: fixture.disposableDomain,
      createRequest: fixture.createRequest,
      wipeCreateRequest: fixture.wipeCreateRequest,
    });
    const suppressionEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "suppressions",
    );

    expect(suppressionEntries.map(({ operationId }) => operationId).sort()).toEqual(
      ["getSuppressions", "createSuppression", "deleteSuppression", "deleteAllSuppressions"].sort(),
    );
    expect(suppressionEntries).toHaveLength(4);
    expect(suppressionEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, SuppressionLiveClient>>().toEqualTypeOf<true>();
  });

  it("links suppression iteration to the list primary without a duplicate primary scenario", async () => {
    const fixture = suppressionClientFixture();
    const registry = createSuppressionScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      disposableDomain: fixture.disposableDomain,
      createRequest: fixture.createRequest,
      wipeCreateRequest: fixture.wipeCreateRequest,
    });
    const result = await runSuppressionLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "getSuppressions"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getSuppressions",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
    ]);
    expect(registry.iterators.filter(({ facade }) => facade === "suppressions")).toHaveLength(1);
    expect(registry.primary.get("getSuppressions")?.iterator).toMatchObject({
      operationId: "getSuppressions",
      method: "iterate",
    });
  });

  it("uses positive single-direction suppression pagination for list and iteration", async () => {
    const fixture = suppressionClientFixture();
    const pagination = { limit: 2, before: "previous-page" };
    const registry = createSuppressionScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      disposableDomain: fixture.disposableDomain,
      createRequest: fixture.createRequest,
      wipeCreateRequest: fixture.wipeCreateRequest,
      pagination,
    });
    const result = await runSuppressionLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(fixture.client.suppressions.list).toHaveBeenNthCalledWith(1, pagination);
    expect(fixture.client.suppressions.iterate).toHaveBeenCalledOnce();
    expect(fixture.client.suppressions.iterate).toHaveBeenCalledWith(pagination);
    expect(fixture.client.suppressions.list).not.toHaveBeenCalledWith(
      expect.objectContaining({ after: expect.anything() }),
    );
    expect(result.iteratorResults[0]).toMatchObject({
      evidence: { direction: "backward", limit: 2 },
    });

    expect(() =>
      createSuppressionScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        disposableDomain: fixture.disposableDomain,
        createRequest: fixture.createRequest,
        wipeCreateRequest: fixture.wipeCreateRequest,
        pagination: { limit: 0 },
      }),
    ).toThrow("limit must be an integer from 1 to 100");
  });

  it("wipes only the disposable suppression domain and verifies removal immediately", async () => {
    const fixture = suppressionClientFixture();
    const result = await runSuppressionLiveScenarios(
      createSuppressionScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        disposableDomain: fixture.disposableDomain,
        createRequest: fixture.createRequest,
        wipeCreateRequest: fixture.wipeCreateRequest,
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.suppressions.wipe).toHaveBeenCalledOnce();
    expect(fixture.client.suppressions.wipe).toHaveBeenCalledWith({
      domain: fixture.disposableDomain,
    });
    expect(fixture.records.has(`${fixture.outside.email}|${fixture.outside.domain}`)).toBe(true);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "deleteAllSuppressions"),
    ).toMatchObject({
      evidence: {
        cleanupRegistered: true,
        cleanupVerified: true,
        domainScoped: true,
      },
    });
  });

  it("registers suppression cleanup before validation and drains it in reverse creation order", async () => {
    const malformedFixture = suppressionClientFixture({ malformedCreate: "create" });
    const malformedResult = await runSuppressionLiveScenarios(
      createSuppressionScenarioRegistry({
        profile: inspectFixture().profile,
        client: malformedFixture.client,
        disposableDomain: malformedFixture.disposableDomain,
        createRequest: malformedFixture.createRequest,
        wipeCreateRequest: malformedFixture.wipeCreateRequest,
      }),
    );

    expect(malformedResult.failure).toEqual({
      phase: "operation",
      operationId: "createSuppression",
    });
    expect(malformedResult.cleanupResults).toEqual([
      { label: "delete and verify disposable suppression fixture", status: "passed" },
    ]);

    const fixture = suppressionClientFixture();
    const result = await runSuppressionLiveScenarios(
      createSuppressionScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        disposableDomain: fixture.disposableDomain,
        createRequest: fixture.createRequest,
        wipeCreateRequest: fixture.wipeCreateRequest,
      }),
    );
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable wipe suppression fixture", status: "passed" },
      { label: "delete and verify disposable suppression fixture", status: "passed" },
    ]);

    const cleanupFailureFixture = suppressionClientFixture({ failCleanup: true });
    const cleanupFailureResult = await runSuppressionLiveScenarios(
      createSuppressionScenarioRegistry({
        profile: inspectFixture().profile,
        client: cleanupFailureFixture.client,
        disposableDomain: cleanupFailureFixture.disposableDomain,
        createRequest: cleanupFailureFixture.createRequest,
        wipeCreateRequest: cleanupFailureFixture.wipeCreateRequest,
      }),
    );
    expect(cleanupFailureResult.failure).toEqual({ phase: "cleanup" });
    expect(cleanupFailureResult.cleanupResults).toEqual([
      { label: "delete and verify disposable wipe suppression fixture", status: "failed" },
      { label: "delete and verify disposable suppression fixture", status: "passed" },
    ]);
  });

  it("reports suppression lifecycle and cleanup evidence without disposable data", async () => {
    const candidate = inspectFixture();
    const fixture = suppressionClientFixture();
    const result = await runSuppressionLiveScenarios(
      createSuppressionScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        disposableDomain: fixture.disposableDomain,
        createRequest: fixture.createRequest,
        wipeCreateRequest: fixture.wipeCreateRequest,
      }),
    );
    const source = canonicalizeJson(
      createLiveReport({
        candidate,
        operationResults: result.operationResults,
        iteratorResults: result.iteratorResults,
        cleanupResults: result.cleanupResults,
      }),
    ).toString("utf8");

    expect(source).not.toContain(fixture.createRequest.email);
    expect(source).not.toContain(fixture.wipeCreateRequest.email);
    expect(source).not.toContain(fixture.disposableDomain);
    expect(source).not.toContain(fixture.createRequest.reason);
    expect(source).toContain('"disposableDataUsed":true');
    expect(source).toContain('"domainScoped":true');
    expect(source).toContain('"cleanupVerified":true');
  });

  it("registers exactly one executable scenario for every packaged parent sub-account primary", () => {
    const fixture = subAccountClientFixture();
    const registry = createSubAccountScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      suspendRequest: fixture.suspendRequest,
      absentDomain: fixture.absentDomain,
    });
    const entries = [...registry.primary.values()].filter(({ facade }) => facade === "subAccounts");

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "listSubAccounts",
        "createSubAccount",
        "getSubAccountsUsage",
        "getSubAccount",
        "updateSubAccount",
        "deleteSubAccount",
        "suspendSubAccount",
        "unsuspendSubAccount",
        "unpauseSubAccountDomain",
      ].sort(),
    );
    expect(entries).toHaveLength(9);
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, SubAccountLiveClient>>().toEqualTypeOf<true>();
  });

  it("links parent sub-account iteration to one positive single-direction list scenario", async () => {
    const fixture = subAccountClientFixture();
    const pagination = { limit: 2, after: "next-page" };
    const registry = createSubAccountScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      suspendRequest: fixture.suspendRequest,
      absentDomain: fixture.absentDomain,
      pagination,
    });
    const result = await runSubAccountLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "listSubAccounts"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "listSubAccounts",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 2 },
      },
    ]);
    expect(fixture.client.subAccounts.list).toHaveBeenNthCalledWith(1, pagination);
    expect(fixture.client.subAccounts.iterate).toHaveBeenCalledOnce();
    expect(fixture.client.subAccounts.iterate).toHaveBeenCalledWith(pagination);
    expect(registry.iterators.filter(({ facade }) => facade === "subAccounts")).toHaveLength(1);
    expect(registry.primary.get("listSubAccounts")?.iterator).toMatchObject({
      operationId: "listSubAccounts",
      method: "iterate",
    });

    expect(() =>
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
        pagination: { limit: 0 },
      }),
    ).toThrow("limit must be an integer from 1 to 100");
  });

  it("validates sub-account usage as finite numbers with safe int64 counts", async () => {
    const fixture = subAccountClientFixture();
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.subAccounts.usage).toHaveBeenCalledOnce();
    expect(
      result.operationResults.find(({ operationId }) => operationId === "getSubAccountsUsage"),
    ).toMatchObject({
      status: "passed",
      evidence: {
        allocationMethod: "proportional",
        safeIntegersVerified: true,
        subAccountBuckets: 2,
      },
    });

    const unsafeFixture = subAccountClientFixture({ unsafeUsage: true });
    const unsafeResult = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: unsafeFixture.client,
        createRequest: unsafeFixture.createRequest,
        updateRequest: unsafeFixture.updateRequest,
        suspendRequest: unsafeFixture.suspendRequest,
        absentDomain: unsafeFixture.absentDomain,
      }),
    );
    expect(unsafeResult.failure).toEqual({
      phase: "operation",
      operationId: "getSubAccountsUsage",
    });
    expect(unsafeResult.cleanupResults).toEqual([
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
  });

  it("verifies active, suspended, restored, and deleted sub-account lifecycle states", async () => {
    const fixture = subAccountClientFixture();
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.subAccounts.suspend).toHaveBeenCalledWith(
      fixture.childId,
      fixture.suspendRequest,
    );
    expect(fixture.client.subAccounts.unsuspend).toHaveBeenCalledWith(fixture.childId);
    expect(
      result.operationResults.find(({ operationId }) => operationId === "suspendSubAccount"),
    ).toMatchObject({
      evidence: { status: "suspended", transitionVerified: true },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "unsuspendSubAccount"),
    ).toMatchObject({
      evidence: { status: "active", transitionVerified: true },
    });
    expect(
      result.operationResults.find(({ operationId }) => operationId === "deleteSubAccount"),
    ).toMatchObject({
      evidence: { cleanupVerified: true, deleted: true },
    });
    expect(fixture.records.has(fixture.childId)).toBe(false);
    expect(fixture.calls).toEqual(
      expect.arrayContaining([
        "create",
        "usage",
        "update",
        `suspend:${fixture.suspendRequest.reason}`,
        "unsuspend",
        "delete",
      ]),
    );
  });

  it("unpauses a domain the disposable child does not own and requires the handler's 404", async () => {
    const fixture = subAccountClientFixture();
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.client.subAccounts.unpauseDomain).toHaveBeenCalledWith(
      fixture.childId,
      fixture.absentDomain,
    );
    expect(
      result.operationResults.find(({ operationId }) => operationId === "unpauseSubAccountDomain"),
    ).toMatchObject({ evidence: { absentDomainNotFound: true, status: 404 } });
    expect(fixture.calls.indexOf(`unpauseDomain:${fixture.absentDomain}`)).toBeGreaterThan(
      fixture.calls.indexOf("unsuspend"),
    );
  });

  it.each([
    [
      "a server without the route",
      Object.assign(new Error("Not Found"), { status: 404, body: { message: "Not Found" } }),
    ],
    ["a permission error", Object.assign(new Error("forbidden"), { status: 403 })],
  ])("fails the unpause scenario on %s", async (_case, unpauseFailure) => {
    const fixture = subAccountClientFixture({ unpauseFailure });
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );

    expect(result.failure).toEqual({ phase: "operation", operationId: "unpauseSubAccountDomain" });
    expect((result.failure as unknown as { error: unknown }).error).toBe(unpauseFailure);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
  });

  it("fails the unpause scenario when the new child answers 200 with a domain", async () => {
    const fixture = subAccountClientFixture({
      unpauseResult: {
        object: "domain",
        domain: "absent-child-domain.example.test",
        paused: false,
      },
    });
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );

    expect(result.failure).toEqual({ phase: "operation", operationId: "unpauseSubAccountDomain" });
    expect((result.failure as unknown as { error: Error }).error.message).toBe(
      "Sub-account unpause scenario found a domain on the new child.",
    );
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
  });

  it("registers sub-account cleanup before validation and reports cleanup failures", async () => {
    const malformedFixture = subAccountClientFixture({ malformedCreate: true });
    const malformedResult = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: malformedFixture.client,
        createRequest: malformedFixture.createRequest,
        updateRequest: malformedFixture.updateRequest,
        suspendRequest: malformedFixture.suspendRequest,
        absentDomain: malformedFixture.absentDomain,
      }),
    );

    expect(malformedResult.failure).toEqual({
      phase: "operation",
      operationId: "createSubAccount",
    });
    expect(malformedResult.cleanupResults).toEqual([
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
    expect(malformedFixture.records.has(malformedFixture.childId)).toBe(false);

    const cleanupFailureFixture = subAccountClientFixture({ failCleanup: true });
    const cleanupFailureResult = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: inspectFixture().profile,
        client: cleanupFailureFixture.client,
        createRequest: cleanupFailureFixture.createRequest,
        updateRequest: cleanupFailureFixture.updateRequest,
        suspendRequest: cleanupFailureFixture.suspendRequest,
        absentDomain: cleanupFailureFixture.absentDomain,
      }),
    );
    expect(cleanupFailureResult.failure).toEqual({ phase: "cleanup" });
    expect(cleanupFailureResult.cleanupResults).toEqual([
      { label: "delete and verify disposable sub-account fixture", status: "failed" },
    ]);
  });

  it("reports sub-account lifecycle evidence without disposable or secret material", async () => {
    const candidate = inspectFixture();
    const fixture = subAccountClientFixture();
    const result = await runSubAccountLiveScenarios(
      createSubAccountScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        suspendRequest: fixture.suspendRequest,
        absentDomain: fixture.absentDomain,
      }),
    );
    const source = canonicalizeJson(
      createLiveReport({
        candidate,
        operationResults: result.operationResults,
        iteratorResults: result.iteratorResults,
        cleanupResults: result.cleanupResults,
      }),
    ).toString("utf8");

    expect(source).not.toContain(fixture.childId);
    expect(source).not.toContain(fixture.accountId);
    expect(source).not.toContain(fixture.createRequest.name);
    expect(source).not.toContain(fixture.createRequest.website);
    expect(source).not.toContain(fixture.updateRequest.name);
    expect(source).not.toContain(fixture.suspendRequest.reason);
    expect(source).toContain('"cleanupRegistered":true');
    expect(source).toContain('"disposableDataReported":false');
    expect(source).toContain('"safeIntegersVerified":true');
    expect(source).toContain('"transitionVerified":true');
  });

  it("reuses the dependency lifecycle subaccount and its cleanup for child keys", async () => {
    const profile = inspectFixture().profile;
    const parent = subAccountClientFixture();
    let child: ReturnType<typeof subAccountAPIKeyClientFixture> | undefined;
    let parentWasActive = false;
    const result = await runSubAccountAndAPIKeyLiveScenarios(
      createSubAccountScenarioRegistry({
        profile,
        client: parent.client,
        createRequest: parent.createRequest,
        updateRequest: parent.updateRequest,
        suspendRequest: parent.suspendRequest,
        absentDomain: parent.absentDomain,
      }),
      (subAccountId) => {
        parentWasActive = parent.records.has(subAccountId);
        child = subAccountAPIKeyClientFixture({ subAccountId });
        return createSubAccountAPIKeyScenarioRegistry({
          profile,
          client: child.client,
          subAccountId,
          createChildClient: child.createChildClient,
          createRequest: child.createRequest,
          updateRequest: child.updateRequest,
        });
      },
    );

    expect(parentWasActive).toBe(true);
    expect(child?.subAccountId).toBe(parent.childId);
    expect(result.failure).toBeNull();
    expect(result.subAccounts.operationResults).toHaveLength(9);
    expect(result.subAccountAPIKeys?.operationResults).toHaveLength(5);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable child API-key fixture", status: "passed" },
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
    expect(parent.records.has(parent.childId)).toBe(false);
    expect(child?.records.has(child.keyId)).toBe(false);
  });

  it("cleans up the reused subaccount when its child-key lifecycle fails", async () => {
    const profile = inspectFixture().profile;
    const parent = subAccountClientFixture();
    let child: ReturnType<typeof subAccountAPIKeyClientFixture> | undefined;
    const result = await runSubAccountAndAPIKeyLiveScenarios(
      createSubAccountScenarioRegistry({
        profile,
        client: parent.client,
        createRequest: parent.createRequest,
        updateRequest: parent.updateRequest,
        suspendRequest: parent.suspendRequest,
        absentDomain: parent.absentDomain,
      }),
      (subAccountId) => {
        child = subAccountAPIKeyClientFixture({ malformedSecret: true, subAccountId });
        return createSubAccountAPIKeyScenarioRegistry({
          profile,
          client: child.client,
          subAccountId,
          createChildClient: child.createChildClient,
          createRequest: child.createRequest,
          updateRequest: child.updateRequest,
        });
      },
    );

    expect(result.failure).toEqual({
      phase: "operation",
      operationId: "createSubAccountAPIKey",
      suite: "subAccounts.apiKeys",
    });
    expect(result.subAccounts.operationResults).toHaveLength(8);
    expect(result.subAccountAPIKeys?.failure).toEqual({
      phase: "operation",
      operationId: "createSubAccountAPIKey",
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable child API-key fixture", status: "passed" },
      { label: "delete and verify disposable sub-account fixture", status: "passed" },
    ]);
    expect(parent.records.has(parent.childId)).toBe(false);
    expect(child?.records.has(child.keyId)).toBe(false);
  });

  it("cleans up the reused subaccount when child-key registry validation throws", async () => {
    const profile = inspectFixture().profile;
    const parent = subAccountClientFixture();
    let reusedSubAccountId: string | undefined;
    const run = runSubAccountAndAPIKeyLiveScenarios(
      createSubAccountScenarioRegistry({
        profile,
        client: parent.client,
        createRequest: parent.createRequest,
        updateRequest: parent.updateRequest,
        suspendRequest: parent.suspendRequest,
        absentDomain: parent.absentDomain,
      }),
      (subAccountId) => {
        reusedSubAccountId = subAccountId;
        return createScenarioRegistry(profile);
      },
    );

    await expect(run).rejects.toThrow(
      "Child API-key scenario registry is missing executable listSubAccountAPIKeys",
    );
    expect(reusedSubAccountId).toBe(parent.childId);
    expect(parent.client.subAccounts.delete).toHaveBeenCalledWith(parent.childId);
    expect(parent.records.has(parent.childId)).toBe(false);
  });

  it("registers exactly one executable scenario for every packaged child API-key primary", () => {
    const fixture = subAccountAPIKeyClientFixture();
    const registry = createSubAccountAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      subAccountId: fixture.subAccountId,
      createChildClient: fixture.createChildClient,
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
    });
    const entries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "subAccounts.apiKeys",
    );

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "listSubAccountAPIKeys",
        "createSubAccountAPIKey",
        "getSubAccountAPIKey",
        "updateSubAccountAPIKey",
        "deleteSubAccountAPIKey",
      ].sort(),
    );
    expect(entries).toHaveLength(5);
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, SubAccountAPIKeyLiveClient>>().toEqualTypeOf<true>();
  });

  it("links child-key iteration and preserves subaccount-before-key identifier order", async () => {
    const fixture = subAccountAPIKeyClientFixture();
    const pagination = { limit: 2, before: "previous-page" };
    const registry = createSubAccountAPIKeyScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      subAccountId: fixture.subAccountId,
      createChildClient: fixture.createChildClient,
      createRequest: fixture.createRequest,
      updateRequest: fixture.updateRequest,
      pagination,
    });

    const result = await runSubAccountAPIKeyLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.filter(({ operationId }) => operationId === "listSubAccountAPIKeys"),
    ).toHaveLength(1);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "listSubAccountAPIKeys",
        status: "passed",
        evidence: { direction: "backward", items: 1, limit: 2 },
      },
    ]);
    expect(fixture.client.subAccounts.apiKeys.list).toHaveBeenCalledWith(
      fixture.subAccountId,
      pagination,
    );
    expect(fixture.client.subAccounts.apiKeys.iterate).toHaveBeenCalledWith(
      fixture.subAccountId,
      pagination,
    );
    expect(fixture.client.subAccounts.apiKeys.create).toHaveBeenCalledWith(fixture.subAccountId, {
      ...fixture.createRequest,
      ip_allow_list: [],
    });
    expect(fixture.client.subAccounts.apiKeys.get).toHaveBeenCalledWith(
      fixture.subAccountId,
      fixture.keyId,
    );
    expect(fixture.client.subAccounts.apiKeys.update).toHaveBeenCalledWith(
      fixture.subAccountId,
      fixture.keyId,
      fixture.updateRequest,
    );
    expect(fixture.client.subAccounts.apiKeys.delete).toHaveBeenCalledWith(
      fixture.subAccountId,
      fixture.keyId,
    );
    expect(
      registry.iterators.filter(({ facade }) => facade === "subAccounts.apiKeys"),
    ).toHaveLength(1);
    expect(registry.primary.get("listSubAccountAPIKeys")?.iterator).toMatchObject({
      operationId: "listSubAccountAPIKeys",
      method: "iterate",
    });

    expect(() =>
      createSubAccountAPIKeyScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        subAccountId: fixture.subAccountId,
        createChildClient: fixture.createChildClient,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
        pagination: { limit: 0 },
      }),
    ).toThrow("limit must be an integer from 1 to 100");
  });

  it("bootstraps only the child client and keeps nested-key authority on the parent", async () => {
    const fixture = subAccountAPIKeyClientFixture();
    const result = await runSubAccountAPIKeyLiveScenarios(
      createSubAccountAPIKeyScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        subAccountId: fixture.subAccountId,
        createChildClient: fixture.createChildClient,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
      }),
    );

    expect(result.failure).toBeNull();
    expect(fixture.createChildClient).toHaveBeenCalledOnce();
    expect(fixture.createChildClient).toHaveBeenCalledWith(fixture.secret, fixture.subAccountId);
    expect(fixture.ping).toHaveBeenCalledOnce();
    expect(
      result.operationResults.find(({ operationId }) => operationId === "createSubAccountAPIKey"),
    ).toMatchObject({
      evidence: {
        bootstrapAuthenticated: true,
        parentManaged: true,
        secretsReported: false,
        unsupportedAuthorityGranted: false,
      },
    });

    for (const scope of ["sub-accounts:create", "sub-account-api-keys:write"]) {
      expect(() =>
        createSubAccountAPIKeyScenarioRegistry({
          profile: inspectFixture().profile,
          client: fixture.client,
          subAccountId: fixture.subAccountId,
          createChildClient: fixture.createChildClient,
          createRequest: { label: "unsafe child key", scopes: [scope] },
          updateRequest: fixture.updateRequest,
        }),
      ).toThrow("cannot grant child credentials sub-account management authority");
    }
  });

  it("rejects null and content-identical child-key updates", () => {
    const fixture = subAccountAPIKeyClientFixture();
    const options = {
      profile: inspectFixture().profile,
      client: fixture.client,
      subAccountId: fixture.subAccountId,
      createChildClient: fixture.createChildClient,
      createRequest: fixture.createRequest,
    };

    for (const updateRequest of [
      { label: null, scopes: null, ip_allow_list: null },
      { scopes: [...fixture.createRequest.scopes] },
      { ip_allow_list: [] },
    ]) {
      expect(() => createSubAccountAPIKeyScenarioRegistry({ ...options, updateRequest })).toThrow(
        "must change the created API key",
      );
    }
  });

  it("verifies returned child-key scope and IP allow-list updates", async () => {
    const updateRequest = {
      scopes: ["messages:send:example.test"],
      ip_allow_list: ["203.0.113.7/32"],
    };
    const successful = subAccountAPIKeyClientFixture();
    const successfulResult = await runSubAccountAPIKeyLiveScenarios(
      createSubAccountAPIKeyScenarioRegistry({
        profile: inspectFixture().profile,
        client: successful.client,
        subAccountId: successful.subAccountId,
        createChildClient: successful.createChildClient,
        createRequest: successful.createRequest,
        updateRequest,
      }),
    );

    expect(successfulResult.failure).toBeNull();
    expect(
      successfulResult.operationResults.find(
        ({ operationId }) => operationId === "updateSubAccountAPIKey",
      ),
    ).toMatchObject({ status: "passed", evidence: { updatedFields: 2 } });

    for (const ignoredUpdateField of ["scopes", "ip_allow_list"] as const) {
      const ignored = subAccountAPIKeyClientFixture({ ignoredUpdateField });
      const ignoredResult = await runSubAccountAPIKeyLiveScenarios(
        createSubAccountAPIKeyScenarioRegistry({
          profile: inspectFixture().profile,
          client: ignored.client,
          subAccountId: ignored.subAccountId,
          createChildClient: ignored.createChildClient,
          createRequest: ignored.createRequest,
          updateRequest,
        }),
      );

      expect(ignoredResult.failure).toEqual({
        phase: "operation",
        operationId: "updateSubAccountAPIKey",
      });
    }
  });

  it("registers child-key cleanup before validating the creation-only secret", async () => {
    const fixture = subAccountAPIKeyClientFixture({ malformedSecret: true });
    const result = await runSubAccountAPIKeyLiveScenarios(
      createSubAccountAPIKeyScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        subAccountId: fixture.subAccountId,
        createChildClient: fixture.createChildClient,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
      }),
    );

    expect(result.failure).toEqual({
      phase: "operation",
      operationId: "createSubAccountAPIKey",
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable child API-key fixture", status: "passed" },
    ]);
    expect(fixture.records.has(fixture.keyId)).toBe(false);
    expect(fixture.records.has(fixture.existingKeyId)).toBe(true);
    expect(fixture.createChildClient).not.toHaveBeenCalled();
  });

  it("keeps child-key secrets and disposable identifiers out of live reports", async () => {
    const candidate = inspectFixture();
    const fixture = subAccountAPIKeyClientFixture();
    const result = await runSubAccountAPIKeyLiveScenarios(
      createSubAccountAPIKeyScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        subAccountId: fixture.subAccountId,
        createChildClient: fixture.createChildClient,
        createRequest: fixture.createRequest,
        updateRequest: fixture.updateRequest,
      }),
    );
    const scenarioSource = canonicalizeJson({
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
    }).toString("utf8");
    const source = canonicalizeJson(
      createLiveReport({
        candidate,
        operationResults: result.operationResults,
        iteratorResults: result.iteratorResults,
        cleanupResults: result.cleanupResults,
      }),
    ).toString("utf8");

    expect(scenarioSource).not.toContain(fixture.secret);
    expect(scenarioSource).not.toContain(fixture.subAccountId);
    expect(scenarioSource).not.toContain(fixture.keyId);
    expect(source).not.toContain(fixture.secret);
    expect(source).not.toContain(fixture.subAccountId);
    expect(source).not.toContain(fixture.keyId);
    expect(source).not.toContain(fixture.createRequest.label);
    expect(source).not.toContain(fixture.updateRequest.label);
    expect(source).not.toContain("secret_key");
    expect(source).toContain('"bootstrapAuthenticated":true');
    expect(source).toContain('"secretsReported":false');
    expect(source).toContain('"unsupportedAuthorityGranted":false');
  });

  it("registers exactly one executable scenario for every packaged statistics primary", () => {
    const fixture = statisticsClientFixture();
    const registry = createStatisticsScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      senderDomains: fixture.senderDomains,
    });
    const statisticsEntries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "statistics",
    );

    expect(statisticsEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "getBounceStatistics",
        "getDeliverabilityStatistics",
        "getDeliveryTimeStatistics",
        "getEmailStatistics",
      ].sort(),
    );
    expect(statisticsEntries).toHaveLength(4);
    expect(statisticsEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(registry.primary.get("getEmailStatistics")!.iterator).toMatchObject({
      facade: "statistics",
      method: "emailsPages",
    });
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, StatisticsLiveClient>>().toEqualTypeOf<true>();
  });

  it("refuses a profile without the email statistics page iterator", () => {
    const fixture = statisticsClientFixture();
    const profile = inspectFixture().profile;
    expect(() =>
      createStatisticsScenarioRegistry({
        profile: {
          ...profile,
          iterators: profile.iterators.filter(({ facade }) => facade !== "statistics"),
        },
        client: fixture.client,
        authorization: RESOURCE_AUTHORIZATION,
        senderDomains: fixture.senderDomains,
      }),
    ).toThrow("must link getEmailStatistics emailsPages");
  });

  it("pages the email statistics breakdown and records its page iterator subcase", async () => {
    const fixture = statisticsClientFixture();
    const registry = createStatisticsScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      senderDomains: fixture.senderDomains,
    });

    const result = await runStatisticsLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(result.operationResults).toHaveLength(4);
    expect(result.operationResults[3]).toEqual({
      operationId: "getEmailStatistics",
      status: "passed",
      evidence: {
        direction: "forward",
        limit: 1,
        pageItems: 1,
        senderAuthorization: {
          source: "query.sender_domain",
          quantifier: "every",
          singleDomain: { authorized: true, domainCount: 1, resultBuckets: 1 },
          unauthorizedDomain: { authorized: false, domainCount: 1, status: 400 },
          multiDomain: { authorized: false, domainCount: 2, status: 400 },
        },
      },
    });
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getEmailStatistics",
        status: "passed",
        evidence: { direction: "forward", items: 2, limit: 1 },
      },
    ]);
    expect(fixture.client.statistics.emails).toHaveBeenLastCalledWith({
      breakdown: "domain",
      limit: 1,
    });
    expect(fixture.client.statistics.emailsPages).toHaveBeenCalledExactlyOnceWith({
      breakdown: "domain",
      limit: 1,
    });
  });

  it("fails the email statistics scenario when a page is not a domain breakdown", async () => {
    const fixture = statisticsClientFixture({ flatEmailPages: true });
    const registry = createStatisticsScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      senderDomains: fixture.senderDomains,
    });

    const result = await runStatisticsLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "getEmailStatistics" });
    expect((result.failure as unknown as { error: unknown }).error).toMatchObject({
      name: "TypeError",
      message: expect.stringContaining("must be an email statistics page of a domain breakdown"),
    });
    expect(result.iteratorResults).toEqual([
      { operationId: "getEmailStatistics", status: "failed" },
    ]);
  });

  it("dispatches single- and multi-domain statistics cases through packaged mappings", async () => {
    const candidate = inspectFixture();
    const fixture = statisticsClientFixture();
    const statistics = fixture.client.statistics;
    const original = {
      deliverability: statistics.deliverability as unknown as (params: unknown) => unknown,
      bounces: statistics.bounces as unknown as (params: unknown) => unknown,
      deliveryTimes: statistics.deliveryTimes as unknown as (params: unknown) => unknown,
      emails: statistics.emails as unknown as (params: unknown) => unknown,
    };
    const packagedMethods = {
      packagedDeliverability: vi.fn((params: unknown) => original.deliverability(params)),
      packagedBounces: vi.fn((params: unknown) => original.bounces(params)),
      packagedDeliveryTimes: vi.fn((params: unknown) => original.deliveryTimes(params)),
      packagedEmails: vi.fn((params: unknown) => original.emails(params)),
    };
    Object.assign(statistics, packagedMethods);
    const mappedMethods = new Map([
      ["getDeliverabilityStatistics", "packagedDeliverability"],
      ["getBounceStatistics", "packagedBounces"],
      ["getDeliveryTimeStatistics", "packagedDeliveryTimes"],
      ["getEmailStatistics", "packagedEmails"],
    ]);
    const profile = {
      ...candidate.profile,
      operations: candidate.profile.operations.map((mapping) => ({
        ...mapping,
        method: mappedMethods.get(mapping.operationId) ?? mapping.method,
      })),
    };
    const registry = createStatisticsScenarioRegistry({
      profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      senderDomains: fixture.senderDomains,
    });

    const result = await runStatisticsLiveScenarios(registry);

    expect(result.failure).toBeNull();
    expect(result.operationResults).toHaveLength(4);
    expect(result.operationResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operationId: "getDeliverabilityStatistics",
          status: "passed",
          evidence: {
            senderAuthorization: {
              source: "query.sender_domain",
              quantifier: "every",
              singleDomain: { authorized: true, domainCount: 1, resultBuckets: 1 },
              unauthorizedDomain: { authorized: false, domainCount: 1, status: 400 },
              multiDomain: { authorized: false, domainCount: 2, status: 400 },
            },
          },
        }),
        expect.objectContaining({ operationId: "getBounceStatistics", status: "passed" }),
        expect.objectContaining({ operationId: "getDeliveryTimeStatistics", status: "passed" }),
        expect.objectContaining({ operationId: "getEmailStatistics", status: "passed" }),
      ]),
    );
    expect(packagedMethods.packagedEmails).toHaveBeenNthCalledWith(4, {
      breakdown: "domain",
      limit: 1,
    });
    for (const method of Object.values(packagedMethods)) {
      expect(method).toHaveBeenNthCalledWith(1, {
        sender_domain: fixture.firstDomain,
      });
      expect(method).toHaveBeenNthCalledWith(2, {
        sender_domain: fixture.secondDomain,
      });
      expect(method).toHaveBeenNthCalledWith(3, {
        sender_domain: `${fixture.firstDomain},${fixture.secondDomain}`,
      });
    }
  });

  it("requires every comma-separated statistics domain to be authorized", async () => {
    const fixture = statisticsClientFixture({ checkEveryDomain: false });
    const createRegistry = (
      authorization: Parameters<typeof createStatisticsScenarioRegistry>[0]["authorization"],
    ) =>
      createStatisticsScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        authorization,
        senderDomains: fixture.senderDomains,
      });

    const result = await runStatisticsLiveScenarios(createRegistry(RESOURCE_AUTHORIZATION));

    expect(result.failure).toEqual({
      phase: "operation",
      operationId: "getDeliverabilityStatistics",
    });
    expect(result.operationResults).toEqual([
      { operationId: "getDeliverabilityStatistics", status: "failed" },
    ]);
    expect(fixture.client.statistics.deliverability).toHaveBeenCalledTimes(3);

    const firstOnlyAuthorization = structuredClone(RESOURCE_AUTHORIZATION) as unknown as Record<
      string,
      Record<string, unknown>
    >;
    firstOnlyAuthorization.getDeliverabilityStatistics!.quantifier = "one";
    expect(() =>
      createRegistry(
        firstOnlyAuthorization as unknown as Parameters<
          typeof createStatisticsScenarioRegistry
        >[0]["authorization"],
      ),
    ).toThrow("must authorize every comma-separated sender_domain value");
  });

  it("keeps statistics report authorization evidence free of domains and query-bearing URLs", async () => {
    const candidate = inspectFixture();
    const fixture = statisticsClientFixture();
    const registry = createStatisticsScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      authorization: RESOURCE_AUTHORIZATION,
      senderDomains: fixture.senderDomains,
    });
    const result = await runStatisticsLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      secrets: Object.values(fixture.senderDomains),
    });
    const source = canonicalizeJson(report).toString("utf8");
    const statisticsRows = (
      report.operations as Array<{
        operationId: string;
        status: string;
        evidence?: unknown;
      }>
    ).filter(({ operationId }) =>
      [
        "getDeliverabilityStatistics",
        "getBounceStatistics",
        "getDeliveryTimeStatistics",
        "getEmailStatistics",
      ].includes(operationId),
    );

    expect(statisticsRows).toHaveLength(4);
    expect(statisticsRows.every(({ status, evidence }) => status === "passed" && evidence)).toBe(
      true,
    );
    expect(source).toContain('"source":"query.sender_domain"');
    expect(source).toContain('"quantifier":"every"');
    expect(source).not.toContain(fixture.firstDomain);
    expect(source).not.toContain(fixture.secondDomain);
    expect(source).not.toContain("statistics sender is not authorized");
    expect(source).not.toMatch(/https?:\/\//u);
    expect(source).not.toContain("?sender_domain=");
  });
});

describe("segment live scenarios", () => {
  it("registers every segment primary across its three facades and links all three iterators", () => {
    const registry = segmentRegistry(segmentClientFixture());
    const facades = ["segments", "segments.contacts", "contacts.segments"];
    const segmentEntries = [...registry.primary.values()].filter(({ facade }) =>
      facades.includes(facade),
    );

    expect(segmentEntries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "createSegment",
        "deleteSegment",
        "getContactSegments",
        "getSegment",
        "getSegmentContacts",
        "getSegments",
        "previewSegment",
        "updateSegment",
      ].sort(),
    );
    expect(segmentEntries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(
      registry.iterators
        .filter(({ facade }) => facades.includes(facade))
        .map(({ operationId, method }) => `${operationId}.${method}`),
    ).toEqual(["getSegments.iterate", "getSegmentContacts.iterate", "getContactSegments.iterate"]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, SegmentLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the disposable segment lifecycle in order and sends no mail", async () => {
    const fixture = segmentClientFixture();
    const result = await runSegmentLiveScenarios(segmentRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "createSegment",
      "previewSegment",
      "getSegment",
      "getSegments",
      "getSegmentContacts",
      "getContactSegments",
      "updateSegment",
      "deleteSegment",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getSegments",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
      {
        operationId: "getSegmentContacts",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 1 },
      },
      {
        operationId: "getContactSegments",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
    ]);
    const evidence = (operationId: string) =>
      result.operationResults.find((entry) => entry.operationId === operationId)?.evidence;
    expect(evidence("createSegment")).toEqual({ cleanupRegistered: true, state: "building" });
    expect(evidence("previewSegment")).toEqual({ counted: false, contacts: 1 });
    expect(evidence("getSegment")).toEqual({ matched: true, state: "building" });
    expect(evidence("getSegments")).toMatchObject({ listed: true, limit: 1 });
    expect(evidence("updateSegment")).toEqual({ busyRetries: 0, renamed: true });
    expect(evidence("deleteSegment")).toEqual({
      busyRetries: 0,
      cleanupVerified: true,
      contactDeleted: true,
      deleted: true,
    });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable segment", status: "passed" },
      { label: "delete and verify segment contact fixture", status: "passed" },
    ]);
    expect(fixture.segments.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
    expect(fixture.sleeps).toEqual([]);

    const methods = fixture.calls.map(({ method }) => method);
    expect(methods.slice(0, 2)).toEqual(["contacts.create", "segments.create"]);
    expect(methods.indexOf("segments.preview")).toBeLessThan(methods.indexOf("segments.get"));
    expect(methods.indexOf("segments.update")).toBeLessThan(methods.indexOf("segments.delete"));
    expect(methods.indexOf("segments.delete")).toBeLessThan(methods.indexOf("contacts.delete"));
    // The rule names the contact's stored address, and the create gives the time zone.
    const normalizedEmail = fixture.contactEmail.toLowerCase();
    const definition = {
      schema_version: 1,
      match: "all",
      conditions: [{ field: "email", op: "equal", value: normalizedEmail }],
    };
    expect(fixture.calls.find(({ method }) => method === "segments.create")?.args).toEqual([
      { name: "SDK live segment", definition, timezone: "Europe/Berlin" },
    ]);
    expect(fixture.calls.find(({ method }) => method === "segments.preview")?.args).toEqual([
      { definition, timezone: "Europe/Berlin" },
    ]);
    expect(fixture.calls.find(({ method }) => method === "segments.update")?.args).toEqual([
      "66666666-6666-4666-8666-666666666666",
      { name: "Updated SDK live segment" },
    ]);
    expect(
      fixture.calls
        .filter(({ method }) => method.startsWith("contacts.segments."))
        .map(({ args }) => args[0]),
    ).toEqual([normalizedEmail, normalizedEmail, normalizedEmail]);
  });

  it("tries a busy update and delete again after each wait", async () => {
    const fixture = segmentClientFixture({ busyUpdates: 2, busyDeletes: 1 });
    const result = await runSegmentLiveScenarios(segmentRegistry(fixture));

    expect(result.failure).toBeNull();
    const evidence = (operationId: string) =>
      result.operationResults.find((entry) => entry.operationId === operationId)?.evidence;
    expect(evidence("updateSegment")).toEqual({ busyRetries: 2, renamed: true });
    expect(evidence("deleteSegment")).toMatchObject({ busyRetries: 1, deleted: true });
    expect(fixture.sleeps).toEqual([10_000, 10_000, 10_000]);
    expect(fixture.calls.filter(({ method }) => method === "segments.update")).toHaveLength(3);
    expect(fixture.segments.size).toBe(0);
  });

  it("gives up after five retries and still removes the segment and the contact", async () => {
    const fixture = segmentClientFixture({ busyUpdates: 6 });
    const result = await runSegmentLiveScenarios(segmentRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "updateSegment" });
    expect((result.failure as unknown as { error: unknown }).error).toMatchObject({
      status: 409,
    });
    expect(fixture.sleeps).toEqual([10_000, 10_000, 10_000, 10_000, 10_000]);
    expect(fixture.calls.filter(({ method }) => method === "segments.update")).toHaveLength(6);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable segment", status: "passed" },
      { label: "delete and verify segment contact fixture", status: "passed" },
    ]);
    expect(fixture.segments.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
  });

  it("does not wait on an error that is not a 409", async () => {
    const fixture = segmentClientFixture({
      updateFailure: Object.assign(new Error("server error"), { status: 500 }),
    });
    const result = await runSegmentLiveScenarios(segmentRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "updateSegment" });
    expect(fixture.sleeps).toEqual([]);
    expect(fixture.calls.filter(({ method }) => method === "segments.update")).toHaveLength(1);
    expect(fixture.segments.size).toBe(0);
  });

  it("refuses an updated name that matches the created one", () => {
    const fixture = segmentClientFixture();

    expect(() =>
      createSegmentScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        contactEmail: fixture.contactEmail,
        segmentName: "Same name",
        updatedSegmentName: "Same name",
      }),
    ).toThrow("must differ from the created name");
  });
});

describe("form live scenarios", () => {
  it("registers every form, sign-up and consent record primary and links the iterators", () => {
    const registry = formRegistry(formClientFixture());
    const facades = ["forms", "forms.signups", "consentRecords"];
    const entries = [...registry.primary.values()].filter(({ facade }) => facades.includes(facade));

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "createForm",
        "deleteForm",
        "getConsentRecord",
        "getConsentRecords",
        "getForm",
        "getFormSignups",
        "getForms",
        "publishForm",
        "turnOffForm",
        "turnOnForm",
        "updateForm",
      ].sort(),
    );
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(
      registry.iterators
        .filter(({ facade }) => facades.includes(facade))
        .map(({ operationId, method }) => `${operationId}.${method}`),
    ).toEqual(["getConsentRecords.iterate", "getForms.iterate", "getFormSignups.iterate"]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, FormLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the form lifecycle and the consent records in order and sends no mail", async () => {
    const fixture = formClientFixture();
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "createForm",
      "updateForm",
      "publishForm",
      "getForm",
      "turnOffForm",
      "turnOnForm",
      "getForms",
      "getFormSignups",
      "getConsentRecords",
      "getConsentRecord",
      "deleteForm",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getForms",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
      {
        operationId: "getFormSignups",
        status: "passed",
        evidence: { direction: "forward", items: 0, limit: 1 },
      },
      {
        operationId: "getConsentRecords",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
    ]);
    const evidence = (operationId: string) =>
      result.operationResults.find((entry) => entry.operationId === operationId)?.evidence;
    expect(evidence("createForm")).toEqual({ cleanupRegistered: true, state: "off" });
    expect(evidence("updateForm")).toEqual({
      renamed: true,
      translated: true,
      unsubscribePage: true,
    });
    expect(evidence("publishForm")).toEqual({ checking: true });
    expect(evidence("getForm")).toEqual({ live: true, reads: 3 });
    expect(evidence("turnOffForm")).toEqual({ state: "off" });
    expect(evidence("turnOnForm")).toEqual({ state: "live" });
    expect(evidence("getForms")).toMatchObject({ listed: true, limit: 1 });
    expect(evidence("getFormSignups")).toEqual({ direction: "forward", limit: 1, pageItems: 0 });
    expect(evidence("getConsentRecords")).toMatchObject({
      confirmationEmail: false,
      listed: true,
    });
    expect(evidence("getConsentRecord")).toEqual({ matched: true });
    expect(evidence("deleteForm")).toEqual({ cleanupVerified: true, deleted: true });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify consent contact fixture", status: "passed" },
      { label: "delete and verify disposable form", status: "passed" },
      { label: "delete and verify form list fixture", status: "passed" },
    ]);
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
    expect(fixture.sleeps).toEqual([5_000, 5_000]);

    const methods = fixture.calls.map(({ method }) => method);
    expect(methods.slice(0, 2)).toEqual(["lists.create", "forms.create"]);
    expect(fixture.calls[0]!.args).toEqual([{ name: "SDK live form list", opt_in: "single" }]);
    expect(fixture.calls[1]!.args).toEqual([
      {
        name: "SDK live form",
        language: "en",
        list_ids: ["88888888-8888-4888-8888-888888888888"],
        from: { email: "sdk-live-form@verified.example.test" },
        content: { privacy_url: "https://verified.example.test/privacy" },
      },
    ]);
    expect(fixture.calls.find(({ method }) => method === "forms.update")?.args).toEqual([
      "abababab-abab-4bab-8bab-abababababab",
      {
        name: "Updated SDK live form",
        translations: { de: { content: { heading: "Unser Newsletter-Test" } } },
        unsubscribe_page: {
          enabled: true,
          texts: { heading: "Leave this list?", note: "" },
        },
      },
    ]);
    // The language and the unsubscribe page go online with the publish.
    expect(methods.indexOf("forms.update")).toBeLessThan(methods.indexOf("forms.publish"));
    // The form is read until its publish ends, and only then turned off.
    expect(
      methods.slice(methods.indexOf("forms.publish") + 1, methods.indexOf("forms.turnOff")),
    ).toEqual(["forms.get", "forms.get", "forms.get"]);
    expect(methods.indexOf("forms.turnOn")).toBeGreaterThan(methods.indexOf("forms.turnOff"));
    const upsert = fixture.calls.find(({ method }) => method === "lists.contacts.upsert");
    expect(upsert?.args).toEqual([
      "88888888-8888-4888-8888-888888888888",
      "sdk+consent@example.com",
      {
        subscription_status: "confirmed",
        consent: { given_at: expect.any(String), text: "Yes, send me SDK live mail." },
      },
    ]);
    expect(
      fixture.calls
        .filter(({ method }) => method.startsWith("consentRecords.list"))
        .map(({ args }) => args[0]),
    ).toContainEqual({ limit: 1, email: "sdk+consent@example.com" });
    // The sign-ups are read while the form exists.
    expect(
      fixture.calls
        .filter(({ method }) => method.startsWith("forms.signups."))
        .map(({ method, args }) => [method, ...args]),
    ).toEqual([
      ["forms.signups.list", "abababab-abab-4bab-8bab-abababababab", { limit: 1 }],
      ["forms.signups.iterate", "abababab-abab-4bab-8bab-abababababab", { limit: 1 }],
    ]);
    expect(methods.indexOf("forms.signups.iterate")).toBeLessThan(methods.indexOf("forms.delete"));
    // The form goes before its list, since a list that a form uses can't be deleted.
    expect(methods.lastIndexOf("forms.delete")).toBeLessThan(methods.indexOf("lists.delete"));
  });

  it.each([
    ["translations", "must add the second language"],
    ["unsubscribe_page", "must turn on the unsubscribe page"],
  ] as const)("fails when the update does not keep %s", async (ignoredUpdateField, message) => {
    const fixture = formClientFixture({ ignoredUpdateField });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "updateForm" });
    expect((result.failure as unknown as { error: Error }).error.message).toContain(message);
    expect(fixture.calls.some(({ method }) => method === "forms.publish")).toBe(false);
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
  });

  it("fails when the form has a sign-up", async () => {
    const fixture = formClientFixture({ signups: [{ object: "form_signup" }] });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getFormSignups" });
    expect((result.failure as unknown as { error: Error }).error.message).toContain(
      "nobody signs up with the form",
    );
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
  });

  it("stops reading after three minutes of publishing and still removes everything", async () => {
    const fixture = formClientFixture({ publishingReads: 100 });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getForm" });
    expect(fixture.sleeps).toHaveLength(35);
    expect(fixture.sleeps.every((ms) => ms === 5_000)).toBe(true);
    expect(fixture.calls.filter(({ method }) => method === "forms.get")).toHaveLength(36 + 1);
    expect(fixture.calls.some(({ method }) => method === "forms.turnOff")).toBe(false);
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
  });

  it.each(["failed", "not_run", "changed"] as const)(
    "fails when the publish ends with %s",
    async (publishEnd) => {
      const fixture = formClientFixture({ publishEnd });
      const result = await runFormLiveScenarios(formRegistry(fixture));

      expect(result.failure).toEqual({ phase: "operation", operationId: "getForm" });
      expect((result.failure as unknown as { error: Error }).error.message).toContain(publishEnd);
      expect(fixture.forms.size).toBe(0);
      expect(fixture.lists.size).toBe(0);
    },
  );

  it("removes the form before its list when a later scenario fails", async () => {
    const fixture = formClientFixture({ turnOffFailure: liveError(500, "server error") });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "turnOffForm" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable form", status: "passed" },
      { label: "delete and verify form list fixture", status: "passed" },
    ]);
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
  });

  it("finds and deletes the form list by name when its create response is lost", async () => {
    const fixture = formClientFixture({ loseCreateResponse: "list" });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createForm" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify form list fixture", status: "passed" },
    ]);
    expect(fixture.calls.find(({ method }) => method === "lists.list")?.args).toEqual([
      { name: "SDK live form list", limit: 100 },
    ]);
    expect(fixture.calls.some(({ method }) => method === "forms.create")).toBe(false);
    expect(fixture.lists.size).toBe(0);
  });

  it("finds and deletes the form by name when its create response is lost", async () => {
    const fixture = formClientFixture({ loseCreateResponse: "form" });
    const result = await runFormLiveScenarios(formRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createForm" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable form", status: "passed" },
      { label: "delete and verify form list fixture", status: "passed" },
    ]);
    expect(fixture.calls.find(({ method }) => method === "forms.list")?.args).toEqual([
      { limit: 100 },
    ]);
    const methods = fixture.calls.map(({ method }) => method);
    expect(methods.indexOf("forms.delete")).toBeLessThan(methods.indexOf("lists.delete"));
    // The list's ID came back, so its cleanup needs no lookup.
    expect(methods).not.toContain("lists.list");
    expect(fixture.forms.size).toBe(0);
    expect(fixture.lists.size).toBe(0);
  });

  it("refuses an updated name that matches the created one", () => {
    const fixture = formClientFixture();

    expect(() =>
      createFormScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        senderEmail: "sdk-live-form@verified.example.test",
        privacyUrl: "https://verified.example.test/privacy",
        listName: "SDK live form list",
        formName: "Same name",
        updatedFormName: "Same name",
        contactEmail: fixture.contactEmail,
      }),
    ).toThrow("must differ from the created name");
  });

  it("refuses a packaged profile whose forms facade lacks an operation", () => {
    const fixture = formClientFixture();

    expect(() =>
      createFormScenarioRegistry({
        profile: profileWith((profile) => {
          profile.operations = profile.operations.filter(
            ({ operationId }) => operationId !== "turnOnForm",
          );
        }),
        client: fixture.client,
        senderEmail: "sdk-live-form@verified.example.test",
        privacyUrl: "https://verified.example.test/privacy",
        listName: "SDK live form list",
        formName: "SDK live form",
        updatedFormName: "Updated SDK live form",
        contactEmail: fixture.contactEmail,
      }),
    ).toThrow(/^Packaged form operation mismatch/u);
  });
});

describe("contact field live scenarios", () => {
  it("registers every contact field primary on its facade without an iterator", () => {
    const registry = contactFieldRegistry(contactFieldClientFixture());
    const entries = [...registry.primary.values()].filter(
      ({ facade }) => facade === "contactFields",
    );

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "createContactField",
        "deleteContactField",
        "getContactField",
        "getContactFields",
        "updateContactField",
      ].sort(),
    );
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(executableOperationIds(registry)).toEqual(
      entries.map(({ operationId }) => operationId).sort(),
    );
    expect(registry.iterators.filter(({ facade }) => facade === "contactFields")).toEqual([]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, ContactFieldLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the disposable field lifecycle in order and passes the cleanup on a 404", async () => {
    const fixture = contactFieldClientFixture();
    const result = await runContactFieldLiveScenarios(contactFieldRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "createContactField",
      "getContactField",
      "getContactFields",
      "updateContactField",
      "deleteContactField",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults).toEqual([]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable contact field", status: "passed" },
    ]);
    expect(fixture.fields.size).toBe(0);
    expect(fixture.calls.find(({ method }) => method === "contactFields.create")?.args).toEqual([
      { key: "sdk_live_field", label: "SDK live field", type: "string" },
    ]);
    expect(fixture.calls.find(({ method }) => method === "contactFields.update")?.args).toEqual([
      "sdk_live_field",
      { label: "SDK live field renamed" },
    ]);
    // The scenario deleted the field, so the cleanup's delete answered 404.
    expect(fixture.calls.filter(({ method }) => method === "contactFields.delete")).toHaveLength(2);
  });

  it("removes the field when a scenario fails part way", async () => {
    const fixture = contactFieldClientFixture({ listFailure: liveError(500, "server error") });
    const result = await runContactFieldLiveScenarios(contactFieldRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getContactFields" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable contact field", status: "passed" },
    ]);
    expect(fixture.fields.size).toBe(0);
  });

  it.each([
    [
      "a missing operation",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations = profile.operations.filter(
          ({ operationId }) => operationId !== "updateContactField",
        );
      },
    ],
    [
      "an orphaned operation",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations.push({
          operationId: "renameContactField",
          facade: "contactFields",
          method: "rename",
        });
      },
    ],
    [
      "a wrong method name",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations.find(({ operationId }) => operationId === "getContactField")!.method =
          "read";
      },
    ],
    [
      "an iterator",
      (profile: { iterators: EditableMapping[] }) => {
        profile.iterators.push({
          operationId: "getContactFields",
          facade: "contactFields",
          method: "iterate",
        });
      },
    ],
  ])("refuses a packaged profile with %s on contactFields", (_case, edit) => {
    expect(() =>
      contactFieldRegistry(
        contactFieldClientFixture(),
        profileWith(
          edit as (profile: {
            operations: EditableMapping[];
            iterators: EditableMapping[];
          }) => void,
        ),
      ),
    ).toThrow(/^Packaged contact field operation mismatch/u);
  });
});

describe("event live scenarios", () => {
  it("registers every event primary across its two facades and links the event iterator", () => {
    const registry = eventRegistry(eventClientFixture());
    const facades = ["events", "events.names"];
    const entries = [...registry.primary.values()].filter(({ facade }) => facades.includes(facade));

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "deleteEventName",
        "getEventName",
        "getEventNames",
        "getEvents",
        "saveEventName",
        "sendEvent",
        "sendEventBatch",
      ].sort(),
    );
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(executableOperationIds(registry)).toEqual(
      entries.map(({ operationId }) => operationId).sort(),
    );
    expect(
      registry.iterators
        .filter(({ facade }) => facades.includes(facade))
        .map(({ operationId, method }) => `${operationId}.${method}`),
    ).toEqual(["getEvents.iterate"]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, EventLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the event lifecycle in order and leaves only the sent event name", async () => {
    const fixture = eventClientFixture();
    const result = await runEventLiveScenarios(eventRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "sendEvent",
      "sendEventBatch",
      "getEvents",
      "getEventNames",
      "saveEventName",
      "getEventName",
      "deleteEventName",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults).toEqual([
      {
        operationId: "getEvents",
        status: "passed",
        evidence: { direction: "forward", items: 1, limit: 1 },
      },
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable event name", status: "passed" },
      { label: "delete and verify event contact fixture", status: "passed" },
    ]);
    expect(fixture.contacts.size).toBe(0);
    expect([...fixture.names.keys()]).toEqual(["sdk-live.event"]);
    expect(fixture.sleeps).toEqual([]);

    const call = (method: string) => fixture.calls.find((entry) => entry.method === method)?.args;
    expect(call("events.send")).toEqual([{ event: "sdk-live.event", email: fixture.contactEmail }]);
    expect(call("events.sendBatch")).toEqual([
      {
        data: [
          { event: "sdk-live.event", contact_id: "88888888-8888-4888-8888-888888888888" },
          { event: "sdk-live.event", email: fixture.contactEmail },
        ],
      },
    ]);
    expect(
      fixture.calls.filter(({ method }) => method === "events.list").map(({ args }) => args[0]),
    ).toEqual([
      { email: fixture.contactEmail, event: "sdk-live.event" },
      { email: fixture.contactEmail, event: "sdk-live.event", limit: 1 },
    ]);
    expect(call("events.names.save")).toEqual([
      "sdk-live.saved.1",
      { fields: { total: "number" } },
    ]);
    // The scenario deleted the saved name, so the cleanup's delete answered 404.
    expect(fixture.calls.filter(({ method }) => method === "events.names.delete")).toHaveLength(2);
  });

  it("reads the event list again until it holds all three sent events", async () => {
    // The second read holds only the first event; the third holds all three.
    const fixture = eventClientFixture({ listedCounts: [0, 1] });
    const result = await runEventLiveScenarios(eventRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(
      result.operationResults.find(({ operationId }) => operationId === "getEvents")?.evidence,
    ).toMatchObject({ listed: true, reads: 3 });
    expect(fixture.sleeps).toEqual([5_000, 5_000]);
  });

  it("fails after twelve reads that hold only one of the sent events and still removes the contact", async () => {
    const fixture = eventClientFixture({ listedCounts: Array.from({ length: 20 }, () => 1) });
    const result = await runEventLiveScenarios(eventRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getEvents" });
    expect(String((result.failure as unknown as { error: Error }).error.message)).toContain(
      "after 12 reads",
    );
    expect(fixture.calls.filter(({ method }) => method === "events.list")).toHaveLength(12);
    expect(fixture.sleeps).toEqual(Array.from({ length: 11 }, () => 5_000));
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify event contact fixture", status: "passed" },
    ]);
    expect(fixture.contacts.size).toBe(0);
  });

  it("removes the saved name and the contact when a scenario fails part way", async () => {
    const fixture = eventClientFixture({ getNameFailures: [liveError(500, "server error")] });
    const result = await runEventLiveScenarios(eventRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getEventName" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable event name", status: "passed" },
      { label: "delete and verify event contact fixture", status: "passed" },
    ]);
    expect([...fixture.names.keys()]).toEqual(["sdk-live.event"]);
    expect(fixture.contacts.size).toBe(0);
  });

  it.each([
    [
      "a missing operation",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations = profile.operations.filter(
          ({ operationId }) => operationId !== "saveEventName",
        );
      },
    ],
    [
      "an orphaned operation",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations.push({
          operationId: "renameEventName",
          facade: "events.names",
          method: "rename",
        });
      },
    ],
    [
      "a wrong method name",
      (profile: { operations: EditableMapping[] }) => {
        profile.operations.find(({ operationId }) => operationId === "saveEventName")!.method =
          "put";
      },
    ],
    [
      "an iterator",
      (profile: { iterators: EditableMapping[] }) => {
        profile.iterators.push({
          operationId: "getEventNames",
          facade: "events.names",
          method: "iterate",
        });
      },
    ],
  ])("refuses a packaged profile with %s on events.names", (_case, edit) => {
    expect(() =>
      eventRegistry(
        eventClientFixture(),
        profileWith(
          edit as (profile: {
            operations: EditableMapping[];
            iterators: EditableMapping[];
          }) => void,
        ),
      ),
    ).toThrow(/^Packaged event name operation mismatch/u);
  });
});

describe("automation live scenarios", () => {
  const automationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const evidenceOf = (
    result: Awaited<ReturnType<typeof runAutomationLiveScenarios>>,
    operationId: string,
  ) => result.operationResults.find((entry) => entry.operationId === operationId)?.evidence;
  const busy = () => liveError(409, "The automation is being changed.");

  it("registers every automation primary across its four facades and links all four iterators", () => {
    const registry = automationRegistry(automationClientFixture());
    const facades = [
      "automations",
      "automations.versions",
      "automations.runs",
      "contacts.automationRuns",
    ];
    const entries = [...registry.primary.values()].filter(({ facade }) => facades.includes(facade));

    expect(entries.map(({ operationId }) => operationId).sort()).toEqual(
      [
        "cancelAutomationRun",
        "cancelAutomationRuns",
        "createAutomation",
        "deleteAutomation",
        "getAutomation",
        "getAutomationRun",
        "getAutomationRuns",
        "getAutomationStatistics",
        "getAutomationVersions",
        "getAutomations",
        "getContactAutomationRuns",
        "pauseAutomation",
        "previewAutomation",
        "publishAutomation",
        "resumeAutomation",
        "sendAutomationRunEvent",
        "simulateAutomation",
        "skipAutomationRunWait",
        "stopAutomation",
        "testAutomation",
        "updateAutomation",
      ].sort(),
    );
    expect(entries.every(({ run }) => typeof run === "function")).toBe(true);
    expect(executableOperationIds(registry)).toEqual(
      entries.map(({ operationId }) => operationId).sort(),
    );
    expect(
      registry.iterators
        .filter(({ facade }) => facades.includes(facade))
        .map(({ operationId, method }) => `${operationId}.${method}`),
    ).toEqual([
      "getAutomations.iterate",
      "getAutomationVersions.iterate",
      "getAutomationRuns.iterate",
      "getContactAutomationRuns.iterate",
    ]);
    expect(registry.primary.size).toBe(154);
    expectTypeOf<IsAssignable<AhaSendClient, AutomationLiveClient>>().toEqualTypeOf<true>();
  });

  it("runs the automation lifecycle in order with one sandbox test run and sends no mail", async () => {
    const fixture = automationClientFixture();
    const result = await runAutomationLiveScenarios(automationRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(result.operationResults.map(({ operationId }) => operationId)).toEqual([
      "createAutomation",
      "getAutomation",
      "getAutomations",
      "updateAutomation",
      "getAutomationVersions",
      "previewAutomation",
      "simulateAutomation",
      "publishAutomation",
      "pauseAutomation",
      "resumeAutomation",
      "testAutomation",
      "getAutomationRuns",
      "getContactAutomationRuns",
      "getAutomationRun",
      "skipAutomationRunWait",
      "sendAutomationRunEvent",
      "cancelAutomationRun",
      "cancelAutomationRuns",
      "getAutomationStatistics",
      "stopAutomation",
      "deleteAutomation",
    ]);
    expect(result.operationResults.every(({ status }) => status === "passed")).toBe(true);
    expect(result.iteratorResults.map(({ operationId, status }) => [operationId, status])).toEqual([
      ["getAutomations", "passed"],
      ["getAutomationVersions", "passed"],
      ["getAutomationRuns", "passed"],
      ["getContactAutomationRuns", "passed"],
    ]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable automation", status: "passed" },
      { label: "delete and verify automation contact fixture", status: "passed" },
    ]);
    expect(fixture.automations.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
    expect(fixture.sleeps).toEqual([]);
    expect(evidenceOf(result, "cancelAutomationRuns")).toEqual({
      accepted: true,
      busyRetries: 0,
      status: 202,
    });

    const call = (method: string) => fixture.calls.find((entry) => entry.method === method)?.args;
    const definition = (holdDuration: string) => ({
      schema_version: 1,
      triggers: [{ type: "event", event: "sdk-live.automation.1" }],
      entry: { mode: "every_time" },
      start: "wait",
      steps: [
        { id: "wait", type: "delay", config: { duration: "1d" }, next: { default: "await" } },
        {
          id: "await",
          type: "wait_for_event",
          config: { event: "sdk-live.automation.1.done", timeout: "1d" },
          next: { received: "hold", timeout: "done" },
        },
        {
          id: "hold",
          type: "delay",
          config: { duration: holdDuration },
          next: { default: "done" },
        },
        { id: "done", type: "exit", config: { reason: "SDK live acceptance" } },
      ],
    });
    expect(call("automations.create")).toEqual([
      {
        name: "SDK live automation",
        type: "transactional",
        timezone: "UTC",
        definition: definition("1d"),
      },
    ]);
    expect(call("automations.update")).toEqual([
      automationId,
      { name: "Updated SDK live automation", definition: definition("2d") },
      { ifRevision: 1 },
    ]);
    expect(call("automations.publish")).toEqual([automationId, { ifRevision: 2 }]);
    const normalizedEmail = fixture.contactEmail.toLowerCase();
    expect(call("automations.test")).toEqual([
      automationId,
      { version: "published", email: normalizedEmail, sandbox: true },
    ]);
    expect(call("contacts.automationRuns.list")?.[0]).toBe(normalizedEmail);
    const methods = fixture.calls.map(({ method }) => method);
    expect(methods.slice(0, 2)).toEqual(["contacts.create", "automations.create"]);
    expect(methods.lastIndexOf("automations.delete")).toBeLessThan(
      methods.lastIndexOf("contacts.delete"),
    );
  });

  it("reads the test run until it waits at wait, await and hold in turn", async () => {
    const fixture = automationClientFixture({ runLag: 2 });
    const result = await runAutomationLiveScenarios(automationRegistry(fixture));

    expect(result.failure).toBeNull();
    expect(evidenceOf(result, "getAutomationRun")).toEqual({
      reads: 3,
      stepId: "wait",
      visits: 0,
    });
    expect(evidenceOf(result, "skipAutomationRunWait")).toEqual({ reads: 3, stepId: "await" });
    expect(evidenceOf(result, "sendAutomationRunEvent")).toEqual({ reads: 3, stepId: "hold" });
    expect(fixture.sleeps).toEqual(Array.from({ length: 6 }, () => 5_000));
    const steps = fixture.calls
      .filter(({ method }) => method === "automations.runs.get")
      .map(({ args }) => `${args[2]}:${args[3] === null ? "moving" : "waiting"}`);
    expect(steps).toEqual([
      "wait:moving",
      "wait:moving",
      "wait:waiting",
      "wait:moving",
      "wait:moving",
      "await:waiting",
      "await:moving",
      "await:moving",
      "hold:waiting",
      // The cancel scenario reads the cancelled run.
      "hold:waiting",
    ]);
    const methods = fixture.calls.map(({ method }) => method);
    expect(methods.indexOf("automations.runs.skipWait")).toBeGreaterThan(
      methods.indexOf("automations.runs.get"),
    );
    expect(
      fixture.calls.find(({ method }) => method === "automations.runs.skipWait")?.args[2],
    ).toEqual({ step_id: "wait" });
    expect(
      fixture.calls.find(({ method }) => method === "automations.runs.sendEvent")?.args[2],
    ).toEqual({ step_id: "await" });
  });

  it("fails after twelve reads of a run that does not reach its wait and still removes everything", async () => {
    const fixture = automationClientFixture({ runLag: 20 });
    const result = await runAutomationLiveScenarios(automationRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "getAutomationRun" });
    expect(String((result.failure as unknown as { error: Error }).error.message)).toContain(
      "after 12 reads",
    );
    expect(fixture.calls.filter(({ method }) => method === "automations.runs.get")).toHaveLength(
      12,
    );
    expect(fixture.sleeps).toEqual(Array.from({ length: 11 }, () => 5_000));
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable automation", status: "passed" },
      { label: "delete and verify automation contact fixture", status: "passed" },
    ]);
    expect(fixture.automations.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
  });

  const busyWrites = [
    ["update", "updateAutomation"],
    ["publish", "publishAutomation"],
    ["pause", "pauseAutomation"],
    ["resume", "resumeAutomation"],
    ["stop", "stopAutomation"],
    ["cancelRuns", "cancelAutomationRuns"],
    ["delete", "deleteAutomation"],
  ] as const;

  it.each(busyWrites)(
    "tries a busy %s again up to five times, ten seconds apart",
    async (method, operationId) => {
      const fixture = automationClientFixture({
        failures: { [method]: Array.from({ length: 5 }, busy) },
      });
      const result = await runAutomationLiveScenarios(automationRegistry(fixture));

      expect(result.failure).toBeNull();
      expect(evidenceOf(result, operationId)).toMatchObject({ busyRetries: 5 });
      expect(fixture.sleeps).toEqual(Array.from({ length: 5 }, () => 10_000));
      expect(fixture.automations.size).toBe(0);
    },
  );

  it.each(busyWrites)(
    "gives up on a %s that stays busy after five retries",
    async (method, operationId) => {
      const fixture = automationClientFixture({
        failures: { [method]: Array.from({ length: 6 }, busy) },
      });
      const result = await runAutomationLiveScenarios(automationRegistry(fixture));

      expect(result.failure).toEqual({ phase: "operation", operationId });
      expect((result.failure as unknown as { error: unknown }).error).toMatchObject({
        status: 409,
      });
      expect(fixture.sleeps).toEqual(Array.from({ length: 5 }, () => 10_000));
      expect(fixture.automations.size).toBe(0);
      expect(fixture.contacts.size).toBe(0);
    },
  );

  it.each(busyWrites)(
    "rethrows an error of %s that is not a 409 without a wait",
    async (method, operationId) => {
      const fixture = automationClientFixture({
        failures: { [method]: [liveError(500, "server error")] },
      });
      const result = await runAutomationLiveScenarios(automationRegistry(fixture));

      expect(result.failure).toEqual({ phase: "operation", operationId });
      expect(fixture.sleeps).toEqual([]);
      expect(fixture.automations.size).toBe(0);
    },
  );

  it.each([
    ["create", "createAutomation", "automations.create"],
    ["test", "testAutomation", "automations.test"],
    ["runs.cancel", "cancelAutomationRun", "automations.runs.cancel"],
    ["runs.skipWait", "skipAutomationRunWait", "automations.runs.skipWait"],
    ["runs.sendEvent", "sendAutomationRunEvent", "automations.runs.sendEvent"],
  ] as const)("rethrows a 409 of %s at once", async (method, operationId, recorded) => {
    const fixture = automationClientFixture({ failures: { [method]: [busy()] } });
    const result = await runAutomationLiveScenarios(automationRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId });
    expect(fixture.calls.filter((entry) => entry.method === recorded)).toHaveLength(1);
    expect(fixture.sleeps).toEqual([]);
    expect(fixture.automations.size).toBe(0);
    expect(fixture.contacts.size).toBe(0);
  });

  it("sends no second create after an idempotency conflict", async () => {
    const conflict = new AhaSendIdempotencyConflictError({
      status: 409,
      message: "A request with this Idempotency-Key is still in progress.",
      body: null,
      retryAfterSeconds: 1,
    });
    const fixture = automationClientFixture({ failures: { create: [conflict] } });
    const result = await runAutomationLiveScenarios(automationRegistry(fixture));

    expect(result.failure).toEqual({ phase: "operation", operationId: "createAutomation" });
    expect((result.failure as unknown as { error: unknown }).error).toBe(conflict);
    expect(fixture.calls.filter(({ method }) => method === "automations.create")).toHaveLength(1);
    expect(fixture.sleeps).toEqual([]);
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify disposable automation", status: "passed" },
      { label: "delete and verify automation contact fixture", status: "passed" },
    ]);
  });

  it.each(["SDK live automation", "Updated SDK live automation"])(
    "finds by the name %s an automation whose create answer was lost, and leaves other automations alone",
    async (lostCreateName) => {
      const otherId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
      const fixture = automationClientFixture({
        loseCreateAnswer: true,
        lostCreateName,
        otherAutomations: [{ id: otherId, name: "Order follow-up" }],
      });
      const result = await runAutomationLiveScenarios(automationRegistry(fixture));

      expect(result.failure).toEqual({ phase: "operation", operationId: "createAutomation" });
      expect(fixture.calls.find(({ method }) => method === "automations.list")?.args).toEqual([
        { limit: 100 },
      ]);
      expect(
        fixture.calls.filter(({ method }) =>
          ["automations.cancelRuns", "automations.delete"].includes(method),
        ),
      ).toEqual([
        { method: "automations.cancelRuns", args: [automationId] },
        { method: "automations.delete", args: [automationId] },
      ]);
      expect(result.cleanupResults).toEqual([
        { label: "delete and verify disposable automation", status: "passed" },
        { label: "delete and verify automation contact fixture", status: "passed" },
      ]);
      expect([...fixture.automations.keys()]).toEqual([otherId]);
      expect(fixture.contacts.size).toBe(0);
    },
  );

  it("refuses an updated name that matches the created one", () => {
    const fixture = automationClientFixture();

    expect(() =>
      createAutomationScenarioRegistry({
        profile: inspectFixture().profile,
        client: fixture.client,
        contactEmail: fixture.contactEmail,
        automationName: "Same name",
        updatedAutomationName: "Same name",
        triggerEvent: "sdk-live.automation.1",
        waitEvent: "sdk-live.automation.1.done",
      }),
    ).toThrow("must differ from the created name");
  });
});

describe("live cleanup and reporting", () => {
  function persistedFailureArtifacts(reportPath: string, sidecarPath: string) {
    const source = readFileSync(reportPath);
    const sidecar = readFileSync(sidecarPath, "utf8");
    const parsed = JSON.parse(source.toString("utf8")) as {
      operations: Array<Record<string, unknown>>;
      iterators: Array<Record<string, unknown>>;
      cleanup: Array<Record<string, unknown>>;
    };
    const validateSchema = new Ajv({ allErrors: true }).compile(liveReportSchema);
    expect(source).toEqual(canonicalizeJson(parsed));
    expect(sidecar).toBe(`${sha256Hex(source)}\n`);
    expect(validateSchema(parsed), JSON.stringify(validateSchema.errors)).toBe(true);
    return { parsed, source, sidecar };
  }

  async function operationFailureWrapper(candidate: LiveCandidate, error: unknown) {
    const fixture = domainClientFixture({ getFailure: error });
    const result = await runDomainLiveScenarios(
      createDomainScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        createRequest: { domain: fixture.domain },
      }),
    );
    expect(result.failure).not.toBeNull();
    expect((result.failure as unknown as { error: unknown }).error).toBe(error);
    return result.failure!;
  }

  async function cleanupFailureWrapper(candidate: LiveCandidate, error: unknown) {
    const fixture = domainClientFixture({ cleanupFailure: error });
    const result = await runDomainLiveScenarios(
      createDomainScenarioRegistry({
        profile: candidate.profile,
        client: fixture.client,
        createRequest: { domain: fixture.domain },
      }),
    );
    expect(result.failure).not.toBeNull();
    const cause = (result.failure as unknown as { error: unknown }).error;
    expect(cause).toBeInstanceOf(AggregateError);
    expect((cause as AggregateError).errors).toEqual([error]);
    return { cause, failure: result.failure! };
  }

  it("persists redacted operation failure evidence and its sidecar before rejecting", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const secret = "operation-live-secret";
    const controlledIdentifier = "controlled-operation.example";
    const message = `operation failed for ${controlledIdentifier} with ${secret}`;
    const original = new Error(message);
    const failure = await operationFailureWrapper(candidate, original);
    const operationId = failure.operationId!;
    const operationResults = complete.operations.map((result) =>
      result.operationId === operationId ? { ...result, status: "failed" as const } : result,
    );
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-operation-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults,
          iteratorResults: complete.iterators,
          cleanupResults: [{ label: `delete ${controlledIdentifier}`, status: "passed" }],
        },
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
        secrets: [secret, controlledIdentifier],
      }),
    ).rejects.toBe(original);

    const { parsed, source, sidecar } = persistedFailureArtifacts(reportPath, sidecarPath);
    const failed = parsed.operations.find((result) => result.operationId === operationId);
    expect(failed).toMatchObject({
      status: "failed",
      failure: {
        phase: "operation",
        name: "Error",
        message: "operation failed for [REDACTED] with [REDACTED]",
      },
    });
    for (const sensitive of [secret, controlledIdentifier]) {
      expect(source.toString("utf8")).not.toContain(sensitive);
      expect(sidecar).not.toContain(sensitive);
    }
  });

  it("persists cleanup failures before rejecting with the original cleanup error", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const controlledIdentifier = "controlled-cleanup.example";
    const cleanupError = new Error(`cleanup failed for ${controlledIdentifier}`);
    const { cause: original, failure } = await cleanupFailureWrapper(candidate, cleanupError);
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-cleanup-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults: complete.operations,
          iteratorResults: complete.iterators,
          cleanupResults: [{ label: `delete ${controlledIdentifier}`, status: "failed" }],
        },
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
        secrets: [controlledIdentifier],
      }),
    ).rejects.toBe(original);

    const { parsed, source, sidecar } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.cleanup).toEqual([{ label: "delete [REDACTED]", status: "failed" }]);
    expect(source.toString("utf8")).not.toContain(controlledIdentifier);
    expect(sidecar).not.toContain(controlledIdentifier);
  });

  it("retains live outcomes in serialization-safe evidence when report finalization fails", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const operationFailure = new Error("operation failed before finalization");
    const failure = await operationFailureWrapper(candidate, operationFailure);
    const failedOperationId = failure.operationId!;
    const failedIteratorId = complete.iterators[0]!.operationId;
    const unsafeOperationId = complete.operations.find(
      ({ operationId }) => operationId !== failedOperationId,
    )!.operationId;
    const operationResults = complete.operations.map((result) =>
      result.operationId === failedOperationId
        ? { ...result, status: "failed" as const }
        : result.operationId === unsafeOperationId
          ? { ...result, evidence: { unserializable: 1n } }
          : result,
    );
    const iteratorResults = complete.iterators.map((result, index) =>
      index === 0 ? { ...result, status: "failed" as const } : result,
    );
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-finalization-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults,
          iteratorResults,
          cleanupResults: [
            { label: "delete retained resource", status: "failed" },
            { label: "delete other resource", status: "passed" },
          ],
        },
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
      }),
    ).rejects.toBe(operationFailure);

    const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.operations).toHaveLength(complete.operations.length);
    expect(parsed.iterators).toHaveLength(complete.iterators.length);
    expect(
      parsed.operations.find((result) => result.operationId === failedOperationId),
    ).toMatchObject({
      status: "failed",
      failure: {
        phase: "operation",
        name: "Error",
        message: operationFailure.message,
      },
      reportFailure: {
        phase: "report-finalization",
        name: "TypeError",
      },
    });
    expect(parsed.operations.map(({ operationId, status }) => ({ operationId, status }))).toEqual(
      operationResults.map(({ operationId, status }) => ({ operationId, status })),
    );
    expect(parsed.iterators.map(({ operationId, status }) => ({ operationId, status }))).toEqual(
      iteratorResults.map(({ operationId, status }) => ({ operationId, status })),
    );
    expect(
      parsed.iterators.find((result) => result.operationId === failedIteratorId),
    ).toMatchObject({
      status: "failed",
    });
    expect(parsed.cleanup).toEqual([
      { label: "delete retained resource", status: "failed" },
      { label: "delete other resource", status: "passed" },
    ]);
  });

  it("persists a standalone report-finalization failure without rewriting scenario status", async () => {
    const candidate = inspectFixture();
    const operationId = candidate.profile.operations[0]!.operationId;
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-only-finalization-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults: [{ operationId, status: "passed", evidence: { unserializable: 1n } }],
        },
        reportPath,
        reportSidecarPath: sidecarPath,
      }),
    ).rejects.toThrow("bigint values");

    const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.operations.find((result) => result.operationId === operationId)).toMatchObject({
      status: "passed",
      reportFailure: {
        phase: "report-finalization",
        name: "TypeError",
      },
    });
  });

  it("persists canonical fallback evidence when failure-contract validation rejects an outcome", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const operationFailure = new Error("operation failed before artifact validation");
    const failure = await operationFailureWrapper(candidate, operationFailure);
    const operationId = failure.operationId!;
    const operationResults = complete.operations.map((result) =>
      result.operationId === operationId ? { ...result, status: "failed" as const } : result,
    );
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-contract-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults,
          iteratorResults: complete.iterators,
          cleanupResults: [{ label: "invalid cleanup outcome", status: "invalid" as never }],
        },
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
      }),
    ).rejects.toBe(operationFailure);

    const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.cleanup).toEqual([]);
    expect(parsed.operations.find((result) => result.operationId === operationId)).toMatchObject({
      status: "failed",
      failure: {
        phase: "operation",
        name: "Error",
        message: operationFailure.message,
      },
      reportFailure: {
        phase: "report-finalization",
        name: "TypeError",
        message: "Live acceptance report cleanup result 0 has an invalid status.",
      },
    });
  });

  it("persists report-finalization evidence when strict success validation rejects a result", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const operationId = complete.operations[0]!.operationId;
    const operationResults = complete.operations.map((result, index) =>
      index === 0 ? { ...result, status: "skipped" as const } : result,
    );
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-strict-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        results: {
          operationResults,
          iteratorResults: complete.iterators,
          cleanupResults: [],
        },
        reportPath,
        reportSidecarPath: sidecarPath,
      }),
    ).rejects.toThrow("Primary operation inventory requires every result to pass");

    const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.operations).toHaveLength(complete.operations.length);
    expect(parsed.operations.find((result) => result.operationId === operationId)).toMatchObject({
      status: "skipped",
      reportFailure: {
        phase: "report-finalization",
        name: "TypeError",
        message: expect.stringContaining("requires every result to pass"),
      },
    });
  });

  it("records raw post-install failures that have no operation identifier", async () => {
    const candidate = inspectFixture();
    const secret = "post-install-live-secret";
    const failure = new TypeError(`Installed candidate is unusable: ${secret}`);
    const operationId = candidate.profile.operations[0]!.operationId;
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-run-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
        secrets: [secret],
      }),
    ).rejects.toBe(failure);

    const { parsed, source, sidecar } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.operations.find((result) => result.operationId === operationId)).toMatchObject({
      status: "pending",
      failure: {
        phase: "run",
        name: "TypeError",
        message: "Installed candidate is unusable: [REDACTED]",
      },
    });
    expect(source.toString("utf8")).not.toContain(secret);
    expect(sidecar).not.toContain(secret);
  });

  it("preserves raw object failures that happen to contain an error property", async () => {
    const candidate = inspectFixture();
    const failure = { error: "raw failure detail" };
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-raw-object-failure-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");

    await expect(
      persistLiveAcceptanceEvidence({
        candidate,
        failure,
        reportPath,
        reportSidecarPath: sidecarPath,
      }),
    ).rejects.toBe(failure);

    const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
    expect(parsed.operations[0]).toMatchObject({
      status: "pending",
      failure: {
        phase: "run",
        name: "ThrownValue",
        message: "[object Object]",
      },
    });
  });

  it("preserves nullish raw failures instead of replacing them during finalization", async () => {
    const candidate = inspectFixture();
    for (const [label, failure] of [
      ["null", null],
      ["undefined", undefined],
    ] as const) {
      const directory = mkdtempSync(join(tmpdir(), `ahasend-live-${label}-failure-`));
      temporaryDirectories.push(directory);
      const reportPath = join(directory, "live-report.json");
      const sidecarPath = join(directory, "live-report.sha256");
      let rejected = false;
      let received: unknown = Symbol("not rejected");

      try {
        await persistLiveAcceptanceEvidence({
          candidate,
          failure,
          reportPath,
          reportSidecarPath: sidecarPath,
        });
      } catch (error) {
        rejected = true;
        received = error;
      }

      expect(rejected).toBe(true);
      expect(received).toBe(failure);
      const { parsed } = persistedFailureArtifacts(reportPath, sidecarPath);
      expect(parsed.operations[0]).toMatchObject({
        status: "pending",
        failure: {
          phase: "run",
          name: "ThrownValue",
          message: label,
        },
      });
    }
  });

  it("retains immediately registered cleanup after a later failure and runs it in reverse order", async () => {
    const order: string[] = [];

    await expect(
      runWithCleanup(async (cleanup) => {
        cleanup.register("first create", () => {
          order.push("first");
        });
        cleanup.register("second create", async () => {
          await Promise.resolve();
          order.push("second");
        });
        throw new Error("later live scenario failed");
      }),
    ).rejects.toThrow("later live scenario failed");
    expect(order).toEqual(["second", "first"]);
  });

  it("runs every cleanup after one cleanup fails and retains reportable results", async () => {
    const order: string[] = [];
    const cleanup = createCleanupRegistry();
    cleanup.register("first", () => {
      order.push("first");
    });
    cleanup.register("failing", () => {
      order.push("failing");
      throw new Error("cleanup failed");
    });
    cleanup.register("last", () => {
      order.push("last");
    });

    await expect(cleanup.run()).rejects.toThrow("1 cleanup action(s) failed");
    expect(order).toEqual(["last", "failing", "first"]);
    expect(cleanup.size).toBe(0);
    expect(cleanup.results).toEqual([
      { label: "last", status: "passed" },
      { label: "failing", status: "failed" },
      { label: "first", status: "passed" },
    ]);
  });

  it("registers domain cleanup before later lifecycle work and verifies removal", async () => {
    const fixture = domainClientFixture({ failGet: true });
    const registry = createDomainScenarioRegistry({
      profile: inspectFixture().profile,
      client: fixture.client,
      createRequest: { domain: fixture.domain },
    });

    const result = await runDomainLiveScenarios(registry);

    expect(result.failure).toEqual({ phase: "operation", operationId: "getDomain" });
    expect(result.cleanupResults).toEqual([
      { label: "delete and verify domain fixture", status: "passed" },
    ]);
    expect(fixture.calls).toEqual([
      'list:{"limit":1}',
      'iterate:{"limit":1}',
      'list:{"limit":1,"sending_type":"transactional"}',
      "create",
      "get",
      "delete",
      "get",
    ]);
  });

  it("keeps domain requests and cleanup reports free of live secret material", async () => {
    const candidate = inspectFixture();
    const fixture = domainClientFixture();
    const privateKey = "live-domain-private-key";
    const registry = createDomainScenarioRegistry({
      profile: candidate.profile,
      client: fixture.client,
      createRequest: {
        domain: fixture.domain,
        dkim_private_key: privateKey,
      },
    });
    const result = await runDomainLiveScenarios(registry);
    const report = createLiveReport({
      candidate,
      operationResults: result.operationResults,
      iteratorResults: result.iteratorResults,
      cleanupResults: result.cleanupResults,
      secrets: [fixture.domain, privateKey],
    });
    const source = canonicalizeJson(report).toString("utf8");

    expect(source).not.toContain(fixture.domain);
    expect(source).not.toContain(privateKey);
    expect(report.cleanup).toEqual([
      { label: "delete and verify domain fixture", status: "passed" },
    ]);
  });

  it("writes a redacted canonical report and linked detached digest", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const secret = "live-api-key-value";
    const oneTimeSecretKey = "one-time-secret-key-value";
    const dkimPrivateKey = "private-key-material";
    const overlappingSecretPrefix = "aha-live";
    const overlappingSecret = "aha-live-secret-value";
    const bufferedCredential = "buffered-credential-value";
    const typedArrayCredential = "typed-array-credential-value";
    const environmentApiKey = "environment-api-key-value";
    const environmentToken = "environment-token-value";
    const environmentWebhookSecret = "environment-webhook-secret-value";
    const standaloneApiKey = `aha-sk-${"A".repeat(64)}`;
    const pemPrivateKey = [
      "-----BEGIN PRIVATE",
      " KEY-----\nfixture-private-key\n-----END PRIVATE",
      " KEY-----",
    ].join("");
    complete.operations[0]!.evidence = {
      apiKey: secret,
      request: `Authorization: Bearer ${secret}`,
      response: `safe prefix ${secret}`,
      secret_key: oneTimeSecretKey,
      dkim_private_key: dkimPrivateKey,
      overlappingValue: overlappingSecret,
      [`credential-${secret}`]: true,
      bufferedValue: Buffer.from(bufferedCredential, "utf8"),
      typedArrayValue: Uint8Array.from(Buffer.from(typedArrayCredential, "utf8")),
      AHASEND_API_KEY: environmentApiKey,
      AHASEND_TOKEN: environmentToken,
      AHASEND_WEBHOOK_SECRET: environmentWebhookSecret,
      neutralApiOutput: standaloneApiKey,
      neutralPemOutput: pemPrivateKey,
    };
    const report = createLiveReport({
      candidate,
      operationResults: complete.operations,
      iteratorResults: complete.iterators,
      cleanupResults: [{ label: "delete fixture", status: "passed" }],
      secrets: [secret, overlappingSecretPrefix, overlappingSecret],
    });
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-report-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const written = await writeLiveReport({ report, candidate, reportPath });
    const reportSource = readFileSync(reportPath);
    const sidecar = readFileSync(written.reportSidecarPath);
    const parsed = JSON.parse(reportSource.toString("utf8")) as {
      candidate: { manifestSha256: string };
      contractSha256: Record<string, string>;
      profileSha256: string;
      captureSha256: string;
      keysSha256: Record<string, string>;
      package: { name: string; version: string };
      tarballSha256: string;
      operations: Array<{ status: string; evidence?: Record<string, unknown> }>;
      iterators: Array<{ status: string }>;
    };
    const validateSchema = new Ajv({ allErrors: true }).compile(liveReportSchema);

    expect(reportSource).toEqual(canonicalizeJson(parsed));
    expect(reportSource.toString("utf8")).not.toContain(secret);
    expect(reportSource.toString("utf8")).not.toContain(oneTimeSecretKey);
    expect(reportSource.toString("utf8")).not.toContain(dkimPrivateKey);
    expect(reportSource.toString("utf8")).not.toContain(environmentApiKey);
    expect(reportSource.toString("utf8")).not.toContain(environmentToken);
    expect(reportSource.toString("utf8")).not.toContain(environmentWebhookSecret);
    expect(reportSource.toString("utf8")).not.toContain(standaloneApiKey);
    expect(reportSource.toString("utf8")).not.toContain(pemPrivateKey);
    expect(reportSource.toString("utf8")).not.toContain(overlappingSecret);
    expect(reportSource.toString("utf8")).not.toContain("-secret-value");
    expect(parsed.operations[0]?.evidence).toMatchObject({
      overlappingValue: "[REDACTED]",
      "credential-[REDACTED]": true,
      bufferedValue: "[REDACTED]",
      typedArrayValue: "[REDACTED]",
      AHASEND_API_KEY: "[REDACTED]",
      AHASEND_TOKEN: "[REDACTED]",
      AHASEND_WEBHOOK_SECRET: "[REDACTED]",
      neutralApiOutput: "[REDACTED]",
      neutralPemOutput: "[REDACTED]",
    });
    expect(reportSource.toString("utf8")).toContain("[REDACTED]");
    expect(sidecar.toString("utf8")).toBe(`${sha256Hex(reportSource)}\n`);
    expect(validateSchema(parsed), JSON.stringify(validateSchema.errors)).toBe(true);
    expect(parsed).toMatchObject({
      candidate: { manifestSha256: candidate.manifestSha256 },
      contractSha256: candidate.manifest.contractSha256,
      profileSha256: candidate.profile.profileSha256,
      captureSha256: candidate.manifest.captureSha256,
      keysSha256: candidate.manifest.keysSha256,
      package: candidate.package,
      tarballSha256: candidate.tarballSha256,
    });
    expect(parsed.operations).toHaveLength(154);
    expect(parsed.operations.filter(({ status }) => status === "passed")).toHaveLength(154);
    expect(parsed.iterators).toHaveLength(29);
    expect(parsed.iterators.filter(({ status }) => status === "passed")).toHaveLength(29);
    expect(
      validateLiveReportArtifacts({ reportSource, reportSidecar: sidecar, candidate }),
    ).toMatchObject({
      reportSha256: written.reportSha256,
      operations: 154,
      iterators: 29,
      authorizationOutcomes: 12,
      sandboxOutcomes: 3,
      unexpectedFailures: 0,
      cleanupFailures: 0,
      leakedSecrets: 0,
    });
  });

  it("rolls back the report when publishing the sidecar completion marker fails", async () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const report = createLiveReport({
      candidate,
      operationResults: complete.operations,
      iteratorResults: complete.iterators,
    });
    const directory = mkdtempSync(join(tmpdir(), "ahasend-live-report-publication-"));
    temporaryDirectories.push(directory);
    const reportPath = join(directory, "live-report.json");
    const sidecarPath = join(directory, "live-report.sha256");
    const existingSidecar = "pre-existing-sidecar\n";
    writeFileSync(sidecarPath, existingSidecar, { flag: "wx" });

    await expect(
      writeLiveReport({ report, candidate, reportPath, reportSidecarPath: sidecarPath }),
    ).rejects.toMatchObject({ code: "EEXIST" });

    expect(() => readFileSync(reportPath)).toThrow();
    expect(readFileSync(sidecarPath, "utf8")).toBe(existingSidecar);
  });

  it("keeps failure outcomes schema-valid while strict success validation rejects them", () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const report = createLiveReport({
      candidate,
      operationResults: complete.operations,
      iteratorResults: complete.iterators,
      cleanupResults: [{ label: "delete fixture", status: "passed" }],
    }) as unknown as {
      operations: Array<{ status: string }>;
      iterators: Array<{ status: string }>;
      cleanup: Array<{ status: string }>;
    };
    const validateSchema = new Ajv({ allErrors: true }).compile(liveReportSchema);
    const validateStrictly = (value: unknown) => {
      const source = canonicalizeJson(value);
      return validateLiveReportArtifacts({
        reportSource: source,
        reportSidecar: `${sha256Hex(source)}\n`,
        candidate,
      });
    };
    const outcomes = [
      {
        name: "failed operation",
        mutate(value: typeof report) {
          value.operations[0]!.status = "failed";
        },
        error: "requires every result to pass",
      },
      {
        name: "pending iterator",
        mutate(value: typeof report) {
          value.iterators[0]!.status = "pending";
        },
        error: "requires every result to pass",
      },
      {
        name: "failed cleanup",
        mutate(value: typeof report) {
          value.cleanup[0]!.status = "failed";
        },
        error: "requires zero cleanup failures",
      },
    ];

    for (const outcome of outcomes) {
      const mutated = structuredClone(report);
      outcome.mutate(mutated);

      expect(
        validateSchema(mutated),
        `${outcome.name}: ${JSON.stringify(validateSchema.errors)}`,
      ).toBe(true);
      expect(() => validateStrictly(mutated), outcome.name).toThrow(outcome.error);
    }
  });

  it("rejects incomplete, failed, skipped, and unlinked terminal scenario outcomes", () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const report = createLiveReport({
      candidate,
      operationResults: complete.operations,
      iteratorResults: complete.iterators,
    }) as {
      operations: Array<Record<string, unknown>>;
      iterators: Array<Record<string, unknown>>;
    };
    const validate = (value: unknown) => {
      const source = canonicalizeJson(value);
      return validateLiveReportArtifacts({
        reportSource: source,
        reportSidecar: `${sha256Hex(source)}\n`,
        candidate,
      });
    };

    const failed = structuredClone(report);
    failed.operations[0]!.status = "failed";
    expect(() => validate(failed)).toThrow("requires every result to pass");

    const skipped = structuredClone(report);
    skipped.operations[0]!.status = "skipped";
    expect(() => validate(skipped)).toThrow("requires every result to pass");

    const pendingIterator = structuredClone(report);
    pendingIterator.iterators[0]!.status = "pending";
    expect(() => validate(pendingIterator)).toThrow("requires every result to pass");

    const duplicateIterator = structuredClone(report);
    duplicateIterator.iterators[1]!.operationId = duplicateIterator.iterators[0]!.operationId;
    duplicateIterator.iterators[1]!.facade = duplicateIterator.iterators[0]!.facade;
    expect(() => validate(duplicateIterator)).toThrow("duplicate operationId");

    const unlinkedIterator = structuredClone(report);
    (unlinkedIterator.iterators[0]!.evidence as Record<string, unknown>).limit = 2;
    expect(() => validate(unlinkedIterator)).toThrow("linked positive-limit list subcase");

    const unlinkedPages = structuredClone(report);
    const emailStatistics = unlinkedPages.operations.find(
      ({ operationId }) => operationId === "getEmailStatistics",
    )!;
    delete (emailStatistics.evidence as Record<string, unknown>).limit;
    expect(() => validate(unlinkedPages)).toThrow("linked positive-limit list subcase");

    const missing = structuredClone(report);
    missing.operations.pop();
    expect(() => validate(missing)).toThrow("must contain exactly 154 results");

    const missingIterator = structuredClone(report);
    missingIterator.iterators.pop();
    expect(() => validate(missingIterator)).toThrow("must contain exactly 29 results");

    const orphan = structuredClone(report);
    orphan.operations[0]!.operationId = "orphanedOperation";
    expect(() => validate(orphan)).toThrow("is not present in the packaged profile");

    const orphanIterator = structuredClone(report);
    orphanIterator.iterators[0]!.operationId = "orphanedIterator";
    expect(() => validate(orphanIterator)).toThrow("is not present in the packaged profile");
  });

  it("rejects cleanup failures, leaked secrets, and missing required live outcomes", () => {
    const candidate = inspectFixture();
    const complete = completeLiveResults(candidate);
    const baseReport = createLiveReport({
      candidate,
      operationResults: complete.operations,
      iteratorResults: complete.iterators,
      cleanupResults: [{ label: "delete fixture", status: "passed" }],
    }) as unknown as {
      cleanup: Array<Record<string, unknown>>;
      operations: Array<Record<string, unknown>>;
    };
    const validate = (value: unknown) => {
      const source = canonicalizeJson(value);
      return validateLiveReportArtifacts({
        reportSource: source,
        reportSidecar: `${sha256Hex(source)}\n`,
        candidate,
      });
    };

    const cleanupFailure = structuredClone(baseReport);
    cleanupFailure.cleanup[0]!.status = "failed";
    expect(() => validate(cleanupFailure)).toThrow("requires zero cleanup failures");

    const leakedPattern = structuredClone(baseReport);
    leakedPattern.operations[0]!.evidence = {
      output: `aha-sk-${"A".repeat(64)}`,
    };
    expect(() => validate(leakedPattern)).toThrow("requires zero leaked secrets");

    const leakedSensitiveField = structuredClone(baseReport);
    leakedSensitiveField.operations[0]!.evidence = { secret: "plain-text-credential" };
    expect(() => validate(leakedSensitiveField)).toThrow("requires zero leaked secrets");

    const missingSandbox = structuredClone(baseReport);
    const message = missingSandbox.operations.find(
      ({ operationId }) => operationId === "createMessage",
    )!;
    delete (message.evidence as Record<string, unknown>).sandbox;
    expect(() => validate(missingSandbox)).toThrow("createMessage sandbox");

    const missingMultiDomain = structuredClone(baseReport);
    const statistics = missingMultiDomain.operations.find(
      ({ operationId }) => operationId === "getDeliverabilityStatistics",
    )!;
    delete (statistics.evidence as { senderAuthorization: Record<string, unknown> })
      .senderAuthorization.multiDomain;
    expect(() => validate(missingMultiDomain)).toThrow("senderAuthorization.multiDomain");

    const incompleteBatchEvidence = structuredClone(baseReport);
    const contactBatch = incompleteBatchEvidence.operations.find(
      ({ operationId }) => operationId === "batchUpsertContacts",
    )!;
    delete (contactBatch.evidence as Record<string, unknown>).fullSuccessObjects;
    expect(() => validate(incompleteBatchEvidence)).toThrow(
      "batchUpsertContacts fullSuccessObjects",
    );

    const missingTemplateSend = structuredClone(baseReport);
    const createTemplateMessage = missingTemplateSend.operations.find(
      ({ operationId }) => operationId === "createTemplateMessage",
    )!;
    delete (createTemplateMessage.evidence as Record<string, unknown>).templateSend;
    expect(() => validate(missingTemplateSend)).toThrow("createTemplateMessage templateSend");

    const unfilledTemplateSend = structuredClone(baseReport);
    const unfilledSend = unfilledTemplateSend.operations.find(
      ({ operationId }) => operationId === "createTemplateMessage",
    )!;
    (unfilledSend.evidence as { templateSend: Record<string, unknown> }).templateSend[
      "requiredVariables"
    ] = 0;
    expect(() => validate(unfilledTemplateSend)).toThrow(
      "createTemplateMessage templateSend.requiredVariables",
    );

    const missingTemplateListing = structuredClone(baseReport);
    const listTemplates = missingTemplateListing.operations.find(
      ({ operationId }) => operationId === "listTemplates",
    )!;
    delete (listTemplates.evidence as Record<string, unknown>).templateFound;
    expect(() => validate(missingTemplateListing)).toThrow("listTemplates templateFound");

    const userPublishedVersions = structuredClone(baseReport);
    const listTemplateVersions = userPublishedVersions.operations.find(
      ({ operationId }) => operationId === "listTemplateVersions",
    )!;
    (listTemplateVersions.evidence as Record<string, unknown>).publishedBy = "user";
    expect(() => validate(userPublishedVersions)).toThrow(
      'listTemplateVersions publishedBy must be "api_key"',
    );

    const acceptedCampaignSend = structuredClone(baseReport);
    (
      acceptedCampaignSend.operations.find(({ operationId }) => operationId === "sendCampaign")!
        .evidence as Record<string, unknown>
    ).refused = false;
    expect(() => validate(acceptedCampaignSend)).toThrow("sendCampaign refused");

    const acceptedCampaignTest = structuredClone(baseReport);
    (
      acceptedCampaignTest.operations.find(({ operationId }) => operationId === "testCampaign")!
        .evidence as Record<string, unknown>
    ).refused = false;
    expect(() => validate(acceptedCampaignTest)).toThrow("testCampaign refused");

    const missingUnpause = structuredClone(baseReport);
    const unpause = missingUnpause.operations.find(
      ({ operationId }) => operationId === "unpauseSubAccountDomain",
    )!;
    delete (unpause.evidence as Record<string, unknown>).absentDomainNotFound;
    expect(() => validate(missingUnpause)).toThrow("unpauseSubAccountDomain absentDomainNotFound");

    const transactionalUpdate = structuredClone(baseReport);
    const domainUpdate = transactionalUpdate.operations.find(
      ({ operationId }) => operationId === "updateDomain",
    )!;
    (domainUpdate.evidence as Record<string, unknown>).sendingType = "transactional";
    expect(() => validate(transactionalUpdate)).toThrow("updateDomain sendingType");

    const missingDeleteVerification = structuredClone(baseReport);
    const contactDelete = missingDeleteVerification.operations.find(
      ({ operationId }) => operationId === "deleteContact",
    )!;
    delete (contactDelete.evidence as Record<string, unknown>).cleanupVerified;
    expect(() => validate(missingDeleteVerification)).toThrow("deleteContact cleanupVerified");

    const reorderedListBatch = structuredClone(baseReport);
    const listBatch = reorderedListBatch.operations.find(
      ({ operationId }) => operationId === "batchAddListContacts",
    )!;
    (listBatch.evidence as Record<string, unknown>).outcomes = [
      "added",
      "already_member",
      "not_found",
    ];
    expect(() => validate(reorderedListBatch)).toThrow("batchAddListContacts outcomes");

    const overwrittenUnsubscribe = structuredClone(baseReport);
    delete (
      overwrittenUnsubscribe.operations.find(
        ({ operationId }) => operationId === "batchAddListContacts",
      )!.evidence as Record<string, unknown>
    ).unsubscribePreserved;
    expect(() => validate(overwrittenUnsubscribe)).toThrow(
      "batchAddListContacts unsubscribePreserved",
    );

    const unverifiedRemoval = structuredClone(baseReport);
    (
      unverifiedRemoval.operations.find(({ operationId }) => operationId === "deleteListContact")!
        .evidence as Record<string, unknown>
    ).repeatNotFound = false;
    expect(() => validate(unverifiedRemoval)).toThrow("deleteListContact repeatNotFound");
  });

  it("rejects altered sidecars, duplicate IDs, detached iterators, and extra package fields", () => {
    const candidate = inspectFixture();
    const report = createLiveReport({ candidate });
    const source = canonicalizeJson(report);

    expect(() =>
      validateLiveReportArtifacts({
        reportSource: source,
        reportSidecar: `${zeroHash}\n`,
        candidate,
      }),
    ).toThrow("report does not match its detached sidecar");

    const duplicate = structuredClone(report) as {
      operations: Array<Record<string, unknown>>;
    };
    duplicate.operations[1]!.operationId = duplicate.operations[0]!.operationId;
    const duplicateSource = canonicalizeJson(duplicate);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: duplicateSource,
        reportSidecar: `${sha256Hex(duplicateSource)}\n`,
        candidate,
      }),
    ).toThrow("duplicate operationId");

    const detachedIterator = structuredClone(report) as {
      operations: Array<Record<string, unknown>>;
      iterators: Array<Record<string, unknown>>;
    };
    const nonListPrimary = detachedIterator.operations.find(({ method }) => method !== "list")!;
    detachedIterator.iterators[0]!.operationId = nonListPrimary.operationId;
    detachedIterator.iterators[0]!.facade = nonListPrimary.facade;
    const detachedIteratorSource = canonicalizeJson(detachedIterator);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: detachedIteratorSource,
        reportSidecar: `${sha256Hex(detachedIteratorSource)}\n`,
        candidate,
      }),
    ).toThrow("is not present in the packaged profile");

    const extraPackageField = structuredClone(report) as {
      package: Record<string, unknown>;
    };
    extraPackageField.package.extra = "schema-forbidden";
    const extraPackageFieldSource = canonicalizeJson(extraPackageField);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: extraPackageFieldSource,
        reportSidecar: `${sha256Hex(extraPackageFieldSource)}\n`,
        candidate,
      }),
    ).toThrow("Live acceptance report package fields must be canonical");
  });

  it("rejects substituted candidate identities and invented packaged operation inventories", () => {
    const candidate = inspectFixture();
    const report = createLiveReport({ candidate });
    const inconsistentCandidate = {
      ...candidate,
      manifest: {
        ...candidate.manifest,
        contractSha256: {
          ...candidate.manifest.contractSha256,
          "openapi.yaml": "c".repeat(64),
        },
        keysSha256: {
          ...candidate.manifest.keysSha256,
          "contracts/webhooks/captured/keys/route.key": "d".repeat(64),
        },
      },
    } satisfies LiveCandidate;
    const inconsistentReport = createLiveReport({ candidate: inconsistentCandidate });
    const inconsistentReportSource = canonicalizeJson(inconsistentReport);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: inconsistentReportSource,
        reportSidecar: `${sha256Hex(inconsistentReportSource)}\n`,
        candidate: inconsistentCandidate,
      }),
    ).toThrow("manifest does not match its authenticated manifestSha256");

    const substitutedProfileSha256 = "e".repeat(64);
    const inconsistentProfileCandidate = {
      ...candidate,
      profile: {
        ...candidate.profile,
        profileSha256: substitutedProfileSha256,
      },
    } satisfies LiveCandidate;
    const inconsistentProfileReport = createLiveReport({
      candidate: inconsistentProfileCandidate,
    });
    const inconsistentProfileSource = canonicalizeJson(inconsistentProfileReport);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: inconsistentProfileSource,
        reportSidecar: `${sha256Hex(inconsistentProfileSource)}\n`,
        candidate: inconsistentProfileCandidate,
      }),
    ).toThrow("profileSha256 does not match the authenticated candidate manifest");

    const inconsistentProfileMappings = {
      ...candidate,
      profile: {
        ...candidate.profile,
        operations: candidate.profile.operations.map((operation, index) =>
          index === 0 ? { ...operation, facade: "substituted" } : operation,
        ),
      },
    } satisfies LiveCandidate;
    const inconsistentMappingsReport = createLiveReport({
      candidate: inconsistentProfileMappings,
    });
    const inconsistentMappingsSource = canonicalizeJson(inconsistentMappingsReport);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: inconsistentMappingsSource,
        reportSidecar: `${sha256Hex(inconsistentMappingsSource)}\n`,
        candidate: inconsistentProfileMappings,
      }),
    ).toThrow("profile does not match the authenticated candidate manifest");

    const substitutedTarballSha256 = "f".repeat(64);
    const inconsistentTarballCandidate = {
      ...candidate,
      tarballSha256: substitutedTarballSha256,
    } satisfies LiveCandidate;
    const inconsistentTarballReport = createLiveReport({
      candidate: inconsistentTarballCandidate,
    });
    const inconsistentTarballSource = canonicalizeJson(inconsistentTarballReport);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: inconsistentTarballSource,
        reportSidecar: `${sha256Hex(inconsistentTarballSource)}\n`,
        candidate: inconsistentTarballCandidate,
      }),
    ).toThrow("tarballSha256 does not match the authenticated candidate manifest");

    const staleCandidate = structuredClone(report) as {
      candidate: { manifestSha256: string };
    };
    staleCandidate.candidate.manifestSha256 = "a".repeat(64);
    const staleCandidateSource = canonicalizeJson(staleCandidate);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: staleCandidateSource,
        reportSidecar: `${sha256Hex(staleCandidateSource)}\n`,
        candidate,
      }),
    ).toThrow("candidate manifestSha256 does not match the verified live candidate");

    const staleProfile = structuredClone(report) as {
      profileSha256: string;
    };
    staleProfile.profileSha256 = "b".repeat(64);
    const staleProfileSource = canonicalizeJson(staleProfile);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: staleProfileSource,
        reportSidecar: `${sha256Hex(staleProfileSource)}\n`,
        candidate,
      }),
    ).toThrow("profileSha256 does not match the verified live candidate");

    const stalePackage = structuredClone(report) as {
      package: { version: string };
    };
    stalePackage.package.version = "0.1.0-substituted";
    const stalePackageSource = canonicalizeJson(stalePackage);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: stalePackageSource,
        reportSidecar: `${sha256Hex(stalePackageSource)}\n`,
        candidate,
      }),
    ).toThrow("package does not match the verified live candidate");

    const substitutedMapping = structuredClone(report) as {
      operations: Array<Record<string, unknown>>;
    };
    substitutedMapping.operations[0]!.facade = "invented";
    const substitutedMappingSource = canonicalizeJson(substitutedMapping);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: substitutedMappingSource,
        reportSidecar: `${sha256Hex(substitutedMappingSource)}\n`,
        candidate,
      }),
    ).toThrow("does not match its packaged facade and method mapping");

    const inventedInventory = structuredClone(report) as {
      operations: Array<Record<string, unknown>>;
      iterators: Array<Record<string, unknown>>;
    };
    for (const [index, operation] of inventedInventory.operations.entries()) {
      operation.operationId = `invented-operation-${index}`;
      operation.facade = "invented";
      operation.method = index < 10 ? "list" : "create";
    }
    for (const [index, iterator] of inventedInventory.iterators.entries()) {
      iterator.operationId = `invented-operation-${index}`;
      iterator.facade = "invented";
      iterator.method = "iterate";
    }
    const inventedInventorySource = canonicalizeJson(inventedInventory);
    expect(() =>
      validateLiveReportArtifacts({
        reportSource: inventedInventorySource,
        reportSidecar: `${sha256Hex(inventedInventorySource)}\n`,
        candidate,
      }),
    ).toThrow("is not present in the packaged profile");
  });
});
