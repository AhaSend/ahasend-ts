#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseCandidateManifest } from "./create-candidate.mjs";
import { canonicalizeJson, digestJsonArtifact, sha256Hex } from "./digest-artifact.mjs";
import {
  parseCanonicalJson,
  parseSha256Sidecar,
  requireExactKeys,
  requireHash,
  requireObject,
  requireString,
  sourceBytes,
} from "./report-validation.mjs";
import {
  parseSourceHashMap,
  requireSourceCommit,
  SOURCE_CONTRACT_PATHS,
  SOURCE_KEY_PATHS,
} from "./run-source-gates.mjs";
import { SECRET_PATTERNS } from "./secret-patterns.mjs";

export const EXPECTED_LIVE_OPERATION_COUNT = 154;
export const EXPECTED_LIVE_ITERATOR_COUNT = 29;

const packageName = "@ahasend/sdk";
const domainOperationIds = Object.freeze([
  "getDomains",
  "createDomain",
  "getDomain",
  "updateDomain",
  "checkDomainDNS",
  "deleteDomain",
]);
const messageOperationIds = Object.freeze([
  "ping",
  "createMessage",
  "createConversationMessage",
  "getMessages",
  "getMessage",
  "cancelMessage",
]);
const statisticsOperationIds = Object.freeze([
  "getDeliverabilityStatistics",
  "getBounceStatistics",
  "getDeliveryTimeStatistics",
  "getEmailStatistics",
]);
/** The statistics operation whose responses are pages of a domain breakdown. */
const emailStatisticsOperationId = "getEmailStatistics";
/** The `object` each statistics operation's response carries. */
const statisticsResponseObjects = Object.freeze({
  getDeliverabilityStatistics: "list",
  getBounceStatistics: "list",
  getDeliveryTimeStatistics: "list",
  getEmailStatistics: "email_statistics",
});
const contactOperationIds = Object.freeze([
  "getContacts",
  "createContact",
  "getContact",
  "updateContact",
  "batchUpsertContacts",
  "deleteContact",
]);
const listOperationIds = Object.freeze([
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
const listIteratorOperationIds = Object.freeze(["getLists", "getListContacts", "getContactLists"]);
// The form scenarios act on one disposable single opt-in list, one disposable
// form that signs people up to it, and one disposable contact whose consent is
// added to the list through the API, in this order. Nothing sends mail.
const formOperationIds = Object.freeze([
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
const formIteratorOperationIds = Object.freeze(["getForms", "getFormSignups", "getConsentRecords"]);
// The form's default language, the one that its update adds, and the harmless
// texts of that update. They name no company: the content check of the publish
// reads them, and it can refuse a name that the account's domain does not have.
const formDefaultLanguage = "en";
const formAddedLanguage = "de";
const formTranslationHeading = "Unser Newsletter-Test";
const formUnsubscribeHeading = "Leave this list?";
const formStates = Object.freeze(["off", "live"]);
const formPublishStatuses = Object.freeze([
  "publishing",
  "failed",
  "not_run",
  "changed",
  "blocked",
]);
const consentRecordSources = Object.freeze(["form", "api", "preference_page"]);
// A publish that needs a content check shows `publishing` until the check
// ends. The scenarios read the form again this far apart, for at most 3 minutes.
const formPublishReadDelayMs = 5_000;
const formPublishReads = 36;
// An account holds at most 100 forms, so one page of 100 lists them all.
const formPageLimit = 100;
// The segment scenarios act on one disposable contact and one disposable
// segment whose only rule matches that contact's address, in this order. They
// do not wait for the segment to be ready, so a member page may still be empty.
const segmentOperationIds = Object.freeze([
  "createSegment",
  "previewSegment",
  "getSegment",
  "getSegments",
  "getSegmentContacts",
  "getContactSegments",
  "updateSegment",
  "deleteSegment",
]);
const segmentIteratorOperationIds = Object.freeze([
  "getSegments",
  "getSegmentContacts",
  "getContactSegments",
]);
const segmentStates = Object.freeze(["building", "ready", "failed"]);
// A segment that is being changed answers update and delete with 409 and
// changes nothing. The scenarios try again this many times, this far apart.
const segmentBusyRetries = 5;
const segmentBusyRetryDelayMs = 10_000;
// An account holds at most 100 segments, so one page of 100 lists them all.
const segmentPageLimit = 100;
// The contact field scenarios create, read, list, relabel and delete one
// disposable field, in this order.
const contactFieldOperationIds = Object.freeze([
  "createContactField",
  "getContactField",
  "getContactFields",
  "updateContactField",
  "deleteContactField",
]);
const contactFieldMethods = Object.freeze({
  getContactFields: "list",
  createContactField: "create",
  getContactField: "get",
  updateContactField: "update",
  deleteContactField: "delete",
});
const contactFieldTypes = Object.freeze(["string", "number", "boolean", "date", "timestamp"]);
// The event scenarios send events of one disposable contact under one fixed
// name, and save, read and delete one run-unique name, in this order.
const eventOperationIds = Object.freeze([
  "sendEvent",
  "sendEventBatch",
  "getEvents",
  "getEventNames",
  "saveEventName",
  "getEventName",
  "deleteEventName",
]);
const eventIteratorOperationIds = Object.freeze(["getEvents"]);
const eventNameMethods = Object.freeze({
  getEventNames: "list",
  getEventName: "get",
  saveEventName: "save",
  deleteEventName: "delete",
});
// A new event can take a few seconds to show in the event list, so the list is
// read again until it holds the sent events, this many times, this far apart.
const eventReads = 12;
const eventReadDelayMs = 5_000;
// The automation scenarios act on one disposable contact and one disposable
// transactional automation without an email step, in this order.
const automationOperationIds = Object.freeze([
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
const automationIteratorOperationIds = Object.freeze([
  "getAutomations",
  "getAutomationVersions",
  "getAutomationRuns",
  "getContactAutomationRuns",
]);
const automationTypes = Object.freeze(["marketing", "transactional"]);
const automationStates = Object.freeze(["draft", "active", "paused", "stopped"]);
const automationVersionStatuses = Object.freeze(["draft", "validating", "published", "retired"]);
const automationRunStatuses = Object.freeze([
  "active",
  "paused",
  "completed",
  "exited",
  "failed",
  "cancelled",
]);
const automationSimulationStatuses = Object.freeze(["active", "completed", "exited", "failed"]);
const automationStepIds = Object.freeze(["wait", "await", "hold", "done"]);
// The automation runner moves a test run shortly after its wait ends, so the
// scenarios read the run again until it reaches its next step, this many
// times, this far apart.
const automationRunReads = 12;
const automationRunReadDelayMs = 5_000;
// An automation that is being changed answers a write with 409 and changes
// nothing. The scenarios try such a write again this many times, this far apart.
const automationBusyRetries = 5;
const automationBusyRetryDelayMs = 10_000;
// An account holds at most 100 automations, so one page of 100 lists them all.
const automationPageLimit = 100;
const templateReadOperationIds = Object.freeze(["listTemplates", "getTemplate"]);
// The template send is a messages method, but it needs the template the read
// scenarios create and check, so the template scenarios own it and run it after them.
const templateSendOperationId = "createTemplateMessage";
// The write scenarios act on a second disposable template, never on the one the
// send uses, in this order: each one needs the state the one before it leaves.
const templateWriteOperationIds = Object.freeze([
  "createTemplate",
  "updateTemplate",
  "getPublishedTemplate",
  "publishTemplate",
  "listTemplateVersions",
  "getTemplateVersion",
  "restoreTemplateVersion",
  "discardTemplateDraft",
  "deleteTemplate",
]);
const templateOperationIds = Object.freeze([
  ...templateReadOperationIds,
  templateSendOperationId,
  ...templateWriteOperationIds,
]);
const templateEditors = Object.freeze(["advanced", "simple", "html"]);
// The campaign scenarios act on one disposable campaign template and on
// campaigns made in this run, in this order: each one needs the state the one
// before it leaves. The test, the send and the unschedule are exercised by
// refusals that send nothing and change nothing (see
// createCampaignScenarioRegistry).
const campaignOperationIds = Object.freeze([
  "createCampaignTemplate",
  "listCampaignTemplates",
  "getCampaignTemplate",
  "updateCampaignTemplate",
  "createCampaign",
  "listCampaigns",
  "getCampaign",
  "updateCampaign",
  "testCampaign",
  "duplicateCampaign",
  "sendCampaign",
  "unscheduleCampaign",
  "getCampaignStats",
  "listCampaignRecipients",
  "deleteCampaign",
  "deleteCampaignTemplate",
]);
const campaignIteratorOperationIds = Object.freeze([
  "listCampaignTemplates",
  "listCampaigns",
  "listCampaignRecipients",
]);
const campaignStatuses = Object.freeze([
  "draft",
  "validating",
  "waiting_for_review",
  "scheduled",
  "sending",
  "paused",
  "sent",
  "canceled",
  "failed",
]);
// What a campaign with only a name lacks, in the order the API reports it.
const unreadyCampaignIssues = Object.freeze([
  "sender_missing",
  "lists_missing",
  "subject_missing",
  "preheader_missing",
  "design_missing",
]);
// The refused send names a time this far ahead. It only delays mail: a send
// the API wrongly accepted would still start list validation at once, and a
// review hold could follow that cleanup cannot unschedule. The refusal, not
// this delay, is what keeps the run safe.
const refusedCampaignSendDelayMs = 7 * 24 * 60 * 60 * 1000;
// The release account can hold other templates and campaigns, so a search for
// one this run created stops after this many of the newest.
const searchLimit = 200;
const apiKeyOperationIds = Object.freeze([
  "getAPIKeys",
  "createAPIKey",
  "getAPIKey",
  "updateAPIKey",
  "deleteAPIKey",
]);
const routeOperationIds = Object.freeze([
  "getRoutes",
  "createRoute",
  "getRoute",
  "updateRoute",
  "deleteRoute",
]);
const webhookOperationIds = Object.freeze([
  "getWebhooks",
  "createWebhook",
  "getWebhook",
  "updateWebhook",
  "deleteWebhook",
]);
const smtpCredentialOperationIds = Object.freeze([
  "getSMTPCredentials",
  "createSMTPCredential",
  "getSMTPCredential",
  "deleteSMTPCredential",
]);
const accountOperationIds = Object.freeze([
  "getAccount",
  "updateAccount",
  "getAccountMembers",
  "addAccountMember",
  "removeAccountMember",
]);
const suppressionOperationIds = Object.freeze([
  "getSuppressions",
  "createSuppression",
  "deleteSuppression",
  "deleteAllSuppressions",
]);
const subAccountOperationIds = Object.freeze([
  "listSubAccounts",
  "createSubAccount",
  "getSubAccountsUsage",
  "getSubAccount",
  "updateSubAccount",
  "suspendSubAccount",
  "unsuspendSubAccount",
  "unpauseSubAccountDomain",
  "deleteSubAccount",
]);
const subAccountAPIKeyOperationIds = Object.freeze([
  "listSubAccountAPIKeys",
  "createSubAccountAPIKey",
  "getSubAccountAPIKey",
  "updateSubAccountAPIKey",
  "deleteSubAccountAPIKey",
]);
const disposableSubAccountIds = new WeakMap();
const mutableAccountFields = Object.freeze([
  "name",
  "website",
  "about",
  "track_opens",
  "track_clicks",
  "reject_bad_recipients",
  "reject_mistyped_recipients",
  "message_metadata_retention",
  "message_data_retention",
]);
const restrictedApiKeyAddress = "192.0.2.7";
const canonicalRestrictedApiKeyAddress = `${restrictedApiKeyAddress}/32`;
const selfLockoutAddress = "192.0.2.1/32";
const sensitiveFieldNames = new Set([
  "ahasendapikey",
  "ahasendtoken",
  "ahasendwebhooksecret",
  "apikey",
  "authorization",
  "dkimprivatekey",
  "password",
  "privatekey",
  "secret",
  "secretkey",
  "signature",
  "signingkey",
  "token",
  "xapikey",
]);

function parseJson(source, label) {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(sourceBytes(source, label)));
  } catch (error) {
    throw new TypeError(`${label} must be valid UTF-8 JSON.`, { cause: error });
  }
}

function parseMapping(value, label, expectedMethod) {
  const mapping = requireObject(value, label);
  requireExactKeys(mapping, ["facade", "method", "operationId"], label);
  const parsed = {
    operationId: requireString(mapping.operationId, `${label} operationId`),
    facade: requireString(mapping.facade, `${label} facade`),
    method: requireString(mapping.method, `${label} method`),
  };
  if (expectedMethod !== undefined && parsed.method !== expectedMethod) {
    throw new TypeError(`${label} method must be ${expectedMethod}.`);
  }
  return Object.freeze(parsed);
}

function parseMappings(value, expectedCount, label, expectedMethod) {
  if (!Array.isArray(value) || value.length !== expectedCount) {
    throw new TypeError(`${label} must contain exactly ${expectedCount} entries.`);
  }
  const mappings = [];
  const operationIds = new Set();
  for (const [index, entry] of value.entries()) {
    const mapping = parseMapping(entry, `${label} entry ${index}`, expectedMethod);
    if (operationIds.has(mapping.operationId)) {
      throw new TypeError(`${label} contains duplicate operationId ${mapping.operationId}.`);
    }
    operationIds.add(mapping.operationId);
    mappings.push(mapping);
  }
  return Object.freeze(mappings);
}

/**
 * An iterator shares its primary's facade. A list operation's iterator is `iterate` and yields
 * the list items; any other operation's iterator is `<method>Pages` and yields whole responses.
 */
function iteratorAttachesToPrimary(iterator, primary) {
  if (primary.facade !== iterator.facade) return false;
  return primary.method === "list"
    ? iterator.method === "iterate"
    : iterator.method === `${primary.method}Pages`;
}

export function validatePackagedLiveProfile({
  profileSource,
  profileSidecar,
  expectedProfileSha256,
}) {
  const profile = requireObject(
    parseJson(profileSource, "Packaged live operation profile"),
    "Packaged live operation profile",
  );
  requireExactKeys(
    profile,
    ["iterators", "operations", "version"],
    "Packaged live operation profile",
  );
  if (profile.version !== 1) {
    throw new TypeError("Packaged live operation profile version must be 1.");
  }

  const sidecarDigest = parseSha256Sidecar(
    profileSidecar,
    "Packaged live operation profile sidecar",
  );
  const actualDigest = digestJsonArtifact(profile);
  if (sidecarDigest !== actualDigest) {
    throw new TypeError("Packaged live operation profile does not match its detached sidecar.");
  }
  if (actualDigest !== requireHash(expectedProfileSha256, "Expected packaged profile digest")) {
    throw new TypeError("Packaged live operation profile does not match the candidate manifest.");
  }

  const operations = parseMappings(
    profile.operations,
    EXPECTED_LIVE_OPERATION_COUNT,
    "Primary operation inventory",
  );
  const iterators = parseMappings(
    profile.iterators,
    EXPECTED_LIVE_ITERATOR_COUNT,
    "Iterator inventory",
  );
  const operationsById = new Map(operations.map((operation) => [operation.operationId, operation]));
  for (const iterator of iterators) {
    const primary = operationsById.get(iterator.operationId);
    if (primary === undefined) {
      throw new TypeError(
        `Iterator ${iterator.operationId} is orphaned from the primary operation inventory.`,
      );
    }
    if (!iteratorAttachesToPrimary(iterator, primary)) {
      throw new TypeError(
        `Iterator ${iterator.operationId} must attach to its corresponding list-operation mapping as iterate, or to its primary mapping as ${primary.method}Pages.`,
      );
    }
  }

  return Object.freeze({
    version: 1,
    operations,
    iterators,
    profileSha256: actualDigest,
  });
}

function parsePackageIdentity(source) {
  const manifest = requireObject(
    parseJson(source, "Candidate package manifest"),
    "Candidate package manifest",
  );
  if (manifest.name !== packageName) {
    throw new TypeError(`Candidate package name must be ${packageName}.`);
  }
  return Object.freeze({
    name: packageName,
    version: requireString(manifest.version, "Candidate package version"),
  });
}

function validateCandidateEnvelope({ manifestSource, manifestSidecar, tarballSource }) {
  const manifestBytes = sourceBytes(manifestSource, "Live candidate manifest");
  const manifestDigest = sha256Hex(manifestBytes);
  const manifestSidecarDigest = parseSha256Sidecar(
    manifestSidecar,
    "Live candidate manifest sidecar",
  );
  if (manifestDigest !== manifestSidecarDigest) {
    throw new TypeError("Live candidate manifest does not match its detached sidecar.");
  }

  const manifest = parseCandidateManifest(
    parseCanonicalJson(manifestBytes, "Live candidate manifest").value,
    "Live candidate manifest",
  );
  const tarballBytes = sourceBytes(tarballSource, "Live candidate tarball");
  const tarballDigest = sha256Hex(tarballBytes);
  if (tarballDigest !== manifest.tarballSha256) {
    throw new TypeError("Live candidate tarball does not match the candidate manifest.");
  }
  return { manifest, manifestDigest, tarballBytes, tarballDigest };
}

export function inspectLiveCandidate({
  manifestSource,
  manifestSidecar,
  tarballSource,
  profileSource,
  profileSidecar,
  packageManifestSource,
}) {
  const { manifest, manifestDigest, tarballDigest } = validateCandidateEnvelope({
    manifestSource,
    manifestSidecar,
    tarballSource,
  });
  const profile = validatePackagedLiveProfile({
    profileSource,
    profileSidecar,
    expectedProfileSha256: manifest.profileSha256,
  });
  const packageIdentity = parsePackageIdentity(packageManifestSource);
  const registry = createScenarioRegistry(profile);

  return Object.freeze({
    manifest: Object.freeze(manifest),
    manifestSha256: manifestDigest,
    tarballSha256: tarballDigest,
    package: packageIdentity,
    profile,
    registry,
  });
}

function defaultExtractArchiveFile(_tarballPath, archivePath, tarballSource) {
  return execFileSync("tar", ["-xzOf", "-", `package/${archivePath}`], {
    input: tarballSource,
  });
}

export async function loadLiveCandidate({
  manifestPath,
  manifestSidecarPath,
  tarballPath,
  extractArchiveFile = defaultExtractArchiveFile,
}) {
  const absoluteManifestPath = resolve(manifestPath);
  const absoluteTarballPath = resolve(tarballPath);
  const absoluteSidecarPath =
    manifestSidecarPath === undefined
      ? absoluteManifestPath.endsWith(".json")
        ? `${absoluteManifestPath.slice(0, -5)}.sha256`
        : `${absoluteManifestPath}.sha256`
      : resolve(manifestSidecarPath);
  const [manifestSource, manifestSidecar, tarballSource] = await Promise.all([
    readFile(absoluteManifestPath),
    readFile(absoluteSidecarPath),
    readFile(absoluteTarballPath),
  ]);
  validateCandidateEnvelope({ manifestSource, manifestSidecar, tarballSource });
  const [profileSource, profileSidecar, packageManifestSource] = [
    extractArchiveFile(absoluteTarballPath, "dist/_metadata/operation-profile.json", tarballSource),
    extractArchiveFile(
      absoluteTarballPath,
      "dist/_metadata/operation-profile.sha256",
      tarballSource,
    ),
    extractArchiveFile(absoluteTarballPath, "package.json", tarballSource),
  ];
  const candidate = inspectLiveCandidate({
    manifestSource,
    manifestSidecar,
    tarballSource,
    profileSource,
    profileSidecar,
    packageManifestSource,
  });
  return Object.freeze({
    ...candidate,
    tarballPath: absoluteTarballPath,
    tarballSource,
    profileSource: sourceBytes(profileSource, "Packaged live operation profile"),
    profileSidecar: sourceBytes(profileSidecar, "Packaged live operation profile sidecar"),
  });
}

function defaultRunCommand(command, args, options) {
  execFileSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0" },
    maxBuffer: 20 * 1024 * 1024,
  });
}

function npmInvocation(args) {
  const npmExecutable = process.env.npm_execpath;
  return npmExecutable === undefined
    ? { command: "npm", args }
    : { command: process.execPath, args: [npmExecutable, ...args] };
}

export async function installLiveCandidate({
  manifestPath,
  manifestSidecarPath,
  tarballPath,
  installDirectory,
  extractArchiveFile,
  runCommand = defaultRunCommand,
}) {
  const candidate = await loadLiveCandidate({
    manifestPath,
    ...(manifestSidecarPath === undefined ? {} : { manifestSidecarPath }),
    tarballPath,
    ...(extractArchiveFile === undefined ? {} : { extractArchiveFile }),
  });
  const destination = resolve(installDirectory);
  const tarballName = basename(candidate.tarballPath);
  if (!tarballName.endsWith(".tgz")) {
    throw new TypeError("Live candidate tarball path must end with .tgz.");
  }
  await mkdir(destination, { recursive: true });
  const verifiedTarballPath = resolve(destination, tarballName);
  await Promise.all([
    writeFile(
      resolve(destination, "package.json"),
      canonicalizeJson({ name: "ahasend-live-acceptance", private: true, version: "1.0.0" }),
      { flag: "wx" },
    ),
    writeFile(verifiedTarballPath, candidate.tarballSource, { flag: "wx" }),
  ]);

  const invocation = npmInvocation([
    "install",
    "--ignore-scripts",
    "--no-package-lock",
    "--no-save",
    verifiedTarballPath,
  ]);
  runCommand(invocation.command, invocation.args, { cwd: destination });

  const installedRoot = resolve(destination, "node_modules", "@ahasend", "sdk");
  const [installedPackageSource, installedProfileSource, installedProfileSidecar] =
    await Promise.all([
      readFile(resolve(installedRoot, "package.json")),
      readFile(resolve(installedRoot, "dist/_metadata/operation-profile.json")),
      readFile(resolve(installedRoot, "dist/_metadata/operation-profile.sha256")),
    ]);
  const installedPackage = parsePackageIdentity(installedPackageSource);
  if (
    installedPackage.version !== candidate.package.version ||
    !installedProfileSource.equals(candidate.profileSource) ||
    !installedProfileSidecar.equals(candidate.profileSidecar)
  ) {
    throw new TypeError("Installed candidate does not match the verified tarball contents.");
  }
  return Object.freeze({ ...candidate, installDirectory: destination, installedRoot });
}

function requireScenarioData(value, label) {
  const scenario = requireObject(value, label);
  const operationId = requireString(scenario.operationId, `${label} operationId`);
  if (Object.hasOwn(scenario, "facade") || Object.hasOwn(scenario, "method")) {
    throw new TypeError(`${label} cannot redefine facade mappings from the packaged profile.`);
  }
  return { operationId, scenario };
}

function readonlyMap(source) {
  let view;
  view = Object.freeze({
    get size() {
      return source.size;
    },
    get(key) {
      return source.get(key);
    },
    has(key) {
      return source.has(key);
    },
    entries() {
      return source.entries();
    },
    keys() {
      return source.keys();
    },
    values() {
      return source.values();
    },
    forEach(callback, thisArgument) {
      source.forEach((value, key) => callback.call(thisArgument, value, key, view));
    },
    [Symbol.iterator]() {
      return source[Symbol.iterator]();
    },
    [Symbol.toStringTag]: "Map",
  });
  return view;
}

export function createScenarioRegistry(
  profile,
  scenarioData = profile.operations.map(({ operationId }) => ({ operationId })),
) {
  if (!Array.isArray(scenarioData)) {
    throw new TypeError("Primary scenario data must be an array.");
  }
  const scenariosById = new Map();
  for (const [index, value] of scenarioData.entries()) {
    const { operationId, scenario } = requireScenarioData(
      value,
      `Primary scenario data entry ${index}`,
    );
    if (scenariosById.has(operationId)) {
      throw new TypeError(
        `Primary scenario registry contains duplicate operationId ${operationId}.`,
      );
    }
    scenariosById.set(operationId, scenario);
  }

  const profileOperationIds = new Set(profile.operations.map(({ operationId }) => operationId));
  const missing = profile.operations
    .filter(({ operationId }) => !scenariosById.has(operationId))
    .map(({ operationId }) => operationId);
  const orphaned = [...scenariosById.keys()].filter(
    (operationId) => !profileOperationIds.has(operationId),
  );
  if (missing.length > 0 || orphaned.length > 0) {
    throw new TypeError(
      `Primary scenario registry mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}.`,
    );
  }

  const iteratorByOperationId = new Map(
    profile.iterators.map((iterator) => [iterator.operationId, iterator]),
  );
  const primary = new Map(
    profile.operations.map((mapping) => {
      const scenario = scenariosById.get(mapping.operationId);
      return [
        mapping.operationId,
        Object.freeze({
          ...scenario,
          operationId: mapping.operationId,
          facade: mapping.facade,
          method: mapping.method,
          iterator: iteratorByOperationId.get(mapping.operationId) ?? null,
        }),
      ];
    }),
  );
  const iterators = profile.iterators.map((iterator) =>
    Object.freeze({
      ...iterator,
      primary: primary.get(iterator.operationId),
    }),
  );
  return Object.freeze({ primary: readonlyMap(primary), iterators: Object.freeze(iterators) });
}

function requireMappedClientMethod(value, mapping, label) {
  const client = requireObject(value, "Live client");
  let facade = client;
  if (mapping.facade !== "client") {
    for (const segment of mapping.facade.split(".")) {
      facade = requireObject(facade[segment], `${label} ${mapping.facade} facade`);
    }
  }
  const method = facade[mapping.method];
  if (typeof method !== "function") {
    throw new TypeError(
      `${label} packaged mapping ${mapping.facade}.${mapping.method} must be a function.`,
    );
  }
  return method.bind(facade);
}

function requireDomainRequest(value, label, requiredKeys) {
  const request = requireObject(value, label);
  for (const key of requiredKeys) requireString(request[key], `${label} ${key}`);
  return Object.freeze({ ...request });
}

function requireLivePagination(value, scenarioLabel) {
  const label = `${scenarioLabel} live pagination`;
  const pagination = requireObject(value, label);
  const unexpected = Object.keys(pagination).filter(
    (key) => !["after", "before", "limit"].includes(key),
  );
  if (!Object.hasOwn(pagination, "limit") || unexpected.length > 0) {
    throw new TypeError(
      `${label} fields must contain limit and optional after or before; unexpected ${JSON.stringify(unexpected)}.`,
    );
  }
  if (!Number.isInteger(pagination.limit) || pagination.limit < 1 || pagination.limit > 100) {
    throw new TypeError(`${label} limit must be an integer from 1 to 100.`);
  }
  if (pagination.after !== undefined && pagination.before !== undefined) {
    throw new TypeError(`${label} must use only one cursor direction.`);
  }
  if (pagination.after !== undefined) {
    requireString(pagination.after, `${label} after`);
  }
  if (pagination.before !== undefined) {
    requireString(pagination.before, `${label} before`);
  }
  return Object.freeze({ ...pagination });
}

async function runListIteratorScenario(list, iterate, pageParams, label, validateEntry = () => {}) {
  const page = requireObject(await list(pageParams), `${label} list response`);
  if (!Array.isArray(page.data)) {
    throw new TypeError(`${label} list response data must be an array.`);
  }
  requireObject(page.pagination, `${label} list response pagination`);
  page.data.forEach((entry, index) => validateEntry(entry, `${label} list response item ${index}`));

  let itemCount = 0;
  for await (const entry of iterate(pageParams)) {
    validateEntry(entry, `${label} iterator item ${itemCount}`);
    itemCount += 1;
    if (itemCount >= pageParams.limit) break;
  }
  const direction = pageParams.before === undefined ? "forward" : "backward";
  return Object.freeze({
    evidence: Object.freeze({
      direction,
      limit: pageParams.limit,
      pageItems: page.data.length,
    }),
    iteratorEvidence: Object.freeze({
      direction,
      items: itemCount,
      limit: pageParams.limit,
    }),
  });
}

function requireDomainResult(value, expectedDomain, label) {
  const result = requireObject(value, label);
  if (result.domain !== expectedDomain) {
    throw new TypeError(`${label} did not return the created domain.`);
  }
  return result;
}

const domainSendingTypes = Object.freeze(["transactional", "marketing"]);

function requireDomainSendingType(value, label) {
  const request = requireObject(value, label);
  if (
    Object.hasOwn(request, "sending_type") &&
    !domainSendingTypes.includes(request.sending_type)
  ) {
    throw new TypeError(`${label} sending_type must be transactional or marketing.`);
  }
  return request.sending_type;
}

function requireDomainSendingState(value, expectedDomain, expectedSendingType, label) {
  const result = requireDomainResult(value, expectedDomain, label);
  if (result.sending_type !== expectedSendingType) {
    throw new TypeError(`${label} must report sending_type ${expectedSendingType}.`);
  }
  if (result.paused !== false || result.paused_at !== null || result.pause_reason !== null) {
    throw new TypeError(
      `${label} must report the domain as not paused, with null paused_at and pause_reason.`,
    );
  }
  return result;
}

function requireDnsInvalidDomainResult(value, expectedDomain, label) {
  const result = requireDomainResult(value, expectedDomain, label);
  if (result.dns_valid !== false) {
    throw new TypeError(`${label} must report dns_valid as false.`);
  }
  return result;
}

function isNotFoundError(error) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error.status === 404 || error.code === "not_found_error")
  );
}

async function requireResourceAbsent(getResource, resourceId, label, resourceName) {
  try {
    await getResource(resourceId);
  } catch (error) {
    if (isNotFoundError(error)) return;
    throw error;
  }
  throw new TypeError(`${label} found the ${resourceName}.`);
}

function requireLifecycleMappings(profile, operationIds, facade, listOperationId, resourceLabel) {
  const expected = new Set(operationIds);
  const actual = profile.operations.filter((mapping) => mapping.facade === facade);
  const actualIds = new Set(actual.map(({ operationId }) => operationId));
  const missing = operationIds.filter((operationId) => !actualIds.has(operationId));
  const orphaned = actual
    .map(({ operationId }) => operationId)
    .filter((operationId) => !expected.has(operationId));
  if (actual.length !== operationIds.length || missing.length > 0 || orphaned.length > 0) {
    throw new TypeError(
      `Packaged ${resourceLabel} operation mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}.`,
    );
  }
  const list = actual.find(({ operationId }) => operationId === listOperationId);
  const iterator = profile.iterators.filter((mapping) => mapping.facade === facade);
  if (
    list?.method !== "list" ||
    iterator.length !== 1 ||
    iterator[0]?.operationId !== listOperationId ||
    iterator[0]?.method !== "iterate"
  ) {
    throw new TypeError(
      `Packaged ${resourceLabel} iterator must link ${listOperationId} iterate to its primary list operation.`,
    );
  }
  return Object.freeze({
    operations: new Map(actual.map((mapping) => [mapping.operationId, mapping])),
    iterator: iterator[0],
  });
}

/**
 * Build the six domain lifecycle scenarios while retaining pending entries for
 * every other packaged operation. The packaged profile remains the sole source
 * of facade and method mappings.
 */
export function createDomainScenarioRegistry({
  profile,
  client,
  createRequest,
  updateRequest = { tracking_subdomain: "live" },
  pagination = { limit: 1 },
}) {
  const mappings = requireLifecycleMappings(
    profile,
    domainOperationIds,
    "domains",
    "getDomains",
    "domain",
  );
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Domain ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getDomains"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Domain iterator scenario"),
    create: mappedOperation("createDomain"),
    get: mappedOperation("getDomain"),
    update: mappedOperation("updateDomain"),
    checkDns: mappedOperation("checkDomainDNS"),
    delete: mappedOperation("deleteDomain"),
  });
  const createBody = requireDomainRequest(createRequest, "Domain live create request", ["domain"]);
  const updateBody = requireDomainRequest(updateRequest, "Domain live update request", []);
  const createdSendingType =
    requireDomainSendingType(createBody, "Domain live create request") ?? "transactional";
  const updatedSendingType =
    requireDomainSendingType(updateBody, "Domain live update request") ?? createdSendingType;
  const pageParams = requireLivePagination(pagination, "Domain");
  const domain = createBody.domain;

  const scenarios = new Map([
    [
      "getDomains",
      {
        operationId: "getDomains",
        async run() {
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Domain",
          );
          const filtered = requireObject(
            await methods.list({ ...pageParams, sending_type: "transactional" }),
            "Domain sending_type filter response",
          );
          if (
            !Array.isArray(filtered.data) ||
            filtered.data.some(
              (entry) =>
                requireObject(entry, "Domain sending_type filter item").sending_type !==
                "transactional",
            )
          ) {
            throw new TypeError(
              "Domain sending_type filter response must hold only transactional domains.",
            );
          }
          return Object.freeze({
            ...result,
            evidence: Object.freeze({ ...result.evidence, sendingTypeFilterVerified: true }),
          });
        },
      },
    ],
    [
      "createDomain",
      {
        operationId: "createDomain",
        async run({ cleanup }) {
          const result = await methods.create(createBody);
          cleanup.register("delete and verify domain fixture", async () => {
            try {
              await methods.delete(domain);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              domain,
              "Domain cleanup verification",
              "domain",
            );
          });
          requireDomainSendingState(
            result,
            domain,
            createdSendingType,
            "Domain create scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              created: true,
              paused: false,
              sendingType: createdSendingType,
            }),
          });
        },
      },
    ],
    [
      "getDomain",
      {
        operationId: "getDomain",
        async run() {
          requireDomainResult(await methods.get(domain), domain, "Domain get scenario response");
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateDomain",
      {
        operationId: "updateDomain",
        async run() {
          requireDomainSendingState(
            await methods.update(domain, updateBody),
            domain,
            updatedSendingType,
            "Domain update scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({ matched: true, sendingType: updatedSendingType }),
          });
        },
      },
    ],
    [
      "checkDomainDNS",
      {
        operationId: "checkDomainDNS",
        async run() {
          requireDomainResult(
            await methods.checkDns(domain),
            domain,
            "Domain DNS-check scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ checked: true }) });
        },
      },
    ],
    [
      "deleteDomain",
      {
        operationId: "deleteDomain",
        async run() {
          await methods.delete(domain);
          return Object.freeze({ evidence: Object.freeze({ deleted: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

function requireExecutableLiveScenarios(registry, operationIds, scenarioLabel) {
  const scenarios = new Map();
  for (const operationId of operationIds) {
    const scenario = registry.primary.get(operationId);
    if (scenario === undefined || typeof scenario.run !== "function") {
      throw new TypeError(
        `${scenarioLabel} scenario registry is missing executable ${operationId}.`,
      );
    }
    scenarios.set(operationId, scenario);
  }
  return scenarios;
}

async function executeLiveScenarios(
  registry,
  operationIds,
  iteratorOperationId,
  scenarioLabel,
  cleanup,
) {
  const scenarios = requireExecutableLiveScenarios(registry, operationIds, scenarioLabel);
  const iteratorOperationIds = new Set(
    iteratorOperationId === null ? [] : [iteratorOperationId].flat(),
  );
  const operationResults = [];
  const iteratorResults = [];
  let failure = null;
  for (const operationId of operationIds) {
    const scenario = scenarios.get(operationId);
    try {
      const result = await scenario.run({ cleanup });
      operationResults.push({
        operationId,
        status: "passed",
        ...(result.evidence === undefined ? {} : { evidence: result.evidence }),
      });
      if (iteratorOperationIds.has(operationId)) {
        iteratorResults.push({
          operationId,
          status: "passed",
          evidence: result.iteratorEvidence,
        });
      }
    } catch (error) {
      operationResults.push({ operationId, status: "failed" });
      if (iteratorOperationIds.has(operationId)) {
        iteratorResults.push({ operationId, status: "failed" });
      }
      failure = createLiveFailure({ phase: "operation", operationId }, error);
      break;
    }
  }
  return Object.freeze({
    operationResults: Object.freeze(operationResults),
    iteratorResults: Object.freeze(iteratorResults),
    failure,
  });
}

async function drainLiveCleanup(cleanup, failure) {
  let resolvedFailure = failure;
  try {
    await cleanup.run();
  } catch (error) {
    if (resolvedFailure === null) resolvedFailure = createLiveFailure({ phase: "cleanup" }, error);
  }
  return resolvedFailure;
}

function safeFailureText(value, fallback) {
  try {
    return typeof value === "string" ? value : String(value);
  } catch {
    return fallback;
  }
}

function serializeLiveFailure(error) {
  let name = "ThrownValue";
  let message = safeFailureText(error, "Live acceptance threw an unreadable value.");
  try {
    if (error instanceof Error) {
      name = safeFailureText(error.name, "Error");
      message = safeFailureText(error.message, "Live acceptance failed.");
    }
  } catch {
    // Proxies and hostile thrown values must not prevent failure evidence from being finalized.
  }
  return Object.freeze({ name, message });
}

const liveFailureCauses = new WeakMap();

function createLiveFailure(outcome, error) {
  const failure = { ...outcome };
  Object.defineProperties(failure, {
    error: { value: error },
    serialized: { value: serializeLiveFailure(error) },
  });
  liveFailureCauses.set(failure, error);
  return Object.freeze(failure);
}

export function unwrapLiveFailure(failure) {
  return typeof failure === "object" && failure !== null && liveFailureCauses.has(failure)
    ? liveFailureCauses.get(failure)
    : failure;
}

function contextualizeLiveFailure(failure, context) {
  return createLiveFailure({ ...failure, ...context }, failure.error);
}

function createLiveRun(execution, cleanupResults, failure = execution.failure) {
  return Object.freeze({
    operationResults: execution.operationResults,
    iteratorResults: execution.iteratorResults,
    cleanupResults,
    failure,
  });
}

function mergeLiveExecutions(...executions) {
  return Object.freeze({
    operationResults: Object.freeze(executions.flatMap((execution) => execution.operationResults)),
    iteratorResults: Object.freeze(executions.flatMap((execution) => execution.iteratorResults)),
    failure: executions.find((execution) => execution.failure !== null)?.failure ?? null,
  });
}

/**
 * Execute a live lifecycle in dependency order and always drain registered
 * cleanup. Results can be passed directly to createLiveReport.
 */
async function runLiveScenarios(registry, operationIds, iteratorOperationId, scenarioLabel) {
  const cleanup = createCleanupRegistry();
  const execution = await executeLiveScenarios(
    registry,
    operationIds,
    iteratorOperationId,
    scenarioLabel,
    cleanup,
  );
  const failure = await drainLiveCleanup(cleanup, execution.failure);
  return createLiveRun(execution, cleanup.results, failure);
}

export function runDomainLiveScenarios(registry) {
  return runLiveScenarios(registry, domainOperationIds, "getDomains", "Domain");
}

function requireSandboxMessageRequest(value, label) {
  const request = requireObject(value, label);
  const from = requireObject(request.from, `${label} from`);
  const email = requireString(from.email, `${label} from.email`);
  if (request.sandbox !== true) {
    throw new TypeError(`${label} sandbox must be true.`);
  }
  return Object.freeze({ request: Object.freeze({ ...request }), email });
}

function requireScheduledSandboxMessageRequest(value, label) {
  const parsed = requireSandboxMessageRequest(value, label);
  const schedule = requireObject(parsed.request.schedule, `${label} schedule`);
  const firstAttempt = requireString(schedule.first_attempt, `${label} schedule.first_attempt`);
  const firstAttemptTime = Date.parse(firstAttempt);
  if (!Number.isFinite(firstAttemptTime) || firstAttemptTime <= Date.now()) {
    throw new TypeError(`${label} schedule.first_attempt must be a future RFC 3339 timestamp.`);
  }
  return parsed;
}

function requireEmailDomain(value, label) {
  const email = requireString(value, label);
  const separator = email.lastIndexOf("@");
  if (separator < 1 || separator === email.length - 1) {
    throw new TypeError(`${label} must contain a domain.`);
  }
  return email.slice(separator + 1).toLowerCase();
}

function assertMessageMappings(profile) {
  const expected = new Set(messageOperationIds);
  const actual = profile.operations.filter(
    ({ facade, operationId }) =>
      (facade === "messages" && operationId !== templateSendOperationId) || operationId === "ping",
  );
  const actualIds = new Set(actual.map(({ operationId }) => operationId));
  const missing = messageOperationIds.filter((operationId) => !actualIds.has(operationId));
  const orphaned = actual
    .map(({ operationId }) => operationId)
    .filter((operationId) => !expected.has(operationId));
  if (actual.length !== messageOperationIds.length || missing.length > 0 || orphaned.length > 0) {
    throw new TypeError(
      `Packaged message operation mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}.`,
    );
  }

  const ping = actual.find(({ operationId }) => operationId === "ping");
  const list = actual.find(({ operationId }) => operationId === "getMessages");
  const iterator = profile.iterators.filter(({ facade }) => facade === "messages");
  if (
    ping?.facade !== "client" ||
    list?.method !== "list" ||
    iterator.length !== 1 ||
    iterator[0]?.operationId !== "getMessages" ||
    iterator[0]?.method !== "iterate"
  ) {
    throw new TypeError(
      "Packaged message mappings must link client ping and getMessages iterate to its primary list operation.",
    );
  }
  return Object.freeze({
    operations: new Map(actual.map((mapping) => [mapping.operationId, mapping])),
    iterator: iterator[0],
  });
}

function requireSuccessfulSandboxSend(value, label, expectedStatus) {
  const response = requireObject(value, label);
  if (!Array.isArray(response.data) || response.data.length === 0) {
    throw new TypeError(`${label} data must contain at least one result.`);
  }
  const results = response.data.map((value, index) => {
    const resultLabel = `${label} result ${index + 1}`;
    const result = requireObject(value, resultLabel);
    if (!["queued", "scheduled"].includes(result.status)) {
      throw new TypeError(`${resultLabel} must have queued or scheduled status.`);
    }
    if (expectedStatus !== undefined && result.status !== expectedStatus) {
      throw new TypeError(`${resultLabel} must have ${expectedStatus} status.`);
    }
    return Object.freeze({
      id: requireString(result.id, `${resultLabel} id`),
      status: result.status,
    });
  });
  const firstResult = results[0];
  if (firstResult === undefined) {
    throw new TypeError(`${label} data must contain at least one result.`);
  }
  return Object.freeze({
    id: firstResult.id,
    results: results.length,
  });
}

/**
 * Every message carries `template_id`: the template's UUID, or null for a
 * message sent without one. `expected` pins the value when the scenario knows it.
 */
function requireMessageTemplateId(value, label, expected) {
  const message = requireObject(value, label);
  if (!Object.hasOwn(message, "template_id")) {
    throw new TypeError(`${label} must carry template_id.`);
  }
  const templateId = message.template_id;
  if (templateId !== null && typeof templateId !== "string") {
    throw new TypeError(`${label} template_id must be a string or null.`);
  }
  if (expected !== undefined && templateId !== expected) {
    throw new TypeError(`${label} template_id must be ${JSON.stringify(expected)}.`);
  }
  return message;
}

async function requireExpectedSandboxRejection(action, label) {
  try {
    await action();
  } catch (error) {
    const failure = requireObject(error, `${label} rejection`);
    if (failure.status !== 400) {
      throw new TypeError(`${label} must fail with HTTP 400.`);
    }
    return Object.freeze({ rejected: true, status: 400 });
  }
  throw new TypeError(`${label} unexpectedly succeeded.`);
}

/**
 * Build ping and message scenarios while retaining pending entries for every
 * other packaged operation. Negative sends reuse the verified request body so
 * from.email is the only authorization- and domain-state-changing input.
 */
export function createMessageScenarioRegistry({
  profile,
  client,
  verifiedRequest,
  conversationRequest,
  neverRegisteredDomain,
  dnslessCreateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = assertMessageMappings(profile);
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Message ${operationId} scenario`,
    );
  const methods = Object.freeze({
    ping: mappedOperation("ping"),
    list: mappedOperation("getMessages"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Message iterator scenario"),
    send: mappedOperation("createMessage"),
    sendConversation: mappedOperation("createConversationMessage"),
    get: mappedOperation("getMessage"),
    cancel: mappedOperation("cancelMessage"),
    createDomain: requireMappedClientMethod(
      client,
      { facade: "domains", method: "create" },
      "Message DNS-less domain setup",
    ),
    getDomain: requireMappedClientMethod(
      client,
      { facade: "domains", method: "get" },
      "Message DNS-less domain verification",
    ),
    deleteDomain: requireMappedClientMethod(
      client,
      { facade: "domains", method: "delete" },
      "Message DNS-less domain cleanup",
    ),
  });
  const verified = requireScheduledSandboxMessageRequest(
    verifiedRequest,
    "Verified-domain sandbox request",
  );
  const conversation = requireSandboxMessageRequest(
    conversationRequest,
    "Conversation sandbox request",
  );
  const verifiedDomain = requireEmailDomain(
    verified.email,
    "Verified-domain sandbox request from.email",
  );
  if (
    requireEmailDomain(conversation.email, "Conversation sandbox request from.email") !==
    verifiedDomain
  ) {
    throw new TypeError("Conversation sandbox request must use the verified sender domain.");
  }
  const absentDomain = requireString(
    neverRegisteredDomain,
    "Never-registered domain",
  ).toLowerCase();
  const dnslessBody = requireDomainRequest(dnslessCreateRequest, "DNS-less domain create request", [
    "domain",
  ]);
  const dnslessDomain = dnslessBody.domain.toLowerCase();
  if (
    new Set([verifiedDomain, absentDomain, dnslessDomain]).size !== 3 ||
    absentDomain.includes("@") ||
    dnslessDomain.includes("@")
  ) {
    throw new TypeError(
      "Verified, never-registered, and DNS-less sandbox domains must be distinct domain names.",
    );
  }
  const negativeRequest = (domain) =>
    Object.freeze({
      ...verified.request,
      from: Object.freeze({ ...verified.request.from, email: `live-acceptance@${domain}` }),
    });
  const pageParams = requireLivePagination(pagination, "Message");
  const state = { messageId: null };

  const scenarios = new Map([
    [
      "ping",
      {
        operationId: "ping",
        async run() {
          const response = requireObject(await methods.ping(), "Ping scenario response");
          requireString(response.message, "Ping scenario response message");
          return Object.freeze({ evidence: Object.freeze({ authenticated: true }) });
        },
      },
    ],
    [
      "createMessage",
      {
        operationId: "createMessage",
        async run({ cleanup }) {
          const successful = requireSuccessfulSandboxSend(
            await methods.send(verified.request),
            "Verified-domain sandbox response",
            "scheduled",
          );
          state.messageId = successful.id;
          await requireResourceAbsent(
            methods.getDomain,
            absentDomain,
            "Never-registered domain verification",
            "domain",
          );
          const absent = await requireExpectedSandboxRejection(
            () => methods.send(negativeRequest(absentDomain)),
            "Never-registered-domain sandbox send",
          );

          const createdDomain = await methods.createDomain(dnslessBody);
          cleanup.register("delete and verify DNS-less message domain fixture", async () => {
            try {
              await methods.deleteDomain(dnslessDomain);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.getDomain,
              dnslessDomain,
              "DNS-less domain cleanup verification",
              "domain",
            );
          });
          requireDomainResult(createdDomain, dnslessBody.domain, "DNS-less domain setup response");
          requireDnsInvalidDomainResult(
            await methods.getDomain(dnslessDomain),
            dnslessBody.domain,
            "DNS-less domain verification response",
          );
          const dnsless = await requireExpectedSandboxRejection(
            () => methods.send(negativeRequest(dnslessDomain)),
            "DNS-less-domain sandbox send",
          );
          return Object.freeze({
            evidence: Object.freeze({
              senderAuthorization: Object.freeze({ source: "body.from.email" }),
              sandbox: Object.freeze({
                verified: Object.freeze({ accepted: true, results: successful.results }),
                neverRegistered: Object.freeze({ ...absent, reason: "domain_not_registered" }),
                dnsless: Object.freeze({ ...dnsless, reason: "dns_not_verified" }),
              }),
            }),
          });
        },
      },
    ],
    [
      "createConversationMessage",
      {
        operationId: "createConversationMessage",
        async run() {
          const successful = requireSuccessfulSandboxSend(
            await methods.sendConversation(conversation.request),
            "Conversation sandbox response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              accepted: true,
              senderAuthorization: Object.freeze({ source: "body.from.email" }),
              results: successful.results,
              sandbox: true,
            }),
          });
        },
      },
    ],
    [
      "getMessages",
      {
        operationId: "getMessages",
        async run() {
          return runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Message",
            requireMessageTemplateId,
          );
        },
      },
    ],
    [
      "getMessage",
      {
        operationId: "getMessage",
        async run() {
          if (state.messageId === null) {
            throw new TypeError("Message get scenario requires the verified sandbox message.");
          }
          // The verified send is inline, so the message names no template.
          requireMessageTemplateId(
            await methods.get(state.messageId),
            "Message get response",
            null,
          );
          return Object.freeze({ evidence: Object.freeze({ retrieved: true }) });
        },
      },
    ],
    [
      "cancelMessage",
      {
        operationId: "cancelMessage",
        async run() {
          if (state.messageId === null) {
            throw new TypeError("Message cancel scenario requires the verified sandbox message.");
          }
          requireObject(await methods.cancel(state.messageId), "Message cancel response");
          return Object.freeze({ evidence: Object.freeze({ cancelled: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute ping and message scenarios in dependency order and always drain setup cleanup. */
export function runMessageLiveScenarios(registry) {
  return runLiveScenarios(registry, messageOperationIds, "getMessages", "Message");
}

function requireStatisticsAuthorizationRule(value, operationId) {
  const label = `Packaged ${operationId} authorization metadata`;
  const rule = requireObject(value, label);
  if (
    rule.kind !== "comma_separated_query_domains" ||
    rule.queryParameter !== "sender_domain" ||
    rule.quantifier !== "every"
  ) {
    throw new TypeError(`${label} must authorize every comma-separated sender_domain value.`);
  }
  const roles = requireObject(rule.roles, `${label} roles`);
  requireString(roles.global, `${label} global role`);
  const domainRole = requireString(roles.domain, `${label} domain role`);
  if (!domainRole.includes("{domain}")) {
    throw new TypeError(`${label} domain role must contain the {domain} placeholder.`);
  }
  return Object.freeze({
    queryParameter: rule.queryParameter,
    quantifier: rule.quantifier,
  });
}

function assertStatisticsMappings(profile, authorization) {
  const expected = new Set(statisticsOperationIds);
  const actual = profile.operations.filter(({ facade }) => facade === "statistics");
  const actualIds = new Set(actual.map(({ operationId }) => operationId));
  const missing = statisticsOperationIds.filter((operationId) => !actualIds.has(operationId));
  const orphaned = actual
    .map(({ operationId }) => operationId)
    .filter((operationId) => !expected.has(operationId));
  if (
    actual.length !== statisticsOperationIds.length ||
    missing.length > 0 ||
    orphaned.length > 0
  ) {
    throw new TypeError(
      `Packaged statistics operation mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}.`,
    );
  }

  const iterators = profile.iterators.filter(({ facade }) => facade === "statistics");
  if (
    iterators.length !== 1 ||
    iterators[0]?.operationId !== emailStatisticsOperationId ||
    iterators[0]?.method !== "emailsPages"
  ) {
    throw new TypeError(
      `Packaged statistics iterator must link ${emailStatisticsOperationId} emailsPages to its primary operation.`,
    );
  }

  const authorizationRegistry = requireObject(authorization, "Packaged authorization registry");
  return Object.freeze({
    operations: new Map(actual.map((mapping) => [mapping.operationId, mapping])),
    iterator: iterators[0],
    authorization: new Map(
      actual.map(({ operationId }) => [
        operationId,
        requireStatisticsAuthorizationRule(authorizationRegistry[operationId], operationId),
      ]),
    ),
  });
}

function requireStatisticsDomains(value) {
  const senderDomains = requireObject(value, "Statistics sender domains");
  const domains = {
    authorized: requireString(senderDomains.authorized, "Authorized statistics sender domain")
      .trim()
      .toLowerCase(),
    unauthorized: requireString(senderDomains.unauthorized, "Unauthorized statistics sender domain")
      .trim()
      .toLowerCase(),
  };
  if (
    Object.values(domains).some(
      (domain) => domain === "" || domain.includes(",") || domain.includes("@"),
    ) ||
    domains.authorized === domains.unauthorized
  ) {
    throw new TypeError(
      "Authorized and unauthorized statistics sender domains must be distinct domain names.",
    );
  }
  return Object.freeze(domains);
}

async function runStatisticsAuthorizationCase({
  method,
  rule,
  senderDomain,
  expectedDomainCount,
  expectedAuthorized,
  expectedObject,
  label,
}) {
  const params = Object.freeze({ [rule.queryParameter]: senderDomain });
  const suppliedDomains = requireString(
    params[rule.queryParameter],
    `${label} ${rule.queryParameter}`,
  )
    .split(",")
    .map((domain) => domain.trim())
    .filter((domain) => domain !== "");
  if (suppliedDomains.length !== expectedDomainCount) {
    throw new TypeError(`${label} must contain exactly ${expectedDomainCount} sender domains.`);
  }

  let responseValue;
  try {
    responseValue = await method(params);
  } catch (error) {
    if (expectedAuthorized) throw error;
    const failure = requireObject(error, `${label} rejection`);
    // HTTP 400, not 403. The server checks per-domain scope permission first
    // and domain existence second, so a *scoped* key is refused 403 before
    // the lookup — but this suite runs the broad release key, which passes
    // the permission check for any domain, and a domain that is not on the
    // account then fails the lookup as 400 `invalid sender_domain`. The 403
    // branch is unreachable with a key broad enough to run all 62
    // operations; 400 is the rejection this probe can actually observe.
    if (failure.status !== 400) {
      throw new TypeError(`${label} must fail with HTTP 400.`);
    }
    return Object.freeze({
      authorized: false,
      domainCount: suppliedDomains.length,
      status: 400,
    });
  }
  if (!expectedAuthorized) {
    throw new TypeError(`${label} unexpectedly succeeded.`);
  }

  const response = requireObject(responseValue, `${label} response`);
  if (response.object !== expectedObject || !Array.isArray(response.data)) {
    throw new TypeError(`${label} response must be a statistics ${expectedObject}.`);
  }
  return Object.freeze({
    authorized: true,
    domainCount: suppliedDomains.length,
    resultBuckets: response.data.length,
  });
}

/** Domains on each page of the email statistics breakdown, and the most pages the iterator reads. */
const emailStatisticsPageLimit = 1;
const emailStatisticsMaxPages = 2;

function requireEmailStatisticsPage(value, label) {
  const response = requireObject(value, label);
  if (
    response.object !== "email_statistics" ||
    response.breakdown !== "domain" ||
    !Array.isArray(response.data)
  ) {
    throw new TypeError(`${label} must be an email statistics page of a domain breakdown.`);
  }
  requireObject(response.totals, `${label} totals`);
  const pagination = requireObject(response.pagination, `${label} pagination`);
  if (typeof pagination.has_more !== "boolean") {
    throw new TypeError(`${label} pagination has_more must be a boolean.`);
  }
  return response;
}

/**
 * Read the first page of a domain breakdown, one domain per page, then walk the page iterator
 * over at most two pages, so an account with two domains that have counts crosses a page.
 */
async function runEmailStatisticsPagingCase(emails, emailsPages, label) {
  const pageParams = Object.freeze({ breakdown: "domain", limit: emailStatisticsPageLimit });
  const page = requireEmailStatisticsPage(await emails(pageParams), `${label} first page`);
  let pages = 0;
  for await (const response of emailsPages(pageParams)) {
    requireEmailStatisticsPage(response, `${label} iterator page ${pages}`);
    pages += 1;
    if (pages >= emailStatisticsMaxPages) break;
  }
  if (pages === 0) throw new TypeError(`${label} iterator yielded no response.`);
  return Object.freeze({
    evidence: Object.freeze({
      direction: "forward",
      limit: emailStatisticsPageLimit,
      pageItems: page.data.length,
    }),
    iteratorEvidence: Object.freeze({
      direction: "forward",
      items: pages,
      limit: emailStatisticsPageLimit,
    }),
  });
}

/**
 * Build one scenario for each statistics operation. Every scenario exercises a
 * permitted domain, a denied domain, and a permitted-first/denied-second pair
 * using the packaged authorization rule that requires every value to pass. The
 * email statistics scenario also pages a domain breakdown and records its
 * page iterator as the linked subcase.
 */
export function createStatisticsScenarioRegistry({
  profile,
  client,
  authorization,
  senderDomains,
}) {
  const mappings = assertStatisticsMappings(profile, authorization);
  const domains = requireStatisticsDomains(senderDomains);
  const emailsPages = requireMappedClientMethod(
    client,
    mappings.iterator,
    `Statistics ${emailStatisticsOperationId} iterator scenario`,
  );
  const scenarios = new Map(
    statisticsOperationIds.map((operationId) => {
      const mapping = mappings.operations.get(operationId);
      const rule = mappings.authorization.get(operationId);
      const expectedObject = statisticsResponseObjects[operationId];
      const method = requireMappedClientMethod(
        client,
        mapping,
        `Statistics ${operationId} scenario`,
      );
      return [
        operationId,
        {
          operationId,
          async run() {
            const singleDomain = await runStatisticsAuthorizationCase({
              method,
              rule,
              senderDomain: domains.authorized,
              expectedDomainCount: 1,
              expectedAuthorized: true,
              expectedObject,
              label: `${operationId} single-domain authorization`,
            });
            const unauthorizedDomain = await runStatisticsAuthorizationCase({
              method,
              rule,
              senderDomain: domains.unauthorized,
              expectedDomainCount: 1,
              expectedAuthorized: false,
              expectedObject,
              label: `${operationId} unauthorized-domain authorization`,
            });
            const multiDomain = await runStatisticsAuthorizationCase({
              method,
              rule,
              senderDomain: `${domains.authorized},${domains.unauthorized}`,
              expectedDomainCount: 2,
              expectedAuthorized: false,
              expectedObject,
              label: `${operationId} multi-domain authorization`,
            });
            const senderAuthorization = Object.freeze({
              source: `query.${rule.queryParameter}`,
              quantifier: rule.quantifier,
              singleDomain,
              unauthorizedDomain,
              multiDomain,
            });
            if (operationId !== emailStatisticsOperationId) {
              return Object.freeze({ evidence: Object.freeze({ senderAuthorization }) });
            }
            const paging = await runEmailStatisticsPagingCase(
              method,
              emailsPages,
              `${operationId} domain breakdown`,
            );
            return Object.freeze({
              evidence: Object.freeze({ ...paging.evidence, senderAuthorization }),
              iteratorEvidence: paging.iteratorEvidence,
            });
          },
        },
      ];
    }),
  );

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute the four statistics scenarios in packaged operation order. */
export function runStatisticsLiveScenarios(registry) {
  return runLiveScenarios(
    registry,
    statisticsOperationIds,
    emailStatisticsOperationId,
    "Statistics",
  );
}

function requireContactRequest(value, label, requireEmail = false) {
  const request = requireObject(value, label);
  if (requireEmail) requireString(request.email, `${label} email`);
  return Object.freeze({ ...request });
}

function requireContactResult(value, expectedEmail, label) {
  const result = requireObject(value, label);
  if (result.object !== "contact") {
    throw new TypeError(`${label} object must be contact.`);
  }
  requireString(result.id, `${label} id`);
  if (result.email !== expectedEmail) {
    throw new TypeError(`${label} returned the wrong contact.`);
  }
  for (const field of ["created_at", "updated_at", "first_name", "last_name", "status_reason"]) {
    if (typeof result[field] !== "string") {
      throw new TypeError(`${label} ${field} must be a string.`);
    }
  }
  if (!["enabled", "disabled", "blocked"].includes(result.status)) {
    throw new TypeError(`${label} status is invalid.`);
  }
  if (!["unvalidated", "valid", "invalid", "risky", "unknown"].includes(result.validation_status)) {
    throw new TypeError(`${label} validation_status is invalid.`);
  }
  if (typeof result.unsubscribed !== "boolean") {
    throw new TypeError(`${label} unsubscribed must be a boolean.`);
  }
  for (const field of ["unsubscribed_at", "last_validated_at"]) {
    if (result[field] !== null && typeof result[field] !== "string") {
      throw new TypeError(`${label} ${field} must be a string or null.`);
    }
  }
  requireObject(result.attributes, `${label} attributes`);
  return result;
}

function requireContactBatchRequest(value, primaryEmail) {
  const request = requireObject(value, "Contact live batch request");
  if (!Array.isArray(request.data) || request.data.length !== 2) {
    throw new TypeError("Contact live batch request data must contain exactly two contacts.");
  }
  const data = request.data.map((entry, index) =>
    requireContactRequest(entry, `Contact live batch request item ${index}`, true),
  );
  if (data[0].email !== primaryEmail || data[1].email === primaryEmail) {
    throw new TypeError(
      "Contact live batch request must update the primary contact first and create a distinct contact second.",
    );
  }
  return Object.freeze({ ...request, data: Object.freeze(data) });
}

function requireMixedContactBatchResult(value, batchRequest) {
  const result = requireObject(value, "Contact batch-upsert scenario response");
  if (
    result.object !== "list" ||
    result.created !== 1 ||
    result.updated !== 1 ||
    result.failed !== 0
  ) {
    throw new TypeError(
      "Contact batch-upsert scenario must report one created, one updated, and zero failed contacts.",
    );
  }
  if (!Array.isArray(result.data) || result.data.length !== batchRequest.data.length) {
    throw new TypeError(
      "Contact batch-upsert scenario response must preserve the input cardinality.",
    );
  }
  const expectedOutcomes = ["updated", "created"];
  result.data.forEach((entry, index) => {
    const outcome = requireObject(entry, `Contact batch-upsert scenario result ${index}`);
    const request = batchRequest.data[index];
    if (
      outcome.position !== index ||
      outcome.email !== request.email ||
      outcome.outcome !== expectedOutcomes[index]
    ) {
      throw new TypeError("Contact batch-upsert scenario response must preserve ordered outcomes.");
    }
    requireContactResult(
      outcome.contact,
      request.email,
      `Contact batch-upsert scenario result ${index} contact`,
    );
  });
  return result;
}

/**
 * Build a disposable contact lifecycle. The batch deliberately updates the
 * primary fixture and creates a second fixture so both successful outcomes
 * are represented in the live report.
 */
export function createContactScenarioRegistry({
  profile,
  client,
  createRequest,
  updateRequest,
  batchRequest,
  pagination = { limit: 1 },
}) {
  const mappings = requireLifecycleMappings(
    profile,
    contactOperationIds,
    "contacts",
    "getContacts",
    "contact",
  );
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Contact ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getContacts"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Contact iterator scenario"),
    create: mappedOperation("createContact"),
    get: mappedOperation("getContact"),
    update: mappedOperation("updateContact"),
    batchUpsert: mappedOperation("batchUpsertContacts"),
    delete: mappedOperation("deleteContact"),
  });
  const createBody = requireContactRequest(createRequest, "Contact live create request", true);
  const updateBody = requireContactRequest(updateRequest, "Contact live update request");
  const batchBody = requireContactBatchRequest(batchRequest, createBody.email);
  const pageParams = requireLivePagination(pagination, "Contact");
  const primaryEmail = createBody.email;
  const batchCreatedEmail = batchBody.data[1].email;
  const registerCleanup = (cleanup, email, label) => {
    cleanup.register(label, async () => {
      try {
        await methods.delete(email);
      } catch (error) {
        if (!isNotFoundError(error)) throw error;
      }
      await requireResourceAbsent(methods.get, email, "Contact cleanup verification", "contact");
    });
  };

  const scenarios = new Map([
    [
      "getContacts",
      {
        operationId: "getContacts",
        async run() {
          return runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Contact",
            (entry, label) => {
              const contact = requireObject(entry, label);
              requireString(contact.email, `${label} email`);
            },
          );
        },
      },
    ],
    [
      "createContact",
      {
        operationId: "createContact",
        async run({ cleanup }) {
          const result = await methods.create(createBody);
          registerCleanup(cleanup, primaryEmail, "delete and verify primary contact fixture");
          requireContactResult(result, primaryEmail, "Contact create scenario response");
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, created: true }),
          });
        },
      },
    ],
    [
      "getContact",
      {
        operationId: "getContact",
        async run() {
          requireContactResult(
            await methods.get(primaryEmail),
            primaryEmail,
            "Contact get scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateContact",
      {
        operationId: "updateContact",
        async run() {
          requireContactResult(
            await methods.update(primaryEmail, updateBody),
            primaryEmail,
            "Contact update scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "batchUpsertContacts",
      {
        operationId: "batchUpsertContacts",
        async run({ cleanup }) {
          registerCleanup(
            cleanup,
            batchCreatedEmail,
            "delete and verify batch-created contact fixture",
          );
          const result = requireMixedContactBatchResult(
            await methods.batchUpsert(batchBody),
            batchBody,
          );
          return Object.freeze({
            evidence: Object.freeze({
              created: result.created,
              updated: result.updated,
              failed: result.failed,
              fullSuccessObjects: result.data.length,
            }),
          });
        },
      },
    ],
    [
      "deleteContact",
      {
        operationId: "deleteContact",
        async run() {
          await methods.delete(primaryEmail);
          await requireResourceAbsent(
            methods.get,
            primaryEmail,
            "Contact delete scenario verification",
            "contact",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute contact scenarios in lifecycle order and always drain cleanup. */
export function runContactLiveScenarios(registry) {
  return runLiveScenarios(registry, contactOperationIds, "getContacts", "Contact");
}

const listSubscriptionStatuses = Object.freeze([
  "unconfirmed",
  "confirmed",
  "unsubscribed",
  "complained",
]);

function requireListCreateRequest(value) {
  const request = requireObject(value, "List live create request");
  requireString(request.name, "List live create request name");
  return Object.freeze({ ...request });
}

function requireListUpdateRequest(value, createBody) {
  const request = requireObject(value, "List live update request");
  const name = requireString(request.name, "List live update request name");
  if (name === createBody.name) {
    throw new TypeError("List live update request must rename the list.");
  }
  if (request.description !== "" || !Array.isArray(request.tags) || request.tags.length !== 0) {
    throw new TypeError(
      'List live update request must clear the description with "" and the tags with [].',
    );
  }
  return Object.freeze({ ...request, tags: Object.freeze([]) });
}

function requireListMemberEmails(value) {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new TypeError("List live member emails must name exactly two disposable contacts.");
  }
  const emails = value.map((email, index) => requireString(email, `List live member ${index}`));
  if (emails[0] === emails[1]) {
    throw new TypeError("List live member emails must be distinct.");
  }
  return Object.freeze(emails);
}

function requireListFields(value, label) {
  const list = requireObject(value, label);
  if (list.object !== "contact_list") {
    throw new TypeError(`${label} object must be contact_list.`);
  }
  for (const field of ["id", "created_at", "updated_at", "name"]) {
    requireString(list[field], `${label} ${field}`);
  }
  if (typeof list.description !== "string") {
    throw new TypeError(`${label} description must be a string.`);
  }
  if (!Array.isArray(list.tags) || list.tags.some((tag) => typeof tag !== "string")) {
    throw new TypeError(`${label} tags must be an array of strings.`);
  }
  return list;
}

function requireListResult(value, expected, label) {
  const list = requireListFields(value, label);
  if (!Number.isInteger(list.contact_count) || list.contact_count < 0) {
    throw new TypeError(`${label} contact_count must be a non-negative integer.`);
  }
  if (expected.id !== undefined && list.id !== expected.id) {
    throw new TypeError(`${label} returned the wrong list.`);
  }
  if (expected.name !== undefined && list.name !== expected.name) {
    throw new TypeError(`${label} name does not match the request.`);
  }
  return list;
}

function requireMembershipResult(value, expected, label) {
  const membership = requireObject(value, label);
  if (membership.object !== "list_contact") {
    throw new TypeError(`${label} object must be list_contact.`);
  }
  for (const field of ["list_id", "contact_id", "email", "created_at", "updated_at"]) {
    requireString(membership[field], `${label} ${field}`);
  }
  if (!listSubscriptionStatuses.includes(membership.subscription_status)) {
    throw new TypeError(`${label} subscription_status is invalid.`);
  }
  for (const field of ["subscribed_at", "unsubscribed_at"]) {
    if (membership[field] !== null && typeof membership[field] !== "string") {
      throw new TypeError(`${label} ${field} must be a string or null.`);
    }
  }
  if (membership.list_id !== expected.listId) {
    throw new TypeError(`${label} belongs to the wrong list.`);
  }
  if (expected.contactId !== undefined && membership.contact_id !== expected.contactId) {
    throw new TypeError(`${label} belongs to the wrong contact.`);
  }
  if (expected.status !== undefined && membership.subscription_status !== expected.status) {
    throw new TypeError(`${label} subscription_status must be ${expected.status}.`);
  }
  return membership;
}

/**
 * Walk a list collection that holds more items than one page, so the iterator
 * has to follow a cursor. The first page must be full and report `has_more`,
 * and every expected item must come back through the iterator.
 */
async function runCrossPageIteratorScenario(
  list,
  iterate,
  pageParams,
  label,
  expectedIds,
  idOf,
  validateEntry,
) {
  if (expectedIds.length <= pageParams.limit) {
    throw new TypeError(`${label} iterator needs more expected items than one page holds.`);
  }
  const page = requireObject(await list(pageParams), `${label} list response`);
  if (!Array.isArray(page.data)) {
    throw new TypeError(`${label} list response data must be an array.`);
  }
  if (
    page.data.length !== pageParams.limit ||
    requireObject(page.pagination, `${label} list response pagination`).has_more !== true
  ) {
    throw new TypeError(`${label} first page must be full and report has_more.`);
  }
  page.data.forEach((entry, index) => validateEntry(entry, `${label} list response item ${index}`));

  const seen = new Set();
  let itemCount = 0;
  for await (const entry of iterate(pageParams)) {
    validateEntry(entry, `${label} iterator item ${itemCount}`);
    seen.add(idOf(entry));
    itemCount += 1;
    if (itemCount >= 100) break;
  }
  if (expectedIds.some((id) => !seen.has(id))) {
    throw new TypeError(`${label} iterator must return every expected item across pages.`);
  }
  const direction = pageParams.before === undefined ? "forward" : "backward";
  return Object.freeze({
    evidence: Object.freeze({
      direction,
      iteratorCrossedPage: true,
      limit: pageParams.limit,
      pageItems: page.data.length,
    }),
    iteratorEvidence: Object.freeze({ direction, items: itemCount, limit: pageParams.limit }),
  });
}

function requireMappedOperation(profile, client, operationId, label) {
  const mapping = profile.operations.find((entry) => entry.operationId === operationId);
  if (mapping === undefined) {
    throw new TypeError(`${label} requires the packaged ${operationId} mapping.`);
  }
  return requireMappedClientMethod(client, mapping, label);
}

/**
 * Build the list lifecycle over one disposable list and two disposable
 * contacts. The first contact joins through a single upsert and is then
 * unsubscribed; the batch then names it again beside the second contact and an
 * address no contact holds, so one call reports all three reachable outcomes
 * and shows that a batch never overwrites an unsubscribe. A complained
 * membership cannot be produced on demand, so its 409 is not exercised live.
 */
export function createListScenarioRegistry({
  profile,
  client,
  createRequest,
  updateRequest,
  memberEmails,
  unknownEmail,
  pagination = { limit: 1 },
}) {
  const lists = requireLifecycleMappings(
    profile,
    ["getLists", "createList", "getList", "updateList", "deleteList"],
    "lists",
    "getLists",
    "list",
  );
  const members = requireLifecycleMappings(
    profile,
    ["getListContacts", "batchAddListContacts", "upsertListContact", "deleteListContact"],
    "lists.contacts",
    "getListContacts",
    "list membership",
  );
  const contactLists = requireLifecycleMappings(
    profile,
    ["getContactLists"],
    "contacts.lists",
    "getContactLists",
    "contact list",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `List ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mapped(lists, "getLists"),
    iterate: requireMappedClientMethod(client, lists.iterator, "List iterator scenario"),
    create: mapped(lists, "createList"),
    get: mapped(lists, "getList"),
    update: mapped(lists, "updateList"),
    delete: mapped(lists, "deleteList"),
    listMembers: mapped(members, "getListContacts"),
    iterateMembers: requireMappedClientMethod(
      client,
      members.iterator,
      "List membership iterator scenario",
    ),
    batchAdd: mapped(members, "batchAddListContacts"),
    upsert: mapped(members, "upsertListContact"),
    removeMember: mapped(members, "deleteListContact"),
    listForContact: mapped(contactLists, "getContactLists"),
    iterateForContact: requireMappedClientMethod(
      client,
      contactLists.iterator,
      "Contact list iterator scenario",
    ),
    createContact: requireMappedOperation(profile, client, "createContact", "List contact fixture"),
    getContact: requireMappedOperation(profile, client, "getContact", "List contact fixture"),
    deleteContact: requireMappedOperation(profile, client, "deleteContact", "List contact fixture"),
  });
  const createBody = requireListCreateRequest(createRequest);
  const updateBody = requireListUpdateRequest(updateRequest, createBody);
  const [unsubscribedEmail, addedEmail] = requireListMemberEmails(memberEmails);
  const missingEmail = requireString(unknownEmail, "List live unknown email");
  if ([unsubscribedEmail, addedEmail].includes(missingEmail)) {
    throw new TypeError("List live unknown email must differ from both member emails.");
  }
  const pageParams = requireLivePagination(pagination, "List");
  // A second list shares the renamed list's name as a prefix, so the list
  // listing and the contact's lists both span two pages at limit 1.
  const secondListName = `${updateBody.name} second`;
  const listNames = new Set([createBody.name, updateBody.name, secondListName]);
  const state = { listId: null, secondListId: null, contactIds: new Map() };
  const requireListId = () => {
    if (state.listId === null) throw new TypeError("List scenarios require the created list.");
    return state.listId;
  };
  const requireContactId = (email) => {
    const contactId = state.contactIds.get(email);
    if (contactId === undefined) {
      throw new TypeError("List scenarios require the disposable contact fixtures.");
    }
    return contactId;
  };
  const deleteListById = async (listId) => {
    try {
      await methods.delete(listId);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(methods.get, listId, "List cleanup verification", "list");
  };
  const ensureContactFixtures = async (cleanup) => {
    for (const email of [unsubscribedEmail, addedEmail]) {
      if (state.contactIds.has(email)) continue;
      cleanup.register("delete and verify list contact fixture", async () => {
        try {
          await methods.deleteContact(email);
        } catch (error) {
          if (!isNotFoundError(error)) throw error;
        }
        await requireResourceAbsent(
          methods.getContact,
          email,
          "List contact fixture cleanup verification",
          "contact",
        );
      });
      const contact = requireObject(
        await methods.createContact({ email }),
        "List contact fixture response",
      );
      state.contactIds.set(email, requireString(contact.id, "List contact fixture id"));
    }
  };

  const scenarios = new Map([
    [
      "createList",
      {
        operationId: "createList",
        async run({ cleanup }) {
          // Registered before the write: a create whose response is lost is
          // still found by its unique name and removed.
          cleanup.register("delete and verify disposable list", async () => {
            const listIds = new Set(
              [state.listId, state.secondListId].filter((listId) => listId !== null),
            );
            for (const name of listNames) {
              const page = requireObject(
                await methods.list({ name, limit: 100 }),
                "List cleanup lookup",
              );
              for (const entry of page.data) {
                if (entry?.name === name) listIds.add(entry.id);
              }
            }
            for (const listId of listIds) await deleteListById(listId);
          });
          const list = requireListResult(
            await methods.create(createBody),
            { name: createBody.name },
            "List create scenario response",
          );
          state.listId = list.id;
          if (list.contact_count !== 0) {
            throw new TypeError("List create scenario must report a contact_count of 0.");
          }
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, contactCount: 0 }),
          });
        },
      },
    ],
    [
      "updateList",
      {
        operationId: "updateList",
        async run() {
          const list = requireListResult(
            await methods.update(requireListId(), updateBody),
            { id: requireListId(), name: updateBody.name },
            "List update scenario response",
          );
          if (list.description !== "" || list.tags.length !== 0) {
            throw new TypeError("List update scenario must clear the description and the tags.");
          }
          return Object.freeze({
            evidence: Object.freeze({ descriptionCleared: true, renamed: true, tagsCleared: true }),
          });
        },
      },
    ],
    [
      "getLists",
      {
        operationId: "getLists",
        async run() {
          const second = requireListResult(
            await methods.create({ name: secondListName }),
            { name: secondListName },
            "Second list create response",
          );
          state.secondListId = second.id;
          const filtered = (params) => ({ ...params, name: updateBody.name });
          return runCrossPageIteratorScenario(
            (params) => methods.list(filtered(params)),
            (params) => methods.iterate(filtered(params)),
            pageParams,
            "List",
            [requireListId(), second.id],
            (entry) => entry.id,
            (entry, label) => {
              const list = requireListResult(entry, {}, label);
              if (!list.name.startsWith(updateBody.name)) {
                throw new TypeError(`${label} does not match the name filter.`);
              }
            },
          );
        },
      },
    ],
    [
      "upsertListContact",
      {
        operationId: "upsertListContact",
        async run({ cleanup }) {
          await ensureContactFixtures(cleanup);
          const listId = requireListId();
          const contactId = requireContactId(unsubscribedEmail);
          requireMembershipResult(
            await methods.upsert(listId, unsubscribedEmail),
            { listId, contactId, status: "confirmed" },
            "List upsert scenario create response",
          );
          const unsubscribed = requireMembershipResult(
            await methods.upsert(listId, unsubscribedEmail, {
              subscription_status: "unsubscribed",
            }),
            { listId, contactId, status: "unsubscribed" },
            "List upsert scenario unsubscribe response",
          );
          if (typeof unsubscribed.unsubscribed_at !== "string") {
            throw new TypeError("List upsert scenario must record unsubscribed_at.");
          }
          return Object.freeze({
            evidence: Object.freeze({
              createdStatus: "confirmed",
              updatedStatus: "unsubscribed",
            }),
          });
        },
      },
    ],
    [
      "batchAddListContacts",
      {
        operationId: "batchAddListContacts",
        async run({ cleanup }) {
          await ensureContactFixtures(cleanup);
          const listId = requireListId();
          const data = [
            { email: unsubscribedEmail },
            { email: addedEmail },
            { email: missingEmail },
          ];
          const result = requireObject(
            await methods.batchAdd(listId, { data }),
            "List batch-add scenario response",
          );
          const outcomes = ["already_member", "added", "not_found"];
          if (
            result.object !== "list" ||
            result.added !== 1 ||
            result.skipped !== 1 ||
            result.failed !== 1 ||
            !Array.isArray(result.data) ||
            result.data.length !== data.length
          ) {
            throw new TypeError(
              "List batch-add scenario must report one added, one skipped, and one failed entry in input order.",
            );
          }
          result.data.forEach((entry, position) => {
            const label = `List batch-add scenario result ${position}`;
            const outcome = requireObject(entry, label);
            if (outcome.position !== position || outcome.outcome !== outcomes[position]) {
              throw new TypeError(
                `${label} must be ${outcomes[position]} at position ${position}.`,
              );
            }
            if (outcomes[position] === "not_found") {
              requireString(outcome.reason, `${label} reason`);
              if (outcome.membership !== undefined) {
                throw new TypeError(`${label} must not carry a membership.`);
              }
              return;
            }
            requireMembershipResult(
              outcome.membership,
              {
                listId,
                contactId: requireContactId(data[position].email),
                status: position === 0 ? "unsubscribed" : "confirmed",
              },
              `${label} membership`,
            );
          });
          return Object.freeze({
            evidence: Object.freeze({
              added: result.added,
              skipped: result.skipped,
              failed: result.failed,
              outcomes: Object.freeze([...outcomes]),
              unsubscribePreserved: true,
            }),
          });
        },
      },
    ],
    [
      "getListContacts",
      {
        operationId: "getListContacts",
        async run() {
          const listId = requireListId();
          const result = await runCrossPageIteratorScenario(
            (params) => methods.listMembers(listId, params),
            (params) => methods.iterateMembers(listId, params),
            pageParams,
            "List membership",
            [requireContactId(unsubscribedEmail), requireContactId(addedEmail)],
            (entry) => entry.contact_id,
            (entry, label) => requireMembershipResult(entry, { listId }, label),
          );
          const filtered = requireObject(
            await methods.listMembers(listId, {
              subscription_status: "unsubscribed",
              include_contacts: true,
              limit: 100,
            }),
            "List membership filtered response",
          );
          const contactId = requireContactId(unsubscribedEmail);
          if (!Array.isArray(filtered.data) || filtered.data.length !== 1) {
            throw new TypeError(
              "List membership status filter must return exactly the unsubscribed member.",
            );
          }
          const membership = requireMembershipResult(
            filtered.data[0],
            { listId, contactId, status: "unsubscribed" },
            "List membership filtered item",
          );
          if (
            requireObject(membership.contact, "List membership embedded contact").id !== contactId
          ) {
            throw new TypeError(
              "List membership include_contacts must embed the member's contact.",
            );
          }
          return Object.freeze({
            evidence: Object.freeze({
              ...result.evidence,
              contactEmbedded: true,
              statusFilterMatched: true,
            }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getContactLists",
      {
        operationId: "getContactLists",
        async run() {
          const listId = requireListId();
          const contactId = requireContactId(unsubscribedEmail);
          if (state.secondListId === null) {
            throw new TypeError("Contact list scenario requires the second list.");
          }
          requireMembershipResult(
            await methods.upsert(state.secondListId, unsubscribedEmail),
            { listId: state.secondListId, contactId, status: "confirmed" },
            "Second list membership response",
          );
          const result = await runCrossPageIteratorScenario(
            (params) => methods.listForContact(unsubscribedEmail, params),
            (params) => methods.iterateForContact(unsubscribedEmail, params),
            pageParams,
            "Contact list",
            [listId, state.secondListId],
            (entry) => entry.list_id,
            (entry, label) =>
              requireMembershipResult(entry, { listId: entry?.list_id, contactId }, label),
          );
          const page = requireObject(
            await methods.listForContact(unsubscribedEmail, { limit: 100 }),
            "Contact list lookup response",
          );
          const membership = (Array.isArray(page.data) ? page.data : []).find(
            (entry) => entry?.list_id === listId,
          );
          requireMembershipResult(
            membership,
            { listId, contactId, status: "unsubscribed" },
            "Contact list membership",
          );
          const list = requireListFields(membership.list, "Contact list embedded list");
          if (list.id !== listId || Object.hasOwn(list, "contact_count")) {
            throw new TypeError(
              "Contact list membership must embed its list without contact_count.",
            );
          }
          return Object.freeze({
            evidence: Object.freeze({
              ...result.evidence,
              contactCountOmitted: true,
              listEmbedded: true,
            }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getList",
      {
        operationId: "getList",
        async run() {
          const list = requireListResult(
            await methods.get(requireListId()),
            { id: requireListId(), name: updateBody.name },
            "List get scenario response",
          );
          // One member is unsubscribed from the list and never counts; the
          // other counts unless validation has already found it invalid.
          if (list.contact_count > 1) {
            throw new TypeError(
              "List get scenario contact_count must exclude the unsubscribed member.",
            );
          }
          return Object.freeze({
            evidence: Object.freeze({ matched: true, unsubscribedExcluded: true }),
          });
        },
      },
    ],
    [
      "deleteListContact",
      {
        operationId: "deleteListContact",
        async run() {
          const listId = requireListId();
          const removed = requireObject(
            await methods.removeMember(listId, addedEmail),
            "List member removal response",
          );
          requireString(removed.message, "List member removal message");
          let repeatNotFound = false;
          try {
            await methods.removeMember(listId, addedEmail);
          } catch (error) {
            if (!isNotFoundError(error)) throw error;
            repeatNotFound = true;
          }
          if (!repeatNotFound) {
            throw new TypeError("Removing a membership that is gone must answer 404.");
          }
          const remaining = requireObject(
            await methods.listMembers(listId, { email: addedEmail, limit: 100 }),
            "List member removal verification",
          );
          if (!Array.isArray(remaining.data) || remaining.data.length !== 0) {
            throw new TypeError("List member removal must delete the membership.");
          }
          return Object.freeze({
            evidence: Object.freeze({ removed: true, repeatNotFound: true }),
          });
        },
      },
    ],
    [
      "deleteList",
      {
        operationId: "deleteList",
        async run() {
          const listId = requireListId();
          await methods.delete(listId);
          await requireResourceAbsent(
            methods.get,
            listId,
            "List delete scenario verification",
            "list",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute list scenarios in lifecycle order and always drain cleanup. */
export function runListLiveScenarios(registry) {
  return runLiveScenarios(registry, listOperationIds, listIteratorOperationIds, "List");
}

function requireFormResult(value, label, expected = {}) {
  const form = requireObject(value, label);
  if (form.object !== "form") throw new TypeError(`${label} object must be form.`);
  const id = requireString(form.id, `${label} id`);
  if (expected.id !== undefined && id !== expected.id) {
    throw new TypeError(`${label} returned the wrong form.`);
  }
  for (const field of ["name", "page_name", "language", "created_at", "updated_at"]) {
    requireString(form[field], `${label} ${field}`);
  }
  if (!formStates.includes(form.state)) {
    throw new TypeError(`${label} state must be one of ${formStates.join(", ")}.`);
  }
  if (!Array.isArray(form.list_ids) || form.list_ids.some((entry) => typeof entry !== "string")) {
    throw new TypeError(`${label} list_ids must be an array of strings.`);
  }
  const from = requireObject(form.from, `${label} from`);
  requireString(from.email, `${label} from.email`);
  requireObject(form.content, `${label} content`);
  requireObject(form.design, `${label} design`);
  requireObject(form.urls, `${label} urls`);
  const translations = requireObject(form.translations, `${label} translations`);
  for (const [language, entry] of Object.entries(translations)) {
    const translation = requireObject(entry, `${label} translation ${language}`);
    requireObject(translation.content, `${label} translation ${language} content`);
    requireObject(translation.texts, `${label} translation ${language} texts`);
    const page = requireObject(
      translation.unsubscribe_page,
      `${label} translation ${language} unsubscribe_page`,
    );
    requireObject(page.texts, `${label} translation ${language} unsubscribe_page.texts`);
  }
  const unsubscribePage = requireObject(form.unsubscribe_page, `${label} unsubscribe_page`);
  if (typeof unsubscribePage.enabled !== "boolean") {
    throw new TypeError(`${label} unsubscribe_page.enabled must be a boolean.`);
  }
  requireObject(unsubscribePage.texts, `${label} unsubscribe_page.texts`);
  if (!Object.hasOwn(form, "publish")) throw new TypeError(`${label} must carry publish.`);
  if (form.publish !== null) {
    const publish = requireObject(form.publish, `${label} publish`);
    if (!formPublishStatuses.includes(publish.status)) {
      throw new TypeError(
        `${label} publish status must be one of ${formPublishStatuses.join(", ")}.`,
      );
    }
  }
  if (typeof form.unpublished_changes !== "boolean") {
    throw new TypeError(`${label} unpublished_changes must be a boolean.`);
  }
  for (const [field, expectedValue] of Object.entries(expected)) {
    if (field === "id" || field === "listId" || field === "senderEmail") continue;
    if (expectedValue !== undefined && form[field] !== expectedValue) {
      throw new TypeError(`${label} ${field} must be ${JSON.stringify(expectedValue)}.`);
    }
  }
  if (expected.listId !== undefined && !form.list_ids.includes(expected.listId)) {
    throw new TypeError(`${label} must sign people up to the disposable list.`);
  }
  if (expected.senderEmail !== undefined && from.email !== expected.senderEmail) {
    throw new TypeError(`${label} from.email must be ${expected.senderEmail}.`);
  }
  return form;
}

function requireConsentRecord(value, label, expected = {}) {
  const record = requireObject(value, label);
  if (record.object !== "consent_record") {
    throw new TypeError(`${label} object must be consent_record.`);
  }
  for (const field of ["id", "email", "consent_text", "signed_up_at", "created_at"]) {
    requireString(record[field], `${label} ${field}`);
  }
  if (!consentRecordSources.includes(record.source)) {
    throw new TypeError(`${label} source must be one of ${consentRecordSources.join(", ")}.`);
  }
  if (!Array.isArray(record.lists)) throw new TypeError(`${label} lists must be an array.`);
  record.lists.forEach((entry, index) => {
    const list = requireObject(entry, `${label} list ${index}`);
    requireString(list.list_id, `${label} list ${index} list_id`);
    requireNullableString(list.ended_at, `${label} list ${index} ended_at`);
  });
  if (expected.id !== undefined && record.id !== expected.id) {
    throw new TypeError(`${label} returned the wrong consent record.`);
  }
  if (expected.email !== undefined && record.email !== expected.email) {
    throw new TypeError(`${label} must belong to the disposable contact.`);
  }
  if (expected.source !== undefined && record.source !== expected.source) {
    throw new TypeError(`${label} source must be ${expected.source}.`);
  }
  if (
    expected.listId !== undefined &&
    !record.lists.some((list) => list.list_id === expected.listId)
  ) {
    throw new TypeError(`${label} must name the disposable list.`);
  }
  return record;
}

/**
 * Build the form and consent record lifecycle over one disposable `single`
 * list, one disposable form and one disposable contact. The form signs people
 * up to the list and sends from `senderEmail`, an address on the test domain;
 * it is created, updated with a new name, a second language and its unsubscribe
 * page, published, read until its publish ends, turned off and on, listed and
 * deleted. No list uses it for double opt-in and nobody signs up, so it sends
 * no mail and the read of its sign-ups finds none. The consent of the contact
 * goes with an add to the `single` list as `confirmed`, which sends no
 * confirmation email, and makes the consent record that the record scenarios
 * read. Consent records are kept after the contact and the list are deleted.
 */
export function createFormScenarioRegistry({
  profile,
  client,
  senderEmail,
  privacyUrl,
  listName,
  formName,
  updatedFormName,
  contactEmail,
  consentText = "Yes, send me the AhaSend SDK live acceptance mail.",
  pagination = { limit: 1 },
  sleep = defaultSleep,
}) {
  const forms = requireLifecycleMappings(
    profile,
    [
      "getForms",
      "createForm",
      "getForm",
      "updateForm",
      "deleteForm",
      "publishForm",
      "turnOnForm",
      "turnOffForm",
    ],
    "forms",
    "getForms",
    "form",
  );
  const signups = requireLifecycleMappings(
    profile,
    ["getFormSignups"],
    "forms.signups",
    "getFormSignups",
    "form sign-up",
  );
  const records = requireLifecycleMappings(
    profile,
    ["getConsentRecords", "getConsentRecord"],
    "consentRecords",
    "getConsentRecords",
    "consent record",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Form ${operationId} scenario`,
    );
  const fixture = (operationId) =>
    requireMappedOperation(profile, client, operationId, "Form list and contact fixtures");
  const methods = Object.freeze({
    list: mapped(forms, "getForms"),
    iterate: requireMappedClientMethod(client, forms.iterator, "Form iterator scenario"),
    create: mapped(forms, "createForm"),
    get: mapped(forms, "getForm"),
    update: mapped(forms, "updateForm"),
    delete: mapped(forms, "deleteForm"),
    publish: mapped(forms, "publishForm"),
    turnOn: mapped(forms, "turnOnForm"),
    turnOff: mapped(forms, "turnOffForm"),
    listSignups: mapped(signups, "getFormSignups"),
    iterateSignups: requireMappedClientMethod(
      client,
      signups.iterator,
      "Form sign-up iterator scenario",
    ),
    listRecords: mapped(records, "getConsentRecords"),
    iterateRecords: requireMappedClientMethod(
      client,
      records.iterator,
      "Consent record iterator scenario",
    ),
    getRecord: mapped(records, "getConsentRecord"),
    listLists: fixture("getLists"),
    createList: fixture("createList"),
    getList: fixture("getList"),
    deleteList: fixture("deleteList"),
    upsertMember: fixture("upsertListContact"),
    createContact: fixture("createContact"),
    getContact: fixture("getContact"),
    deleteContact: fixture("deleteContact"),
  });
  const sender = requireString(senderEmail, "Form live sender email");
  const privacy = requireString(privacyUrl, "Form live privacy URL");
  const disposableListName = requireString(listName, "Form live list name");
  const name = requireString(formName, "Form live name");
  const updatedName = requireString(updatedFormName, "Form live updated name");
  if (name === updatedName) {
    throw new TypeError("Form live updated name must differ from the created name.");
  }
  const email = requireString(contactEmail, "Form live contact email");
  const consent = requireString(consentText, "Form live consent text");
  const pageParams = requireLivePagination(pagination, "Form");
  if (typeof sleep !== "function") throw new TypeError("Form live sleep must be a function.");
  const state = { listId: null, formId: null, contactEmail: null, recordId: null };
  const requireState = (field, label) => {
    if (state[field] === null) throw new TypeError(`Form scenarios require ${label}.`);
    return state[field];
  };
  const requireFormId = () => requireState("formId", "the created form");
  const requireListId = () => requireState("listId", "the disposable list");
  const deleteFormById = async (formId) => {
    try {
      await methods.delete(formId);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(methods.get, formId, "Form cleanup verification", "form");
  };
  const requireOwnForm = (entry, label) => requireFormResult(entry, label);

  const scenarios = new Map([
    [
      "createForm",
      {
        operationId: "createForm",
        async run({ cleanup }) {
          // Registered before the write: a list whose create response is lost
          // or refused is still found by its unique name and removed. It runs
          // after the form's cleanup, since a list that a form uses can't be
          // deleted.
          cleanup.register("delete and verify form list fixture", async () => {
            const listIds = new Set(state.listId === null ? [] : [state.listId]);
            if (state.listId === null) {
              const page = requireObject(
                await methods.listLists({ name: disposableListName, limit: 100 }),
                "Form list fixture cleanup lookup",
              );
              if (!Array.isArray(page.data)) {
                throw new TypeError("Form list fixture cleanup lookup data must be an array.");
              }
              for (const entry of page.data) {
                if (entry?.name === disposableListName) listIds.add(entry.id);
              }
            }
            for (const listId of listIds) {
              try {
                await methods.deleteList(listId);
              } catch (error) {
                if (!isNotFoundError(error)) throw error;
              }
              await requireResourceAbsent(
                methods.getList,
                listId,
                "Form list fixture cleanup verification",
                "list",
              );
            }
          });
          const list = requireListResult(
            await methods.createList({ name: disposableListName, opt_in: "single" }),
            { name: disposableListName },
            "Form list fixture response",
          );
          state.listId = list.id;
          if (list.opt_in !== "single") {
            throw new TypeError("Form list fixture must be a single opt-in list.");
          }
          // Registered before the write: a create whose response is lost is
          // still found by its unique name and removed.
          cleanup.register("delete and verify disposable form", async () => {
            const formIds = new Set(state.formId === null ? [] : [state.formId]);
            if (state.formId === null) {
              const page = requireObject(
                await methods.list({ limit: formPageLimit }),
                "Form cleanup lookup",
              );
              for (const entry of Array.isArray(page.data) ? page.data : []) {
                if (entry?.name === name || entry?.name === updatedName) formIds.add(entry.id);
              }
            }
            for (const formId of formIds) await deleteFormById(formId);
          });
          const form = requireFormResult(
            await methods.create({
              name,
              language: formDefaultLanguage,
              list_ids: [list.id],
              from: { email: sender },
              content: { privacy_url: privacy },
            }),
            "Form create scenario response",
            {
              name,
              language: formDefaultLanguage,
              listId: list.id,
              senderEmail: sender,
              state: "off",
              publish: null,
            },
          );
          state.formId = form.id;
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, state: form.state }),
          });
        },
      },
    ],
    [
      "updateForm",
      {
        operationId: "updateForm",
        async run() {
          const formId = requireFormId();
          const form = requireFormResult(
            await methods.update(formId, {
              name: updatedName,
              translations: {
                [formAddedLanguage]: { content: { heading: formTranslationHeading } },
              },
              unsubscribe_page: {
                enabled: true,
                texts: { heading: formUnsubscribeHeading, note: "" },
              },
            }),
            "Form update scenario response",
            { id: formId, name: updatedName, language: formDefaultLanguage, state: "off" },
          );
          if (form.unpublished_changes !== true) {
            throw new TypeError("Form update scenario must leave unpublished changes.");
          }
          if (form.translations[formAddedLanguage]?.content.heading !== formTranslationHeading) {
            throw new TypeError("Form update scenario must add the second language.");
          }
          const { enabled, texts } = form.unsubscribe_page;
          // The empty note hides the line under the button, so it stays in the answer.
          if (enabled !== true || texts.heading !== formUnsubscribeHeading || texts.note !== "") {
            throw new TypeError("Form update scenario must turn on the unsubscribe page.");
          }
          return Object.freeze({
            evidence: Object.freeze({ renamed: true, translated: true, unsubscribePage: true }),
          });
        },
      },
    ],
    [
      "publishForm",
      {
        operationId: "publishForm",
        async run() {
          const formId = requireFormId();
          const form = requireFormResult(
            await methods.publish(formId),
            "Form publish scenario response",
            { id: formId },
          );
          if (form.publish !== null && form.publish.status !== "publishing") {
            throw new TypeError(
              `Form publish scenario must go online or start its check; it is ${form.publish.status}.`,
            );
          }
          return Object.freeze({
            evidence: Object.freeze({ checking: form.publish !== null }),
          });
        },
      },
    ],
    [
      "getForm",
      {
        operationId: "getForm",
        async run() {
          const formId = requireFormId();
          for (let reads = 1; ; reads += 1) {
            const form = requireFormResult(await methods.get(formId), `Form read ${reads}`, {
              id: formId,
              name: updatedName,
            });
            if (form.publish === null) {
              if (form.state !== "live" || form.unpublished_changes !== false) {
                throw new TypeError(
                  "Form get scenario must find the published form live, without unpublished changes.",
                );
              }
              return Object.freeze({ evidence: Object.freeze({ live: true, reads }) });
            }
            if (form.publish.status !== "publishing") {
              throw new TypeError(
                `Form publish ended with status ${form.publish.status}, so the form is not online.`,
              );
            }
            if (reads >= formPublishReads) {
              throw new TypeError(`Form publish did not end after ${formPublishReads} reads.`);
            }
            await sleep(formPublishReadDelayMs);
          }
        },
      },
    ],
    [
      "turnOffForm",
      {
        operationId: "turnOffForm",
        async run() {
          const formId = requireFormId();
          requireFormResult(await methods.turnOff(formId), "Form turn off scenario response", {
            id: formId,
            state: "off",
          });
          return Object.freeze({ evidence: Object.freeze({ state: "off" }) });
        },
      },
    ],
    [
      "turnOnForm",
      {
        operationId: "turnOnForm",
        async run() {
          const formId = requireFormId();
          requireFormResult(await methods.turnOn(formId), "Form turn on scenario response", {
            id: formId,
            state: "live",
          });
          return Object.freeze({ evidence: Object.freeze({ state: "live" }) });
        },
      },
    ],
    [
      "getForms",
      {
        operationId: "getForms",
        async run() {
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Form",
            requireOwnForm,
          );
          const page = requireObject(
            await methods.list({ limit: formPageLimit }),
            "Form lookup response",
          );
          if (!Array.isArray(page.data)) {
            throw new TypeError("Form lookup response data must be an array.");
          }
          page.data.forEach((entry, index) => requireOwnForm(entry, `Form lookup item ${index}`));
          if (!page.data.some((entry) => entry.id === requireFormId())) {
            throw new TypeError("Form list scenario must list the disposable form.");
          }
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, listed: true }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getFormSignups",
      {
        operationId: "getFormSignups",
        async run() {
          const formId = requireFormId();
          return await runListIteratorScenario(
            (params) => methods.listSignups(formId, params),
            (params) => methods.iterateSignups(formId, params),
            pageParams,
            "Form sign-up",
            (_entry, label) => {
              throw new TypeError(`${label} must not exist: nobody signs up with the form.`);
            },
          );
        },
      },
    ],
    [
      "getConsentRecords",
      {
        operationId: "getConsentRecords",
        async run({ cleanup }) {
          const listId = requireListId();
          cleanup.register("delete and verify consent contact fixture", async () => {
            try {
              await methods.deleteContact(email);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.getContact,
              email,
              "Consent contact fixture cleanup verification",
              "contact",
            );
          });
          const contact = requireObject(
            await methods.createContact({ email }),
            "Consent contact fixture response",
          );
          state.contactEmail = requireString(contact.email, "Consent contact fixture email");
          // A confirmed add to a single opt-in list sends no confirmation email.
          const added = requireObject(
            await methods.upsertMember(listId, state.contactEmail, {
              subscription_status: "confirmed",
              consent: { given_at: new Date().toISOString(), text: consent },
            }),
            "Consent add response",
          );
          if (added.subscription_status !== "confirmed" || added.confirmation_email !== false) {
            throw new TypeError(
              "Consent add must confirm the contact without a confirmation email.",
            );
          }
          state.recordId = requireString(added.consent_record_id, "Consent add consent_record_id");
          const filter = { email: state.contactEmail };
          const expected = { email: state.contactEmail, source: "api", listId };
          const validate = (entry, label) => requireConsentRecord(entry, label, expected);
          const result = await runListIteratorScenario(
            (params) => methods.listRecords({ ...params, ...filter }),
            (params) => methods.iterateRecords({ ...params, ...filter }),
            pageParams,
            "Consent record",
            validate,
          );
          const page = requireObject(
            await methods.listRecords({ ...filter, limit: 100 }),
            "Consent record lookup response",
          );
          if (!Array.isArray(page.data)) {
            throw new TypeError("Consent record lookup response data must be an array.");
          }
          page.data.forEach((entry, index) =>
            validate(entry, `Consent record lookup item ${index}`),
          );
          if (!page.data.some((entry) => entry.id === state.recordId)) {
            throw new TypeError("Consent record list scenario must list the new record.");
          }
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, confirmationEmail: false, listed: true }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getConsentRecord",
      {
        operationId: "getConsentRecord",
        async run() {
          const recordId = requireState("recordId", "the consent record");
          const record = requireConsentRecord(
            await methods.getRecord(recordId),
            "Consent record get scenario response",
            { id: recordId, email: state.contactEmail, source: "api", listId: requireListId() },
          );
          if (record.consent_text !== consent) {
            throw new TypeError("Consent record get scenario must keep the consent text.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "deleteForm",
      {
        operationId: "deleteForm",
        async run() {
          const formId = requireFormId();
          requireSuccessMessage(await methods.delete(formId), "Form delete scenario response");
          await requireResourceAbsent(
            methods.get,
            formId,
            "Form delete scenario verification",
            "form",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);
  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute form and consent record scenarios in lifecycle order and always drain cleanup. */
export function runFormLiveScenarios(registry) {
  return runLiveScenarios(registry, formOperationIds, formIteratorOperationIds, "Form");
}

function requireSegmentDefinition(value, label) {
  const definition = requireObject(value, label);
  if (definition.schema_version !== 1 || !["all", "any"].includes(definition.match)) {
    throw new TypeError(`${label} must have schema_version 1 and match all or any.`);
  }
  if (!Array.isArray(definition.conditions) || definition.conditions.length === 0) {
    throw new TypeError(`${label} conditions must be a non-empty array.`);
  }
  return definition;
}

function requireSegmentResult(value, label, expected = {}) {
  const segment = requireObject(value, label);
  if (segment.object !== "segment") throw new TypeError(`${label} object must be segment.`);
  const id = requireString(segment.id, `${label} id`);
  if (expected.id !== undefined && id !== expected.id) {
    throw new TypeError(`${label} returned the wrong segment.`);
  }
  for (const field of ["created_at", "updated_at", "name", "timezone"]) {
    requireString(segment[field], `${label} ${field}`);
  }
  if (typeof segment.description !== "string") {
    throw new TypeError(`${label} description must be a string.`);
  }
  if (expected.name !== undefined && segment.name !== expected.name) {
    throw new TypeError(`${label} name must be ${JSON.stringify(expected.name)}.`);
  }
  requireSegmentDefinition(segment.definition, `${label} definition`);
  if (!segmentStates.includes(segment.state)) {
    throw new TypeError(`${label} state must be one of ${segmentStates.join(", ")}.`);
  }
  for (const field of ["failure_reason", "last_evaluated_at"]) {
    if (!Object.hasOwn(segment, field)) throw new TypeError(`${label} must carry ${field}.`);
    requireNullableString(segment[field], `${label} ${field}`);
  }
  if (!Number.isSafeInteger(segment.member_count) || segment.member_count < 0) {
    throw new TypeError(`${label} member_count must be a non-negative integer.`);
  }
  return segment;
}

function requireNullableCount(value, label) {
  if (value !== null && (!Number.isSafeInteger(value) || value < 0)) {
    throw new TypeError(`${label} must be null or a non-negative integer.`);
  }
  return value;
}

function requireSegmentContact(value, label, expected = {}) {
  const member = requireObject(value, label);
  if (member.object !== "segment_contact") {
    throw new TypeError(`${label} object must be segment_contact.`);
  }
  for (const field of ["segment_id", "contact_id", "email", "entered_at"]) {
    requireString(member[field], `${label} ${field}`);
  }
  if (expected.segmentId !== undefined && member.segment_id !== expected.segmentId) {
    throw new TypeError(`${label} must belong to the disposable segment.`);
  }
  return member;
}

function requireSegmentPage(value, label, validateEntry) {
  const page = requireObject(value, label);
  if (page.object !== "list" || !Array.isArray(page.data)) {
    throw new TypeError(`${label} must be a list with a data array.`);
  }
  const pagination = requireObject(page.pagination, `${label} pagination`);
  if (typeof pagination.has_more !== "boolean") {
    throw new TypeError(`${label} pagination has_more must be a boolean.`);
  }
  page.data.forEach((entry, index) => validateEntry(entry, `${label} item ${index}`));
  return page;
}

function defaultSleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Build the segment lifecycle over one disposable contact and one disposable
 * segment whose rule is the contact's address. A segment builds its members
 * after each write and answers update and delete with 409 while it is busy, so
 * those two scenarios try again after `sleep(ms)`; the check is on the status,
 * since the message is not stable. No campaign uses the segment, so a 409 can
 * only mean busy. Nothing waits for the segment to be ready: the member pages
 * are checked for their shape, not for the contact. Nothing sends mail.
 */
export function createSegmentScenarioRegistry({
  profile,
  client,
  contactEmail,
  segmentName,
  updatedSegmentName,
  timezone = "UTC",
  pagination = { limit: 1 },
  sleep = defaultSleep,
}) {
  const segments = requireLifecycleMappings(
    profile,
    [
      "getSegments",
      "createSegment",
      "previewSegment",
      "getSegment",
      "updateSegment",
      "deleteSegment",
    ],
    "segments",
    "getSegments",
    "segment",
  );
  const members = requireLifecycleMappings(
    profile,
    ["getSegmentContacts"],
    "segments.contacts",
    "getSegmentContacts",
    "segment member",
  );
  const contactSegments = requireLifecycleMappings(
    profile,
    ["getContactSegments"],
    "contacts.segments",
    "getContactSegments",
    "contact segment",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Segment ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mapped(segments, "getSegments"),
    iterate: requireMappedClientMethod(client, segments.iterator, "Segment iterator scenario"),
    create: mapped(segments, "createSegment"),
    preview: mapped(segments, "previewSegment"),
    get: mapped(segments, "getSegment"),
    update: mapped(segments, "updateSegment"),
    delete: mapped(segments, "deleteSegment"),
    listMembers: mapped(members, "getSegmentContacts"),
    iterateMembers: requireMappedClientMethod(
      client,
      members.iterator,
      "Segment member iterator scenario",
    ),
    listForContact: mapped(contactSegments, "getContactSegments"),
    iterateForContact: requireMappedClientMethod(
      client,
      contactSegments.iterator,
      "Contact segment iterator scenario",
    ),
    createContact: requireMappedOperation(
      profile,
      client,
      "createContact",
      "Segment contact fixture",
    ),
    getContact: requireMappedOperation(profile, client, "getContact", "Segment contact fixture"),
    deleteContact: requireMappedOperation(
      profile,
      client,
      "deleteContact",
      "Segment contact fixture",
    ),
  });
  const email = requireString(contactEmail, "Segment live contact email");
  const name = requireString(segmentName, "Segment live name");
  const updatedName = requireString(updatedSegmentName, "Segment live updated name");
  if (name === updatedName) {
    throw new TypeError("Segment live updated name must differ from the created name.");
  }
  const zone = requireString(timezone, "Segment live time zone");
  const pageParams = requireLivePagination(pagination, "Segment");
  if (typeof sleep !== "function") throw new TypeError("Segment live sleep must be a function.");
  const state = { contactEmail: null, segmentId: null, definition: null };
  const requireSegmentId = () => {
    if (state.segmentId === null) {
      throw new TypeError("Segment scenarios require the created segment.");
    }
    return state.segmentId;
  };
  const requireDefinition = () => {
    if (state.definition === null) {
      throw new TypeError("Segment scenarios require the disposable contact fixture.");
    }
    return state.definition;
  };
  // Try a write again while the segment is busy, and count the tries.
  const whileBusy = async (action) => {
    for (let retries = 0; ; retries += 1) {
      try {
        return { result: await action(), retries };
      } catch (error) {
        if (!isConflictError(error) || retries >= segmentBusyRetries) throw error;
      }
      await sleep(segmentBusyRetryDelayMs);
    }
  };
  const deleteSegmentById = async (segmentId) => {
    try {
      await whileBusy(() => methods.delete(segmentId));
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(methods.get, segmentId, "Segment cleanup verification", "segment");
  };
  const deleteContactByEmail = async (address) => {
    try {
      await methods.deleteContact(address);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(
      methods.getContact,
      address,
      "Segment contact fixture cleanup verification",
      "contact",
    );
  };
  const requireOwnSegment = (entry, label) => requireSegmentResult(entry, label);

  const scenarios = new Map([
    [
      "createSegment",
      {
        operationId: "createSegment",
        async run({ cleanup }) {
          cleanup.register("delete and verify segment contact fixture", () =>
            deleteContactByEmail(email),
          );
          const contact = requireObject(
            await methods.createContact({ email }),
            "Segment contact fixture response",
          );
          state.contactEmail = requireString(contact.email, "Segment contact fixture email");
          state.definition = Object.freeze({
            schema_version: 1,
            match: "all",
            conditions: Object.freeze([
              Object.freeze({ field: "email", op: "equal", value: state.contactEmail }),
            ]),
          });
          // Registered before the write: a create whose response is lost is
          // still found by its unique name and removed.
          cleanup.register("delete and verify disposable segment", async () => {
            const segmentIds = new Set(state.segmentId === null ? [] : [state.segmentId]);
            if (state.segmentId === null) {
              const page = requireObject(
                await methods.list({ limit: segmentPageLimit }),
                "Segment cleanup lookup",
              );
              for (const entry of Array.isArray(page.data) ? page.data : []) {
                if (entry?.name === name || entry?.name === updatedName) segmentIds.add(entry.id);
              }
            }
            for (const segmentId of segmentIds) await deleteSegmentById(segmentId);
          });
          const segment = requireSegmentResult(
            await methods.create({ name, definition: state.definition, timezone: zone }),
            "Segment create scenario response",
            { name },
          );
          state.segmentId = segment.id;
          const [condition] = segment.definition.conditions;
          if (condition?.field !== "email" || condition.value !== state.contactEmail) {
            throw new TypeError("Segment create scenario must return the definition it was given.");
          }
          if (segment.timezone !== zone) {
            throw new TypeError(`Segment create scenario timezone must be ${zone}.`);
          }
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, state: segment.state }),
          });
        },
      },
    ],
    [
      "previewSegment",
      {
        operationId: "previewSegment",
        async run() {
          const preview = requireObject(
            await methods.preview({ definition: requireDefinition(), timezone: zone }),
            "Segment preview scenario response",
          );
          if (preview.object !== "segment_preview") {
            throw new TypeError("Segment preview scenario object must be segment_preview.");
          }
          const count = requireNullableCount(preview.count, "Segment preview scenario count");
          if (!Array.isArray(preview.contacts) || preview.contacts.length > 10) {
            throw new TypeError("Segment preview scenario contacts must hold at most 10 contacts.");
          }
          preview.contacts.forEach((entry, index) => {
            const contact = requireObject(entry, `Segment preview scenario contact ${index}`);
            requireString(contact.contact_id, `Segment preview scenario contact ${index} id`);
            requireString(contact.email, `Segment preview scenario contact ${index} email`);
          });
          return Object.freeze({
            evidence: Object.freeze({ counted: count !== null, contacts: preview.contacts.length }),
          });
        },
      },
    ],
    [
      "getSegment",
      {
        operationId: "getSegment",
        async run() {
          const segment = requireSegmentResult(
            await methods.get(requireSegmentId()),
            "Segment get scenario response",
            { id: requireSegmentId(), name },
          );
          if (!Object.hasOwn(segment, "marketable_count")) {
            throw new TypeError("Segment get scenario must carry marketable_count.");
          }
          const marketable = requireNullableCount(
            segment.marketable_count,
            "Segment get scenario marketable_count",
          );
          if (segment.state !== "ready" && marketable !== null) {
            throw new TypeError(
              "Segment get scenario marketable_count must be null while the segment is not ready.",
            );
          }
          return Object.freeze({
            evidence: Object.freeze({ matched: true, state: segment.state }),
          });
        },
      },
    ],
    [
      "getSegments",
      {
        operationId: "getSegments",
        async run() {
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Segment",
            requireOwnSegment,
          );
          const page = requireSegmentPage(
            await methods.list({ limit: segmentPageLimit }),
            "Segment lookup response",
            requireOwnSegment,
          );
          if (!page.data.some((entry) => entry.id === requireSegmentId())) {
            throw new TypeError("Segment list scenario must list the disposable segment.");
          }
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, listed: true }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getSegmentContacts",
      {
        operationId: "getSegmentContacts",
        async run() {
          const segmentId = requireSegmentId();
          const validate = (entry, label) => requireSegmentContact(entry, label, { segmentId });
          const result = await runListIteratorScenario(
            (params) => methods.listMembers(segmentId, params),
            (params) => methods.iterateMembers(segmentId, params),
            pageParams,
            "Segment member",
            validate,
          );
          requireSegmentPage(
            await methods.listMembers(segmentId, pageParams),
            "Segment member page",
            validate,
          );
          return Object.freeze({
            evidence: result.evidence,
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getContactSegments",
      {
        operationId: "getContactSegments",
        async run() {
          const address = requireString(state.contactEmail, "Segment contact fixture email");
          const result = await runListIteratorScenario(
            (params) => methods.listForContact(address, params),
            (params) => methods.iterateForContact(address, params),
            pageParams,
            "Contact segment",
            requireOwnSegment,
          );
          requireSegmentPage(
            await methods.listForContact(address, pageParams),
            "Contact segment page",
            requireOwnSegment,
          );
          return Object.freeze({
            evidence: result.evidence,
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "updateSegment",
      {
        operationId: "updateSegment",
        async run() {
          const segmentId = requireSegmentId();
          const { result, retries } = await whileBusy(() =>
            methods.update(segmentId, { name: updatedName }),
          );
          requireSegmentResult(result, "Segment update scenario response", {
            id: segmentId,
            name: updatedName,
          });
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, renamed: true }),
          });
        },
      },
    ],
    [
      "deleteSegment",
      {
        operationId: "deleteSegment",
        async run() {
          const segmentId = requireSegmentId();
          const { result, retries } = await whileBusy(() => methods.delete(segmentId));
          requireString(
            requireObject(result, "Segment delete scenario response").message,
            "Segment delete scenario message",
          );
          await requireResourceAbsent(
            methods.get,
            segmentId,
            "Segment delete scenario verification",
            "segment",
          );
          await deleteContactByEmail(email);
          return Object.freeze({
            evidence: Object.freeze({
              busyRetries: retries,
              cleanupVerified: true,
              contactDeleted: true,
              deleted: true,
            }),
          });
        },
      },
    ],
  ]);
  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute segment scenarios in lifecycle order and always drain cleanup. */
export function runSegmentLiveScenarios(registry) {
  return runLiveScenarios(registry, segmentOperationIds, segmentIteratorOperationIds, "Segment");
}

/**
 * Check the packaged mappings of a facade without an iterator. `methods` maps
 * each operationId of the facade to its method name; a missing or orphaned
 * operation, another method name, or an iterator on the facade throws.
 */
function requireIteratorFreeMappings(profile, methods, facade, resourceLabel) {
  const operationIds = Object.keys(methods);
  const actual = profile.operations.filter((mapping) => mapping.facade === facade);
  const actualIds = new Set(actual.map(({ operationId }) => operationId));
  const missing = operationIds.filter((operationId) => !actualIds.has(operationId));
  const orphaned = actual
    .map(({ operationId }) => operationId)
    .filter((operationId) => !Object.hasOwn(methods, operationId));
  const renamed = actual
    .filter(
      ({ operationId, method }) =>
        Object.hasOwn(methods, operationId) && methods[operationId] !== method,
    )
    .map(({ operationId }) => operationId);
  const iterators = profile.iterators.filter((mapping) => mapping.facade === facade);
  if (
    actual.length !== operationIds.length ||
    missing.length > 0 ||
    orphaned.length > 0 ||
    renamed.length > 0 ||
    iterators.length > 0
  ) {
    throw new TypeError(
      `Packaged ${resourceLabel} operation mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}, renamed ${JSON.stringify(renamed)}, iterators ${iterators.length}.`,
    );
  }
  return Object.freeze({
    operations: new Map(actual.map((mapping) => [mapping.operationId, mapping])),
  });
}

function requireUnpagedList(value, label, validateEntry) {
  const page = requireObject(value, label);
  if (page.object !== "list" || !Array.isArray(page.data)) {
    throw new TypeError(`${label} must be a list with a data array.`);
  }
  page.data.forEach((entry, index) => validateEntry(entry, `${label} item ${index}`));
  return page;
}

function requireExpectedFields(value, expected, label) {
  for (const [field, expectedValue] of Object.entries(expected)) {
    if (expectedValue !== undefined && value[field] !== expectedValue) {
      throw new TypeError(`${label} ${field} must be ${JSON.stringify(expectedValue)}.`);
    }
  }
}

function requireSuccessMessage(value, label) {
  return requireString(requireObject(value, label).message, `${label} message`);
}

function requireContactFieldResult(value, label, expected = {}) {
  const field = requireObject(value, label);
  if (field.object !== "contact_field") {
    throw new TypeError(`${label} object must be contact_field.`);
  }
  requireString(field.key, `${label} key`);
  requireString(field.label, `${label} label`);
  if (!contactFieldTypes.includes(field.type)) {
    throw new TypeError(`${label} type must be one of ${contactFieldTypes.join(", ")}.`);
  }
  requireExpectedFields(field, expected, label);
  return field;
}

/**
 * Build the contact field lifecycle over one disposable field: create, read,
 * list, relabel and delete. The key is known before the create, so the
 * cleanup deletes the field by its key even when the create answer is lost.
 */
export function createContactFieldScenarioRegistry({ profile, client, key, label, updatedLabel }) {
  const mappings = requireIteratorFreeMappings(
    profile,
    contactFieldMethods,
    "contactFields",
    "contact field",
  );
  const mapped = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Contact field ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mapped("getContactFields"),
    create: mapped("createContactField"),
    get: mapped("getContactField"),
    update: mapped("updateContactField"),
    delete: mapped("deleteContactField"),
  });
  const fieldKey = requireString(key, "Contact field live key");
  const fieldLabel = requireString(label, "Contact field live label");
  const renamedLabel = requireString(updatedLabel, "Contact field live updated label");
  if (fieldLabel === renamedLabel) {
    throw new TypeError("Contact field live updated label must differ from the created label.");
  }
  const type = "string";
  const deleteFieldByKey = async () => {
    try {
      await methods.delete(fieldKey);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(
      methods.get,
      fieldKey,
      "Contact field cleanup verification",
      "contact field",
    );
  };

  const scenarios = new Map([
    [
      "createContactField",
      {
        operationId: "createContactField",
        async run({ cleanup }) {
          cleanup.register("delete and verify disposable contact field", deleteFieldByKey);
          requireContactFieldResult(
            await methods.create({ key: fieldKey, label: fieldLabel, type }),
            "Contact field create scenario response",
            { key: fieldKey, label: fieldLabel, type },
          );
          return Object.freeze({ evidence: Object.freeze({ cleanupRegistered: true, type }) });
        },
      },
    ],
    [
      "getContactField",
      {
        operationId: "getContactField",
        async run() {
          requireContactFieldResult(
            await methods.get(fieldKey),
            "Contact field get scenario response",
            { key: fieldKey, label: fieldLabel, type },
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "getContactFields",
      {
        operationId: "getContactFields",
        async run() {
          const page = requireUnpagedList(
            await methods.list(),
            "Contact field list scenario response",
            (entry, entryLabel) => requireContactFieldResult(entry, entryLabel),
          );
          if (!page.data.some((entry) => entry.key === fieldKey)) {
            throw new TypeError("Contact field list scenario must list the disposable field.");
          }
          return Object.freeze({ evidence: Object.freeze({ listed: true }) });
        },
      },
    ],
    [
      "updateContactField",
      {
        operationId: "updateContactField",
        async run() {
          requireContactFieldResult(
            await methods.update(fieldKey, { label: renamedLabel }),
            "Contact field update scenario response",
            { key: fieldKey, label: renamedLabel, type },
          );
          return Object.freeze({ evidence: Object.freeze({ relabelled: true }) });
        },
      },
    ],
    [
      "deleteContactField",
      {
        operationId: "deleteContactField",
        async run() {
          requireSuccessMessage(
            await methods.delete(fieldKey),
            "Contact field delete scenario response",
          );
          await requireResourceAbsent(
            methods.get,
            fieldKey,
            "Contact field delete scenario verification",
            "contact field",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);
  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute contact field scenarios in lifecycle order and always drain cleanup. */
export function runContactFieldLiveScenarios(registry) {
  return runLiveScenarios(registry, contactFieldOperationIds, null, "Contact field");
}

function requireEventReceipt(value, label) {
  const receipt = requireObject(value, label);
  if (receipt.object !== "event_receipt") {
    throw new TypeError(`${label} object must be event_receipt.`);
  }
  requireString(receipt.id, `${label} id`);
  requireString(receipt.contact_id, `${label} contact_id`);
  if (receipt.dispatched !== true) {
    throw new TypeError(`${label} must report the event as dispatched.`);
  }
  return receipt;
}

function requireStoredEvent(value, label, expected) {
  const event = requireObject(value, label);
  if (event.object !== "event") throw new TypeError(`${label} object must be event.`);
  requireString(event.id, `${label} id`);
  for (const field of ["occurred_at", "received_at"]) {
    requireString(event[field], `${label} ${field}`);
  }
  if (event.source !== "api") throw new TypeError(`${label} source must be api.`);
  requireExpectedFields(event, expected, label);
  return event;
}

function requireEventNameResult(value, label, expected = {}) {
  const eventName = requireObject(value, label);
  if (eventName.object !== "event_name") {
    throw new TypeError(`${label} object must be event_name.`);
  }
  requireString(eventName.name, `${label} name`);
  requireObject(eventName.fields, `${label} fields`);
  if (!Object.hasOwn(eventName, "last_event_on")) {
    throw new TypeError(`${label} must carry last_event_on.`);
  }
  requireNullableString(eventName.last_event_on, `${label} last_event_on`);
  requireExpectedFields(eventName, expected, label);
  return eventName;
}

/**
 * Build the event lifecycle over one disposable contact. The sends use one
 * fixed event name, because a name with events cannot be deleted until 180
 * days after its last event; the save, read and delete use a run-unique name
 * that never gets an event. So a run leaves the fixed name on the account, and
 * every run reuses it. A new event can take a few seconds to show in the event
 * list, so the list is read again after `sleep(ms)` until it holds all the
 * sent events. Nothing sends mail.
 */
export function createEventScenarioRegistry({
  profile,
  client,
  contactEmail,
  eventName,
  savedEventName,
  pagination = { limit: 1 },
  sleep = defaultSleep,
}) {
  const events = requireLifecycleMappings(
    profile,
    ["getEvents", "sendEvent", "sendEventBatch"],
    "events",
    "getEvents",
    "event",
  );
  const names = requireIteratorFreeMappings(
    profile,
    eventNameMethods,
    "events.names",
    "event name",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Event ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mapped(events, "getEvents"),
    iterate: requireMappedClientMethod(client, events.iterator, "Event iterator scenario"),
    send: mapped(events, "sendEvent"),
    sendBatch: mapped(events, "sendEventBatch"),
    listNames: mapped(names, "getEventNames"),
    getName: mapped(names, "getEventName"),
    saveName: mapped(names, "saveEventName"),
    deleteName: mapped(names, "deleteEventName"),
    getContact: requireMappedOperation(profile, client, "getContact", "Event contact fixture"),
    deleteContact: requireMappedOperation(
      profile,
      client,
      "deleteContact",
      "Event contact fixture",
    ),
  });
  const email = requireString(contactEmail, "Event live contact email");
  const name = requireString(eventName, "Event live name");
  const savedName = requireString(savedEventName, "Event live saved name");
  if (name === savedName) {
    throw new TypeError("Event live saved name must differ from the sent event name.");
  }
  const pageParams = requireLivePagination(pagination, "Event");
  if (typeof sleep !== "function") throw new TypeError("Event live sleep must be a function.");
  const savedFields = Object.freeze({ total: "number" });
  const state = { contactId: null, eventIds: [] };
  const requireContactId = () => {
    if (state.contactId === null) {
      throw new TypeError("Event scenarios require the contact of the first event.");
    }
    return state.contactId;
  };
  const deleteContactByEmail = async () => {
    try {
      await methods.deleteContact(email);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(
      methods.getContact,
      email,
      "Event contact fixture cleanup verification",
      "contact",
    );
  };
  const deleteSavedName = async () => {
    try {
      await methods.deleteName(savedName);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(
      methods.getName,
      savedName,
      "Event name cleanup verification",
      "event name",
    );
  };

  const scenarios = new Map([
    [
      "sendEvent",
      {
        operationId: "sendEvent",
        async run({ cleanup }) {
          // Registered first: the send makes the contact, and the contact's
          // delete removes its events in the background.
          cleanup.register("delete and verify event contact fixture", deleteContactByEmail);
          const receipt = requireEventReceipt(
            await methods.send({ event: name, email }),
            "Event send scenario response",
          );
          state.contactId = receipt.contact_id;
          state.eventIds.push(receipt.id);
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, dispatched: true }),
          });
        },
      },
    ],
    [
      "sendEventBatch",
      {
        operationId: "sendEventBatch",
        async run() {
          const result = requireObject(
            await methods.sendBatch({
              data: [
                { event: name, contact_id: requireContactId() },
                { event: name, email },
              ],
            }),
            "Event batch scenario response",
          );
          if (
            result.object !== "list" ||
            result.stored !== 2 ||
            result.failed !== 0 ||
            !Array.isArray(result.data) ||
            result.data.length !== 2
          ) {
            throw new TypeError("Event batch scenario must store both events and fail none.");
          }
          result.data.forEach((entry, position) => {
            const outcome = requireObject(entry, `Event batch scenario result ${position}`);
            if (outcome.position !== position || outcome.outcome !== "stored") {
              throw new TypeError(
                `Event batch scenario result ${position} must be stored at position ${position}.`,
              );
            }
            state.eventIds.push(
              requireString(outcome.id, `Event batch scenario result ${position} id`),
            );
          });
          return Object.freeze({ evidence: Object.freeze({ failed: 0, stored: 2 }) });
        },
      },
    ],
    [
      "getEvents",
      {
        operationId: "getEvents",
        async run() {
          const contactId = requireContactId();
          const filter = Object.freeze({ email, event: name });
          const validate = (entry, entryLabel) =>
            requireStoredEvent(entry, entryLabel, { event: name, contact_id: contactId });
          let reads = 0;
          for (;;) {
            reads += 1;
            const page = requireSegmentPage(
              await methods.list(filter),
              `Event list read ${reads}`,
              validate,
            );
            const listed = new Set(page.data.map((entry) => entry.id));
            if (state.eventIds.every((id) => listed.has(id))) break;
            if (reads >= eventReads) {
              throw new TypeError(
                `Event list scenario did not list the ${state.eventIds.length} sent events after ${eventReads} reads.`,
              );
            }
            await sleep(eventReadDelayMs);
          }
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            Object.freeze({ ...filter, ...pageParams }),
            "Event",
            validate,
          );
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, listed: true, reads }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "getEventNames",
      {
        operationId: "getEventNames",
        async run() {
          const page = requireUnpagedList(
            await methods.listNames(),
            "Event name list scenario response",
            (entry, entryLabel) => requireEventNameResult(entry, entryLabel),
          );
          if (!page.data.some((entry) => entry.name === name)) {
            throw new TypeError("Event name list scenario must list the sent event name.");
          }
          return Object.freeze({ evidence: Object.freeze({ listed: true }) });
        },
      },
    ],
    [
      "saveEventName",
      {
        operationId: "saveEventName",
        async run({ cleanup }) {
          cleanup.register("delete and verify disposable event name", deleteSavedName);
          const saved = requireEventNameResult(
            await methods.saveName(savedName, { fields: savedFields }),
            "Event name save scenario response",
            { name: savedName, last_event_on: null },
          );
          if (saved.fields.total !== "number") {
            throw new TypeError("Event name save scenario must return the saved field types.");
          }
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, saved: true }),
          });
        },
      },
    ],
    [
      "getEventName",
      {
        operationId: "getEventName",
        async run() {
          const read = requireEventNameResult(
            await methods.getName(savedName),
            "Event name get scenario response",
            { name: savedName, last_event_on: null },
          );
          if (read.fields.total !== "number") {
            throw new TypeError("Event name get scenario must return the saved field types.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "deleteEventName",
      {
        operationId: "deleteEventName",
        async run() {
          requireSuccessMessage(
            await methods.deleteName(savedName),
            "Event name delete scenario response",
          );
          await requireResourceAbsent(
            methods.getName,
            savedName,
            "Event name delete scenario verification",
            "event name",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);
  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute event scenarios in lifecycle order and always drain cleanup. */
export function runEventLiveScenarios(registry) {
  return runLiveScenarios(registry, eventOperationIds, eventIteratorOperationIds, "Event");
}

/**
 * The definition of the disposable automation: a delay, a wait for an event,
 * a second delay and an exit. It has no email step, so a publish answers at
 * once and nothing is delivered.
 */
function automationLiveDefinition(triggerEvent, waitEvent, holdDuration) {
  return {
    schema_version: 1,
    triggers: [{ type: "event", event: triggerEvent }],
    entry: { mode: "every_time" },
    start: "wait",
    steps: [
      { id: "wait", type: "delay", config: { duration: "1d" }, next: { default: "await" } },
      {
        id: "await",
        type: "wait_for_event",
        config: { event: waitEvent, timeout: "1d" },
        next: { received: "hold", timeout: "done" },
      },
      { id: "hold", type: "delay", config: { duration: holdDuration }, next: { default: "done" } },
      { id: "done", type: "exit", config: { reason: "SDK live acceptance" } },
    ],
  };
}

function requireAutomationVersion(value, label, expectedStatus) {
  const version = requireObject(value, label);
  if (version.object !== "automation_version") {
    throw new TypeError(`${label} object must be automation_version.`);
  }
  requireString(version.id, `${label} id`);
  if (!Number.isSafeInteger(version.number) || version.number < 1) {
    throw new TypeError(`${label} number must be a positive integer.`);
  }
  if (!automationVersionStatuses.includes(version.status)) {
    throw new TypeError(`${label} status must be one of ${automationVersionStatuses.join(", ")}.`);
  }
  if (expectedStatus !== undefined && version.status !== expectedStatus) {
    throw new TypeError(`${label} status must be ${expectedStatus}.`);
  }
  return version;
}

function requireAutomationResult(value, label, expected = {}) {
  const automation = requireObject(value, label);
  if (automation.object !== "automation") {
    throw new TypeError(`${label} object must be automation.`);
  }
  for (const field of ["id", "created_at", "updated_at", "name", "timezone"]) {
    requireString(automation[field], `${label} ${field}`);
  }
  if (!automationTypes.includes(automation.type)) {
    throw new TypeError(`${label} type must be one of ${automationTypes.join(", ")}.`);
  }
  if (!automationStates.includes(automation.state)) {
    throw new TypeError(`${label} state must be one of ${automationStates.join(", ")}.`);
  }
  if (!Number.isSafeInteger(automation.revision) || automation.revision < 1) {
    throw new TypeError(`${label} revision must be a positive integer.`);
  }
  for (const field of ["published", "draft"]) {
    if (!Object.hasOwn(automation, field)) throw new TypeError(`${label} must carry ${field}.`);
    if (automation[field] !== null) {
      requireAutomationVersion(automation[field], `${label} ${field}`);
    }
  }
  requireExpectedFields(automation, expected, label);
  return automation;
}

function requireAutomationRun(value, label, expected = {}) {
  const run = requireObject(value, label);
  if (run.object !== "automation_run") {
    throw new TypeError(`${label} object must be automation_run.`);
  }
  for (const field of ["id", "automation_id", "contact_id", "step_id"]) {
    requireString(run[field], `${label} ${field}`);
  }
  if (!automationRunStatuses.includes(run.status)) {
    throw new TypeError(`${label} status must be one of ${automationRunStatuses.join(", ")}.`);
  }
  if (typeof run.test !== "boolean" || typeof run.sandbox !== "boolean") {
    throw new TypeError(`${label} test and sandbox must be booleans.`);
  }
  requireExpectedFields(run, expected, label);
  return run;
}

/**
 * Build the automation lifecycle over one disposable contact and one
 * disposable transactional automation without an email step. No event of the
 * trigger or wait names is ever sent, so no real run starts: one sandbox test
 * run of the published version moves through the steps. The automation
 * runner moves a test run shortly after its wait ends or is skipped, so the
 * scenarios read the run again after `sleep(ms)` until it reaches each step.
 * The writes that a busy automation refuses with 409 (update, publish, pause,
 * resume, stop, cancelRuns and delete) try again after `sleep(ms)`; the check
 * is on the status. The create, the test and the run controls are sent once.
 * Nothing sends mail.
 */
export function createAutomationScenarioRegistry({
  profile,
  client,
  contactEmail,
  automationName,
  updatedAutomationName,
  triggerEvent,
  waitEvent,
  pagination = { limit: 1 },
  sleep = defaultSleep,
}) {
  const automations = requireLifecycleMappings(
    profile,
    [
      "getAutomations",
      "createAutomation",
      "previewAutomation",
      "simulateAutomation",
      "getAutomation",
      "updateAutomation",
      "deleteAutomation",
      "publishAutomation",
      "pauseAutomation",
      "resumeAutomation",
      "stopAutomation",
      "cancelAutomationRuns",
      "getAutomationStatistics",
      "testAutomation",
    ],
    "automations",
    "getAutomations",
    "automation",
  );
  const versions = requireLifecycleMappings(
    profile,
    ["getAutomationVersions"],
    "automations.versions",
    "getAutomationVersions",
    "automation version",
  );
  const runs = requireLifecycleMappings(
    profile,
    [
      "getAutomationRuns",
      "getAutomationRun",
      "cancelAutomationRun",
      "skipAutomationRunWait",
      "sendAutomationRunEvent",
    ],
    "automations.runs",
    "getAutomationRuns",
    "automation run",
  );
  const contactRuns = requireLifecycleMappings(
    profile,
    ["getContactAutomationRuns"],
    "contacts.automationRuns",
    "getContactAutomationRuns",
    "contact automation run",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Automation ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mapped(automations, "getAutomations"),
    iterate: requireMappedClientMethod(
      client,
      automations.iterator,
      "Automation iterator scenario",
    ),
    create: mapped(automations, "createAutomation"),
    preview: mapped(automations, "previewAutomation"),
    simulate: mapped(automations, "simulateAutomation"),
    get: mapped(automations, "getAutomation"),
    update: mapped(automations, "updateAutomation"),
    delete: mapped(automations, "deleteAutomation"),
    publish: mapped(automations, "publishAutomation"),
    pause: mapped(automations, "pauseAutomation"),
    resume: mapped(automations, "resumeAutomation"),
    stop: mapped(automations, "stopAutomation"),
    cancelRuns: mapped(automations, "cancelAutomationRuns"),
    getStats: mapped(automations, "getAutomationStatistics"),
    test: mapped(automations, "testAutomation"),
    listVersions: mapped(versions, "getAutomationVersions"),
    iterateVersions: requireMappedClientMethod(
      client,
      versions.iterator,
      "Automation version iterator scenario",
    ),
    listRuns: mapped(runs, "getAutomationRuns"),
    iterateRuns: requireMappedClientMethod(
      client,
      runs.iterator,
      "Automation run iterator scenario",
    ),
    getRun: mapped(runs, "getAutomationRun"),
    cancelRun: mapped(runs, "cancelAutomationRun"),
    skipWait: mapped(runs, "skipAutomationRunWait"),
    sendRunEvent: mapped(runs, "sendAutomationRunEvent"),
    listForContact: mapped(contactRuns, "getContactAutomationRuns"),
    iterateForContact: requireMappedClientMethod(
      client,
      contactRuns.iterator,
      "Contact automation run iterator scenario",
    ),
    createContact: requireMappedOperation(
      profile,
      client,
      "createContact",
      "Automation contact fixture",
    ),
    getContact: requireMappedOperation(profile, client, "getContact", "Automation contact fixture"),
    deleteContact: requireMappedOperation(
      profile,
      client,
      "deleteContact",
      "Automation contact fixture",
    ),
  });
  const email = requireString(contactEmail, "Automation live contact email");
  const name = requireString(automationName, "Automation live name");
  const updatedName = requireString(updatedAutomationName, "Automation live updated name");
  if (name === updatedName) {
    throw new TypeError("Automation live updated name must differ from the created name.");
  }
  const trigger = requireString(triggerEvent, "Automation live trigger event");
  const awaited = requireString(waitEvent, "Automation live wait event");
  if (trigger === awaited) {
    throw new TypeError("Automation live wait event must differ from the trigger event.");
  }
  const pageParams = requireLivePagination(pagination, "Automation");
  if (typeof sleep !== "function") {
    throw new TypeError("Automation live sleep must be a function.");
  }
  const timezone = "UTC";
  const type = "transactional";
  const createdDefinition = automationLiveDefinition(trigger, awaited, "1d");
  const updatedDefinition = automationLiveDefinition(trigger, awaited, "2d");
  const state = { contactEmail: null, automationId: null, runId: null };
  const requireContactEmail = () => {
    if (state.contactEmail === null) {
      throw new TypeError("Automation scenarios require the disposable contact fixture.");
    }
    return state.contactEmail;
  };
  const requireAutomationId = () => {
    if (state.automationId === null) {
      throw new TypeError("Automation scenarios require the created automation.");
    }
    return state.automationId;
  };
  const requireRunId = () => {
    if (state.runId === null) {
      throw new TypeError("Automation run scenarios require the test run.");
    }
    return state.runId;
  };
  // Try a write again while the automation is being changed, and count the tries.
  const whileBusy = async (action) => {
    for (let retries = 0; ; retries += 1) {
      try {
        return { result: await action(), retries };
      } catch (error) {
        if (!isConflictError(error) || retries >= automationBusyRetries) throw error;
      }
      await sleep(automationBusyRetryDelayMs);
    }
  };
  const ignoreNotFound = async (action) => {
    try {
      await action();
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
  };
  const deleteAutomationById = async (automationId) => {
    await ignoreNotFound(() => whileBusy(() => methods.cancelRuns(automationId)));
    await ignoreNotFound(() => whileBusy(() => methods.delete(automationId)));
    await requireResourceAbsent(
      methods.get,
      automationId,
      "Automation cleanup verification",
      "automation",
    );
  };
  const deleteContactByEmail = async () => {
    await ignoreNotFound(() => methods.deleteContact(email));
    await requireResourceAbsent(
      methods.getContact,
      email,
      "Automation contact fixture cleanup verification",
      "contact",
    );
  };
  const requireOwnAutomation = (entry, label) => requireAutomationResult(entry, label);
  const requireOwnRun = (entry, label) =>
    requireAutomationRun(entry, label, { automation_id: requireAutomationId() });
  // Read the test run until it waits on its clock at `stepId`.
  const readRunUntil = async (stepId) => {
    const automationId = requireAutomationId();
    const runId = requireRunId();
    for (let reads = 1; ; reads += 1) {
      const run = requireAutomationRun(
        await methods.getRun(automationId, runId),
        `Automation run read ${reads}`,
        { id: runId, automation_id: automationId },
      );
      if (!Array.isArray(run.visits)) {
        throw new TypeError(`Automation run read ${reads} visits must be an array.`);
      }
      if (run.status !== "active") {
        throw new TypeError(
          `Automation test run must stay active until step ${stepId}; it is ${run.status}.`,
        );
      }
      if (run.step_id === stepId && typeof run.clock_wake_at === "string") {
        return { run, reads };
      }
      if (reads >= automationRunReads) {
        throw new TypeError(
          `Automation test run did not wait on its clock at step ${stepId} after ${automationRunReads} reads.`,
        );
      }
      await sleep(automationRunReadDelayMs);
    }
  };
  const listIteratorWithItem = async (list, iterate, label, validateEntry, expectedId) => {
    const seen = new Set();
    const result = await runListIteratorScenario(list, iterate, pageParams, label, (entry, l) => {
      const checked = validateEntry(entry, l);
      seen.add(checked.id);
    });
    if (!seen.has(expectedId)) {
      throw new TypeError(`${label} list and iterator must return the disposable item.`);
    }
    return Object.freeze({
      evidence: Object.freeze({ ...result.evidence, listed: true }),
      iteratorEvidence: result.iteratorEvidence,
    });
  };

  const scenarios = new Map([
    [
      "createAutomation",
      {
        operationId: "createAutomation",
        async run({ cleanup }) {
          cleanup.register("delete and verify automation contact fixture", deleteContactByEmail);
          const contact = requireObject(
            await methods.createContact({ email }),
            "Automation contact fixture response",
          );
          state.contactEmail = requireString(contact.email, "Automation contact fixture email");
          // Registered before the write: a create whose answer is lost is
          // still found by its unique name and removed.
          cleanup.register("delete and verify disposable automation", async () => {
            const automationIds = new Set(state.automationId === null ? [] : [state.automationId]);
            if (state.automationId === null) {
              const page = requireObject(
                await methods.list({ limit: automationPageLimit }),
                "Automation cleanup lookup",
              );
              for (const entry of Array.isArray(page.data) ? page.data : []) {
                if (entry?.name === name || entry?.name === updatedName) {
                  automationIds.add(entry.id);
                }
              }
            }
            for (const automationId of automationIds) await deleteAutomationById(automationId);
          });
          const automation = requireAutomationResult(
            await methods.create({ name, type, timezone, definition: createdDefinition }),
            "Automation create scenario response",
            { name, type, state: "draft", revision: 1, timezone },
          );
          state.automationId = automation.id;
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, revision: 1, state: "draft" }),
          });
        },
      },
    ],
    [
      "getAutomation",
      {
        operationId: "getAutomation",
        async run() {
          const automation = requireAutomationResult(
            await methods.get(requireAutomationId()),
            "Automation get scenario response",
            { id: requireAutomationId(), name, state: "draft" },
          );
          requireAutomationVersion(automation.draft, "Automation get scenario draft", "draft");
          if (!Array.isArray(automation.problems) || automation.problems.length !== 0) {
            throw new TypeError("Automation get scenario must report no problems.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true, problems: 0 }) });
        },
      },
    ],
    [
      "getAutomations",
      {
        operationId: "getAutomations",
        async run() {
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Automation",
            requireOwnAutomation,
          );
          const page = requireSegmentPage(
            await methods.list({ limit: automationPageLimit }),
            "Automation lookup response",
            requireOwnAutomation,
          );
          if (!page.data.some((entry) => entry.id === requireAutomationId())) {
            throw new TypeError("Automation list scenario must list the disposable automation.");
          }
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, listed: true }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "updateAutomation",
      {
        operationId: "updateAutomation",
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() =>
            methods.update(
              automationId,
              { name: updatedName, definition: updatedDefinition },
              { ifRevision: 1 },
            ),
          );
          const automation = requireAutomationResult(
            result,
            "Automation update scenario response",
            {
              id: automationId,
              name: updatedName,
              revision: 2,
            },
          );
          requireAutomationVersion(automation.draft, "Automation update scenario draft", "draft");
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, renamed: true, revision: 2 }),
          });
        },
      },
    ],
    [
      "getAutomationVersions",
      {
        operationId: "getAutomationVersions",
        async run() {
          const automationId = requireAutomationId();
          const statuses = new Set();
          const result = await runListIteratorScenario(
            (params) => methods.listVersions(automationId, params),
            (params) => methods.iterateVersions(automationId, params),
            pageParams,
            "Automation version",
            (entry, label) => statuses.add(requireAutomationVersion(entry, label).status),
          );
          if (!statuses.has("draft")) {
            throw new TypeError("Automation version scenario must list the draft.");
          }
          return Object.freeze({
            evidence: Object.freeze({ ...result.evidence, draftListed: true }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "previewAutomation",
      {
        operationId: "previewAutomation",
        async run() {
          const preview = requireObject(
            await methods.preview({ type, timezone, definition: updatedDefinition }),
            "Automation preview scenario response",
          );
          if (preview.object !== "automation_preview") {
            throw new TypeError("Automation preview scenario object must be automation_preview.");
          }
          if (
            !Array.isArray(preview.triggers) ||
            preview.triggers.length !== 1 ||
            requireObject(preview.triggers[0], "Automation preview scenario trigger").position !== 0
          ) {
            throw new TypeError(
              "Automation preview scenario must preview one trigger at position 0.",
            );
          }
          requireNullableCount(preview.triggers[0].events, "Automation preview scenario events");
          requireNullableCount(preview.triggers[0].runs, "Automation preview scenario runs");
          return Object.freeze({ evidence: Object.freeze({ triggers: 1 }) });
        },
      },
    ],
    [
      "simulateAutomation",
      {
        operationId: "simulateAutomation",
        async run() {
          const simulation = requireObject(
            await methods.simulate({
              type,
              timezone,
              definition: updatedDefinition,
              email: requireContactEmail(),
              data: { source: "sdk-live" },
            }),
            "Automation simulate scenario response",
          );
          if (simulation.object !== "automation_simulation") {
            throw new TypeError(
              "Automation simulate scenario object must be automation_simulation.",
            );
          }
          if (!automationSimulationStatuses.includes(simulation.status)) {
            throw new TypeError(
              `Automation simulate scenario status must be one of ${automationSimulationStatuses.join(", ")}.`,
            );
          }
          if (
            !Array.isArray(simulation.steps) ||
            requireObject(simulation.steps[0], "Automation simulate scenario first step")
              .step_id !== "wait"
          ) {
            throw new TypeError("Automation simulate scenario must start at step wait.");
          }
          return Object.freeze({
            evidence: Object.freeze({ status: simulation.status, steps: simulation.steps.length }),
          });
        },
      },
    ],
    [
      "publishAutomation",
      {
        operationId: "publishAutomation",
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() =>
            methods.publish(automationId, { ifRevision: 2 }),
          );
          const automation = requireAutomationResult(
            result,
            "Automation publish scenario response",
            { id: automationId, state: "active", draft: null },
          );
          requireAutomationVersion(
            automation.published,
            "Automation publish scenario published version",
            "published",
          );
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, published: true, state: "active" }),
          });
        },
      },
    ],
    ...[
      ["pauseAutomation", "pause", "paused"],
      ["resumeAutomation", "resume", "active"],
    ].map(([operationId, method, expectedState]) => [
      operationId,
      {
        operationId,
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() => methods[method](automationId));
          requireAutomationResult(result, `Automation ${method} scenario response`, {
            id: automationId,
            state: expectedState,
          });
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, state: expectedState }),
          });
        },
      },
    ]),
    [
      "testAutomation",
      {
        operationId: "testAutomation",
        async run() {
          const automationId = requireAutomationId();
          const run = requireAutomationRun(
            await methods.test(automationId, {
              version: "published",
              email: requireContactEmail(),
              sandbox: true,
            }),
            "Automation test scenario response",
            { automation_id: automationId, test: true, sandbox: true },
          );
          state.runId = run.id;
          return Object.freeze({ evidence: Object.freeze({ sandbox: true, test: true }) });
        },
      },
    ],
    [
      "getAutomationRuns",
      {
        operationId: "getAutomationRuns",
        async run() {
          const automationId = requireAutomationId();
          return listIteratorWithItem(
            (params) => methods.listRuns(automationId, params),
            (params) => methods.iterateRuns(automationId, params),
            "Automation run",
            requireOwnRun,
            requireRunId(),
          );
        },
      },
    ],
    [
      "getContactAutomationRuns",
      {
        operationId: "getContactAutomationRuns",
        async run() {
          const address = requireContactEmail();
          return listIteratorWithItem(
            (params) => methods.listForContact(address, params),
            (params) => methods.iterateForContact(address, params),
            "Contact automation run",
            requireOwnRun,
            requireRunId(),
          );
        },
      },
    ],
    [
      "getAutomationRun",
      {
        operationId: "getAutomationRun",
        async run() {
          const { run, reads } = await readRunUntil("wait");
          return Object.freeze({
            evidence: Object.freeze({ reads, stepId: run.step_id, visits: run.visits.length }),
          });
        },
      },
    ],
    [
      "skipAutomationRunWait",
      {
        operationId: "skipAutomationRunWait",
        async run() {
          requireSuccessMessage(
            await methods.skipWait(requireAutomationId(), requireRunId(), { step_id: "wait" }),
            "Automation run skip-wait scenario response",
          );
          const { run, reads } = await readRunUntil("await");
          return Object.freeze({ evidence: Object.freeze({ reads, stepId: run.step_id }) });
        },
      },
    ],
    [
      "sendAutomationRunEvent",
      {
        operationId: "sendAutomationRunEvent",
        async run() {
          requireSuccessMessage(
            await methods.sendRunEvent(requireAutomationId(), requireRunId(), {
              step_id: "await",
            }),
            "Automation run event scenario response",
          );
          const { run, reads } = await readRunUntil("hold");
          return Object.freeze({ evidence: Object.freeze({ reads, stepId: run.step_id }) });
        },
      },
    ],
    [
      "cancelAutomationRun",
      {
        operationId: "cancelAutomationRun",
        async run() {
          const automationId = requireAutomationId();
          const runId = requireRunId();
          requireSuccessMessage(
            await methods.cancelRun(automationId, runId),
            "Automation run cancel scenario response",
          );
          requireAutomationRun(
            await methods.getRun(automationId, runId),
            "Automation run cancel scenario verification",
            { id: runId, status: "cancelled" },
          );
          return Object.freeze({ evidence: Object.freeze({ cancelled: true }) });
        },
      },
    ],
    [
      "cancelAutomationRuns",
      {
        operationId: "cancelAutomationRuns",
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() => {
            const call = requireObject(
              methods.cancelRuns(automationId),
              "Automation cancel-runs scenario call",
            );
            if (typeof call.withResponse !== "function") {
              throw new TypeError("Automation cancel-runs scenario call must offer withResponse.");
            }
            return call.withResponse();
          });
          const answer = requireObject(result, "Automation cancel-runs scenario answer");
          requireSuccessMessage(answer.data, "Automation cancel-runs scenario response");
          if (
            requireObject(answer.response, "Automation cancel-runs scenario HTTP response")
              .status !== 202
          ) {
            throw new TypeError("Automation cancel-runs scenario must answer 202.");
          }
          return Object.freeze({
            evidence: Object.freeze({ accepted: true, busyRetries: retries, status: 202 }),
          });
        },
      },
    ],
    [
      "getAutomationStatistics",
      {
        operationId: "getAutomationStatistics",
        async run() {
          const automationId = requireAutomationId();
          const statistics = requireObject(
            await methods.getStats(automationId),
            "Automation statistics scenario response",
          );
          if (
            statistics.object !== "automation_statistics" ||
            statistics.automation_id !== automationId ||
            !Array.isArray(statistics.steps)
          ) {
            throw new TypeError(
              "Automation statistics scenario must return the statistics of the automation.",
            );
          }
          const stepIds = new Set(
            statistics.steps.map(
              (entry, index) =>
                requireObject(entry, `Automation statistics scenario step ${index}`).step_id,
            ),
          );
          if (automationStepIds.some((stepId) => !stepIds.has(stepId))) {
            throw new TypeError(
              "Automation statistics scenario must hold every step of the published version.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ steps: statistics.steps.length }) });
        },
      },
    ],
    [
      "stopAutomation",
      {
        operationId: "stopAutomation",
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() => methods.stop(automationId));
          requireAutomationResult(result, "Automation stop scenario response", {
            id: automationId,
            state: "stopped",
          });
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, state: "stopped" }),
          });
        },
      },
    ],
    [
      "deleteAutomation",
      {
        operationId: "deleteAutomation",
        async run() {
          const automationId = requireAutomationId();
          const { result, retries } = await whileBusy(() => methods.delete(automationId));
          requireSuccessMessage(result, "Automation delete scenario response");
          await requireResourceAbsent(
            methods.get,
            automationId,
            "Automation delete scenario verification",
            "automation",
          );
          return Object.freeze({
            evidence: Object.freeze({ busyRetries: retries, cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);
  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute automation scenarios in lifecycle order and always drain cleanup. */
export function runAutomationLiveScenarios(registry) {
  return runLiveScenarios(
    registry,
    automationOperationIds,
    automationIteratorOperationIds,
    "Automation",
  );
}

function requireTemplateResult(value, label, expectedId) {
  const template = requireObject(value, label);
  if (template.object !== "template") {
    throw new TypeError(`${label} object must be template.`);
  }
  const id = requireString(template.id, `${label} id`);
  if (expectedId !== undefined && id !== expectedId) {
    throw new TypeError(`${label} returned the wrong template.`);
  }
  for (const field of ["created_at", "updated_at", "name"]) {
    requireString(template[field], `${label} ${field}`);
  }
  // A template without a subject or preview text carries empty strings.
  for (const field of ["subject", "preheader"]) {
    if (typeof template[field] !== "string") {
      throw new TypeError(`${label} ${field} must be a string.`);
    }
  }
  if (!Array.isArray(template.variables)) {
    throw new TypeError(`${label} variables must be an array.`);
  }
  const variables = template.variables.map((value, index) => {
    const variable = requireObject(value, `${label} variable ${index}`);
    const name = requireString(variable.name, `${label} variable ${index} name`);
    if (typeof variable.required !== "boolean") {
      throw new TypeError(`${label} variable ${index} required must be a boolean.`);
    }
    return Object.freeze({ name, required: variable.required });
  });
  // A template without a default sender carries a null `from` and a null `reply_to`.
  if (!Object.hasOwn(template, "from")) {
    throw new TypeError(`${label} must carry from.`);
  }
  let senderEmail = null;
  if (template.from !== null) {
    const from = requireObject(template.from, `${label} from`);
    senderEmail = requireString(from.email, `${label} from.email`);
    if (Object.hasOwn(from, "name") && typeof from.name !== "string") {
      throw new TypeError(`${label} from.name must be a string.`);
    }
  }
  if (!Object.hasOwn(template, "reply_to")) {
    throw new TypeError(`${label} must carry reply_to.`);
  }
  let replyToEmail = null;
  if (template.reply_to !== null) {
    const replyTo = requireObject(template.reply_to, `${label} reply_to`);
    replyToEmail = requireString(replyTo.email, `${label} reply_to.email`);
  }
  if (!templateEditors.includes(template.editor)) {
    throw new TypeError(`${label} editor must be one of ${templateEditors.join(", ")}.`);
  }
  if (typeof template.has_draft !== "boolean") {
    throw new TypeError(`${label} has_draft must be a boolean.`);
  }
  // List items leave the content out; every other answer carries it.
  const content = Object.hasOwn(template, "content")
    ? requireTemplateContent(template.content, `${label} content`)
    : undefined;
  return Object.freeze({
    id,
    subject: template.subject,
    senderEmail,
    replyToEmail,
    variables: Object.freeze(variables),
    editor: template.editor,
    hasDraft: template.has_draft,
    content,
  });
}

function requireTemplateContent(value, label) {
  if (value === null) return null;
  const content = requireObject(value, label);
  for (const field of ["mjml", "html", "text"]) {
    if (Object.hasOwn(content, field) && typeof content[field] !== "string") {
      throw new TypeError(`${label} ${field} must be a string.`);
    }
  }
  if (typeof content.text_is_custom !== "boolean") {
    throw new TypeError(`${label} text_is_custom must be a boolean.`);
  }
  return Object.freeze({ ...content });
}

function requireTemplateVersionResult(value, label) {
  const version = requireObject(value, label);
  if (version.object !== "template_version") {
    throw new TypeError(`${label} object must be template_version.`);
  }
  const id = requireString(version.id, `${label} id`);
  if (!Number.isInteger(version.version) || version.version < 1) {
    throw new TypeError(`${label} version must be a positive integer.`);
  }
  requireString(version.published_at, `${label} published_at`);
  if (!Object.hasOwn(version, "published_by")) {
    throw new TypeError(`${label} must carry published_by.`);
  }
  let publishedBy = null;
  if (version.published_by !== null) {
    const publisher = requireObject(version.published_by, `${label} published_by`);
    if (publisher.type !== "user" && publisher.type !== "api_key") {
      throw new TypeError(`${label} published_by.type must be user or api_key.`);
    }
    requireString(publisher.id, `${label} published_by.id`);
    publishedBy = publisher.type;
  }
  return Object.freeze({ id, version: version.version, publishedBy, subject: version.subject });
}

function requireTemplateCreateRequest(value, label) {
  const request = requireObject(value, label);
  requireString(request.name, `${label} name`);
  requireString(request.subject, `${label} subject`);
  const content = requireObject(request.content, `${label} content`);
  requireString(content.html, `${label} content.html`);
  if (Object.hasOwn(request, "publish")) {
    throw new TypeError(`${label} must not set publish; the scenario does.`);
  }
  return Object.freeze({ ...request });
}

function requireSendTemplateCreateRequest(value, createBody) {
  const label = "Template live send template request";
  const request = requireTemplateCreateRequest(value, label);
  if (request.name === createBody.name) {
    throw new TypeError(`${label} name must differ from the create request name.`);
  }
  const from = requireObject(request.from, `${label} from`);
  const senderEmail = requireString(from.email, `${label} from.email`);
  const replyTo = requireObject(request.reply_to, `${label} reply_to`);
  const replyToEmail = requireString(replyTo.email, `${label} reply_to.email`);
  return Object.freeze({ request, senderEmail, replyToEmail });
}

function requireTemplateUpdateRequest(value, createBody) {
  const request = requireObject(value, "Template live update request");
  const subject = requireString(request.subject, "Template live update request subject");
  if (subject === createBody.subject) {
    throw new TypeError(
      "Template live update request subject must differ from the create subject.",
    );
  }
  if (Object.hasOwn(request, "publish")) {
    throw new TypeError("Template live update request must not set publish.");
  }
  return Object.freeze({ ...request });
}

function requireTemplateSendRequest(value) {
  const parsed = requireSandboxMessageRequest(value, "Template live send request");
  const { request } = parsed;
  if (Object.hasOwn(request, "template_id")) {
    throw new TypeError(
      "Template live send request must not set template_id; the scenario sends the template it creates.",
    );
  }
  if (!Array.isArray(request.recipients) || request.recipients.length === 0) {
    throw new TypeError("Template live send request recipients must be a non-empty array.");
  }
  for (const field of ["text_content", "html_content", "amp_content", "substitutions"]) {
    if (Object.hasOwn(request, field)) {
      throw new TypeError(`Template live send request must not set ${field}.`);
    }
  }
  return parsed;
}

/**
 * Build the template scenarios. The read and send scenarios create and publish
 * a disposable HTML template with a default sender, a reply-to and a design
 * that uses a variable. The listing must reach it through the iterator, and the
 * read must return it with the fields the spec gives, the sender and reply-to
 * it was created with, and at least one required variable. Two sandboxed
 * template sends must accept it: the request as given, and the same request
 * without `from`, which sends from the template's sender. Each recipient gets a
 * placeholder value for every variable the template requires.
 *
 * The write scenarios create a second disposable HTML template and publish it
 * as version 1, draft a new subject, read the draft, publish it as version 2,
 * list both versions and read version 1, restore version 1 into the draft,
 * discard that draft, and delete the template.
 */
export function createTemplateScenarioRegistry({
  profile,
  client,
  sendTemplateRequest,
  sendRequest,
  createRequest,
  updateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = requireLifecycleMappings(
    profile,
    [...templateReadOperationIds, ...templateWriteOperationIds],
    "templates",
    "listTemplates",
    "template",
  );
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Template ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("listTemplates"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Template iterator scenario"),
    get: mappedOperation("getTemplate"),
    send: requireMappedOperation(profile, client, templateSendOperationId, "Template send"),
    create: mappedOperation("createTemplate"),
    update: mappedOperation("updateTemplate"),
    delete: mappedOperation("deleteTemplate"),
    getPublished: mappedOperation("getPublishedTemplate"),
    discardDraft: mappedOperation("discardTemplateDraft"),
    publish: mappedOperation("publishTemplate"),
    listVersions: mappedOperation("listTemplateVersions"),
    getVersion: mappedOperation("getTemplateVersion"),
    restoreVersion: mappedOperation("restoreTemplateVersion"),
  });
  const send = requireTemplateSendRequest(sendRequest);
  const createBody = requireTemplateCreateRequest(createRequest, "Template live create request");
  const sendTemplate = requireSendTemplateCreateRequest(sendTemplateRequest, createBody);
  const updateBody = requireTemplateUpdateRequest(updateRequest, createBody);
  const pageParams = requireLivePagination(pagination, "Template");
  const validateEntry = (entry, label) => requireTemplateResult(entry, label);
  // The read scenario records the variables the send must fill.
  let requiredVariables = null;
  const state = { sendTemplateId: null, writeTemplateId: null, firstVersionId: null };
  const requireSendTemplateId = () => {
    if (state.sendTemplateId === null) {
      throw new TypeError("Template read and send scenarios require the created send template.");
    }
    return state.sendTemplateId;
  };
  const requireWriteTemplateId = () => {
    if (state.writeTemplateId === null) {
      throw new TypeError("Template write scenarios require the created template.");
    }
    return state.writeTemplateId;
  };
  const requireFirstVersionId = () => {
    if (state.firstVersionId === null) {
      throw new TypeError("Template version scenarios require the listed versions.");
    }
    return state.firstVersionId;
  };
  const deleteTemplateById = async (id) => {
    try {
      await methods.delete(id);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(methods.get, id, "Template cleanup verification", "template");
  };
  // Registered before the create: a create whose response is lost is still
  // found by its unique name, among the newest templates.
  const registerTemplateCleanup = (cleanup, label, name, createdId) => {
    cleanup.register(label, async () => {
      const id = createdId();
      const templateIds = new Set(id === null ? [] : [id]);
      if (id === null) {
        let searched = 0;
        for await (const entry of methods.iterate({ limit: 100 })) {
          if (entry?.name === name) templateIds.add(entry.id);
          searched += 1;
          if (searched >= searchLimit) break;
        }
      }
      for (const templateId of templateIds) await deleteTemplateById(templateId);
    });
  };

  const scenarios = new Map([
    [
      "listTemplates",
      {
        operationId: "listTemplates",
        async run({ cleanup }) {
          registerTemplateCleanup(
            cleanup,
            "delete and verify send template",
            sendTemplate.request.name,
            () => state.sendTemplateId,
          );
          const created = requireTemplateResult(
            await methods.create({ ...sendTemplate.request, publish: true }),
            "Template send template create response",
          );
          state.sendTemplateId = created.id;
          if (created.editor !== "html" || created.hasDraft) {
            throw new TypeError("Template send template must be a published html template.");
          }

          const page = requireObject(await methods.list(pageParams), "Template list response");
          if (!Array.isArray(page.data)) {
            throw new TypeError("Template list response data must be an array.");
          }
          requireObject(page.pagination, "Template list response pagination");
          page.data.forEach((entry, index) =>
            validateEntry(entry, `Template list response item ${index}`),
          );

          let itemCount = 0;
          let found = false;
          for await (const entry of methods.iterate(pageParams)) {
            const template = validateEntry(entry, `Template iterator item ${itemCount}`);
            itemCount += 1;
            if (template.id === state.sendTemplateId) {
              found = true;
              break;
            }
            if (itemCount >= searchLimit) break;
          }
          if (!found) {
            throw new TypeError(
              `Template iterator did not reach the send template within ${searchLimit} templates.`,
            );
          }
          const direction = pageParams.before === undefined ? "forward" : "backward";
          return Object.freeze({
            evidence: Object.freeze({
              direction,
              limit: pageParams.limit,
              pageItems: page.data.length,
              templateFound: true,
            }),
            iteratorEvidence: Object.freeze({
              direction,
              items: itemCount,
              limit: pageParams.limit,
            }),
          });
        },
      },
    ],
    [
      "getTemplate",
      {
        operationId: "getTemplate",
        async run() {
          const id = requireSendTemplateId();
          const template = requireTemplateResult(
            await methods.get(id),
            "Template get scenario response",
            id,
          );
          if (
            template.editor !== "html" ||
            template.hasDraft ||
            template.subject !== sendTemplate.request.subject
          ) {
            throw new TypeError("Template get scenario must return the published send template.");
          }
          if (template.senderEmail !== sendTemplate.senderEmail) {
            throw new TypeError(
              "Template get scenario must return the default sender the template was created with.",
            );
          }
          if (template.replyToEmail !== sendTemplate.replyToEmail) {
            throw new TypeError(
              "Template get scenario must return the reply-to the template was created with.",
            );
          }
          requiredVariables = Object.freeze(
            template.variables.filter((variable) => variable.required).map(({ name }) => name),
          );
          if (requiredVariables.length === 0) {
            throw new TypeError(
              "Template get scenario must mark the variable the send template's design uses as required.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      templateSendOperationId,
      {
        operationId: templateSendOperationId,
        async run() {
          if (requiredVariables === null) {
            throw new TypeError("Template send scenario requires the template read to pass first.");
          }
          const substitutions = Object.fromEntries(
            requiredVariables.map((name) => [name, "AhaSend SDK live acceptance"]),
          );
          const request = {
            ...send.request,
            template_id: requireSendTemplateId(),
            recipients: send.request.recipients.map((recipient) => ({
              ...recipient,
              substitutions: { ...recipient.substitutions, ...substitutions },
            })),
          };
          const result = requireSuccessfulSandboxSend(
            await methods.send(request),
            "Template sandbox send response",
          );
          const { from: _from, ...withoutSender } = request;
          const senderResult = requireSuccessfulSandboxSend(
            await methods.send(withoutSender),
            "Template default-sender sandbox send response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              templateSend: Object.freeze({
                accepted: true,
                requiredVariables: requiredVariables.length,
                results: result.results,
              }),
              templateSenderSend: Object.freeze({
                accepted: true,
                results: senderResult.results,
              }),
            }),
          });
        },
      },
    ],
    [
      "createTemplate",
      {
        operationId: "createTemplate",
        async run({ cleanup }) {
          registerTemplateCleanup(
            cleanup,
            "delete and verify disposable template",
            createBody.name,
            () => state.writeTemplateId,
          );
          const template = requireTemplateResult(
            await methods.create({ ...createBody, publish: true }),
            "Template create scenario response",
          );
          state.writeTemplateId = template.id;
          if (template.editor !== "html") {
            throw new TypeError("Template create scenario must make an html template.");
          }
          if (template.hasDraft || template.subject !== createBody.subject) {
            throw new TypeError("Template create scenario must publish the created template.");
          }
          if (typeof template.content?.html !== "string") {
            throw new TypeError("Template create scenario must answer the published HTML.");
          }
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, editor: "html", hasDraft: false }),
          });
        },
      },
    ],
    [
      "updateTemplate",
      {
        operationId: "updateTemplate",
        async run() {
          const id = requireWriteTemplateId();
          const template = requireTemplateResult(
            await methods.update(id, updateBody),
            "Template update scenario response",
            id,
          );
          // The update goes to the draft; the answer is the working copy, the draft.
          if (!template.hasDraft || template.subject !== updateBody.subject) {
            throw new TypeError(
              "Template update scenario must leave a draft and answer the working copy.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ hasDraft: true }) });
        },
      },
    ],
    [
      "getPublishedTemplate",
      {
        operationId: "getPublishedTemplate",
        async run() {
          const id = requireWriteTemplateId();
          const template = requireTemplateResult(
            await methods.getPublished(id),
            "Template published scenario response",
            id,
          );
          // The update is still a draft, so the published copy keeps the created subject.
          if (!template.hasDraft || template.subject !== createBody.subject) {
            throw new TypeError(
              "Template published scenario must answer the published copy while a draft exists.",
            );
          }
          if (typeof template.content?.html !== "string") {
            throw new TypeError("Template published scenario must answer the published HTML.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "publishTemplate",
      {
        operationId: "publishTemplate",
        async run() {
          const id = requireWriteTemplateId();
          const template = requireTemplateResult(
            await methods.publish(id),
            "Template publish scenario response",
            id,
          );
          if (template.hasDraft || template.subject !== updateBody.subject) {
            throw new TypeError("Template publish scenario must publish the updated subject.");
          }
          return Object.freeze({ evidence: Object.freeze({ published: true }) });
        },
      },
    ],
    [
      "listTemplateVersions",
      {
        operationId: "listTemplateVersions",
        async run() {
          const response = requireObject(
            await methods.listVersions(requireWriteTemplateId()),
            "Template versions scenario response",
          );
          if (response.object !== "list" || !Array.isArray(response.data)) {
            throw new TypeError("Template versions scenario response must be a list.");
          }
          const versions = response.data.map((entry, index) =>
            requireTemplateVersionResult(entry, `Template versions scenario item ${index}`),
          );
          if (versions.map(({ version }) => version).join(",") !== "2,1") {
            throw new TypeError(
              "Template versions scenario must list versions 2 and 1, newest first.",
            );
          }
          if (versions.some(({ publishedBy }) => publishedBy !== "api_key")) {
            throw new TypeError(
              "Template versions scenario must name the API key as the publisher of both versions.",
            );
          }
          state.firstVersionId = versions[1].id;
          return Object.freeze({
            evidence: Object.freeze({ publishedBy: "api_key", versions: 2 }),
          });
        },
      },
    ],
    [
      "getTemplateVersion",
      {
        operationId: "getTemplateVersion",
        async run() {
          const versionId = requireFirstVersionId();
          const version = requireTemplateVersionResult(
            await methods.getVersion(requireWriteTemplateId(), versionId),
            "Template version scenario response",
          );
          if (version.id !== versionId || version.version !== 1) {
            throw new TypeError("Template version scenario returned the wrong version.");
          }
          if (version.subject !== createBody.subject) {
            throw new TypeError("Template version scenario must carry the created subject.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true, version: 1 }) });
        },
      },
    ],
    [
      "restoreTemplateVersion",
      {
        operationId: "restoreTemplateVersion",
        async run() {
          const id = requireWriteTemplateId();
          const template = requireTemplateResult(
            await methods.restoreVersion(id, requireFirstVersionId()),
            "Template restore scenario response",
            id,
          );
          // Version 1 differs from the published version 2, so it stays a draft, which the
          // answer, the working copy, holds.
          if (!template.hasDraft || template.subject !== createBody.subject) {
            throw new TypeError(
              "Template restore scenario must restore version 1 into the draft and answer it.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ hasDraft: true }) });
        },
      },
    ],
    [
      "discardTemplateDraft",
      {
        operationId: "discardTemplateDraft",
        async run() {
          const id = requireWriteTemplateId();
          const template = requireTemplateResult(
            await methods.discardDraft(id),
            "Template discard scenario response",
            id,
          );
          if (template.hasDraft || template.subject !== updateBody.subject) {
            throw new TypeError(
              "Template discard scenario must leave no draft and answer the published copy.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ discarded: true }) });
        },
      },
    ],
    [
      "deleteTemplate",
      {
        operationId: "deleteTemplate",
        async run() {
          const id = requireWriteTemplateId();
          requireObject(await methods.delete(id), "Template delete scenario response");
          await requireResourceAbsent(methods.get, id, "Template delete verification", "template");
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

export function runTemplateLiveScenarios(registry) {
  return runLiveScenarios(registry, templateOperationIds, "listTemplates", "Template");
}

function requireCampaignTemplateResult(value, label, expectedId) {
  const template = requireObject(value, label);
  if (template.object !== "campaign_template") {
    throw new TypeError(`${label} object must be campaign_template.`);
  }
  const id = requireString(template.id, `${label} id`);
  if (expectedId !== undefined && id !== expectedId) {
    throw new TypeError(`${label} returned the wrong campaign template.`);
  }
  for (const field of ["created_at", "updated_at", "name"]) {
    requireString(template[field], `${label} ${field}`);
  }
  if (!templateEditors.includes(template.editor)) {
    throw new TypeError(`${label} editor must be one of ${templateEditors.join(", ")}.`);
  }
  // List items leave the content out; every other answer carries it.
  const content = Object.hasOwn(template, "content")
    ? requireTemplateContent(template.content, `${label} content`)
    : undefined;
  return Object.freeze({ id, name: template.name, editor: template.editor, content });
}

function requireNullableString(value, label) {
  if (value !== null && typeof value !== "string") {
    throw new TypeError(`${label} must be a string or null.`);
  }
  return value;
}

/**
 * Check a campaign as the API answers it. A list item carries no lists,
 * content or issues; every other answer carries all of them, and a draft's
 * `ready` and `issues` are set while every other status has them null.
 */
function requireCampaignResult(value, label, { expectedId, listItem = false } = {}) {
  const campaign = requireObject(value, label);
  if (campaign.object !== "campaign") {
    throw new TypeError(`${label} object must be campaign.`);
  }
  const id = requireString(campaign.id, `${label} id`);
  if (expectedId !== undefined && id !== expectedId) {
    throw new TypeError(`${label} returned the wrong campaign.`);
  }
  for (const field of ["created_at", "updated_at", "name"]) {
    requireString(campaign[field], `${label} ${field}`);
  }
  for (const field of [
    "subject",
    "preheader",
    "reply_to",
    "status_reason",
    "send_at",
    "send_resumes_at",
    "finished_at",
  ]) {
    if (!Object.hasOwn(campaign, field)) throw new TypeError(`${label} must carry ${field}.`);
    requireNullableString(campaign[field], `${label} ${field}`);
  }
  if (!campaignStatuses.includes(campaign.status)) {
    throw new TypeError(`${label} status must be one of ${campaignStatuses.join(", ")}.`);
  }
  if (!Object.hasOwn(campaign, "from")) throw new TypeError(`${label} must carry from.`);
  let senderEmail = null;
  if (campaign.from !== null) {
    const from = requireObject(campaign.from, `${label} from`);
    senderEmail = requireString(from.email, `${label} from.email`);
  }
  const detailFields = ["list_ids", "editor", "content", "ready", "issues"];
  if (listItem) {
    const present = detailFields.filter((field) => Object.hasOwn(campaign, field));
    if (present.length > 0) {
      throw new TypeError(`${label} must not carry ${present.join(", ")}.`);
    }
    return Object.freeze({ id, name: campaign.name, status: campaign.status, senderEmail });
  }
  if (
    !Array.isArray(campaign.list_ids) ||
    campaign.list_ids.some((listId) => typeof listId !== "string")
  ) {
    throw new TypeError(`${label} list_ids must be an array of IDs.`);
  }
  if (campaign.editor !== null && !templateEditors.includes(campaign.editor)) {
    throw new TypeError(`${label} editor must be null or one of ${templateEditors.join(", ")}.`);
  }
  if (!Object.hasOwn(campaign, "content")) throw new TypeError(`${label} must carry content.`);
  const content = requireTemplateContent(campaign.content, `${label} content`);
  const draft = campaign.status === "draft";
  if (draft ? typeof campaign.ready !== "boolean" : campaign.ready !== null) {
    throw new TypeError(`${label} ready must be a boolean for a draft and null otherwise.`);
  }
  let issues = null;
  if (draft) {
    if (!Array.isArray(campaign.issues)) {
      throw new TypeError(`${label} issues must be an array for a draft.`);
    }
    issues = campaign.issues.map((entry, index) => {
      const issue = requireObject(entry, `${label} issue ${index}`);
      requireString(issue.message, `${label} issue ${index} message`);
      return requireString(issue.code, `${label} issue ${index} code`);
    });
    if (campaign.ready !== (issues.length === 0)) {
      throw new TypeError(`${label} ready must be true exactly when it has no issue.`);
    }
  } else if (campaign.issues !== null) {
    throw new TypeError(`${label} issues must be null unless the campaign is a draft.`);
  }
  return Object.freeze({
    id,
    name: campaign.name,
    status: campaign.status,
    subject: campaign.subject,
    preheader: campaign.preheader,
    senderEmail,
    sendAt: campaign.send_at,
    listIds: Object.freeze([...campaign.list_ids]),
    editor: campaign.editor,
    content,
    ready: campaign.ready,
    issues: issues === null ? null : Object.freeze(issues),
  });
}

function requireCampaignTemplateCreateRequest(value) {
  const label = "Campaign template live create request";
  const request = requireObject(value, label);
  requireString(request.name, `${label} name`);
  const content = requireObject(request.content, `${label} content`);
  const html = requireString(content.html, `${label} content.html`);
  // The campaign the scenarios make from it must be ready to send.
  if (!html.includes("{{ unsubscribe_url }}")) {
    throw new TypeError(`${label} content.html must use {{ unsubscribe_url }}.`);
  }
  return Object.freeze({ ...request });
}

function requireCampaignTemplateUpdateRequest(value, createBody) {
  const label = "Campaign template live update request";
  const request = requireObject(value, label);
  const name = requireString(request.name, `${label} name`);
  if (name === createBody.name) {
    throw new TypeError(`${label} name must differ from the create name.`);
  }
  if (Object.hasOwn(request, "content")) {
    throw new TypeError(`${label} must not set content; the scenario checks it is kept.`);
  }
  return Object.freeze({ ...request });
}

function requireCampaignCreateRequest(value) {
  const label = "Campaign live create request";
  const request = requireObject(value, label);
  for (const field of ["name", "subject", "preheader"]) {
    requireString(request[field], `${label} ${field}`);
  }
  const from = requireObject(request.from, `${label} from`);
  const senderEmail = requireString(from.email, `${label} from.email`);
  for (const field of ["list_ids", "template_id", "editor", "content"]) {
    if (Object.hasOwn(request, field)) {
      throw new TypeError(`${label} must not set ${field}; the scenario does.`);
    }
  }
  return Object.freeze({ request: Object.freeze({ ...request }), senderEmail });
}

function requireCampaignUpdateRequest(value, createBody) {
  const label = "Campaign live update request";
  const request = requireObject(value, label);
  const subject = requireString(request.subject, `${label} subject`);
  if (subject === createBody.subject) {
    throw new TypeError(`${label} subject must differ from the create subject.`);
  }
  const unexpected = Object.keys(request).filter((field) => field !== "subject");
  if (unexpected.length > 0) {
    throw new TypeError(
      `${label} must set only subject; unexpected ${JSON.stringify(unexpected)}.`,
    );
  }
  return Object.freeze({ ...request });
}

function requireCampaignTestRecipient(value) {
  const recipient = requireString(value, "Campaign live test recipient");
  if (!recipient.includes("@") || recipient.includes(",") || recipient.includes("<")) {
    throw new TypeError("Campaign live test recipient must be one bare email address.");
  }
  return recipient;
}

function isBadRequestError(error) {
  return typeof error === "object" && error !== null && error.status === 400;
}

/**
 * Build the campaign scenarios over one disposable list, one disposable
 * campaign template and the campaigns this run makes from it.
 *
 * The list is created empty and never gains a contact. The campaign is made
 * from the template with a sender on the run's verified domain, so it is
 * ready; it is listed, read, given a new subject, and duplicated.
 *
 * The test, the send and the unschedule are exercised by their refusals, so
 * the run sends no mail. A test that the API accepted would deliver real
 * mail, and a send that it accepted would move a campaign into list validation
 * and, within minutes, possibly into a review hold, from which it can be
 * neither unscheduled nor deleted. The test and the send go to a third
 * campaign that has only a name: it has no sender, no list and no design, so
 * it cannot reach anyone, the API refuses both with its issues, and it stays a
 * draft. The send's `send_at` is a week ahead, which would only delay mail. The
 * unschedule goes to the ready draft, which is not validating or scheduled, so
 * the API refuses it with a 409 and it stays a draft.
 *
 * The stats and the recipient listing read the draft, which has sent nothing.
 * The delete scenarios delete the campaign and the template; cleanup deletes
 * every campaign this run made, then the template, then the list, and finds a
 * campaign or template by its unique name when a create response was lost.
 */
export function createCampaignScenarioRegistry({
  profile,
  client,
  templateCreateRequest,
  templateUpdateRequest,
  listCreateRequest,
  createRequest,
  updateRequest,
  testRecipient,
  pagination = { limit: 1 },
}) {
  const templateMappings = requireLifecycleMappings(
    profile,
    [
      "listCampaignTemplates",
      "createCampaignTemplate",
      "getCampaignTemplate",
      "updateCampaignTemplate",
      "deleteCampaignTemplate",
    ],
    "campaignTemplates",
    "listCampaignTemplates",
    "campaign template",
  );
  const campaignMappings = requireLifecycleMappings(
    profile,
    [
      "listCampaigns",
      "createCampaign",
      "getCampaign",
      "updateCampaign",
      "deleteCampaign",
      "duplicateCampaign",
      "sendCampaign",
      "unscheduleCampaign",
      "testCampaign",
      "getCampaignStats",
    ],
    "campaigns",
    "listCampaigns",
    "campaign",
  );
  const recipientMappings = requireLifecycleMappings(
    profile,
    ["listCampaignRecipients"],
    "campaigns.recipients",
    "listCampaignRecipients",
    "campaign recipient",
  );
  const mapped = (mappings, operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Campaign ${operationId} scenario`,
    );
  const methods = Object.freeze({
    listTemplates: mapped(templateMappings, "listCampaignTemplates"),
    iterateTemplates: requireMappedClientMethod(
      client,
      templateMappings.iterator,
      "Campaign template iterator scenario",
    ),
    createTemplate: mapped(templateMappings, "createCampaignTemplate"),
    getTemplate: mapped(templateMappings, "getCampaignTemplate"),
    updateTemplate: mapped(templateMappings, "updateCampaignTemplate"),
    deleteTemplate: mapped(templateMappings, "deleteCampaignTemplate"),
    list: mapped(campaignMappings, "listCampaigns"),
    iterate: requireMappedClientMethod(
      client,
      campaignMappings.iterator,
      "Campaign iterator scenario",
    ),
    create: mapped(campaignMappings, "createCampaign"),
    get: mapped(campaignMappings, "getCampaign"),
    update: mapped(campaignMappings, "updateCampaign"),
    delete: mapped(campaignMappings, "deleteCampaign"),
    duplicate: mapped(campaignMappings, "duplicateCampaign"),
    send: mapped(campaignMappings, "sendCampaign"),
    unschedule: mapped(campaignMappings, "unscheduleCampaign"),
    test: mapped(campaignMappings, "testCampaign"),
    getStats: mapped(campaignMappings, "getCampaignStats"),
    listRecipients: mapped(recipientMappings, "listCampaignRecipients"),
    iterateRecipients: requireMappedClientMethod(
      client,
      recipientMappings.iterator,
      "Campaign recipient iterator scenario",
    ),
    listLists: requireMappedOperation(profile, client, "getLists", "Campaign list fixture"),
    createList: requireMappedOperation(profile, client, "createList", "Campaign list fixture"),
    getList: requireMappedOperation(profile, client, "getList", "Campaign list fixture"),
    deleteList: requireMappedOperation(profile, client, "deleteList", "Campaign list fixture"),
  });
  const templateBody = requireCampaignTemplateCreateRequest(templateCreateRequest);
  const templateUpdateBody = requireCampaignTemplateUpdateRequest(
    templateUpdateRequest,
    templateBody,
  );
  const listBody = requireListCreateRequest(listCreateRequest);
  const campaign = requireCampaignCreateRequest(createRequest);
  const campaignUpdateBody = requireCampaignUpdateRequest(updateRequest, campaign.request);
  const recipient = requireCampaignTestRecipient(testRecipient);
  const pageParams = requireLivePagination(pagination, "Campaign");
  const copyName = `${campaign.request.name} copy`;
  const unreadyName = `${campaign.request.name} unready`;
  const campaignNames = new Set([campaign.request.name, copyName, unreadyName]);
  const state = {
    templateId: null,
    listId: null,
    campaignId: null,
    unreadyId: null,
    campaignIds: new Set(),
  };
  const requireTemplateId = () => {
    if (state.templateId === null) {
      throw new TypeError("Campaign template scenarios require the created campaign template.");
    }
    return state.templateId;
  };
  const requireCampaignId = () => {
    if (state.campaignId === null) {
      throw new TypeError("Campaign scenarios require the created campaign.");
    }
    return state.campaignId;
  };
  const deleteTemplateById = async (id) => {
    try {
      await methods.deleteTemplate(id);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    await requireResourceAbsent(
      methods.getTemplate,
      id,
      "Campaign template cleanup verification",
      "campaign template",
    );
  };
  // Only a draft can be deleted. A campaign that left draft is unscheduled
  // first, which the API allows only while it is validating or scheduled; any
  // other status fails the cleanup, so the run reports what it left behind.
  const deleteCampaignById = async (id) => {
    try {
      await methods.delete(id);
    } catch (error) {
      if (isNotFoundError(error)) {
        // Already gone.
      } else if (isConflictError(error)) {
        await methods.unschedule(id);
        await methods.delete(id);
      } else {
        throw error;
      }
    }
    await requireResourceAbsent(methods.get, id, "Campaign cleanup verification", "campaign");
  };
  const registerTemplateCleanup = (cleanup) => {
    cleanup.register("delete and verify campaign template", async () => {
      const templateIds = new Set(state.templateId === null ? [] : [state.templateId]);
      if (state.templateId === null) {
        let searched = 0;
        for await (const entry of methods.iterateTemplates({ limit: 100 })) {
          if (entry?.name === templateBody.name || entry?.name === templateUpdateBody.name) {
            templateIds.add(entry.id);
          }
          searched += 1;
          if (searched >= searchLimit) break;
        }
      }
      for (const id of templateIds) await deleteTemplateById(id);
    });
  };
  // Registered before the first campaign exists and run after every campaign
  // cleanup, since cleanup runs in reverse order.
  // A list whose create response was lost is found by its unique name.
  const ensureListFixture = async (cleanup) => {
    if (state.listId !== null) return state.listId;
    cleanup.register("delete and verify campaign list fixture", async () => {
      const listIds = new Set(state.listId === null ? [] : [state.listId]);
      if (state.listId === null) {
        const page = requireObject(
          await methods.listLists({ name: listBody.name, limit: 100 }),
          "Campaign list fixture cleanup lookup",
        );
        if (!Array.isArray(page.data)) {
          throw new TypeError("Campaign list fixture cleanup lookup data must be an array.");
        }
        for (const entry of page.data) {
          if (entry?.name === listBody.name) listIds.add(entry.id);
        }
      }
      for (const listId of listIds) {
        try {
          await methods.deleteList(listId);
        } catch (error) {
          if (!isNotFoundError(error)) throw error;
        }
        await requireResourceAbsent(
          methods.getList,
          listId,
          "Campaign list fixture cleanup verification",
          "list",
        );
      }
    });
    const list = requireObject(await methods.createList(listBody), "Campaign list fixture");
    state.listId = requireString(list.id, "Campaign list fixture id");
    return state.listId;
  };
  // Registered once, before the first campaign create: it deletes every
  // campaign this run made. The known IDs go first; then a campaign whose
  // create or duplicate response was lost is found by its unique name among
  // the newest campaigns. One failed step does not skip the others: every
  // campaign is tried, and the failures are thrown together at the end.
  const registerCampaignCleanup = (cleanup) => {
    cleanup.register("delete and verify campaigns", async () => {
      const failures = [];
      const attempted = new Set();
      const deleteEach = async (ids) => {
        for (const id of ids) {
          if (attempted.has(id)) continue;
          attempted.add(id);
          try {
            await deleteCampaignById(id);
          } catch (error) {
            failures.push(error);
          }
        }
      };
      await deleteEach([...state.campaignIds]);
      const found = [];
      try {
        let searched = 0;
        for await (const entry of methods.iterate({ limit: 100 })) {
          if (campaignNames.has(entry?.name)) found.push(entry.id);
          searched += 1;
          if (searched >= searchLimit) break;
        }
      } catch (error) {
        failures.push(error);
      }
      await deleteEach(found);
      if (failures.length > 0) {
        throw new AggregateError(failures, `${failures.length} campaign cleanup step(s) failed.`);
      }
    });
  };
  const createCampaign = async (body, label) => {
    const created = requireCampaignResult(await methods.create(body), label);
    state.campaignIds.add(created.id);
    return created;
  };
  // The campaign the test and the send are refused for: it has only a name, so
  // no sender, no list and no design, and nothing it is asked to do can reach
  // anyone.
  const ensureUnreadyCampaign = async () => {
    if (state.unreadyId !== null) return state.unreadyId;
    const unready = await createCampaign({ name: unreadyName }, "Campaign unready fixture");
    if (
      unready.status !== "draft" ||
      unready.senderEmail !== null ||
      unready.listIds.length !== 0 ||
      unready.issues.join(",") !== unreadyCampaignIssues.join(",")
    ) {
      throw new TypeError(
        "Campaign unready fixture must be a draft with no sender, no list and no design.",
      );
    }
    state.unreadyId = unready.id;
    return unready.id;
  };
  // Run a request the API must refuse for the unready campaign's issues, and
  // check that the campaign is still an unscheduled draft afterwards.
  const requireNotReadyRefusal = async (request, unreadyId, label) => {
    let refusal = null;
    try {
      await request();
    } catch (error) {
      if (!isBadRequestError(error)) throw error;
      refusal = error;
    }
    if (refusal === null) {
      throw new TypeError(`${label} must refuse a campaign with issues.`);
    }
    const body = requireObject(refusal.body, `${label} refusal body`);
    if (body.message !== "campaign is not ready to send" || !Array.isArray(body.issues)) {
      throw new TypeError(`${label} refusal must carry the campaign's issues.`);
    }
    const issues = body.issues.map((entry, index) =>
      requireString(
        requireObject(entry, `${label} refusal issue ${index}`).code,
        `${label} refusal issue ${index} code`,
      ),
    );
    if (issues.join(",") !== unreadyCampaignIssues.join(",")) {
      throw new TypeError(`${label} refusal must list the campaign's issues.`);
    }
    const after = requireCampaignResult(await methods.get(unreadyId), `${label} read`, {
      expectedId: unreadyId,
    });
    if (after.status !== "draft" || after.sendAt !== null) {
      throw new TypeError(`${label} must leave the campaign a draft.`);
    }
    return issues;
  };

  const scenarios = new Map([
    [
      "createCampaignTemplate",
      {
        operationId: "createCampaignTemplate",
        async run({ cleanup }) {
          // Registered before the create: a create whose response is lost is
          // still found by its unique name.
          registerTemplateCleanup(cleanup);
          const template = requireCampaignTemplateResult(
            await methods.createTemplate(templateBody),
            "Campaign template create scenario response",
          );
          state.templateId = template.id;
          if (template.editor !== "html" || template.name !== templateBody.name) {
            throw new TypeError(
              "Campaign template create scenario must make the named html campaign template.",
            );
          }
          if (typeof template.content?.html !== "string") {
            throw new TypeError("Campaign template create scenario must answer the HTML.");
          }
          return Object.freeze({
            evidence: Object.freeze({ cleanupRegistered: true, editor: "html" }),
          });
        },
      },
    ],
    [
      "listCampaignTemplates",
      {
        operationId: "listCampaignTemplates",
        async run() {
          const id = requireTemplateId();
          const validateEntry = (entry, label) => {
            const template = requireCampaignTemplateResult(entry, label);
            if (template.content !== undefined) {
              throw new TypeError(`${label} must not carry content.`);
            }
            return template;
          };
          const page = requireObject(
            await methods.listTemplates(pageParams),
            "Campaign template list response",
          );
          if (!Array.isArray(page.data)) {
            throw new TypeError("Campaign template list response data must be an array.");
          }
          requireObject(page.pagination, "Campaign template list response pagination");
          page.data.forEach((entry, index) =>
            validateEntry(entry, `Campaign template list response item ${index}`),
          );
          let itemCount = 0;
          let found = false;
          for await (const entry of methods.iterateTemplates(pageParams)) {
            const template = validateEntry(entry, `Campaign template iterator item ${itemCount}`);
            itemCount += 1;
            if (template.id === id) {
              found = true;
              break;
            }
            if (itemCount >= searchLimit) break;
          }
          if (!found) {
            throw new TypeError(
              `Campaign template iterator did not reach the created template within ${searchLimit} templates.`,
            );
          }
          const direction = pageParams.before === undefined ? "forward" : "backward";
          return Object.freeze({
            evidence: Object.freeze({
              direction,
              limit: pageParams.limit,
              pageItems: page.data.length,
              templateFound: true,
            }),
            iteratorEvidence: Object.freeze({
              direction,
              items: itemCount,
              limit: pageParams.limit,
            }),
          });
        },
      },
    ],
    [
      "getCampaignTemplate",
      {
        operationId: "getCampaignTemplate",
        async run() {
          const id = requireTemplateId();
          const template = requireCampaignTemplateResult(
            await methods.getTemplate(id),
            "Campaign template get scenario response",
            id,
          );
          if (
            template.name !== templateBody.name ||
            template.editor !== "html" ||
            typeof template.content?.html !== "string"
          ) {
            throw new TypeError(
              "Campaign template get scenario must return the created template with its HTML.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateCampaignTemplate",
      {
        operationId: "updateCampaignTemplate",
        async run() {
          const id = requireTemplateId();
          const before = requireCampaignTemplateResult(
            await methods.getTemplate(id),
            "Campaign template update scenario read",
            id,
          );
          const template = requireCampaignTemplateResult(
            await methods.updateTemplate(id, templateUpdateBody),
            "Campaign template update scenario response",
            id,
          );
          if (template.name !== templateUpdateBody.name) {
            throw new TypeError("Campaign template update scenario must rename the template.");
          }
          // A field the request leaves out is not changed.
          if (template.content?.html !== before.content?.html) {
            throw new TypeError("Campaign template update scenario must keep the content.");
          }
          return Object.freeze({ evidence: Object.freeze({ contentKept: true, renamed: true }) });
        },
      },
    ],
    [
      "createCampaign",
      {
        operationId: "createCampaign",
        async run({ cleanup }) {
          const listId = await ensureListFixture(cleanup);
          registerCampaignCleanup(cleanup);
          const created = await createCampaign(
            { ...campaign.request, list_ids: [listId], template_id: requireTemplateId() },
            "Campaign create scenario response",
          );
          state.campaignId = created.id;
          if (created.name !== campaign.request.name || created.status !== "draft") {
            throw new TypeError("Campaign create scenario must make the named draft.");
          }
          if (
            created.subject !== campaign.request.subject ||
            created.preheader !== campaign.request.preheader ||
            created.senderEmail !== campaign.senderEmail
          ) {
            throw new TypeError(
              "Campaign create scenario must keep the subject, preview text and sender.",
            );
          }
          if (created.listIds.length !== 1 || created.listIds[0] !== listId) {
            throw new TypeError("Campaign create scenario must send to the list fixture.");
          }
          // The design is a copy of the campaign template's.
          if (created.editor !== "html" || typeof created.content?.html !== "string") {
            throw new TypeError("Campaign create scenario must copy the template's html design.");
          }
          if (created.ready !== true || created.issues.length !== 0) {
            throw new TypeError("Campaign create scenario must make a ready campaign.");
          }
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              fromTemplate: true,
              ready: true,
              status: "draft",
            }),
          });
        },
      },
    ],
    [
      "listCampaigns",
      {
        operationId: "listCampaigns",
        async run() {
          const id = requireCampaignId();
          const params = { ...pageParams, status: "draft" };
          const validateEntry = (entry, label) => {
            const item = requireCampaignResult(entry, label, { listItem: true });
            if (item.status !== "draft") {
              throw new TypeError(`${label} must be a draft, as the status filter asks.`);
            }
            return item;
          };
          const page = requireObject(await methods.list(params), "Campaign list response");
          if (!Array.isArray(page.data)) {
            throw new TypeError("Campaign list response data must be an array.");
          }
          requireObject(page.pagination, "Campaign list response pagination");
          page.data.forEach((entry, index) =>
            validateEntry(entry, `Campaign list response item ${index}`),
          );
          let itemCount = 0;
          let found = false;
          for await (const entry of methods.iterate(params)) {
            const item = validateEntry(entry, `Campaign iterator item ${itemCount}`);
            itemCount += 1;
            if (item.id === id) {
              found = true;
              break;
            }
            if (itemCount >= searchLimit) break;
          }
          if (!found) {
            throw new TypeError(
              `Campaign iterator did not reach the created campaign within ${searchLimit} campaigns.`,
            );
          }
          const direction = pageParams.before === undefined ? "forward" : "backward";
          return Object.freeze({
            evidence: Object.freeze({
              campaignFound: true,
              direction,
              limit: pageParams.limit,
              pageItems: page.data.length,
              statusFilterVerified: true,
            }),
            iteratorEvidence: Object.freeze({
              direction,
              items: itemCount,
              limit: pageParams.limit,
            }),
          });
        },
      },
    ],
    [
      "getCampaign",
      {
        operationId: "getCampaign",
        async run() {
          const id = requireCampaignId();
          const read = requireCampaignResult(
            await methods.get(id),
            "Campaign get scenario response",
            {
              expectedId: id,
            },
          );
          if (
            read.name !== campaign.request.name ||
            read.status !== "draft" ||
            read.ready !== true ||
            read.listIds[0] !== state.listId
          ) {
            throw new TypeError("Campaign get scenario must return the ready draft.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true, ready: true }) });
        },
      },
    ],
    [
      "updateCampaign",
      {
        operationId: "updateCampaign",
        async run() {
          const id = requireCampaignId();
          const updated = requireCampaignResult(
            await methods.update(id, campaignUpdateBody),
            "Campaign update scenario response",
            { expectedId: id },
          );
          if (updated.subject !== campaignUpdateBody.subject) {
            throw new TypeError("Campaign update scenario must change the subject.");
          }
          // A field the request leaves out is not changed.
          if (
            updated.preheader !== campaign.request.preheader ||
            updated.senderEmail !== campaign.senderEmail ||
            updated.ready !== true
          ) {
            throw new TypeError(
              "Campaign update scenario must keep the other fields and the campaign ready.",
            );
          }
          return Object.freeze({ evidence: Object.freeze({ ready: true, updated: true }) });
        },
      },
    ],
    [
      "testCampaign",
      {
        operationId: "testCampaign",
        async run() {
          const unreadyId = await ensureUnreadyCampaign();
          const issues = await requireNotReadyRefusal(
            () => methods.test(unreadyId, { to: [recipient] }),
            unreadyId,
            "Campaign test scenario",
          );
          return Object.freeze({
            evidence: Object.freeze({
              issues: Object.freeze([...issues]),
              refused: true,
              status: 400,
              statusAfter: "draft",
            }),
          });
        },
      },
    ],
    [
      "duplicateCampaign",
      {
        operationId: "duplicateCampaign",
        async run() {
          const id = requireCampaignId();
          const copy = requireCampaignResult(
            await methods.duplicate(id, { name: copyName }),
            "Campaign duplicate scenario response",
          );
          state.campaignIds.add(copy.id);
          if (copy.id === id || copy.name !== copyName || copy.status !== "draft") {
            throw new TypeError("Campaign duplicate scenario must make a named draft copy.");
          }
          if (
            copy.subject !== campaignUpdateBody.subject ||
            copy.senderEmail !== campaign.senderEmail ||
            copy.listIds.length !== 1 ||
            copy.listIds[0] !== state.listId ||
            copy.editor !== "html"
          ) {
            throw new TypeError(
              "Campaign duplicate scenario must copy the subject, sender, lists and design.",
            );
          }
          return Object.freeze({
            evidence: Object.freeze({ copiedDesign: true, copiedLists: true, status: "draft" }),
          });
        },
      },
    ],
    [
      "sendCampaign",
      {
        operationId: "sendCampaign",
        async run() {
          const unreadyId = await ensureUnreadyCampaign();
          const sendAt = new Date(Date.now() + refusedCampaignSendDelayMs).toISOString();
          const issues = await requireNotReadyRefusal(
            () => methods.send(unreadyId, { send_at: sendAt }),
            unreadyId,
            "Campaign send scenario",
          );
          return Object.freeze({
            evidence: Object.freeze({
              issues: Object.freeze([...issues]),
              refused: true,
              status: 400,
              statusAfter: "draft",
            }),
          });
        },
      },
    ],
    [
      "unscheduleCampaign",
      {
        operationId: "unscheduleCampaign",
        async run() {
          const id = requireCampaignId();
          let refusal = null;
          try {
            await methods.unschedule(id);
          } catch (error) {
            if (!isConflictError(error)) throw error;
            refusal = error;
          }
          // A status refusal, not an idempotency key still in progress.
          if (refusal === null || refusal.code !== "conflict_error") {
            throw new TypeError("Campaign unschedule scenario must refuse a draft with a 409.");
          }
          const after = requireCampaignResult(
            await methods.get(id),
            "Campaign unschedule scenario read",
            { expectedId: id },
          );
          if (after.status !== "draft" || after.ready !== true) {
            throw new TypeError("Campaign unschedule scenario must leave the campaign a draft.");
          }
          return Object.freeze({
            evidence: Object.freeze({ refused: true, status: 409, statusAfter: "draft" }),
          });
        },
      },
    ],
    [
      "getCampaignStats",
      {
        operationId: "getCampaignStats",
        async run() {
          const id = requireCampaignId();
          const stats = requireObject(
            await methods.getStats(id),
            "Campaign stats scenario response",
          );
          if (stats.object !== "campaign_stats" || stats.campaign_id !== id) {
            throw new TypeError("Campaign stats scenario returned the wrong stats.");
          }
          const counters = [
            "recipients",
            "delivered",
            "opens",
            "clicks",
            "unsubscribes",
            "complaints",
          ];
          for (const field of counters) {
            if (!Number.isInteger(stats[field]) || stats[field] < 0) {
              throw new TypeError(`Campaign stats scenario ${field} must be a count.`);
            }
          }
          if (stats.recipients !== 0 || stats.delivered !== 0) {
            throw new TypeError("Campaign stats scenario must count nothing for an unsent draft.");
          }
          if (stats.report !== null) {
            requireObject(stats.report, "Campaign stats scenario report");
          }
          const rates = requireObject(stats.rates, "Campaign stats scenario rates");
          for (const field of ["open_rate", "click_rate", "bounce_rate", "deferral_rate"]) {
            if (rates[field] !== null && typeof rates[field] !== "number") {
              throw new TypeError(`Campaign stats scenario ${field} must be a number or null.`);
            }
          }
          if (typeof stats.recount_failed !== "boolean") {
            throw new TypeError("Campaign stats scenario recount_failed must be a boolean.");
          }
          return Object.freeze({
            evidence: Object.freeze({ delivered: 0, matched: true, recipients: 0 }),
          });
        },
      },
    ],
    [
      "listCampaignRecipients",
      {
        operationId: "listCampaignRecipients",
        async run() {
          const id = requireCampaignId();
          const params = { ...pageParams, status: "Delivered" };
          const page = requireObject(
            await methods.listRecipients(id, params),
            "Campaign recipient list response",
          );
          if (page.object !== "list" || !Array.isArray(page.data)) {
            throw new TypeError("Campaign recipient list response must be a list.");
          }
          const pageInfo = requireObject(
            page.pagination,
            "Campaign recipient list response pagination",
          );
          // The draft has sent nothing, so it has no recipient in any status.
          if (page.data.length !== 0 || pageInfo.has_more !== false) {
            throw new TypeError(
              "Campaign recipient list response must be empty for an unsent draft.",
            );
          }
          let itemCount = 0;
          for await (const _entry of methods.iterateRecipients(id, params)) {
            itemCount += 1;
            if (itemCount >= pageParams.limit) break;
          }
          if (itemCount !== 0) {
            throw new TypeError("Campaign recipient iterator must be empty for an unsent draft.");
          }
          const direction = pageParams.before === undefined ? "forward" : "backward";
          return Object.freeze({
            evidence: Object.freeze({
              direction,
              empty: true,
              limit: pageParams.limit,
              pageItems: 0,
            }),
            iteratorEvidence: Object.freeze({ direction, items: 0, limit: pageParams.limit }),
          });
        },
      },
    ],
    [
      "deleteCampaign",
      {
        operationId: "deleteCampaign",
        async run() {
          const id = requireCampaignId();
          requireObject(await methods.delete(id), "Campaign delete scenario response");
          await requireResourceAbsent(methods.get, id, "Campaign delete verification", "campaign");
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
    [
      "deleteCampaignTemplate",
      {
        operationId: "deleteCampaignTemplate",
        async run() {
          const id = requireTemplateId();
          requireObject(
            await methods.deleteTemplate(id),
            "Campaign template delete scenario response",
          );
          await requireResourceAbsent(
            methods.getTemplate,
            id,
            "Campaign template delete verification",
            "campaign template",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

export function runCampaignLiveScenarios(registry) {
  return runLiveScenarios(registry, campaignOperationIds, campaignIteratorOperationIds, "Campaign");
}

function requireAPIKeyCreateRequest(value, label) {
  const request = requireObject(value, label);
  const keyLabel = requireString(request.label, `${label} label`);
  if (!Array.isArray(request.scopes) || request.scopes.length === 0) {
    throw new TypeError(`${label} scopes must contain at least one scope.`);
  }
  const scopes = request.scopes.map((scope, index) =>
    requireString(scope, `${label} scope ${index}`),
  );
  if (
    request.ip_allow_list !== undefined &&
    (!Array.isArray(request.ip_allow_list) || request.ip_allow_list.length !== 0)
  ) {
    throw new TypeError(`${label} ip_allow_list must be empty or omitted.`);
  }
  return Object.freeze({ label: keyLabel, scopes: Object.freeze(scopes), ip_allow_list: [] });
}

function requireAPIKeyId(value, label) {
  const result = requireObject(value, label);
  return Object.freeze({
    result,
    id: requireString(result.id, `${label} id`),
  });
}

function requireAPIKeyIPAllowList(value, expected, label) {
  const { result, id } = requireAPIKeyId(value, label);
  if (
    !Array.isArray(result.ip_allow_list) ||
    result.ip_allow_list.length !== expected.length ||
    result.ip_allow_list.some((entry, index) => entry !== expected[index])
  ) {
    throw new TypeError(`${label} returned an unexpected IP allow list.`);
  }
  return Object.freeze({ result, id });
}

function isConflictError(error) {
  return typeof error === "object" && error !== null && error.status === 409;
}

/**
 * Build the five parent API-key scenarios. The create scenario provisions both
 * the lifecycle fixture and a disposable secondary credential. Only the
 * secondary credential attempts a self-locking update; parent authentication
 * remains unrestricted and owns every cleanup action.
 */
export function createAPIKeyScenarioRegistry({
  profile,
  client,
  createSecondaryClient,
  createRequest,
  secondaryCreateRequest,
  pagination = { limit: 1 },
}) {
  if (typeof createSecondaryClient !== "function") {
    throw new TypeError("Secondary API-key client factory must be a function.");
  }
  const mappings = requireLifecycleMappings(
    profile,
    apiKeyOperationIds,
    "apiKeys",
    "getAPIKeys",
    "API-key",
  );
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `API-key ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getAPIKeys"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "API-key iterator scenario"),
    create: mappedOperation("createAPIKey"),
    get: mappedOperation("getAPIKey"),
    update: mappedOperation("updateAPIKey"),
    delete: mappedOperation("deleteAPIKey"),
  });
  const primaryBody = requireAPIKeyCreateRequest(
    createRequest,
    "Primary API-key live create request",
  );
  const secondaryBody = requireAPIKeyCreateRequest(
    secondaryCreateRequest,
    "Secondary API-key live create request",
  );
  const pageParams = requireLivePagination(pagination, "API-key");
  const omittedTransitionLabel = `${primaryBody.label} updated`;
  const nullTransitionLabel = `${primaryBody.label} null-preserved`;
  if (omittedTransitionLabel.length > 255 || nullTransitionLabel.length > 255) {
    throw new TypeError("Primary API-key live create request label is too long for transitions.");
  }

  let primaryKeyId;
  let secondaryKeyId;
  let secondaryClient;
  const requireFixtureId = (value, label) => requireString(value, label);
  const scenarios = new Map([
    [
      "getAPIKeys",
      {
        operationId: "getAPIKeys",
        async run() {
          return runListIteratorScenario(methods.list, methods.iterate, pageParams, "API-key");
        },
      },
    ],
    [
      "createAPIKey",
      {
        operationId: "createAPIKey",
        async run({ cleanup }) {
          const primary = requireAPIKeyId(
            await methods.create(primaryBody),
            "Primary API-key create scenario response",
          );
          primaryKeyId = primary.id;
          cleanup.register("delete and verify primary API-key fixture", async () => {
            try {
              await methods.delete(primary.id);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              primary.id,
              "Primary API-key cleanup verification",
              "API key",
            );
          });
          requireAPIKeyIPAllowList(primary.result, [], "Primary API-key create scenario response");
          requireString(
            primary.result.secret_key,
            "Primary API-key create scenario response secret",
          );

          const secondary = requireAPIKeyId(
            await methods.create(secondaryBody),
            "Secondary API-key create scenario response",
          );
          secondaryKeyId = secondary.id;
          cleanup.register("delete and verify secondary API-key fixture", async () => {
            try {
              await methods.delete(secondary.id);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              secondary.id,
              "Secondary API-key cleanup verification",
              "API key",
            );
          });
          requireAPIKeyIPAllowList(
            secondary.result,
            [],
            "Secondary API-key create scenario response",
          );
          const secret = requireString(
            secondary.result.secret_key,
            "Secondary API-key create scenario response secret",
          );
          secondaryClient = createSecondaryClient(secret);
          requireMappedClientMethod(
            secondaryClient,
            mappings.operations.get("updateAPIKey"),
            "Secondary API-key self-lockout scenario",
          );
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: 2,
              created: 2,
              secretsReported: false,
            }),
          });
        },
      },
    ],
    [
      "getAPIKey",
      {
        operationId: "getAPIKey",
        async run() {
          const keyId = requireFixtureId(primaryKeyId, "Primary API-key fixture id");
          const result = requireAPIKeyIPAllowList(
            await methods.get(keyId),
            [],
            "API-key get scenario response",
          );
          if (result.id !== keyId) {
            throw new TypeError("API-key get scenario returned the wrong key.");
          }
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateAPIKey",
      {
        operationId: "updateAPIKey",
        async run() {
          const keyId = requireFixtureId(primaryKeyId, "Primary API-key fixture id");
          requireAPIKeyIPAllowList(
            await methods.update(keyId, { label: omittedTransitionLabel }),
            [],
            "API-key omitted IP-list transition",
          );
          requireAPIKeyIPAllowList(
            await methods.update(keyId, {
              ip_allow_list: [restrictedApiKeyAddress, canonicalRestrictedApiKeyAddress],
            }),
            [canonicalRestrictedApiKeyAddress],
            "API-key restricted IP-list transition",
          );
          requireAPIKeyIPAllowList(
            await methods.update(keyId, {
              label: nullTransitionLabel,
              ip_allow_list: null,
            }),
            [canonicalRestrictedApiKeyAddress],
            "API-key null IP-list transition",
          );
          requireAPIKeyIPAllowList(
            await methods.update(keyId, { ip_allow_list: [] }),
            [],
            "API-key clear IP-list transition",
          );

          const disposableKeyId = requireFixtureId(secondaryKeyId, "Secondary API-key fixture id");
          const selfUpdate = requireMappedClientMethod(
            secondaryClient,
            mappings.operations.get("updateAPIKey"),
            "Secondary API-key self-lockout scenario",
          );
          try {
            await selfUpdate(disposableKeyId, { ip_allow_list: [selfLockoutAddress] });
          } catch (error) {
            if (!isConflictError(error)) throw error;
            requireAPIKeyIPAllowList(
              await methods.get(disposableKeyId),
              [],
              "Secondary API-key self-lockout persistence check",
            );
            return Object.freeze({
              evidence: Object.freeze({
                ipAllowList: Object.freeze({
                  cleared: true,
                  nullPreserved: true,
                  omittedPreserved: true,
                  restrictedCanonicalized: true,
                }),
                selfLockout: Object.freeze({ persisted: false, status: 409 }),
              }),
            });
          }
          throw new TypeError("Secondary API-key self-lockout update unexpectedly succeeded.");
        },
      },
    ],
    [
      "deleteAPIKey",
      {
        operationId: "deleteAPIKey",
        async run() {
          const keyId = requireFixtureId(primaryKeyId, "Primary API-key fixture id");
          await methods.delete(keyId);
          await requireResourceAbsent(
            methods.get,
            keyId,
            "API-key delete scenario verification",
            "API key",
          );
          return Object.freeze({ evidence: Object.freeze({ deleted: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute parent API-key scenarios in lifecycle order and always drain cleanup. */
export function runAPIKeyLiveScenarios(registry) {
  return runLiveScenarios(registry, apiKeyOperationIds, "getAPIKeys", "API-key");
}

function requireRouteAuthorizationRule(value, operationId) {
  const label = `Packaged ${operationId} authorization metadata`;
  const rule = requireObject(value, label);
  const roles = requireObject(rule.roles, `${label} roles`);
  requireString(roles.global, `${label} global role`);
  const domainRole = requireString(roles.domain, `${label} domain role`);
  if (!domainRole.includes("{domain}")) {
    throw new TypeError(`${label} domain role must contain the {domain} placeholder.`);
  }

  if (operationId === "getRoutes") {
    if (
      rule.kind !== "query_domain_required_for_scoped" ||
      rule.queryParameter !== "domain" ||
      rule.condition !== "scoped_role_requires_filter"
    ) {
      throw new TypeError(`${label} must require the domain query for scoped access.`);
    }
    return Object.freeze({
      kind: rule.kind,
      source: `query.${rule.queryParameter}`,
    });
  }
  if (operationId === "createRoute") {
    if (rule.kind !== "body_domain" || rule.bodyPath !== "recipient" || rule.quantifier !== "one") {
      throw new TypeError(`${label} must authorize the domain in body.recipient.`);
    }
    return Object.freeze({
      kind: rule.kind,
      quantifier: rule.quantifier,
      source: `body.${rule.bodyPath}`,
    });
  }
  if (
    rule.kind !== "existing_and_replacement_domain" ||
    rule.resource !== "route" ||
    rule.resourceIdParameter !== "route_id" ||
    rule.existingPath !== "recipient" ||
    rule.replacementBodyPath !== "recipient" ||
    rule.quantifier !== "every"
  ) {
    throw new TypeError(`${label} must authorize the existing and replacement recipient domains.`);
  }
  return Object.freeze({
    kind: rule.kind,
    quantifier: rule.quantifier,
    sources: Object.freeze([`existing.${rule.existingPath}`, `body.${rule.replacementBodyPath}`]),
  });
}

function assertRouteMappings(profile, authorization) {
  const mappings = requireLifecycleMappings(
    profile,
    routeOperationIds,
    "routes",
    "getRoutes",
    "route",
  );
  const authorizationRegistry = requireObject(authorization, "Packaged authorization registry");
  return Object.freeze({
    ...mappings,
    authorization: Object.freeze({
      list: requireRouteAuthorizationRule(authorizationRegistry.getRoutes, "getRoutes"),
      create: requireRouteAuthorizationRule(authorizationRegistry.createRoute, "createRoute"),
      update: requireRouteAuthorizationRule(authorizationRegistry.updateRoute, "updateRoute"),
    }),
  });
}

function requireControlledRouteDomains(value) {
  const controlledDomains = requireObject(value, "Controlled route domains");
  const domains = {
    existing: requireString(
      controlledDomains.existing,
      "Existing controlled route domain",
    ).toLowerCase(),
    replacement: requireString(
      controlledDomains.replacement,
      "Replacement controlled route domain",
    ).toLowerCase(),
  };
  if (
    Object.values(domains).some(
      (domain) =>
        domain.trim() !== domain || domain === "" || domain.includes("@") || domain.includes(","),
    ) ||
    domains.existing === domains.replacement
  ) {
    throw new TypeError(
      "Existing and replacement controlled route domains must be distinct domain names.",
    );
  }
  return Object.freeze(domains);
}

function requireRouteRequest(value, label, expectedDomain, requiredKeys) {
  const request = requireObject(value, label);
  for (const key of requiredKeys) requireString(request[key], `${label} ${key}`);
  const actualDomain = requireEmailDomain(request.recipient, `${label} recipient`);
  if (actualDomain !== expectedDomain) {
    throw new TypeError(`${label} recipient must use its controlled route domain.`);
  }
  return Object.freeze({ ...request });
}

function requireRouteResult(value, routeId, expectedDomain, label) {
  const result = requireObject(value, label);
  if (requireString(result.id, `${label} id`) !== routeId) {
    throw new TypeError(`${label} returned the wrong route.`);
  }
  if (requireEmailDomain(result.recipient, `${label} recipient`) !== expectedDomain) {
    throw new TypeError(`${label} returned the wrong recipient domain.`);
  }
  return result;
}

/**
 * Build the five route lifecycle scenarios. The controlled domains define the
 * scoped list filter and the required create/update recipient transition.
 */
export function createRouteScenarioRegistry({
  profile,
  client,
  authorization,
  controlledDomains,
  createRequest,
  updateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = assertRouteMappings(profile, authorization);
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Route ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getRoutes"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Route iterator scenario"),
    create: mappedOperation("createRoute"),
    get: mappedOperation("getRoute"),
    update: mappedOperation("updateRoute"),
    delete: mappedOperation("deleteRoute"),
  });
  const domains = requireControlledRouteDomains(controlledDomains);
  const createBody = requireRouteRequest(
    createRequest,
    "Route live create request",
    domains.existing,
    ["name", "url"],
  );
  const updateBody = requireRouteRequest(
    updateRequest,
    "Route live update request",
    domains.replacement,
    [],
  );
  const pageParams = Object.freeze({
    ...requireLivePagination(pagination, "Route"),
    domain: domains.existing,
  });

  let routeId;
  const fixtureId = () => requireString(routeId, "Route fixture id");
  const scenarios = new Map([
    [
      "getRoutes",
      {
        operationId: "getRoutes",
        async run() {
          const result = await runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Route",
          );
          return Object.freeze({
            evidence: Object.freeze({
              ...result.evidence,
              scopedAuthorization: Object.freeze({
                domainFilterSupplied: true,
                source: mappings.authorization.list.source,
              }),
            }),
            iteratorEvidence: result.iteratorEvidence,
          });
        },
      },
    ],
    [
      "createRoute",
      {
        operationId: "createRoute",
        async run({ cleanup }) {
          const result = requireObject(
            await methods.create(createBody),
            "Route create scenario response",
          );
          const createdRouteId = requireString(result.id, "Route create scenario response id");
          routeId = createdRouteId;
          cleanup.register("delete and verify route fixture", async () => {
            try {
              await methods.delete(createdRouteId);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              createdRouteId,
              "Route cleanup verification",
              "route",
            );
          });
          requireRouteResult(
            result,
            createdRouteId,
            domains.existing,
            "Route create scenario response",
          );
          requireString(result.secret, "Route create scenario response secret");
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              recipientAuthorization: Object.freeze({
                controlled: true,
                quantifier: mappings.authorization.create.quantifier,
                source: mappings.authorization.create.source,
              }),
              secretsReported: false,
            }),
          });
        },
      },
    ],
    [
      "getRoute",
      {
        operationId: "getRoute",
        async run() {
          const id = fixtureId();
          requireRouteResult(
            await methods.get(id),
            id,
            domains.existing,
            "Route get scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateRoute",
      {
        operationId: "updateRoute",
        async run() {
          const id = fixtureId();
          requireRouteResult(
            await methods.get(id),
            id,
            domains.existing,
            "Route existing recipient authorization check",
          );
          requireRouteResult(
            await methods.update(id, updateBody),
            id,
            domains.replacement,
            "Route update scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              recipientAuthorization: Object.freeze({
                existingControlled: true,
                quantifier: mappings.authorization.update.quantifier,
                replacementControlled: true,
                sources: mappings.authorization.update.sources,
              }),
            }),
          });
        },
      },
    ],
    [
      "deleteRoute",
      {
        operationId: "deleteRoute",
        async run() {
          const id = fixtureId();
          await methods.delete(id);
          await requireResourceAbsent(
            methods.get,
            id,
            "Route delete scenario verification",
            "route",
          );
          return Object.freeze({ evidence: Object.freeze({ deleted: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute route scenarios in lifecycle order and always drain cleanup. */
export function runRouteLiveScenarios(registry) {
  return runLiveScenarios(registry, routeOperationIds, "getRoutes", "Route");
}

function requireAllBodyDomainsAuthorizationRule(value, operationId, resourceLabel) {
  const label = `Packaged ${operationId} authorization metadata`;
  const rule = requireObject(value, label);
  const roles = requireObject(rule.roles, `${label} roles`);
  requireString(roles.global, `${label} global role`);
  const domainRole = requireString(roles.domain, `${label} domain role`);
  if (!domainRole.includes("{domain}")) {
    throw new TypeError(`${label} domain role must contain the {domain} placeholder.`);
  }

  if (
    rule.kind !== "all_body_domains" ||
    rule.bodyPath !== "domains" ||
    rule.scopeBodyPath !== "scope" ||
    rule.globalValue !== "global" ||
    rule.quantifier !== "every" ||
    rule.condition !== "global_scope_requires_global_role"
  ) {
    throw new TypeError(
      `${label} must authorize every scoped ${resourceLabel} domain and require the global role for global scope.`,
    );
  }
  return Object.freeze({
    globalRoleRequired: true,
    quantifier: rule.quantifier,
    scopeSource: `body.${rule.scopeBodyPath}`,
    source: `body.${rule.bodyPath}`,
  });
}

function requireWebhookAuthorizationRule(value, operationId) {
  if (operationId === "createWebhook") {
    return requireAllBodyDomainsAuthorizationRule(value, operationId, "configured-webhook");
  }
  const label = `Packaged ${operationId} authorization metadata`;
  const rule = requireObject(value, label);
  const roles = requireObject(rule.roles, `${label} roles`);
  requireString(roles.global, `${label} global role`);
  const domainRole = requireString(roles.domain, `${label} domain role`);
  if (!domainRole.includes("{domain}")) {
    throw new TypeError(`${label} domain role must contain the {domain} placeholder.`);
  }
  if (
    rule.kind !== "existing_and_new_domains" ||
    rule.resource !== "webhook" ||
    rule.resourceIdParameter !== "webhook_id" ||
    rule.existingPath !== "domains" ||
    rule.newBodyPath !== "domains" ||
    rule.scopeBodyPath !== "scope" ||
    rule.globalValue !== "global" ||
    rule.quantifier !== "every" ||
    rule.transition !== "global_scope_requires_global_role"
  ) {
    throw new TypeError(
      `${label} must authorize existing and new domains and require the global role for global transitions.`,
    );
  }
  return Object.freeze({
    existingSource: `existing.${rule.existingPath}`,
    globalRoleRequired: true,
    newSource: `body.${rule.newBodyPath}`,
    quantifier: rule.quantifier,
    scopeSource: `body.${rule.scopeBodyPath}`,
  });
}

function assertWebhookMappings(profile, authorization) {
  const mappings = requireLifecycleMappings(
    profile,
    webhookOperationIds,
    "webhooks",
    "getWebhooks",
    "configured-webhook",
  );
  const authorizationRegistry = requireObject(authorization, "Packaged authorization registry");
  return Object.freeze({
    ...mappings,
    authorization: Object.freeze({
      create: requireWebhookAuthorizationRule(authorizationRegistry.createWebhook, "createWebhook"),
      update: requireWebhookAuthorizationRule(authorizationRegistry.updateWebhook, "updateWebhook"),
    }),
  });
}

function requireControlledDomainList(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${label} must contain at least one domain.`);
  }
  const normalized = value.map((domain, index) =>
    requireString(domain, `${label} entry ${index}`).toLowerCase(),
  );
  if (
    normalized.some(
      (domain) =>
        domain.trim() !== domain || domain === "" || domain.includes("@") || domain.includes(","),
    ) ||
    new Set(normalized).size !== normalized.length
  ) {
    throw new TypeError(`${label} must contain distinct domain names.`);
  }
  return Object.freeze(normalized);
}

function requireControlledWebhookDomains(value) {
  const controlledDomains = requireObject(value, "Controlled configured-webhook domains");
  const existing = requireControlledDomainList(
    controlledDomains.existing,
    "Existing controlled webhook domains",
  );
  const newlySupplied = requireControlledDomainList(
    controlledDomains.newlySupplied,
    "Newly supplied controlled webhook domains",
  );
  if (newlySupplied.some((domain) => existing.includes(domain))) {
    throw new TypeError("Existing and newly supplied controlled webhook domains must be distinct.");
  }
  return Object.freeze({ existing, newlySupplied });
}

function requireWebhookRequest(value, label, expectedDomains, requiredKeys) {
  const request = requireObject(value, label);
  for (const key of requiredKeys) requireString(request[key], `${label} ${key}`);
  if (request.scope !== "scoped") {
    throw new TypeError(`${label} scope must be scoped.`);
  }
  requireExactDomains(request.domains, expectedDomains, `${label} domains`);
  return Object.freeze({ ...request, domains: Object.freeze([...expectedDomains]) });
}

function requireExactDomains(value, expectedDomains, label) {
  if (!Array.isArray(value) || value.length !== expectedDomains.length) {
    throw new TypeError(`${label} must contain every controlled domain.`);
  }
  const actual = value.map((domain, index) =>
    requireString(domain, `${label} entry ${index}`).toLowerCase(),
  );
  if (
    new Set(actual).size !== actual.length ||
    expectedDomains.some((domain) => !actual.includes(domain))
  ) {
    throw new TypeError(`${label} must contain every controlled domain.`);
  }
  return Object.freeze(actual);
}

function requireWebhookResult(value, webhookId, scope, expectedDomains, label) {
  const result = requireObject(value, label);
  if (requireString(result.id, `${label} id`) !== webhookId) {
    throw new TypeError(`${label} returned the wrong configured webhook.`);
  }
  if (result.scope !== scope) {
    throw new TypeError(`${label} returned the wrong configured-webhook scope.`);
  }
  requireExactDomains(result.domains, expectedDomains, `${label} domains`);
  return result;
}

/**
 * Build the five configured-webhook lifecycle scenarios. The update primary
 * covers existing associations, new domains, scoped clearing, and the
 * global-scope authorization transition without reporting domain values.
 */
export function createWebhookScenarioRegistry({
  profile,
  client,
  authorization,
  controlledDomains,
  createRequest,
  updateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = assertWebhookMappings(profile, authorization);
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Configured-webhook ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getWebhooks"),
    iterate: requireMappedClientMethod(
      client,
      mappings.iterator,
      "Configured-webhook iterator scenario",
    ),
    create: mappedOperation("createWebhook"),
    get: mappedOperation("getWebhook"),
    update: mappedOperation("updateWebhook"),
    delete: mappedOperation("deleteWebhook"),
  });
  const domains = requireControlledWebhookDomains(controlledDomains);
  const createBody = requireWebhookRequest(
    createRequest,
    "Configured-webhook live create request",
    domains.existing,
    ["name", "url"],
  );
  const updateBody = requireWebhookRequest(
    updateRequest,
    "Configured-webhook live update request",
    domains.newlySupplied,
    [],
  );
  const pageParams = requireLivePagination(pagination, "Configured-webhook");

  let webhookId;
  const fixtureId = () => requireString(webhookId, "Configured-webhook fixture id");
  const scenarios = new Map([
    [
      "getWebhooks",
      {
        operationId: "getWebhooks",
        async run() {
          return runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "Configured-webhook",
          );
        },
      },
    ],
    [
      "createWebhook",
      {
        operationId: "createWebhook",
        async run({ cleanup }) {
          const result = requireObject(
            await methods.create(createBody),
            "Configured-webhook create scenario response",
          );
          const createdWebhookId = requireString(
            result.id,
            "Configured-webhook create scenario response id",
          );
          webhookId = createdWebhookId;
          cleanup.register("delete and verify configured-webhook fixture", async () => {
            try {
              await methods.delete(createdWebhookId);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              createdWebhookId,
              "Configured-webhook cleanup verification",
              "configured webhook",
            );
          });
          requireWebhookResult(
            result,
            createdWebhookId,
            "scoped",
            domains.existing,
            "Configured-webhook create scenario response",
          );
          requireString(result.secret, "Configured-webhook create scenario response secret");
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              scopedAuthorization: Object.freeze({
                controlled: true,
                domainsVerified: domains.existing.length,
                quantifier: mappings.authorization.create.quantifier,
                source: mappings.authorization.create.source,
              }),
              secretsReported: false,
            }),
          });
        },
      },
    ],
    [
      "getWebhook",
      {
        operationId: "getWebhook",
        async run() {
          const id = fixtureId();
          requireWebhookResult(
            await methods.get(id),
            id,
            "scoped",
            domains.existing,
            "Configured-webhook get scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              existingAssociationsVerified: domains.existing.length,
            }),
          });
        },
      },
    ],
    [
      "updateWebhook",
      {
        operationId: "updateWebhook",
        async run() {
          const id = fixtureId();
          requireWebhookResult(
            await methods.get(id),
            id,
            "scoped",
            domains.existing,
            "Configured-webhook existing-association authorization check",
          );
          requireWebhookResult(
            await methods.update(id, updateBody),
            id,
            "scoped",
            domains.newlySupplied,
            "Configured-webhook new-domain update response",
          );
          requireWebhookResult(
            await methods.update(id, { scope: "scoped", domains: [] }),
            id,
            "scoped",
            [],
            "Configured-webhook scoped-clearing response",
          );
          requireWebhookResult(
            await methods.update(id, { scope: "global" }),
            id,
            "global",
            [],
            "Configured-webhook global-transition response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              domainAuthorization: Object.freeze({
                existingAssociationsVerified: domains.existing.length,
                existingSource: mappings.authorization.update.existingSource,
                globalRoleRequired: mappings.authorization.update.globalRoleRequired,
                newDomainsVerified: domains.newlySupplied.length,
                newSource: mappings.authorization.update.newSource,
                quantifier: mappings.authorization.update.quantifier,
                scopeSource: mappings.authorization.update.scopeSource,
              }),
              globalTransitionVerified: true,
              scopedClearingVerified: true,
            }),
          });
        },
      },
    ],
    [
      "deleteWebhook",
      {
        operationId: "deleteWebhook",
        async run() {
          const id = fixtureId();
          await methods.delete(id);
          await requireResourceAbsent(
            methods.get,
            id,
            "Configured-webhook delete scenario verification",
            "configured webhook",
          );
          return Object.freeze({ evidence: Object.freeze({ deleted: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute configured-webhook scenarios in lifecycle order and always drain cleanup. */
export function runWebhookLiveScenarios(registry) {
  return runLiveScenarios(registry, webhookOperationIds, "getWebhooks", "Configured-webhook");
}

function assertSMTPCredentialMappings(profile, authorization) {
  const mappings = requireLifecycleMappings(
    profile,
    smtpCredentialOperationIds,
    "smtpCredentials",
    "getSMTPCredentials",
    "SMTP credential",
  );
  const authorizationRegistry = requireObject(authorization, "Packaged authorization registry");
  return Object.freeze({
    ...mappings,
    authorization: requireAllBodyDomainsAuthorizationRule(
      authorizationRegistry.createSMTPCredential,
      "createSMTPCredential",
      "SMTP credential",
    ),
  });
}

function requireScopedSMTPCredentialRequest(value, expectedDomains) {
  const label = "Scoped SMTP-credential live create request";
  const request = requireObject(value, label);
  requireString(request.name, `${label} name`);
  if (request.scope !== "scoped") {
    throw new TypeError(`${label} scope must be scoped.`);
  }
  requireExactDomains(request.domains, expectedDomains, `${label} domains`);
  return Object.freeze({ ...request, domains: Object.freeze([...expectedDomains]) });
}

function requireGlobalSMTPCredentialRequest(value, expectedDomains) {
  const label = "Global SMTP-credential live create request";
  const request = requireObject(value, label);
  requireString(request.name, `${label} name`);
  if (request.scope !== "global") {
    throw new TypeError(`${label} scope must be global.`);
  }
  requireExactDomains(request.domains, expectedDomains, `${label} domains`);
  return Object.freeze({ ...request, domains: Object.freeze([...expectedDomains]) });
}

function requireSMTPCredentialResult(value, credentialId, scope, expectedDomains, label) {
  const result = requireObject(value, label);
  if (requireString(result.id, `${label} id`) !== credentialId) {
    throw new TypeError(`${label} returned the wrong SMTP credential.`);
  }
  if (result.scope !== scope) {
    throw new TypeError(`${label} returned the wrong SMTP-credential scope.`);
  }
  requireExactDomains(result.domains, expectedDomains, `${label} domains`);
  return result;
}

/**
 * Build the four SMTP-credential lifecycle scenarios. The create primary
 * verifies scoped authorization and the API's accepted-but-ignored global
 * domains behavior without retaining either one-time password.
 */
export function createSMTPCredentialScenarioRegistry({
  profile,
  client,
  authorization,
  controlledDomains,
  scopedCreateRequest,
  globalCreateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = assertSMTPCredentialMappings(profile, authorization);
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `SMTP credential ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getSMTPCredentials"),
    iterate: requireMappedClientMethod(
      client,
      mappings.iterator,
      "SMTP credential iterator scenario",
    ),
    create: mappedOperation("createSMTPCredential"),
    get: mappedOperation("getSMTPCredential"),
    delete: mappedOperation("deleteSMTPCredential"),
  });
  const domains = requireControlledDomainList(
    controlledDomains,
    "Controlled SMTP-credential domains",
  );
  const scopedCreateBody = requireScopedSMTPCredentialRequest(scopedCreateRequest, domains);
  const globalCreateBody = requireGlobalSMTPCredentialRequest(globalCreateRequest, domains);
  const pageParams = requireLivePagination(pagination, "SMTP credential");

  let scopedCredentialId;
  const fixtureId = () => requireString(scopedCredentialId, "Scoped SMTP-credential fixture id");
  const registerCleanup = (cleanup, credentialId, label) => {
    cleanup.register(label, async () => {
      try {
        await methods.delete(credentialId);
      } catch (error) {
        if (!isNotFoundError(error)) throw error;
      }
      await requireResourceAbsent(
        methods.get,
        credentialId,
        "SMTP-credential cleanup verification",
        "SMTP credential",
      );
    });
  };
  const scenarios = new Map([
    [
      "getSMTPCredentials",
      {
        operationId: "getSMTPCredentials",
        async run() {
          return runListIteratorScenario(
            methods.list,
            methods.iterate,
            pageParams,
            "SMTP credential",
          );
        },
      },
    ],
    [
      "createSMTPCredential",
      {
        operationId: "createSMTPCredential",
        async run({ cleanup }) {
          const scopedResult = requireObject(
            await methods.create(scopedCreateBody),
            "Scoped SMTP-credential create scenario response",
          );
          const createdScopedId = requireString(
            scopedResult.id,
            "Scoped SMTP-credential create scenario response id",
          );
          scopedCredentialId = createdScopedId;
          registerCleanup(
            cleanup,
            createdScopedId,
            "delete and verify scoped SMTP-credential fixture",
          );
          requireSMTPCredentialResult(
            scopedResult,
            createdScopedId,
            "scoped",
            domains,
            "Scoped SMTP-credential create scenario response",
          );
          requireString(
            scopedResult.password,
            "Scoped SMTP-credential create scenario response password",
          );

          const globalResult = requireObject(
            await methods.create(globalCreateBody),
            "Global SMTP-credential create scenario response",
          );
          const createdGlobalId = requireString(
            globalResult.id,
            "Global SMTP-credential create scenario response id",
          );
          registerCleanup(
            cleanup,
            createdGlobalId,
            "delete and verify global SMTP-credential fixture",
          );
          requireSMTPCredentialResult(
            globalResult,
            createdGlobalId,
            "global",
            [],
            "Global SMTP-credential create scenario response",
          );
          requireString(
            globalResult.password,
            "Global SMTP-credential create scenario response password",
          );
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: 2,
              globalAuthorization: Object.freeze({
                domainsSupplied: domains.length,
                globalRoleRequired: mappings.authorization.globalRoleRequired,
                scopeSource: mappings.authorization.scopeSource,
                suppliedDomainsIgnored: true,
              }),
              scopedAuthorization: Object.freeze({
                controlled: true,
                domainsVerified: domains.length,
                quantifier: mappings.authorization.quantifier,
                source: mappings.authorization.source,
              }),
              secretsReported: false,
            }),
          });
        },
      },
    ],
    [
      "getSMTPCredential",
      {
        operationId: "getSMTPCredential",
        async run() {
          const id = fixtureId();
          requireSMTPCredentialResult(
            await methods.get(id),
            id,
            "scoped",
            domains,
            "SMTP-credential get scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({ scopedDomainsVerified: domains.length }),
          });
        },
      },
    ],
    [
      "deleteSMTPCredential",
      {
        operationId: "deleteSMTPCredential",
        async run() {
          const id = fixtureId();
          await methods.delete(id);
          await requireResourceAbsent(
            methods.get,
            id,
            "SMTP-credential delete scenario verification",
            "SMTP credential",
          );
          return Object.freeze({ evidence: Object.freeze({ deleted: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute SMTP-credential scenarios in lifecycle order and always drain cleanup. */
export function runSMTPCredentialLiveScenarios(registry) {
  return runLiveScenarios(
    registry,
    smtpCredentialOperationIds,
    "getSMTPCredentials",
    "SMTP credential",
  );
}

function assertAccountMappings(profile) {
  const expected = new Set(accountOperationIds);
  const actual = profile.operations.filter(({ facade }) => facade === "accounts");
  const actualIds = new Set(actual.map(({ operationId }) => operationId));
  const missing = accountOperationIds.filter((operationId) => !actualIds.has(operationId));
  const orphaned = actual
    .map(({ operationId }) => operationId)
    .filter((operationId) => !expected.has(operationId));
  const iterators = profile.iterators.filter(({ facade }) => facade === "accounts");
  if (
    actual.length !== accountOperationIds.length ||
    missing.length > 0 ||
    orphaned.length > 0 ||
    iterators.length > 0
  ) {
    throw new TypeError(
      `Packaged account operation mismatch: missing ${JSON.stringify(missing)}, orphaned ${JSON.stringify(orphaned)}, iterators ${iterators.length}.`,
    );
  }
  return Object.freeze({
    operations: new Map(actual.map((mapping) => [mapping.operationId, mapping])),
  });
}

function requireDisposableAccountId(client, disposableAccountId) {
  const liveClient = requireObject(client, "Live client");
  const expected = requireString(disposableAccountId, "Disposable parent account id");
  if (requireString(liveClient.accountId, "Live client accountId") !== expected) {
    throw new TypeError("Live client must be bound to the disposable parent account.");
  }
  return expected;
}

function requireMemberRequest(value, disposableMailbox) {
  const request = requireObject(value, "Account-member live add request");
  const email = requireString(request.email, "Account-member live add request email");
  const mailbox = requireString(disposableMailbox, "Disposable member mailbox");
  if (email.toLowerCase() !== mailbox.toLowerCase() || !email.includes("@")) {
    throw new TypeError("Account-member live add request must use the disposable member mailbox.");
  }
  if (!["Administrator", "Developer", "Analyst", "Billing Manager"].includes(request.role)) {
    throw new TypeError("Account-member live add request role is invalid.");
  }
  if (request.name !== undefined) {
    requireString(request.name, "Account-member live add request name");
  }
  return Object.freeze({ ...request });
}

function requireAccountMutation(value) {
  const request = requireObject(value, "Account live update request");
  const suppliedFields = Object.keys(request);
  const unexpected = suppliedFields.filter((field) => !mutableAccountFields.includes(field));
  if (suppliedFields.length === 0 || unexpected.length > 0) {
    throw new TypeError(
      `Account live update request must contain mutable account fields only; unexpected ${JSON.stringify(unexpected)}.`,
    );
  }
  for (const field of suppliedFields) {
    if (request[field] === undefined || request[field] === null) {
      throw new TypeError(`Account live update request ${field} must be restorable.`);
    }
  }
  return Object.freeze({ ...request });
}

function requireMutableAccountState(value, expectedAccountId, label) {
  const account = requireObject(value, label);
  if (requireString(account.id, `${label} id`) !== expectedAccountId) {
    throw new TypeError(`${label} returned the wrong account.`);
  }
  const state = {};
  for (const field of mutableAccountFields) {
    const fieldValue = account[field];
    if (
      !(
        fieldValue === undefined ||
        fieldValue === null ||
        typeof fieldValue === "string" ||
        typeof fieldValue === "boolean" ||
        (typeof fieldValue === "number" && Number.isInteger(fieldValue))
      )
    ) {
      throw new TypeError(`${label} ${field} must be present and restorable.`);
    }
    state[field] = fieldValue;
  }
  return Object.freeze(state);
}

function requireAccountFields(value, expectedAccountId, expected, label) {
  const account = requireObject(value, label);
  if (requireString(account.id, `${label} id`) !== expectedAccountId) {
    throw new TypeError(`${label} returned the wrong account.`);
  }
  for (const [field, expectedValue] of Object.entries(expected)) {
    if (account[field] !== expectedValue) {
      throw new TypeError(`${label} did not preserve ${field}.`);
    }
  }
  return account;
}

function requireAccountMembers(value, expectedAccountId, label) {
  const response = requireObject(value, label);
  if (response.object !== "list" || !Array.isArray(response.data)) {
    throw new TypeError(`${label} must contain account-member data.`);
  }
  for (const [index, entry] of response.data.entries()) {
    const member = requireObject(entry, `${label} member ${index}`);
    if (
      requireString(member.account_id, `${label} member ${index} account_id`) !== expectedAccountId
    ) {
      throw new TypeError(`${label} returned a member from another account.`);
    }
    requireString(member.user_id, `${label} member ${index} user_id`);
  }
  return response;
}

/**
 * Build account and member scenarios for one explicitly identified disposable
 * parent account. Restoration and member removal are registered before any
 * later validation that could fail.
 */
export function createAccountScenarioRegistry({
  profile,
  client,
  disposableAccountId,
  disposableMailbox,
  updateRequest,
  memberRequest,
}) {
  const mappings = assertAccountMappings(profile);
  const accountId = requireDisposableAccountId(client, disposableAccountId);
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Account ${operationId} scenario`,
    );
  const methods = Object.freeze({
    get: mappedOperation("getAccount"),
    update: mappedOperation("updateAccount"),
    listMembers: mappedOperation("getAccountMembers"),
    addMember: mappedOperation("addAccountMember"),
    removeMember: mappedOperation("removeAccountMember"),
  });
  const updateBody = requireAccountMutation(updateRequest);
  const addBody = requireMemberRequest(memberRequest, disposableMailbox);
  let memberId;

  const scenarios = new Map([
    [
      "getAccount",
      {
        operationId: "getAccount",
        async run() {
          requireMutableAccountState(
            await methods.get(),
            accountId,
            "Account get scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateAccount",
      {
        operationId: "updateAccount",
        async run({ cleanup }) {
          const priorState = requireMutableAccountState(
            await methods.get(),
            accountId,
            "Account prior-state capture",
          );
          const restorationBody = Object.freeze(
            Object.fromEntries(
              Object.keys(updateBody).map((field) => {
                const priorValue = priorState[field];
                if (priorValue === undefined || priorValue === null) {
                  throw new TypeError(
                    `Account prior-state capture ${field} cannot be restored by the update operation.`,
                  );
                }
                return [field, priorValue];
              }),
            ),
          );
          if (
            Object.entries(updateBody).every(
              ([field, updatedValue]) => priorState[field] === updatedValue,
            )
          ) {
            throw new TypeError("Account live update request must change the prior account state.");
          }
          cleanup.register("restore and verify disposable parent account", async () => {
            await methods.update(restorationBody);
            requireAccountFields(
              await methods.get(),
              accountId,
              priorState,
              "Account restoration verification",
            );
          });
          requireAccountFields(
            await methods.update(updateBody),
            accountId,
            updateBody,
            "Account update scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              priorStateCaptured: mutableAccountFields.length,
              restorationRegistered: true,
              updatedFields: Object.keys(updateBody).length,
            }),
          });
        },
      },
    ],
    [
      "getAccountMembers",
      {
        operationId: "getAccountMembers",
        async run() {
          const response = requireAccountMembers(
            await methods.listMembers(),
            accountId,
            "Account-member list scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({ membersObserved: response.data.length }),
          });
        },
      },
    ],
    [
      "addAccountMember",
      {
        operationId: "addAccountMember",
        async run({ cleanup }) {
          // Registered BEFORE the add call, closing over a box the response
          // fills. Registering after the response validated left a window —
          // the add lands on the wire, a response-shape check throws, and the
          // member is orphaned with no cleanup to remove it. The member list
          // exposes no email, so a leaked member cannot be found again by
          // this suite; it must not lose the id it was given. A `null` box
          // means the add never returned: nothing to remove.
          const createdMember = { id: null };
          cleanup.register("remove and verify disposable account member", async () => {
            if (createdMember.id === null) return;
            try {
              await methods.removeMember(createdMember.id);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            const members = requireAccountMembers(
              await methods.listMembers(),
              accountId,
              "Account-member cleanup verification",
            );
            if (members.data.some(({ user_id: userId }) => userId === createdMember.id)) {
              throw new TypeError("Account-member cleanup verification found the member.");
            }
          });
          const result = requireObject(
            await methods.addMember(addBody),
            "Account-member add scenario response",
          );
          // Capture the id before any validation that can throw.
          if (typeof result.user_id === "string" && result.user_id !== "") {
            createdMember.id = result.user_id;
          }
          const createdMemberId = requireString(
            result.user_id,
            "Account-member add scenario response user_id",
          );
          memberId = createdMemberId;
          if (result.account_id !== accountId || result.role !== addBody.role) {
            throw new TypeError("Account-member add scenario returned the wrong relationship.");
          }
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              disposableMailboxUsed: true,
              invitationDataReported: false,
            }),
          });
        },
      },
    ],
    [
      "removeAccountMember",
      {
        operationId: "removeAccountMember",
        async run() {
          const id = requireString(memberId, "Disposable account-member fixture id");
          await methods.removeMember(id);
          const members = requireAccountMembers(
            await methods.listMembers(),
            accountId,
            "Account-member removal verification",
          );
          if (members.data.some(({ user_id: userId }) => userId === id)) {
            throw new TypeError("Account-member removal verification found the member.");
          }
          return Object.freeze({ evidence: Object.freeze({ removed: true }) });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute account and member scenarios in dependency order and always drain cleanup. */
export function runAccountLiveScenarios(registry) {
  return runLiveScenarios(registry, accountOperationIds, null, "Account");
}

function requireDisposableSuppressionRequest(value, disposableDomain, label) {
  const request = requireObject(value, label);
  const email = requireString(request.email, `${label} email`);
  if (
    email.indexOf("@") < 1 ||
    email.lastIndexOf("@") === email.length - 1 ||
    requireString(request.domain, `${label} domain`) !== disposableDomain
  ) {
    throw new TypeError(`${label} must use an email and the disposable suppression domain.`);
  }
  const expiresAt = requireString(request.expires_at, `${label} expires_at`);
  if (!Number.isFinite(Date.parse(expiresAt))) {
    throw new TypeError(`${label} expires_at must be an RFC 3339 date-time.`);
  }
  if (request.reason !== undefined) requireString(request.reason, `${label} reason`);
  return Object.freeze({ ...request, email, domain: disposableDomain, expires_at: expiresAt });
}

function requireSuppressionList(value, label) {
  const response = requireObject(value, label);
  if (response.object !== "list" || !Array.isArray(response.data)) {
    throw new TypeError(`${label} must contain suppression data.`);
  }
  requireObject(response.pagination, `${label} pagination`);
  return response;
}

function matchesSuppression(entry, target, label) {
  const suppression = requireObject(entry, label);
  return suppression.email === target.email && suppression.domain === target.domain;
}

function requireCreatedSuppression(value, target, label) {
  const response = requireObject(value, label);
  if (response.object !== "list" || !Array.isArray(response.data)) {
    throw new TypeError(`${label} must contain created suppression data.`);
  }
  const created = response.data.find((entry, index) =>
    matchesSuppression(entry, target, `${label} suppression ${index}`),
  );
  if (created === undefined) {
    throw new TypeError(`${label} did not return the disposable suppression.`);
  }
  requireString(created.id, `${label} suppression id`);
  return response;
}

async function requireSuppressionAbsent(list, target, label) {
  const response = requireSuppressionList(
    await list({ email: target.email, domain: target.domain, limit: 1 }),
    label,
  );
  if (
    response.data.some((entry, index) =>
      matchesSuppression(entry, target, `${label} suppression ${index}`),
    )
  ) {
    throw new TypeError(`${label} found the disposable suppression.`);
  }
}

/**
 * Build the suppression lifecycle from two domain-scoped disposable records.
 * Every create is followed immediately by cleanup registration, before its
 * response is validated.
 */
export function createSuppressionScenarioRegistry({
  profile,
  client,
  disposableDomain,
  createRequest,
  wipeCreateRequest,
  pagination = { limit: 1 },
}) {
  const mappings = requireLifecycleMappings(
    profile,
    suppressionOperationIds,
    "suppressions",
    "getSuppressions",
    "suppression",
  );
  const domain = requireString(disposableDomain, "Disposable suppression domain");
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Suppression ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("getSuppressions"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Suppression iterator scenario"),
    create: mappedOperation("createSuppression"),
    delete: mappedOperation("deleteSuppression"),
    wipe: mappedOperation("deleteAllSuppressions"),
  });
  const createBody = requireDisposableSuppressionRequest(
    createRequest,
    domain,
    "Suppression live create request",
  );
  const wipeCreateBody = requireDisposableSuppressionRequest(
    wipeCreateRequest,
    domain,
    "Suppression live wipe fixture request",
  );
  if (createBody.email.toLowerCase() === wipeCreateBody.email.toLowerCase()) {
    throw new TypeError("Suppression create and wipe fixtures must use different emails.");
  }
  const pageParams = requireLivePagination(pagination, "Suppression");
  const deleteParams = (target) => Object.freeze({ email: target.email, domain: target.domain });
  const registerCleanup = (cleanup, target, label) => {
    cleanup.register(label, async () => {
      try {
        await methods.delete(deleteParams(target));
      } catch (error) {
        if (!isNotFoundError(error)) throw error;
      }
      await requireSuppressionAbsent(methods.list, target, "Suppression cleanup verification");
    });
  };

  const scenarios = new Map([
    [
      "getSuppressions",
      {
        operationId: "getSuppressions",
        async run() {
          return runListIteratorScenario(methods.list, methods.iterate, pageParams, "Suppression");
        },
      },
    ],
    [
      "createSuppression",
      {
        operationId: "createSuppression",
        async run({ cleanup }) {
          const result = await methods.create(createBody);
          registerCleanup(cleanup, createBody, "delete and verify disposable suppression fixture");
          requireCreatedSuppression(result, createBody, "Suppression create scenario response");
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              disposableDataUsed: true,
            }),
          });
        },
      },
    ],
    [
      "deleteSuppression",
      {
        operationId: "deleteSuppression",
        async run() {
          await methods.delete(deleteParams(createBody));
          await requireSuppressionAbsent(
            methods.list,
            createBody,
            "Suppression delete scenario verification",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
    [
      "deleteAllSuppressions",
      {
        operationId: "deleteAllSuppressions",
        async run({ cleanup }) {
          const result = await methods.create(wipeCreateBody);
          registerCleanup(
            cleanup,
            wipeCreateBody,
            "delete and verify disposable wipe suppression fixture",
          );
          requireCreatedSuppression(
            result,
            wipeCreateBody,
            "Suppression wipe fixture create response",
          );
          await methods.wipe({ domain });
          await requireSuppressionAbsent(
            methods.list,
            wipeCreateBody,
            "Suppression wipe scenario verification",
          );
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              cleanupVerified: true,
              domainScoped: true,
            }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute suppression scenarios in lifecycle order and always drain cleanup. */
export function runSuppressionLiveScenarios(registry) {
  return runLiveScenarios(registry, suppressionOperationIds, "getSuppressions", "Suppression");
}

function requireNonNegativeSafeInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative safe integer.`);
  }
  return value;
}

function requireSubAccountCredit(value, label) {
  requireNonNegativeSafeInteger(value, label);
  if (value > 1_000_000_000) {
    throw new TypeError(`${label} must not exceed 1000000000.`);
  }
  return value;
}

function requireSubAccountCreateRequest(value) {
  const request = requireObject(value, "Sub-account live create request");
  const unexpected = Object.keys(request).filter(
    (field) => !["monthly_credit", "name", "website"].includes(field),
  );
  if (unexpected.length > 0) {
    throw new TypeError(
      `Sub-account live create request contains unexpected fields ${JSON.stringify(unexpected)}.`,
    );
  }
  const name = requireString(request.name, "Sub-account live create request name");
  const website = requireString(request.website, "Sub-account live create request website");
  if (request.monthly_credit !== undefined) {
    requireSubAccountCredit(
      request.monthly_credit,
      "Sub-account live create request monthly_credit",
    );
  }
  return Object.freeze({ ...request, name, website });
}

function requireSubAccountUpdateRequest(value, createBody) {
  const request = requireObject(value, "Sub-account live update request");
  const fields = Object.keys(request);
  const unexpected = fields.filter(
    (field) => !["monthly_credit", "name", "website"].includes(field),
  );
  if (fields.length === 0 || unexpected.length > 0) {
    throw new TypeError(
      `Sub-account live update request must contain editable fields only; unexpected ${JSON.stringify(unexpected)}.`,
    );
  }
  for (const field of fields) {
    const fieldValue = request[field];
    if (fieldValue === undefined || fieldValue === null) {
      throw new TypeError(`Sub-account live update request ${field} must be non-null.`);
    }
    if (field === "monthly_credit") {
      requireSubAccountCredit(fieldValue, "Sub-account live update request monthly_credit");
    } else {
      requireString(fieldValue, `Sub-account live update request ${field}`);
    }
  }
  if (fields.every((field) => request[field] === createBody[field])) {
    throw new TypeError("Sub-account live update request must change the created sub account.");
  }
  return Object.freeze({ ...request });
}

function requireSubAccountResult(value, expectedId, expectedParentId, label) {
  const result = requireObject(value, label);
  if (
    result.object !== "sub_account" ||
    requireString(result.id, `${label} id`) !== expectedId ||
    requireString(result.parent_account_id, `${label} parent_account_id`) !== expectedParentId
  ) {
    throw new TypeError(`${label} returned the wrong sub account.`);
  }
  requireString(result.name, `${label} name`);
  requireString(result.website, `${label} website`);
  requireString(result.created_at, `${label} created_at`);
  requireSubAccountCredit(result.monthly_credit, `${label} monthly_credit`);
  requireNonNegativeSafeInteger(result.domain_count, `${label} domain_count`);
  requireNonNegativeSafeInteger(result.member_count, `${label} member_count`);
  if (!["active", "deleted", "parent-suspended", "suspended"].includes(result.status)) {
    throw new TypeError(`${label} status is invalid.`);
  }
  if (result.last_activity_at !== null) {
    requireString(result.last_activity_at, `${label} last_activity_at`);
  }
  return result;
}

function requireSubAccountFields(result, expected, label) {
  for (const [field, expectedValue] of Object.entries(expected)) {
    if (result[field] !== expectedValue) {
      throw new TypeError(`${label} did not preserve ${field}.`);
    }
  }
  return result;
}

function requireSubAccountStatus(result, expectedStatus, label) {
  if (result.status !== expectedStatus) {
    throw new TypeError(`${label} status must be ${expectedStatus}.`);
  }
  return result;
}

function requireUsageBreakdown(value, label, requireIdentity = false) {
  const breakdown = requireObject(value, label);
  requireNonNegativeSafeInteger(breakdown.reception_count, `${label} reception_count`);
  if (
    typeof breakdown.allocated_cost !== "number" ||
    !Number.isFinite(breakdown.allocated_cost) ||
    breakdown.allocated_cost < 0
  ) {
    throw new TypeError(`${label} allocated_cost must be a non-negative finite number.`);
  }
  if (requireIdentity) {
    requireString(breakdown.account_id, `${label} account_id`);
    if (breakdown.name !== undefined) requireString(breakdown.name, `${label} name`);
  }
  return breakdown;
}

function requireSubAccountUsage(value, expectedParentId, label) {
  const response = requireObject(value, label);
  const billingPeriod = requireObject(response.billing_period, `${label} billing_period`);
  for (const field of ["start", "end"]) {
    const dateTime = requireString(billingPeriod[field], `${label} billing_period ${field}`);
    if (!Number.isFinite(Date.parse(dateTime))) {
      throw new TypeError(`${label} billing_period ${field} must be an RFC 3339 date-time.`);
    }
  }
  requireString(response.currency, `${label} currency`);
  requireString(response.allocation_note, `${label} allocation_note`);
  if (response.allocation_method !== "proportional") {
    throw new TypeError(`${label} allocation_method must be proportional.`);
  }
  const parent = requireUsageBreakdown(response.parent, `${label} parent`, true);
  if (parent.account_id !== expectedParentId) {
    throw new TypeError(`${label} returned usage for the wrong parent account.`);
  }
  if (!Array.isArray(response.sub_accounts)) {
    throw new TypeError(`${label} sub_accounts must be an array.`);
  }
  for (const [index, entry] of response.sub_accounts.entries()) {
    const breakdown = requireUsageBreakdown(entry, `${label} sub_account ${index}`, true);
    requireString(breakdown.name, `${label} sub_account ${index} name`);
  }
  requireUsageBreakdown(response.removed_sub_accounts, `${label} removed_sub_accounts`);
  requireUsageBreakdown(response.total, `${label} total`);
  return response;
}

function requireSubAccountSuspendRequest(value) {
  const request = requireObject(value, "Sub-account live suspend request");
  const fields = Object.keys(request);
  if (fields.length !== 1 || fields[0] !== "reason") {
    throw new TypeError("Sub-account live suspend request must contain only reason.");
  }
  const reason = requireString(request.reason, "Sub-account live suspend request reason");
  if (reason.length > 500) {
    throw new TypeError("Sub-account live suspend request reason must not exceed 500 characters.");
  }
  return Object.freeze({ reason });
}

/**
 * Build the parent sub-account lifecycle around one disposable child. Cleanup
 * is registered as soon as the created child ID is available, before the
 * response's remaining fields are validated.
 */
export function createSubAccountScenarioRegistry({
  profile,
  client,
  createRequest,
  updateRequest,
  suspendRequest,
  absentDomain,
  pagination = { limit: 1 },
}) {
  const mappings = requireLifecycleMappings(
    profile,
    subAccountOperationIds,
    "subAccounts",
    "listSubAccounts",
    "sub-account",
  );
  const liveClient = requireObject(client, "Live client");
  const parentAccountId = requireString(liveClient.accountId, "Live client accountId");
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Sub-account ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("listSubAccounts"),
    iterate: requireMappedClientMethod(client, mappings.iterator, "Sub-account iterator scenario"),
    create: mappedOperation("createSubAccount"),
    usage: mappedOperation("getSubAccountsUsage"),
    get: mappedOperation("getSubAccount"),
    update: mappedOperation("updateSubAccount"),
    delete: mappedOperation("deleteSubAccount"),
    suspend: mappedOperation("suspendSubAccount"),
    unsuspend: mappedOperation("unsuspendSubAccount"),
    unpauseDomain: mappedOperation("unpauseSubAccountDomain"),
  });
  const createBody = requireSubAccountCreateRequest(createRequest);
  const updateBody = requireSubAccountUpdateRequest(updateRequest, createBody);
  const suspendBody = requireSubAccountSuspendRequest(suspendRequest);
  const unpauseDomain = requireString(absentDomain, "Sub-account live unpause domain");
  const pageParams = requireLivePagination(pagination, "Sub-account");
  let subAccountId;
  const fixtureId = () => requireString(subAccountId, "Disposable sub-account fixture id");

  const scenarios = new Map([
    [
      "listSubAccounts",
      {
        operationId: "listSubAccounts",
        async run() {
          return runListIteratorScenario(methods.list, methods.iterate, pageParams, "Sub-account");
        },
      },
    ],
    [
      "createSubAccount",
      {
        operationId: "createSubAccount",
        async run({ cleanup }) {
          const result = requireObject(
            await methods.create(createBody),
            "Sub-account create scenario response",
          );
          const createdId = requireString(result.id, "Sub-account create scenario response id");
          subAccountId = createdId;
          cleanup.register("delete and verify disposable sub-account fixture", async () => {
            try {
              await methods.delete(createdId);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              methods.get,
              createdId,
              "Sub-account cleanup verification",
              "sub account",
            );
          });
          requireSubAccountFields(
            requireSubAccountStatus(
              requireSubAccountResult(
                result,
                createdId,
                parentAccountId,
                "Sub-account create scenario response",
              ),
              "active",
              "Sub-account create scenario response",
            ),
            createBody,
            "Sub-account create scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              cleanupRegistered: true,
              disposableDataReported: false,
              status: "active",
            }),
          });
        },
      },
    ],
    [
      "getSubAccountsUsage",
      {
        operationId: "getSubAccountsUsage",
        async run() {
          const response = requireSubAccountUsage(
            await methods.usage(),
            parentAccountId,
            "Sub-account usage scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              allocationMethod: "proportional",
              safeIntegersVerified: true,
              subAccountBuckets: response.sub_accounts.length,
            }),
          });
        },
      },
    ],
    [
      "getSubAccount",
      {
        operationId: "getSubAccount",
        async run() {
          requireSubAccountStatus(
            requireSubAccountResult(
              await methods.get(fixtureId()),
              fixtureId(),
              parentAccountId,
              "Sub-account get scenario response",
            ),
            "active",
            "Sub-account get scenario response",
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true, status: "active" }) });
        },
      },
    ],
    [
      "updateSubAccount",
      {
        operationId: "updateSubAccount",
        async run() {
          const id = fixtureId();
          requireSubAccountFields(
            requireSubAccountStatus(
              requireSubAccountResult(
                await methods.update(id, updateBody),
                id,
                parentAccountId,
                "Sub-account update scenario response",
              ),
              "active",
              "Sub-account update scenario response",
            ),
            updateBody,
            "Sub-account update scenario response",
          );
          return Object.freeze({
            evidence: Object.freeze({
              status: "active",
              updatedFields: Object.keys(updateBody).length,
            }),
          });
        },
      },
    ],
    [
      "suspendSubAccount",
      {
        operationId: "suspendSubAccount",
        async run() {
          const id = fixtureId();
          requireSubAccountStatus(
            requireSubAccountResult(
              await methods.suspend(id, suspendBody),
              id,
              parentAccountId,
              "Sub-account suspend scenario response",
            ),
            "suspended",
            "Sub-account suspend scenario response",
          );
          requireSubAccountStatus(
            requireSubAccountResult(
              await methods.get(id),
              id,
              parentAccountId,
              "Sub-account suspend verification",
            ),
            "suspended",
            "Sub-account suspend verification",
          );
          return Object.freeze({
            evidence: Object.freeze({ status: "suspended", transitionVerified: true }),
          });
        },
      },
    ],
    [
      "unsuspendSubAccount",
      {
        operationId: "unsuspendSubAccount",
        async run() {
          const id = fixtureId();
          requireSubAccountStatus(
            requireSubAccountResult(
              await methods.unsuspend(id),
              id,
              parentAccountId,
              "Sub-account unsuspend scenario response",
            ),
            "active",
            "Sub-account unsuspend scenario response",
          );
          requireSubAccountStatus(
            requireSubAccountResult(
              await methods.get(id),
              id,
              parentAccountId,
              "Sub-account unsuspend verification",
            ),
            "active",
            "Sub-account unsuspend verification",
          );
          return Object.freeze({
            evidence: Object.freeze({ status: "active", transitionVerified: true }),
          });
        },
      },
    ],
    [
      "unpauseSubAccountDomain",
      {
        operationId: "unpauseSubAccountDomain",
        async run() {
          // The disposable child owns no domain, so the API answers 404. Its own
          // "domain not found" body separates that from a server without the route.
          try {
            await methods.unpauseDomain(fixtureId(), unpauseDomain);
          } catch (error) {
            if (isNotFoundError(error) && error.body?.message === "domain not found") {
              return Object.freeze({
                evidence: Object.freeze({ absentDomainNotFound: true, status: 404 }),
              });
            }
            throw error;
          }
          throw new TypeError("Sub-account unpause scenario found a domain on the new child.");
        },
      },
    ],
    [
      "deleteSubAccount",
      {
        operationId: "deleteSubAccount",
        async run() {
          const id = fixtureId();
          await methods.delete(id);
          await requireResourceAbsent(
            methods.get,
            id,
            "Sub-account delete scenario verification",
            "sub account",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  const registry = createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
  disposableSubAccountIds.set(registry, fixtureId);
  return registry;
}

/** Execute the disposable child lifecycle and always drain registered cleanup. */
export function runSubAccountLiveScenarios(registry) {
  return runLiveScenarios(registry, subAccountOperationIds, "listSubAccounts", "Sub-account");
}

function isUnsupportedChildAPIKeyScope(scope) {
  return scope.startsWith("sub-accounts:") || scope.startsWith("sub-account-api-keys:");
}

function assertSupportedChildAPIKeyScopes(scopes, label) {
  const unsupported = scopes.filter(isUnsupportedChildAPIKeyScope);
  if (unsupported.length > 0) {
    throw new TypeError(
      `${label} cannot grant child credentials sub-account management authority.`,
    );
  }
}

function requireChildAPIKeyScopes(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${label} must contain at least one scope.`);
  }
  const scopes = value.map((scope, index) => requireString(scope, `${label} ${index}`));
  assertSupportedChildAPIKeyScopes(scopes, label);
  return Object.freeze(scopes);
}

function requireChildAPIKeyCreateRequest(value) {
  const label = "Child API-key live create request";
  const request = requireObject(value, label);
  const unexpected = Object.keys(request).filter(
    (field) => !["ip_allow_list", "label", "scopes"].includes(field),
  );
  if (unexpected.length > 0) {
    throw new TypeError(`${label} contains unexpected fields ${JSON.stringify(unexpected)}.`);
  }
  const body = requireAPIKeyCreateRequest(request, label);
  assertSupportedChildAPIKeyScopes(body.scopes, `${label} scopes`);
  return body;
}

function requireChildAPIKeyUpdateRequest(value, createBody) {
  const request = requireObject(value, "Child API-key live update request");
  const fields = Object.keys(request);
  const unexpected = fields.filter(
    (field) => !["ip_allow_list", "label", "scopes"].includes(field),
  );
  if (fields.length === 0 || unexpected.length > 0) {
    throw new TypeError(
      `Child API-key live update request must contain editable fields only; unexpected ${JSON.stringify(unexpected)}.`,
    );
  }
  const body = {};
  if (Object.hasOwn(request, "label")) {
    body.label =
      request.label === null
        ? null
        : requireString(request.label, "Child API-key live update request label");
  }
  if (Object.hasOwn(request, "scopes")) {
    body.scopes =
      request.scopes === null
        ? null
        : requireChildAPIKeyScopes(request.scopes, "Child API-key live update request scopes");
  }
  if (Object.hasOwn(request, "ip_allow_list")) {
    if (request.ip_allow_list === null) {
      body.ip_allow_list = null;
    } else if (!Array.isArray(request.ip_allow_list)) {
      throw new TypeError(
        "Child API-key live update request ip_allow_list must be an array or null.",
      );
    } else {
      body.ip_allow_list = Object.freeze(
        request.ip_allow_list.map((entry, index) =>
          requireString(entry, `Child API-key live update request ip_allow_list ${index}`),
        ),
      );
    }
  }
  const sameValue = (left, right) =>
    Array.isArray(left) && Array.isArray(right)
      ? left.length === right.length && left.every((entry, index) => entry === right[index])
      : left === right;
  const changedFields = fields.filter(
    (field) => body[field] !== null && !sameValue(body[field], createBody[field]),
  );
  if (changedFields.length === 0) {
    throw new TypeError("Child API-key live update request must change the created API key.");
  }
  return Object.freeze({
    body: Object.freeze(body),
    changedFields: Object.freeze(changedFields),
  });
}

function requireChildAPIKeyResult(value, subAccountId, label, expectedId) {
  const result = requireObject(value, label);
  const id = requireString(result.id, `${label} id`);
  if (
    result.object !== "api_key" ||
    result.account_id !== subAccountId ||
    (expectedId !== undefined && id !== expectedId)
  ) {
    throw new TypeError(`${label} returned the wrong child API key.`);
  }
  requireString(result.label, `${label} label`);
  const scopes = requireChildAPIKeyScopes(
    result.scopes.map((scope, index) => {
      const record = requireObject(scope, `${label} scope ${index}`);
      return record.scope;
    }),
    `${label} scopes`,
  );
  if (!Array.isArray(result.ip_allow_list)) {
    throw new TypeError(`${label} ip_allow_list must be an array.`);
  }
  const ipAllowList = Object.freeze(
    result.ip_allow_list.map((entry, index) =>
      requireString(entry, `${label} ip_allow_list ${index}`),
    ),
  );
  return Object.freeze({ id, ipAllowList, result, scopes });
}

function requireChildAPIKeyReadResult(value, subAccountId, label, expectedId) {
  const parsed = requireChildAPIKeyResult(value, subAccountId, label, expectedId);
  if (Object.hasOwn(parsed.result, "secret_key")) {
    throw new TypeError(`${label} must not expose the creation-only secret.`);
  }
  return parsed;
}

/**
 * Build the five child API-key scenarios beneath an already disposable child.
 * The parent client owns all nested-key mutations and cleanup. The one-time
 * secret is passed only to the child-client bootstrap factory.
 */
export function createSubAccountAPIKeyScenarioRegistry({
  profile,
  client,
  subAccountId,
  createChildClient,
  createRequest,
  updateRequest,
  pagination = { limit: 1 },
}) {
  if (typeof createChildClient !== "function") {
    throw new TypeError("Child API-key client factory must be a function.");
  }
  const childId = requireString(subAccountId, "Disposable sub-account id");
  const mappings = requireLifecycleMappings(
    profile,
    subAccountAPIKeyOperationIds,
    "subAccounts.apiKeys",
    "listSubAccountAPIKeys",
    "child API-key",
  );
  const mappedOperation = (operationId) =>
    requireMappedClientMethod(
      client,
      mappings.operations.get(operationId),
      `Child API-key ${operationId} scenario`,
    );
  const methods = Object.freeze({
    list: mappedOperation("listSubAccountAPIKeys"),
    iterate: requireMappedClientMethod(
      client,
      mappings.iterator,
      "Child API-key iterator scenario",
    ),
    create: mappedOperation("createSubAccountAPIKey"),
    get: mappedOperation("getSubAccountAPIKey"),
    update: mappedOperation("updateSubAccountAPIKey"),
    delete: mappedOperation("deleteSubAccountAPIKey"),
  });
  const createBody = requireChildAPIKeyCreateRequest(createRequest);
  const update = requireChildAPIKeyUpdateRequest(updateRequest, createBody);
  const pageParams = requireLivePagination(pagination, "Child API-key");
  let keyId;
  const fixtureId = () => requireString(keyId, "Disposable child API-key fixture id");
  const validateReadEntry = (entry, label) => requireChildAPIKeyReadResult(entry, childId, label);

  const scenarios = new Map([
    [
      "listSubAccountAPIKeys",
      {
        operationId: "listSubAccountAPIKeys",
        async run() {
          return runListIteratorScenario(
            (params) => methods.list(childId, params),
            (params) => methods.iterate(childId, params),
            pageParams,
            "Child API-key",
            validateReadEntry,
          );
        },
      },
    ],
    [
      "createSubAccountAPIKey",
      {
        operationId: "createSubAccountAPIKey",
        async run({ cleanup }) {
          const created = requireObject(
            await methods.create(childId, createBody),
            "Child API-key create scenario response",
          );
          const createdId = requireString(created.id, "Child API-key create scenario response id");
          keyId = createdId;
          cleanup.register("delete and verify disposable child API-key fixture", async () => {
            try {
              await methods.delete(childId, createdId);
            } catch (error) {
              if (!isNotFoundError(error)) throw error;
            }
            await requireResourceAbsent(
              (id) => methods.get(childId, id),
              createdId,
              "Child API-key cleanup verification",
              "child API key",
            );
          });
          const parsed = requireChildAPIKeyResult(
            created,
            childId,
            "Child API-key create scenario response",
            createdId,
          );
          const secret = requireString(
            parsed.result.secret_key,
            "Child API-key create scenario response secret",
          );
          const childClient = requireObject(
            createChildClient(secret, childId),
            "Bootstrapped child client",
          );
          if (childClient.accountId !== childId) {
            throw new TypeError(
              "Bootstrapped child client must use the disposable sub-account id.",
            );
          }
          const ping = requireMappedClientMethod(
            childClient,
            { facade: "client", method: "ping" },
            "Bootstrapped child client",
          );
          const response = requireObject(await ping(), "Bootstrapped child client ping response");
          requireString(response.message, "Bootstrapped child client ping response message");
          return Object.freeze({
            evidence: Object.freeze({
              bootstrapAuthenticated: true,
              cleanupRegistered: true,
              parentManaged: true,
              secretsReported: false,
              unsupportedAuthorityGranted: false,
            }),
          });
        },
      },
    ],
    [
      "getSubAccountAPIKey",
      {
        operationId: "getSubAccountAPIKey",
        async run() {
          const id = fixtureId();
          requireChildAPIKeyReadResult(
            await methods.get(childId, id),
            childId,
            "Child API-key get scenario response",
            id,
          );
          return Object.freeze({ evidence: Object.freeze({ matched: true }) });
        },
      },
    ],
    [
      "updateSubAccountAPIKey",
      {
        operationId: "updateSubAccountAPIKey",
        async run() {
          const id = fixtureId();
          const updated = requireChildAPIKeyReadResult(
            await methods.update(childId, id, update.body),
            childId,
            "Child API-key update scenario response",
            id,
          );
          for (const field of update.changedFields) {
            const expected = update.body[field];
            const actual =
              field === "scopes"
                ? updated.scopes
                : field === "ip_allow_list"
                  ? updated.ipAllowList
                  : updated.result[field];
            if (
              Array.isArray(expected)
                ? !(
                    Array.isArray(actual) &&
                    expected.length === actual.length &&
                    expected.every((entry, index) => entry === actual[index])
                  )
                : actual !== expected
            ) {
              throw new TypeError(`Child API-key update scenario did not preserve ${field}.`);
            }
          }
          return Object.freeze({
            evidence: Object.freeze({
              parentManaged: true,
              updatedFields: update.changedFields.length,
            }),
          });
        },
      },
    ],
    [
      "deleteSubAccountAPIKey",
      {
        operationId: "deleteSubAccountAPIKey",
        async run() {
          const id = fixtureId();
          await methods.delete(childId, id);
          await requireResourceAbsent(
            (key) => methods.get(childId, key),
            id,
            "Child API-key delete scenario verification",
            "child API key",
          );
          return Object.freeze({
            evidence: Object.freeze({ cleanupVerified: true, deleted: true }),
          });
        },
      },
    ],
  ]);

  return createScenarioRegistry(
    profile,
    profile.operations.map(({ operationId }) => scenarios.get(operationId) ?? { operationId }),
  );
}

/** Execute child API-key scenarios in lifecycle order and always drain cleanup. */
export function runSubAccountAPIKeyLiveScenarios(registry) {
  return runLiveScenarios(
    registry,
    subAccountAPIKeyOperationIds,
    "listSubAccountAPIKeys",
    "Child API-key",
  );
}

/**
 * Reuse the disposable sub-account from the parent lifecycle for child API-key
 * scenarios. Both lifecycles share one cleanup registry, and the parent delete
 * runs only after the nested key lifecycle has finished.
 */
export async function runSubAccountAndAPIKeyLiveScenarios(
  subAccountRegistry,
  createAPIKeyRegistry,
) {
  if (typeof createAPIKeyRegistry !== "function") {
    throw new TypeError("Child API-key scenario registry factory must be a function.");
  }
  const fixtureId = disposableSubAccountIds.get(subAccountRegistry);
  if (fixtureId === undefined) {
    throw new TypeError(
      "Combined child API-key scenarios require a disposable sub-account scenario registry.",
    );
  }

  const cleanup = createCleanupRegistry();
  const parentLifecycleIds = subAccountOperationIds.slice(0, -1);
  const parentLifecycle = await executeLiveScenarios(
    subAccountRegistry,
    parentLifecycleIds,
    "listSubAccounts",
    "Sub-account",
    cleanup,
  );
  let childLifecycle = null;
  let parentDelete = null;
  let lifecycleError;
  let lifecycleFailed = false;
  if (parentLifecycle.failure === null) {
    try {
      const childRegistry = createAPIKeyRegistry(fixtureId());
      childLifecycle = await executeLiveScenarios(
        childRegistry,
        subAccountAPIKeyOperationIds,
        "listSubAccountAPIKeys",
        "Child API-key",
        cleanup,
      );
      if (childLifecycle.failure === null) {
        parentDelete = await executeLiveScenarios(
          subAccountRegistry,
          ["deleteSubAccount"],
          null,
          "Sub-account",
          cleanup,
        );
      }
    } catch (error) {
      lifecycleFailed = true;
      lifecycleError = error;
    }
  }

  const parentExecution = mergeLiveExecutions(
    parentLifecycle,
    ...(parentDelete === null ? [] : [parentDelete]),
  );
  const operationFailure =
    parentExecution.failure !== null
      ? contextualizeLiveFailure(parentExecution.failure, { suite: "subAccounts" })
      : childLifecycle?.failure !== null && childLifecycle?.failure !== undefined
        ? contextualizeLiveFailure(childLifecycle.failure, { suite: "subAccounts.apiKeys" })
        : null;
  const failure = await drainLiveCleanup(cleanup, operationFailure);
  if (lifecycleFailed) throw lifecycleError;

  const cleanupResults = cleanup.results;
  return Object.freeze({
    subAccounts: createLiveRun(parentExecution, cleanupResults),
    subAccountAPIKeys:
      childLifecycle === null ? null : createLiveRun(childLifecycle, cleanupResults),
    cleanupResults,
    failure,
  });
}

export function createCleanupRegistry() {
  const pending = [];
  const results = [];
  return Object.freeze({
    register(label, action) {
      requireString(label, "Cleanup label");
      if (typeof action !== "function") {
        throw new TypeError("Cleanup action must be a function.");
      }
      pending.push(Object.freeze({ label, action }));
    },
    get size() {
      return pending.length;
    },
    get results() {
      return Object.freeze([...results]);
    },
    async run() {
      const failures = [];
      while (pending.length > 0) {
        const entry = pending.pop();
        try {
          await entry.action();
          results.push(Object.freeze({ label: entry.label, status: "passed" }));
        } catch (error) {
          results.push(Object.freeze({ label: entry.label, status: "failed" }));
          failures.push(error);
        }
      }
      if (failures.length > 0) {
        throw new AggregateError(failures, `${failures.length} cleanup action(s) failed.`);
      }
      return Object.freeze([...results]);
    },
  });
}

export async function runWithCleanup(callback) {
  if (typeof callback !== "function") throw new TypeError("Live callback must be a function.");
  const cleanup = createCleanupRegistry();
  let value;
  let operationError;
  let operationFailed = false;
  try {
    value = await callback(cleanup);
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }

  let cleanupError;
  let cleanupFailed = false;
  try {
    await cleanup.run();
  } catch (error) {
    cleanupFailed = true;
    cleanupError = error;
  }
  if (operationFailed && cleanupFailed) {
    throw new AggregateError(
      [operationError, cleanupError],
      "Live acceptance and cleanup both failed.",
    );
  }
  if (operationFailed) throw operationError;
  if (cleanupFailed) throw cleanupError;
  return value;
}

function redactedString(value, secrets) {
  if (SECRET_PATTERNS.some((pattern) => pattern.test(value))) return "[REDACTED]";
  let redacted = value.replace(/\bBearer\s+\S+/giu, "Bearer [REDACTED]");
  for (const secret of secrets) {
    if (secret !== "") redacted = redacted.split(secret).join("[REDACTED]");
  }
  return redacted;
}

export function redactLiveValue(value, secrets = []) {
  const normalizedSecrets = secrets
    .map((secret, index) => requireString(secret, `Redaction secret ${index}`))
    .filter((secret) => secret !== "")
    .sort((left, right) => right.length - left.length);
  function visit(current, ancestors) {
    if (typeof current === "string") return redactedString(current, normalizedSecrets);
    if (current === null || typeof current === "boolean") return current;
    if (typeof current === "number") {
      if (!Number.isFinite(current)) throw new TypeError("Live report numbers must be finite.");
      return current;
    }
    if (typeof current !== "object") {
      throw new TypeError(`Live report cannot contain ${typeof current} values.`);
    }
    if (ArrayBuffer.isView(current) || current instanceof ArrayBuffer) {
      return "[REDACTED]";
    }
    if (ancestors.has(current)) throw new TypeError("Live report cannot contain cyclic values.");
    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        return current.map((entry) => visit(entry, ancestors));
      }
      const output = {};
      for (const [key, entry] of Object.entries(current)) {
        const normalizedKey = key.replace(/[-_]/gu, "").toLowerCase();
        const redactedKey = redactedString(key, normalizedSecrets);
        output[redactedKey] = sensitiveFieldNames.has(normalizedKey)
          ? "[REDACTED]"
          : visit(entry, ancestors);
      }
      return output;
    } finally {
      ancestors.delete(current);
    }
  }
  return visit(value, new WeakSet());
}

function resultInventory(mappings, suppliedResults, label) {
  if (!Array.isArray(suppliedResults)) throw new TypeError(`${label} results must be an array.`);
  const suppliedById = new Map();
  for (const [index, value] of suppliedResults.entries()) {
    const result = requireObject(value, `${label} result ${index}`);
    const operationId = requireString(result.operationId, `${label} result ${index} operationId`);
    if (suppliedById.has(operationId)) {
      throw new TypeError(`${label} results contain duplicate operationId ${operationId}.`);
    }
    if (Object.hasOwn(result, "facade") || Object.hasOwn(result, "method")) {
      throw new TypeError(`${label} results cannot redefine packaged facade mappings.`);
    }
    suppliedById.set(operationId, result);
  }
  const mappingIds = new Set(mappings.map(({ operationId }) => operationId));
  const orphaned = [...suppliedById.keys()].filter((operationId) => !mappingIds.has(operationId));
  if (orphaned.length > 0) {
    throw new TypeError(
      `${label} results contain orphaned operationIds ${JSON.stringify(orphaned)}.`,
    );
  }
  return mappings.map((mapping) => ({
    operationId: mapping.operationId,
    facade: mapping.facade,
    method: mapping.method,
    status: "pending",
    ...(suppliedById.get(mapping.operationId) ?? {}),
  }));
}

export function createLiveReport({
  candidate,
  operationResults = [],
  iteratorResults = [],
  cleanupResults = [],
  secrets = [],
}) {
  const report = {
    version: 1,
    candidate: {
      commit: candidate.manifest.commit,
      manifestSha256: candidate.manifestSha256,
    },
    contractSha256: candidate.manifest.contractSha256,
    profileSha256: candidate.profile.profileSha256,
    captureSha256: candidate.manifest.captureSha256,
    keysSha256: candidate.manifest.keysSha256,
    package: candidate.package,
    tarballSha256: candidate.tarballSha256,
    operations: resultInventory(
      candidate.profile.operations,
      operationResults,
      "Primary operation",
    ),
    iterators: resultInventory(candidate.profile.iterators, iteratorResults, "Iterator"),
    cleanup: cleanupResults,
  };
  return redactLiveValue(report, secrets);
}

function validateResultInventory(value, mappings, expectedCount, label, expectedMethod) {
  if (!Array.isArray(value) || value.length !== expectedCount) {
    throw new TypeError(`${label} must contain exactly ${expectedCount} results.`);
  }
  if (!Array.isArray(mappings) || mappings.length !== expectedCount) {
    throw new TypeError(`Expected ${label.toLowerCase()} must contain ${expectedCount} mappings.`);
  }
  const mappingsById = new Map(mappings.map((mapping) => [mapping.operationId, mapping]));
  const operationIds = new Set();
  for (const [index, entry] of value.entries()) {
    const result = requireObject(entry, `${label} result ${index}`);
    const operationId = requireString(result.operationId, `${label} result ${index} operationId`);
    const facade = requireString(result.facade, `${label} result ${index} facade`);
    const method = requireString(result.method, `${label} result ${index} method`);
    if (expectedMethod !== undefined && method !== expectedMethod) {
      throw new TypeError(`${label} result ${operationId} method must be ${expectedMethod}.`);
    }
    if (!["failed", "passed", "pending", "skipped"].includes(result.status)) {
      throw new TypeError(`${label} result ${operationId} has an invalid status.`);
    }
    if (operationIds.has(operationId)) {
      throw new TypeError(`${label} contains duplicate operationId ${operationId}.`);
    }
    const mapping = mappingsById.get(operationId);
    if (mapping === undefined) {
      throw new TypeError(`${label} result ${operationId} is not present in the packaged profile.`);
    }
    if (facade !== mapping.facade || method !== mapping.method) {
      throw new TypeError(
        `${label} result ${operationId} does not match its packaged facade and method mapping.`,
      );
    }
    operationIds.add(operationId);
  }
}

function validateReportIteratorLinks(operations, iterators) {
  const operationsById = new Map(operations.map((operation) => [operation.operationId, operation]));
  for (const iterator of iterators) {
    const primary = operationsById.get(iterator.operationId);
    if (primary === undefined || !iteratorAttachesToPrimary(iterator, primary)) {
      throw new TypeError(
        `Iterator inventory result ${iterator.operationId} must attach to its corresponding primary list-operation result.`,
      );
    }
    const primaryEvidence = requireObject(
      primary.evidence,
      `Primary list-operation result ${primary.operationId} evidence`,
    );
    const iteratorEvidence = requireObject(
      iterator.evidence,
      `Iterator inventory result ${iterator.operationId} evidence`,
    );
    const primaryLimit = primaryEvidence.limit;
    const iteratorLimit = iteratorEvidence.limit;
    if (
      !Number.isInteger(primaryLimit) ||
      primaryLimit <= 0 ||
      iteratorLimit !== primaryLimit ||
      !Number.isInteger(iteratorEvidence.items) ||
      iteratorEvidence.items < 0 ||
      !["backward", "forward"].includes(primaryEvidence.direction) ||
      iteratorEvidence.direction !== primaryEvidence.direction
    ) {
      throw new TypeError(
        `Iterator inventory result ${iterator.operationId} must record one linked positive-limit list subcase.`,
      );
    }
  }
}

function requirePassedResults(results, label) {
  const unexpected = results
    .filter(({ status }) => status !== "passed")
    .map(({ operationId, status }) => ({ operationId, status }));
  if (unexpected.length > 0) {
    throw new TypeError(
      `${label} requires every result to pass; unexpected outcomes ${JSON.stringify(unexpected)}.`,
    );
  }
}

function resultEvidenceByOperationId(operations, operationId) {
  const result = operations.find((entry) => entry.operationId === operationId);
  if (result === undefined) {
    throw new TypeError(`Required live outcome ${operationId} is missing.`);
  }
  return requireObject(result.evidence, `Live outcome ${operationId} evidence`);
}

const positiveIntegerOutcome = Symbol("positive integer live outcome");

function requireOutcomePath(evidence, path, label) {
  const segments = path.split(".");
  let current = evidence;
  for (const [index, segment] of segments.entries()) {
    if (index === segments.length - 1) return current[segment];
    current = requireObject(current[segment], `${label} ${segments.slice(0, index + 1).join(".")}`);
  }
}

function requireOperationOutcomes(operations, operationId, expectations) {
  const evidence = resultEvidenceByOperationId(operations, operationId);
  for (const [path, expected] of expectations) {
    const label = `Live outcome ${operationId} ${path}`;
    const actual = requireOutcomePath(evidence, path, label);
    if (expected === positiveIntegerOutcome) {
      if (!Number.isInteger(actual) || actual <= 0) {
        throw new TypeError(`${label} must be a positive integer.`);
      }
    } else if (
      Array.isArray(expected)
        ? !Array.isArray(actual) ||
          actual.length !== expected.length ||
          actual.some((entry, index) => entry !== expected[index])
        : actual !== expected
    ) {
      throw new TypeError(`${label} must be ${JSON.stringify(expected)}.`);
    }
  }
}

function requireSandboxOutcomes(operations) {
  requireOperationOutcomes(operations, "createMessage", [
    ["senderAuthorization.source", "body.from.email"],
    ["sandbox.verified.accepted", true],
    ["sandbox.verified.results", positiveIntegerOutcome],
    ["sandbox.neverRegistered.rejected", true],
    ["sandbox.neverRegistered.status", 400],
    ["sandbox.neverRegistered.reason", "domain_not_registered"],
    ["sandbox.dnsless.rejected", true],
    ["sandbox.dnsless.status", 400],
    ["sandbox.dnsless.reason", "dns_not_verified"],
  ]);
}

function requireListOutcomes(operations) {
  for (const operationId of ["getLists", "getListContacts", "getContactLists"]) {
    requireOperationOutcomes(operations, operationId, [["iteratorCrossedPage", true]]);
  }
  requireOperationOutcomes(operations, "batchAddListContacts", [
    ["added", 1],
    ["skipped", 1],
    ["failed", 1],
    ["outcomes", ["already_member", "added", "not_found"]],
    ["unsubscribePreserved", true],
  ]);
  requireOperationOutcomes(operations, "upsertListContact", [
    ["createdStatus", "confirmed"],
    ["updatedStatus", "unsubscribed"],
  ]);
  requireOperationOutcomes(operations, "deleteListContact", [
    ["removed", true],
    ["repeatNotFound", true],
  ]);
  requireOperationOutcomes(operations, "deleteList", [
    ["cleanupVerified", true],
    ["deleted", true],
  ]);
}

function requireDomainOutcomes(operations) {
  requireOperationOutcomes(operations, "getDomains", [["sendingTypeFilterVerified", true]]);
  requireOperationOutcomes(operations, "createDomain", [
    ["paused", false],
    ["sendingType", "transactional"],
  ]);
  requireOperationOutcomes(operations, "updateDomain", [["sendingType", "marketing"]]);
  requireOperationOutcomes(operations, "unpauseSubAccountDomain", [
    ["absentDomainNotFound", true],
    ["status", 404],
  ]);
}

function requireTemplateOutcomes(operations) {
  requireOperationOutcomes(operations, "listTemplates", [["templateFound", true]]);
  requireOperationOutcomes(operations, "getTemplate", [["matched", true]]);
  requireOperationOutcomes(operations, templateSendOperationId, [
    ["templateSend.accepted", true],
    ["templateSend.requiredVariables", positiveIntegerOutcome],
    ["templateSend.results", positiveIntegerOutcome],
    ["templateSenderSend.accepted", true],
    ["templateSenderSend.results", positiveIntegerOutcome],
  ]);
  requireOperationOutcomes(operations, "createTemplate", [
    ["editor", "html"],
    ["hasDraft", false],
  ]);
  requireOperationOutcomes(operations, "updateTemplate", [["hasDraft", true]]);
  requireOperationOutcomes(operations, "getPublishedTemplate", [["matched", true]]);
  requireOperationOutcomes(operations, "publishTemplate", [["published", true]]);
  requireOperationOutcomes(operations, "listTemplateVersions", [
    ["versions", 2],
    ["publishedBy", "api_key"],
  ]);
  requireOperationOutcomes(operations, "getTemplateVersion", [
    ["matched", true],
    ["version", 1],
  ]);
  requireOperationOutcomes(operations, "restoreTemplateVersion", [["hasDraft", true]]);
  requireOperationOutcomes(operations, "discardTemplateDraft", [["discarded", true]]);
  requireOperationOutcomes(operations, "deleteTemplate", [
    ["cleanupVerified", true],
    ["deleted", true],
  ]);
}

function requireCampaignOutcomes(operations) {
  requireOperationOutcomes(operations, "createCampaignTemplate", [["editor", "html"]]);
  requireOperationOutcomes(operations, "listCampaignTemplates", [["templateFound", true]]);
  requireOperationOutcomes(operations, "getCampaignTemplate", [["matched", true]]);
  requireOperationOutcomes(operations, "updateCampaignTemplate", [
    ["contentKept", true],
    ["renamed", true],
  ]);
  requireOperationOutcomes(operations, "createCampaign", [
    ["fromTemplate", true],
    ["ready", true],
    ["status", "draft"],
  ]);
  requireOperationOutcomes(operations, "listCampaigns", [
    ["campaignFound", true],
    ["statusFilterVerified", true],
  ]);
  requireOperationOutcomes(operations, "getCampaign", [["matched", true]]);
  requireOperationOutcomes(operations, "updateCampaign", [["updated", true]]);
  requireOperationOutcomes(operations, "testCampaign", [
    ["refused", true],
    ["status", 400],
    ["issues", [...unreadyCampaignIssues]],
    ["statusAfter", "draft"],
  ]);
  requireOperationOutcomes(operations, "duplicateCampaign", [
    ["copiedDesign", true],
    ["copiedLists", true],
    ["status", "draft"],
  ]);
  requireOperationOutcomes(operations, "sendCampaign", [
    ["refused", true],
    ["status", 400],
    ["issues", [...unreadyCampaignIssues]],
    ["statusAfter", "draft"],
  ]);
  requireOperationOutcomes(operations, "unscheduleCampaign", [
    ["refused", true],
    ["status", 409],
    ["statusAfter", "draft"],
  ]);
  requireOperationOutcomes(operations, "getCampaignStats", [["matched", true]]);
  requireOperationOutcomes(operations, "listCampaignRecipients", [["empty", true]]);
  for (const operationId of ["deleteCampaign", "deleteCampaignTemplate"]) {
    requireOperationOutcomes(operations, operationId, [
      ["cleanupVerified", true],
      ["deleted", true],
    ]);
  }
}

function requireContactOutcomes(operations) {
  requireOperationOutcomes(operations, "batchUpsertContacts", [
    ["created", 1],
    ["updated", 1],
    ["failed", 0],
    ["fullSuccessObjects", 2],
  ]);
  requireOperationOutcomes(operations, "deleteContact", [
    ["cleanupVerified", true],
    ["deleted", true],
  ]);
}

const requiredAuthorizationOutcomes = Object.freeze([
  ["createConversationMessage", [["senderAuthorization.source", "body.from.email"]]],
  [
    "getRoutes",
    [
      ["scopedAuthorization.domainFilterSupplied", true],
      ["scopedAuthorization.source", "query.domain"],
    ],
  ],
  [
    "createRoute",
    [
      ["recipientAuthorization.controlled", true],
      ["recipientAuthorization.quantifier", "one"],
      ["recipientAuthorization.source", "body.recipient"],
    ],
  ],
  [
    "updateRoute",
    [
      ["recipientAuthorization.existingControlled", true],
      ["recipientAuthorization.replacementControlled", true],
      ["recipientAuthorization.quantifier", "every"],
      ["recipientAuthorization.sources", ["existing.recipient", "body.recipient"]],
    ],
  ],
  [
    "createWebhook",
    [
      ["scopedAuthorization.controlled", true],
      ["scopedAuthorization.domainsVerified", positiveIntegerOutcome],
      ["scopedAuthorization.quantifier", "every"],
      ["scopedAuthorization.source", "body.domains"],
    ],
  ],
  [
    "updateWebhook",
    [
      ["domainAuthorization.existingAssociationsVerified", positiveIntegerOutcome],
      ["domainAuthorization.newDomainsVerified", positiveIntegerOutcome],
      ["domainAuthorization.quantifier", "every"],
      ["domainAuthorization.globalRoleRequired", true],
      ["domainAuthorization.existingSource", "existing.domains"],
      ["domainAuthorization.newSource", "body.domains"],
      ["domainAuthorization.scopeSource", "body.scope"],
      ["globalTransitionVerified", true],
      ["scopedClearingVerified", true],
    ],
  ],
  [
    "createSMTPCredential",
    [
      ["scopedAuthorization.controlled", true],
      ["scopedAuthorization.domainsVerified", positiveIntegerOutcome],
      ["scopedAuthorization.quantifier", "every"],
      ["scopedAuthorization.source", "body.domains"],
      ["globalAuthorization.globalRoleRequired", true],
      ["globalAuthorization.domainsSupplied", positiveIntegerOutcome],
      ["globalAuthorization.scopeSource", "body.scope"],
      ["globalAuthorization.suppliedDomainsIgnored", true],
    ],
  ],
]);

function requireAuthorizationOutcomes(operations) {
  for (const [operationId, expectations] of requiredAuthorizationOutcomes) {
    requireOperationOutcomes(operations, operationId, expectations);
  }
  for (const operationId of statisticsOperationIds) {
    requireOperationOutcomes(operations, operationId, [
      ["senderAuthorization.source", "query.sender_domain"],
      ["senderAuthorization.quantifier", "every"],
      ["senderAuthorization.singleDomain.authorized", true],
      ["senderAuthorization.singleDomain.domainCount", 1],
      ["senderAuthorization.unauthorizedDomain.authorized", false],
      ["senderAuthorization.unauthorizedDomain.domainCount", 1],
      ["senderAuthorization.unauthorizedDomain.status", 400],
      ["senderAuthorization.multiDomain.authorized", false],
      ["senderAuthorization.multiDomain.domainCount", 2],
      ["senderAuthorization.multiDomain.status", 400],
    ]);
  }
}

function countLeakedSecrets(value, source) {
  let leaks = SECRET_PATTERNS.filter((pattern) => pattern.test(source)).length;
  if (/\bBearer\s+(?!\[REDACTED\])\S+/u.test(source)) leaks += 1;
  function visit(current) {
    if (current === null || typeof current !== "object") return;
    if (Array.isArray(current)) {
      for (const entry of current) visit(entry);
      return;
    }
    for (const [key, entry] of Object.entries(current)) {
      const normalizedKey = key.replace(/[-_]/gu, "").toLowerCase();
      if (sensitiveFieldNames.has(normalizedKey) && entry !== "[REDACTED]") {
        leaks += 1;
      }
      visit(entry);
    }
  }
  visit(value);
  return leaks;
}

function requireSameReportValue(actual, expected, label) {
  let actualSource;
  let expectedSource;
  try {
    actualSource = canonicalizeJson(actual);
    expectedSource = canonicalizeJson(expected);
  } catch (error) {
    throw new TypeError(`${label} must be JSON-compatible.`, { cause: error });
  }
  if (!actualSource.equals(expectedSource)) {
    throw new TypeError(`${label} does not match the verified live candidate.`);
  }
}

function validateLiveReportArtifactContract(
  { reportSource, reportSidecar, candidate: expected },
  requireSuccess,
) {
  const source = sourceBytes(reportSource, "Live acceptance report");
  const expectedDigest = parseSha256Sidecar(reportSidecar, "Live acceptance report sidecar");
  const actualDigest = sha256Hex(source);
  if (expectedDigest !== actualDigest) {
    throw new TypeError("Live acceptance report does not match its detached sidecar.");
  }
  const report = parseCanonicalJson(source, "Live acceptance report").value;
  requireExactKeys(
    report,
    [
      "candidate",
      "captureSha256",
      "cleanup",
      "contractSha256",
      "iterators",
      "keysSha256",
      "operations",
      "package",
      "profileSha256",
      "tarballSha256",
      "version",
    ],
    "Live acceptance report",
  );
  if (report.version !== 1) throw new TypeError("Live acceptance report version must be 1.");
  const candidate = requireObject(report.candidate, "Live acceptance report candidate");
  requireExactKeys(candidate, ["commit", "manifestSha256"], "Live acceptance report candidate");
  const candidateCommit = requireSourceCommit(
    candidate.commit,
    "Live acceptance report candidate commit",
  );
  const candidateManifestSha256 = requireHash(
    candidate.manifestSha256,
    "Live acceptance report candidate manifestSha256",
  );
  const contractSha256 = parseSourceHashMap(
    report.contractSha256,
    SOURCE_CONTRACT_PATHS,
    "Live acceptance report contractSha256",
  );
  const profileSha256 = requireHash(report.profileSha256, "Live acceptance report profileSha256");
  const captureSha256 = requireHash(report.captureSha256, "Live acceptance report captureSha256");
  const keysSha256 = parseSourceHashMap(
    report.keysSha256,
    SOURCE_KEY_PATHS,
    "Live acceptance report keysSha256",
  );
  const reportPackage = requireObject(report.package, "Live acceptance report package");
  requireExactKeys(reportPackage, ["name", "version"], "Live acceptance report package");
  const identity = parsePackageIdentity(canonicalizeJson(reportPackage));
  const tarballSha256 = requireHash(report.tarballSha256, "Live acceptance report tarballSha256");
  const expectedCandidate = requireObject(expected, "Verified live candidate");
  const expectedManifest = requireObject(
    expectedCandidate.manifest,
    "Verified live candidate manifest",
  );
  const expectedProfile = requireObject(
    expectedCandidate.profile,
    "Verified live candidate profile",
  );
  const verifiedManifestSha256 = requireHash(
    expectedCandidate.manifestSha256,
    "Verified live candidate manifestSha256",
  );
  if (sha256Hex(canonicalizeJson(expectedManifest)) !== verifiedManifestSha256) {
    throw new TypeError(
      "Verified live candidate manifest does not match its authenticated manifestSha256.",
    );
  }
  const manifestProfileSha256 = requireHash(
    expectedManifest.profileSha256,
    "Verified live candidate manifest profileSha256",
  );
  const candidateProfileSha256 = requireHash(
    expectedProfile.profileSha256,
    "Verified live candidate profileSha256",
  );
  if (candidateProfileSha256 !== manifestProfileSha256) {
    throw new TypeError(
      "Verified live candidate profileSha256 does not match the authenticated candidate manifest.",
    );
  }
  const candidateProfileDigest = digestJsonArtifact({
    version: expectedProfile.version,
    operations: expectedProfile.operations,
    iterators: expectedProfile.iterators,
  });
  if (candidateProfileDigest !== manifestProfileSha256) {
    throw new TypeError(
      "Verified live candidate profile does not match the authenticated candidate manifest.",
    );
  }
  const manifestTarballSha256 = requireHash(
    expectedManifest.tarballSha256,
    "Verified live candidate manifest tarballSha256",
  );
  const candidateTarballSha256 = requireHash(
    expectedCandidate.tarballSha256,
    "Verified live candidate tarballSha256",
  );
  if (candidateTarballSha256 !== manifestTarballSha256) {
    throw new TypeError(
      "Verified live candidate tarballSha256 does not match the authenticated candidate manifest.",
    );
  }
  requireSameReportValue(candidateCommit, expectedManifest.commit, "Live report candidate commit");
  requireSameReportValue(
    candidateManifestSha256,
    verifiedManifestSha256,
    "Live report candidate manifestSha256",
  );
  requireSameReportValue(
    contractSha256,
    expectedManifest.contractSha256,
    "Live report contractSha256",
  );
  requireSameReportValue(profileSha256, manifestProfileSha256, "Live report profileSha256");
  requireSameReportValue(
    captureSha256,
    expectedManifest.captureSha256,
    "Live report captureSha256",
  );
  requireSameReportValue(keysSha256, expectedManifest.keysSha256, "Live report keysSha256");
  requireSameReportValue(identity, expectedCandidate.package, "Live report package");
  requireSameReportValue(tarballSha256, manifestTarballSha256, "Live report tarballSha256");
  validateResultInventory(
    report.operations,
    expectedProfile.operations,
    EXPECTED_LIVE_OPERATION_COUNT,
    "Primary operation inventory",
  );
  validateResultInventory(
    report.iterators,
    expectedProfile.iterators,
    EXPECTED_LIVE_ITERATOR_COUNT,
    "Iterator inventory",
  );
  if (requireSuccess) {
    requirePassedResults(report.operations, "Primary operation inventory");
    requirePassedResults(report.iterators, "Iterator inventory");
    validateReportIteratorLinks(report.operations, report.iterators);
    requireSandboxOutcomes(report.operations);
    requireDomainOutcomes(report.operations);
    requireTemplateOutcomes(report.operations);
    requireCampaignOutcomes(report.operations);
    requireContactOutcomes(report.operations);
    requireListOutcomes(report.operations);
    requireAuthorizationOutcomes(report.operations);
  }
  if (!Array.isArray(report.cleanup)) {
    throw new TypeError("Live acceptance report cleanup must be an array.");
  }
  let cleanupFailures = 0;
  for (const [index, entry] of report.cleanup.entries()) {
    const result = requireObject(entry, `Live acceptance report cleanup result ${index}`);
    requireExactKeys(result, ["label", "status"], `Live acceptance report cleanup result ${index}`);
    requireString(result.label, `Live acceptance report cleanup result ${index} label`);
    if (!["failed", "passed"].includes(result.status)) {
      throw new TypeError(`Live acceptance report cleanup result ${index} has an invalid status.`);
    }
    if (result.status === "failed") cleanupFailures += 1;
  }
  if (requireSuccess && cleanupFailures > 0) {
    throw new TypeError(
      `Live acceptance report requires zero cleanup failures; received ${cleanupFailures}.`,
    );
  }
  const leakedSecrets = countLeakedSecrets(report, source.toString("utf8"));
  if (leakedSecrets > 0) {
    throw new TypeError(
      `Live acceptance report requires zero leaked secrets; detected ${leakedSecrets}.`,
    );
  }
  const unexpectedFailures = [...report.operations, ...report.iterators].filter(
    ({ status }) => status !== "passed",
  ).length;
  return Object.freeze({
    report,
    reportSha256: actualDigest,
    package: identity,
    operations: report.operations.length,
    iterators: report.iterators.length,
    authorizationOutcomes: requireSuccess ? 12 : 0,
    sandboxOutcomes: requireSuccess ? 3 : 0,
    unexpectedFailures,
    cleanupFailures,
    leakedSecrets: 0,
  });
}

export function validateLiveReportArtifacts(options) {
  return validateLiveReportArtifactContract(options, true);
}

export async function writeLiveReport({
  report,
  candidate,
  reportPath,
  reportSidecarPath,
  secrets = [],
}) {
  const destination = resolve(reportPath);
  const sidecarDestination =
    reportSidecarPath === undefined
      ? destination.endsWith(".json")
        ? `${destination.slice(0, -5)}.sha256`
        : `${destination}.sha256`
      : resolve(reportSidecarPath);
  const source = canonicalizeJson(redactLiveValue(report, secrets));
  const reportSha256 = sha256Hex(source);
  const sidecar = Buffer.from(`${reportSha256}\n`, "utf8");
  const sourceText = source.toString("utf8");
  const sidecarText = sidecar.toString("utf8");
  if (
    secrets.some(
      (secret) => secret !== "" && (sourceText.includes(secret) || sidecarText.includes(secret)),
    )
  ) {
    throw new TypeError("Live acceptance artifacts contain configured redaction material.");
  }
  validateLiveReportArtifactContract(
    { reportSource: source, reportSidecar: sidecar, candidate },
    false,
  );
  await Promise.all([
    mkdir(dirname(destination), { recursive: true }),
    mkdir(dirname(sidecarDestination), { recursive: true }),
  ]);
  const nonce = `${process.pid}-${randomUUID()}`;
  const temporaryReport = `${destination}.${nonce}.tmp`;
  const temporarySidecar = `${sidecarDestination}.${nonce}.tmp`;
  try {
    await Promise.all([
      writeFile(temporaryReport, source, { flag: "wx" }),
      writeFile(temporarySidecar, sidecar, { flag: "wx" }),
    ]);
    await link(temporaryReport, destination);
    try {
      await link(temporarySidecar, sidecarDestination);
    } catch (error) {
      await rm(destination, { force: true });
      throw error;
    }
    const [persistedReport, persistedSidecar] = await Promise.all([
      readFile(destination),
      readFile(sidecarDestination),
    ]);
    validateLiveReportArtifactContract(
      {
        reportSource: persistedReport,
        reportSidecar: persistedSidecar,
        candidate,
      },
      false,
    );
  } finally {
    await Promise.all([
      rm(temporaryReport, { force: true }),
      rm(temporarySidecar, { force: true }),
    ]);
  }
  return Object.freeze({
    reportPath: destination,
    reportSidecarPath: sidecarDestination,
    reportSha256,
  });
}

async function main() {
  const [manifestPath, tarballPath, installDirectory, manifestSidecarPath, ...extra] =
    process.argv.slice(2);
  if (
    manifestPath === undefined ||
    tarballPath === undefined ||
    installDirectory === undefined ||
    extra.length > 0
  ) {
    throw new TypeError(
      "Usage: node scripts/live-acceptance.mjs <candidate-manifest.json> <candidate.tgz> <install-directory> [candidate-manifest.sha256]",
    );
  }
  const candidate = await installLiveCandidate({
    manifestPath,
    tarballPath,
    installDirectory,
    ...(manifestSidecarPath === undefined ? {} : { manifestSidecarPath }),
  });
  process.stdout.write(
    `Verified and installed ${candidate.package.name}@${candidate.package.version}: ${candidate.profile.operations.length} primary operations and ${candidate.profile.iterators.length} iterator subcases.\n`,
  );
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`live-acceptance: ${message}\n`);
    process.exitCode = 1;
  });
}
