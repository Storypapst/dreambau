import { readSecurityRegister } from "./security-register.js";
import { createWorkStateMachineRouter } from "./work-state/machine-router.js";
import { createWorkStateRouter } from "./work-state/router.js";
import type { WorkStateStore } from "./work-state/store.js";
import { studioRouter } from "./context-studio.js";
import { createOrisoIdentityObserver, type OrisoIdentityObserver } from "./oriso-identity-observation.js";
import { loadProgrammeGuide } from "./teamwork-guides.js";
import { installOrisoAdminDeletionRoutes } from "./oriso-admin-deletion-router.js";
import { createHash } from "node:crypto";
import cookieParser from "cookie-parser";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installAuth } from "./auth.js";
import { createDocsMirrorRouter } from "./docs-mirror.js";
import { loadAccounts as loadAccountsFile, type AccountRecord } from "./accounts.js";
import { createInfisicalAccountSource, type AccountSource } from "./infisical-accounts.js";
import { loadConfig } from "./config.js";
import { createDatabase, type RegistryDatabase } from "./db.js";
import { acquireAccountMutationLock } from "./account-mutation-lock.js";
import { lifecycleStatuses, metadataPatchSchema } from "./metadata.js";
import { accountTaxonomyProject, conversationTypePatchSchema, loginTargetSchema, taxonomyKindSchema, taxonomyProjectSchema, taxonomyValuesSchema, type TaxonomyProject } from "./taxonomies.js";
import { z } from "zod";
import { generateMarkdown, writeMarkdownAtomically } from "./markdown.js";
import { loadMachineIdentities, type MachineIdentity } from "./machine-access.js";
import { createAccountRegistryProvider, createTestAccessRouter } from "./test-access.js";
import { createUnderstandKitRouter } from "./understand-kit.js";
import { createReleaseListRouter } from "./release-list-router.js";
import { createWorkspaceRouter } from "./workspace-router.js";
import { createWorkspaceEvidenceClient, type WorkspaceEvidenceClient } from "./workspace-evidence-client.js";
import { createWorkspaceGithub, type WorkspaceGithubClient } from "./workspace-github.js";
import { loadWorkspaceGithubConfig } from "./workspace-github-config.js";
import { createJmapTestMailReader, type TestMailReader } from "./test-mail.js";
import { createInfisicalRegistryProvider, type RegistryProvider, type TestAccessRecord, type TestEnvironment, type TestProject } from "./infisical-provider.js";
import { createInfisicalRegistryWriter, type RegistryWriter } from "./infisical-writer.js";
import { createPasskeyStore, type HumanProject, type HumanUser, type PasskeyStore } from "./passkey-store.js";
import { installPasskeyAuth, type WebAuthnAdapter } from "./passkey-auth.js";
import type { SessionPrincipal } from "./sessions.js";
import {
  coordinationForProjects,
  coordinationItemById,
  type CoordinationProject
} from "./coordination.js";
import { loadRuntimeStatuses, type RuntimeStatus } from "./runtime-status.js";
import { metadataWithLinkedRoles, linkedApplicationRecordsForEmail, publicLinkedAccount as projectLinkedAccount } from "./account-link.js";
import { generateCompatibleOrisoTotp, generateTotp } from "./totp.js";
import { createInfisicalHumanAccessProvider, type HumanAccessProvider } from "./infisical-human-access.js";
import { createDeadlineQueue } from "./deadline-queue.js";
import { ALL_TEST_ENVIRONMENTS } from "./human-grants.js";
import { canProvisionOriso, humanEntitlementsFor, type HumanEntitlements } from "./human-entitlements.js";
import { createSmtpEmailOtpSender, installEmailOtpAuth, type EmailOtpSender } from "./email-otp.js";
import { enrollTotpForRecord, totpEnrollmentHttpError } from "./totp-enrollment.js";
import {
  buildProvisionedRecord,
  createOrisoProvisioningService,
  environmentForOrisoEmail,
  generateApplicationPassword,
  isProvisioningUsernameCompatible,
  orisoProvisioningRoles,
  provisioningRoleForRecord,
  readyStateForProvisionedRecord,
  recordRolesForProvisioningRole,
  OrisoProvisioningError,
  type OrisoProvisioningEnvironment,
  type OrisoProvisioningService
} from "./oriso-provisioning.js";

interface AppOptions {
  workStateStore?: WorkStateStore;
  workspaceGithub?: WorkspaceGithubClient | null;
  workspaceEvidence?: WorkspaceEvidenceClient | null;
  teamworkGuidesPath?: string | null;
  passwordHash?: string;
  sessionSecret?: string;
  secureCookies?: boolean;
  loadAccounts?: () => AccountRecord[];
  database?: RegistryDatabase;
  exportPath?: string | null;
  machineIdentities?: MachineIdentity[];
  workStateIdentities?: MachineIdentity[];
  machineIdentityLoader?: () => MachineIdentity[];
  mailReader?: TestMailReader;
  registryProvider?: RegistryProvider;
  fixtureObserver?: OrisoIdentityObserver;
  registryWriter?: RegistryWriter;
  now?: () => Date;
  passkeyStore?: PasskeyStore;
  webauthn?: WebAuthnAdapter;
  rpId?: string;
  expectedOrigin?: string;
  bootstrapUser?: { email: string; name: string; projects: Array<"oriso" | "orimo" | "dreambau">; role: "admin" };
  runtimeStatusLoader?: (projects: CoordinationProject[]) => Promise<RuntimeStatus[]>;
  humanAccessProvider?: HumanAccessProvider;
  humanAccessTimeoutMs?: number;
  emailOtpSender?: EmailOtpSender;
  emailOtpHmacKey?: string;
  orisoProvisioning?: OrisoProvisioningService;
  orisoProvisioningServices?: Partial<Record<OrisoProvisioningEnvironment, OrisoProvisioningService>>;
  docsMirrorDir?: string | null;
  understandKitDir?: string | null;
  /** Directory with the built Test-Access CLI (dist/cli by default); null disables the endpoint. */
  testAccessCliDir?: string | null;
}

export function createApp(options: AppOptions = {}) {
  const config = loadConfig();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use("/testmails/api/context-studio", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  }, express.json({ limit: "256kb" }));
  app.use(express.json({ limit: "64kb" }));
  app.use(cookieParser());
  app.get("/testmails/health/live", (_req, res) => res.json({ status: "ok" }));
  const api = express.Router();
  const passkeyStore = options.passkeyStore ?? createPasskeyStore(options.loadAccounts ? ":memory:" : config.databasePath);
  const humanAccessProvider = options.humanAccessProvider ?? (config.registryProvider === "infisical" && config.infisical
    ? createInfisicalHumanAccessProvider({
      baseUrl: config.infisical.baseUrl,
      organizationSlug: config.infisical.organizationSlug,
      clientId: config.infisical.clientId,
      clientSecret: config.infisical.clientSecret,
      projectIds: config.infisical.projectIds
    })
    : undefined);
  /**
   * Synchronizes only the Infisical-derived grants and leaves local grants
   * alone. The effective scope is the union of both sources, so an employee an
   * administrator granted access to locally keeps it whatever Infisical
   * reports — including reporting nothing at all.
   *
   * `user.projects` is now a derived projection of the grant rows rather than
   * authoritative storage.
   */
  const humanAccessTimeoutMs = options.humanAccessTimeoutMs ?? 10_000;
  const syncHumanUserUnsafe = async (user: HumanUser, deadlineAt = Date.now() + humanAccessTimeoutMs, force = false) => {
    if (!humanAccessProvider || user.role === "admin") return user;
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 0) throw new Error("human_access_timeout");
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error("human_access_timeout"));
      }, remainingMs);
    });
    let projects: HumanProject[];
    try {
      projects = await Promise.race([
        humanAccessProvider.projectsFor(user.email, { signal: controller.signal, ...(force ? {force: true} : {}) }),
        deadline
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
    if (Date.now() >= deadlineAt) throw new Error("human_access_timeout");
    passkeyStore.grants.replaceInfisical(user.id, projects.map((project) => ({
      userId: user.id,
      project,
      environments: [...ALL_TEST_ENVIRONMENTS],
      source: "infisical" as const
    })));
    return { ...user, projects: passkeyStore.grants.effective(user.id).map((grant) => grant.project) };
  };
  // This queue is deliberately process-wide: the employee-list snapshot and
  // rollback must be mutually exclusive with every grants.replaceInfisical
  // writer, including auth/me. Provider reads are shared and cached, while the
  // enqueue-time deadline bounds every caller's total wait.
  const serializeHumanAccess = createDeadlineQueue(
    humanAccessTimeoutMs,
    () => Date.now(),
    () => new Error("human_access_timeout")
  );
  const syncHumanUser = (user: HumanUser, force = false) => serializeHumanAccess((deadlineAt) => syncHumanUserUnsafe(user, deadlineAt, force));
  const { requireSession, requireStrongSession, sessions } = installAuth(
    api,
    options.passwordHash ?? config.passwordHash,
    options.sessionSecret ?? config.sessionSecret,
    options.secureCookies ?? config.secureCookies,
    () => passkeyStore.credentialCount() === 0,
    passkeyStore.sessions,
    options.now ? () => options.now!().getTime() : undefined
  );
  // Expired session rows are pruned hourly; `unref` keeps the timer from
  // holding a test process open.
  setInterval(() => sessions.prune(), 60 * 60 * 1000).unref();
  // Created here, before anything reads the catalogue. The registry provider is
  // built further down, so it is handed over as a thunk: an earlier version
  // assigned this only after the provider existed, and the boot-time export ran
  // in between, went straight to the file and crash-looped the container on a
  // file that no longer validates.
  // Setting the flag and getting the file anyway is the kind of quiet mismatch
  // that cost two crash-looped deploys. Say so at startup instead.
  if (!options.loadAccounts && config.accountsSource === "infisical" && config.registryProvider !== "infisical") {
    throw new Error("TESTMAILS_ACCOUNTS_SOURCE=infisical requires TEST_ACCESS_PROVIDER=infisical");
  }
  const accountSource: AccountSource | null =
    !options.loadAccounts && config.accountsSource === "infisical" && config.registryProvider === "infisical"
      ? createInfisicalAccountSource({
          registryProvider: () => registryProvider,
          fallbackPath: config.accountsPath,
          now: options.now
        })
      : null;
  // Annotated because the file-backed registry provider is built *from* this
  // loader while the loader reaches the provider through accountSource, and
  // TypeScript gives up on the cycle and infers any.
  const accountLoader: () => AccountRecord[] = options.loadAccounts
    ?? (() => accountSource ? accountSource.load() : loadAccountsFile(config.accountsPath));
  const database = options.database ?? createDatabase(options.loadAccounts ? ":memory:" : config.databasePath);
  const protectedRecordIds = new Set(Object.values(config.orisoProvisioningTargets).map((target) => target?.adminRecordId));
  const linkRevision = ({ id, email, createdAt, updatedAt }: TestAccessRecord) =>
    createHash("sha256").update(JSON.stringify([id, email, createdAt, updatedAt])).digest("hex");
  const publicLinkedAccount = (record: TestAccessRecord) => {
    const projected = projectLinkedAccount(record);
    if (!projected) return null;
    const protectedServiceAdmin = protectedRecordIds.has(record.id);
    const linked = protectedServiceAdmin
      ? { ...projected, protectedServiceAdmin: true as const }
      : record.project === "oriso" && (record.environment === "dev" || record.environment === "pre-dev")
        ? { ...projected, linkRevision: linkRevision(record) } : projected;
    if (database.isOrisoAdminDeleted(record.id)) return { ...linked, deleted: true, hasTotp: false };
    if (database.isOrisoAdminDeletionPending(record.id)) return { ...linked, deletionPending: true, hasTotp: false };
    const applicationPasswordSetAt = record.provisioningStatus === "ready"
      ? record.accountSetup?.submittedAt ?? database.getApplicationPasswordSetAt(record)
      : undefined;
    return applicationPasswordSetAt ? { ...linked, applicationPasswordSetAt } : linked;
  };
  const accountMutations = new Set<string>();
  const guardAccountMutation = (handler: express.RequestHandler): express.RequestHandler => async (req, res, next) => {
    const email = String(req.params.email).trim().toLowerCase();
    const explicitEnvironment = req.params.environment;
    const environment = explicitEnvironment === "dev" || explicitEnvironment === "pre-dev"
      ? explicitEnvironment : environmentForOrisoEmail(email) ?? String(req.body?.environment);
    const key = `${environment}:${email}`;
    if (accountMutations.has(key)) { res.status(409).json({ error: "oriso_account_mutation_in_progress" }); return; }
    accountMutations.add(key);
    let release: (() => Promise<void>) | null = null;
    try {
      release = await acquireAccountMutationLock(options.loadAccounts ? ":memory:" : config.databasePath, key);
      if (!release) { res.status(409).json({ error: "oriso_account_mutation_in_progress" }); return; }
      await handler(req, res, next);
    } catch (error) { next(error); }
    finally { accountMutations.delete(key); await release?.(); }
  };

  installPasskeyAuth(api, {
    store: passkeyStore,
    sessions,
    requireSession,
    requireStrongSession,
    secureCookies: options.secureCookies ?? config.secureCookies,
    rpId: options.rpId ?? "dreambau.com",
    expectedOrigin: options.expectedOrigin ?? "https://dreambau.com",
    webauthn: options.webauthn,
    now: options.now,
    bootstrapUser: options.bootstrapUser ?? { email: "fg@dreambau.com", name: "Frank Gerhardt", projects: ["oriso", "orimo", "dreambau"], role: "admin" },
    syncHumanUser: syncHumanUserUnsafe,
    serializeHumanAccess,
    entitlementsFor: (user, principal) => humanEntitlementsFor(user, passkeyStore.grants, principal.method)
  });
  installEmailOtpAuth(api, {
    store: passkeyStore,
    sessions,
    secureCookies: options.secureCookies ?? config.secureCookies,
    sender: options.emailOtpSender ?? (config.smtp ? createSmtpEmailOtpSender(config.smtp) : undefined),
    hmacKey: options.emailOtpHmacKey ?? config.emailOtpHmacKey,
    now: options.now,
    syncHumanUser
  });
  const requireActiveHumanSession = (req: express.Request, res: express.Response, next: express.NextFunction) =>
    requireSession(req, res, () => {
      void (async () => {
        try {
          const principal = res.locals.session as SessionPrincipal;
          if (principal.method !== "passkey" && principal.method !== "email-otp") {
            return res.status(403).json({ error: "strong_auth_required" });
          }
          let user = principal.userId ? passkeyStore.getUser(principal.userId) : null;
          if (!user || user.status !== "active") return res.status(403).json({ error: "user_disabled" });
          try { user = await syncHumanUser(user, res.locals.refreshCoordinationGrants === true); }
          catch { return res.status(503).json({ error: "human_access_unavailable" }); }
          res.locals.humanUser = user;
          next();
        } catch (error) {
          next(error);
        }
      })();
    });
  const teamworkGuidesPath = options.teamworkGuidesPath === undefined ? config.teamworkGuidesPath : options.teamworkGuidesPath;
  // Apply no-store before authentication so rejection responses are private too.
  api.use("/teamwork/guides", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  api.get("/teamwork/guides/:id", requireActiveHumanSession, async (req, res) => {
    try {
      const guide = await loadProgrammeGuide(teamworkGuidesPath, String(req.params.id));
      if (!guide) return res.status(404).json({ error: "guide_not_found" });
      return res.json(guide);
    } catch {
      return res.status(503).json({ error: "guide_unavailable" });
    }
  });
  const requireAdminSession = (req: express.Request, res: express.Response, next: express.NextFunction) =>
    requireStrongSession(req, res, () => {
      const principal = res.locals.session as SessionPrincipal;
      const user = principal.userId ? passkeyStore.getUser(principal.userId) : null;
      if (!user || user.status !== "active") return res.status(403).json({ error: "user_disabled" });
      res.locals.humanUser = user;
      if ((res.locals.humanUser as HumanUser).role !== "admin") {
        return res.status(403).json({ error: "admin_required" });
      }
      next();
    });
  const requireOrisoProvisioningSession = (req: express.Request, res: express.Response, next: express.NextFunction) =>
    requireActiveHumanSession(req, res, () => {
      const user = res.locals.humanUser as HumanUser;
      const principal = res.locals.session as SessionPrincipal;
      const entitlements = humanEntitlementsFor(user, passkeyStore.grants, principal.method);
      if (entitlements.orisoProvisioning.environments.length === 0) {
        return res.status(403).json({ error: "oriso_provisioning_required" });
      }
      res.locals.humanEntitlements = entitlements;
      next();
    });
  const workspaceEvidence = options.workspaceEvidence === undefined
    ? config.evidenceRead ? createWorkspaceEvidenceClient(config.evidenceRead) : null
    : options.workspaceEvidence;
  const workspaceGithub = options.workspaceGithub === undefined
    ? config.workspaceGithubConfigFile ? createWorkspaceGithub({ config: loadWorkspaceGithubConfig(config.workspaceGithubConfigFile), store: database.workspaceGithub, now: options.now ? () => options.now!().getTime() : undefined }) : null
    : options.workspaceGithub;
  const accountViews = () => accountLoader().map((account) => ({ ...account, metadata: database.getMetadata(account.email) }));
  const viewProject = (view: ReturnType<typeof accountViews>[number]) => accountTaxonomyProject(view.metadata.project, view.domain);
  const scopedAccountViews = (user: HumanUser) => accountViews().filter((view) => user.projects.includes(viewProject(view)));
  api.use("/workspace", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); }, requireActiveHumanSession,
    createWorkspaceRouter({ database, evidence: workspaceEvidence, github: workspaceGithub, grantsFor: user => passkeyStore.grants.effective(user.id),
      accountsFor: user => scopedAccountViews(user).map(account => ({ email: account.email, displayName: account.displayName, project: viewProject(account),
        roles: account.metadata.roles, agencies: account.metadata.agencies, carrier: account.metadata.carrier, postalCode: account.metadata.postalCode,
        linkedEnvironments: database.getTestAccessLinks(account.email).filter(link => link.project === viewProject(account)).map(link => link.environment) })),
      now: options.now }));
  const exportPath = options.exportPath === undefined ? (options.loadAccounts ? null : config.exportPath) : options.exportPath;
  let pendingExport = Promise.resolve();
  const regenerate = () => {
    if (!exportPath) return Promise.resolve();
    const write = pendingExport.then(async () => {
      const accounts = accountViews();
      // A degraded boot must not overwrite a good export with an empty catalogue.
      if (accounts.length) await writeMarkdownAtomically(exportPath, generateMarkdown(accounts, database.getTaxonomies()));
    });
    pendingExport = write.catch(() => {});
    return write;
  };
  void regenerate().catch(() => console.error("account catalogue export refresh failed at startup"));
  const environments: TestEnvironment[] = ["local", "pre-dev", "dev", "production-test"];
  const runtimeRegistryProvider = () => {
    if (config.registryProvider !== "infisical" || !config.infisical) return createAccountRegistryProvider(accountLoader, database);
    const projects = Object.entries(config.infisical.projectIds) as Array<[TestProject, string]>;
    return createInfisicalRegistryProvider({
      baseUrl: config.infisical.baseUrl,
      organizationSlug: config.infisical.organizationSlug,
      clientId: config.infisical.clientId,
      clientSecret: config.infisical.clientSecret,
      sources: projects.flatMap(([project, projectId]) => environments.map((environment) => ({ project, projectId, environment })))
    });
  };
  const registryProvider = options.registryProvider ?? runtimeRegistryProvider();
  // Refreshing starts only now, because the thunk above resolves this provider.
  if (accountSource) {
    const pull = () => accountSource.refresh().then(regenerate).catch((error) => {
      // The boot-time export is skipped while the catalogue is empty, so the
      // first successful refresh is what actually writes testmails.md.
      console.error(`account catalogue refresh failed: ${error instanceof Error ? error.message : error}`);
    });
    void pull();
    setInterval(pull, 5 * 60 * 1000).unref();
  }
  const registryWriter = options.registryWriter ?? (
    config.registryProvider === "infisical" && config.infisical?.writer
      ? createInfisicalRegistryWriter({
          baseUrl: config.infisical.baseUrl,
          organizationSlug: config.infisical.organizationSlug,
          clientId: config.infisical.writer.clientId,
          clientSecret: config.infisical.writer.clientSecret,
          projectIds: config.infisical.projectIds
        })
      : undefined
  );
  const mailReader = options.mailReader ?? createJmapTestMailReader();
  const runtimeOrisoProvisioningServices = Object.fromEntries(
    (Object.entries(config.orisoProvisioningTargets) as Array<
      [OrisoProvisioningEnvironment, NonNullable<typeof config.orisoProvisioningTargets[OrisoProvisioningEnvironment]>]
    >)
      .filter(([, target]) => Boolean(target))
      .map(([environment, target]) => [
        environment,
        createOrisoProvisioningService({
          ...target,
          environment,
          registryProvider,
          now: options.now
        })
      ])
  ) as Partial<Record<OrisoProvisioningEnvironment, OrisoProvisioningService>>;
  const orisoProvisioningServices = options.orisoProvisioningServices
    ?? (options.orisoProvisioning ? { "pre-dev": options.orisoProvisioning } : runtimeOrisoProvisioningServices);
  const fixtureObserver = options.fixtureObserver ?? (() => {
    const target = config.orisoProvisioningTargets.dev;
    if (!target) return undefined;
    try { return createOrisoIdentityObserver({ ...target, environment: "dev", registryProvider, now: options.now }); }
    catch { return undefined; }
  })();
  const reconcileRecords = (records: TestAccessRecord[]) =>
    database.reconcileTestAccessLinks(
      accountLoader().map((account) => account.email),
      records,
      (options.now?.() ?? new Date()).toISOString()
    );
  const linkedFromStore = (email: string, records: TestAccessRecord[]) => {
    const ids = new Set(database.getTestAccessLinks(email).map((link) => link.recordId));
    return records
      .filter((record) => ids.has(record.id))
      .filter((record) => record.kind === "app-user" || record.kind === "admin");
  };
  const linkedForAccountView = (
    account: ReturnType<typeof accountViews>[number],
    records: TestAccessRecord[],
    user: HumanUser
  ) => {
    const project = viewProject(account);
    const environment = project === "oriso"
      ? account.domain === "dreambau.de" || account.domain === "dreambau.com"
        ? "pre-dev"
        : account.domain === "oriso.org" || account.domain === "openresilience.cc"
          ? "dev"
          : null
      : null;
    return linkedFromStore(account.email, records)
      .filter((record) => record.project === project)
      .filter((record) => environment === null || record.environment === environment)
      .filter((record) => user.projects.includes(record.project));
  };
  app.get("/testmails/health/ready", async (_req, res) => {
    // Reported on both paths: when the registry is unreachable, the catalogue is
    // usually the thing an operator actually needs to see.
    // Readiness is public and unauthenticated, so it reports that the catalogue
    // failed and when — never the upstream message, which carries mailbox
    // addresses and internal validation detail. The message stays in the logs.
    const accountStatus = () => {
      try {
        const status = accountSource?.status();
        if (!status) return { source: "file" as const, degraded: false, count: accountLoader().length, lastRefreshAt: null, lastFailureAt: null, failing: false };
        const { lastFailure, ...rest } = status;
        return { ...rest, failing: lastFailure !== null };
      } catch {
        return { source: "none" as const, degraded: true, count: 0, lastRefreshAt: null, lastFailureAt: null, failing: true };
      }
    };
    try {
      if (registryProvider.health) await registryProvider.health();
      else await registryProvider.list();
      // No catalogue means the hub cannot answer its central question, so it is
      // not ready even when Infisical itself responds.
      const accounts = accountStatus();
      if (accounts.degraded) return res.status(503).json({ status: "unavailable", accounts });
      res.json({
        status: "ok",
        accounts,
        humanAccessQueue: {
          enqueued: serializeHumanAccess.metrics.enqueued,
          expired: serializeHumanAccess.metrics.expired
        }
      });
    } catch {
      res.status(503).json({ status: "unavailable", accounts: accountStatus() });
    }
  });
  // One machine-identity source for every machine-token surface (Test Access
  // API and the Understand-Kit subscription endpoint), so a revoked token is
  // revoked for both at once.
  api.use(["/coordination", "/work-state"], (_req, res, next) => {
    res.locals.refreshCoordinationGrants = true;
    res.set("Cache-Control", "no-store");
    next();
  });
  const sharedIdentities = options.machineIdentityLoader
    ?? (options.machineIdentities ? () => options.machineIdentities! : () => loadMachineIdentities(config.machineIdentitiesPath));
  // Keep the new credentials out of the legacy kit and account authentication paths.
  const machineIdentitySource = () => sharedIdentities().filter(identity =>
    !identity.actions?.some(action => action.startsWith("work-state:")));
  const workStateIdentitySource = () =>
    (options.workStateIdentities ?? loadMachineIdentities(process.env.WORK_STATE_IDENTITIES_PATH ?? ""))
      .filter(identity => identity.projects.length === 1 && identity.projects[0] === "oriso" &&
        identity.actions?.length && identity.actions.every(action => action.startsWith("work-state:")));
  app.use("/work-state/api/v1", createWorkStateMachineRouter(options.workStateStore, {
    identities: workStateIdentitySource,
    onAuthenticated: (identity) => database.recordMachineIdentityUse(identity.id)
  }));
  api.use("/work-state", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.get("Origin");
      if (req.get("Sec-Fetch-Site") === "cross-site" || (origin && origin !== (options.expectedOrigin ?? "https://dreambau.com"))) {
        return res.status(403).json({ error: "origin_denied" });
      }
      if (!req.is("application/json")) return res.status(415).json({ error: "json_required" });
    }
    next();
  }, requireActiveHumanSession, createWorkStateRouter(options.workStateStore, { studio: database.contextStudio }));

  api.use("/v1", createTestAccessRouter({
    identities: machineIdentitySource,
    fixtureObserver,
    headlessDevApprovalsFile: config.headlessDevApprovalsFile,
    registryProvider,
    registryWriter,
    databasePath: options.loadAccounts ? ":memory:" : config.databasePath,
    database,
    accounts: accountLoader,
    mailReader,
    now: options.now
  }));
  api.get("/accounts", requireActiveHumanSession, async (_req, res, next) => {
    try {
      const user = res.locals.humanUser as HumanUser;
      if (!user.projects.length) return res.status(403).json({ error: "human_scope_missing" });
      const records = await registryProvider.list();
      reconcileRecords(records);
      res.json(scopedAccountViews(user).map((account) => {
        const linked = linkedForAccountView(account, records, user);
        // The roles a mailbox can actually sign in with are shown alongside the
        // roles recorded in the catalog. Recovered from the running image
        // (Package A run-state §5.3).
        return {
          ...account,
          metadata: metadataWithLinkedRoles(account.metadata, linked),
          linkedAccess: linked
            .map(publicLinkedAccount)
            .filter((record) => record !== null),
          access: database.getAccountAccess(account.email)
        };
      }));
    } catch (error) {
      next(error);
    }
  });
  const humanOtpQuerySchema = z.object({
    accountId: z.string().min(1).max(240).optional(),
    query: z.string().max(200).optional()
  });
  api.get("/accounts/:email/application-secret", requireActiveHumanSession, async (req, res, next) => {
    const user = res.locals.humanUser as HumanUser;
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    const current = scopedAccountViews(user).find((account) => account.email.toLowerCase() === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    try {
      const parsed = z.object({ accountId: z.string().min(1).max(240) }).parse(req.query);
      const records = await registryProvider.list();
      reconcileRecords(records);
      const selected = linkedForAccountView(current, records, user)
        .find((record) => record.id === parsed.accountId);
      if (!selected) return res.status(404).json({ error: "linked_account_not_found" });
      const accessedAt = options.now?.() ?? new Date();
      database.recordAccountAccess({
        accountId: selected.id,
        email,
        actorId: user.id,
        action: "secret_requested",
        createdAt: accessedAt.toISOString(),
        context: { environment: selected.environment }
      });
      res.set("Cache-Control", "no-store");
      res.json({ accountId: selected.id, secret: selected.secret });
    } catch (error) {
      if (error instanceof z.ZodError) return handleValidation(error, res);
      next(error);
    }
  });
  const humanTotpEnrollmentSchema = z.object({
    accountId: z.string().min(1).max(240),
    totpSecret: z.string().trim().min(16).max(256)
  }).strict();
  api.post("/accounts/:email/totp", requireActiveHumanSession, guardAccountMutation(async (req, res, next) => {
    const user = res.locals.humanUser as HumanUser;
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    const current = scopedAccountViews(user).find((account) => account.email.toLowerCase() === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    if (!registryWriter) return res.status(503).json({ error: "totp_enrollment_unavailable" });
    try {
      const parsed = humanTotpEnrollmentSchema.parse(req.body);
      const records = await registryProvider.list();
      reconcileRecords(records);
      const selected = linkedForAccountView(current, records, user)
        .find((record) => record.id === parsed.accountId);
      if (!selected) return res.status(404).json({ error: "linked_account_not_found" });
      const result = await enrollTotpForRecord({
        record: selected,
        rawSecret: parsed.totpSecret,
        writer: registryWriter,
        now: options.now?.() ?? new Date()
      });
      database.recordAccountAccess({
        accountId: selected.id,
        email,
        actorId: user.id,
        action: "totp_enrolled",
        createdAt: result.updatedAt,
        context: { environment: selected.environment }
      });
      res.set("Cache-Control", "no-store");
      res.json({ accountId: result.recordId, enrolled: true, updatedAt: result.updatedAt });
    } catch (error) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: "validation_failed" });
      const mapped = totpEnrollmentHttpError(error);
      if (mapped) return res.status(mapped.status).json(mapped.body);
      next(error);
    }
  }));
  api.get("/accounts/:email/otp", requireActiveHumanSession, async (req, res, next) => {
    const user = res.locals.humanUser as HumanUser;
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    const current = scopedAccountViews(user).find((account) => account.email.toLowerCase() === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    try {
      const parsed = humanOtpQuerySchema.parse(req.query);
      const records = await registryProvider.list();
      reconcileRecords(records);
      const linked = linkedForAccountView(current, records, user);
      const selected = parsed.accountId
        ? linked.find((record) => record.id === parsed.accountId)
        : linked[0];
      if (!selected) return res.status(404).json({ error: "linked_account_not_found" });
      const generatedAt = options.now?.() ?? new Date();
      const result = selected.totpSecret
        ? {
            accountId: selected.id,
            source: "totp" as const,
            ...(selected.project === "oriso"
              ? generateCompatibleOrisoTotp(selected.totpSecret, generatedAt)
              : generateTotp(selected.totpSecret, generatedAt))
          }
        : await (async () => {
            const otp = await mailReader.otp(current, parsed.query ?? "");
            return otp ? { accountId: selected.id, source: "mail" as const, ...otp } : null;
          })();
      if (!result) return res.status(404).json({ error: "otp_not_found" });
      database.recordAccountAccess({
        accountId: selected.id,
        email,
        actorId: user.id,
        action: "otp_requested",
        createdAt: generatedAt.toISOString(),
        context: { environment: selected.environment }
      });
      res.set("Cache-Control", "no-store");
      res.json(result);
    } catch (error) {
      if (error instanceof z.ZodError) return handleValidation(error, res);
      next(error);
    }
  });
  const orisoProvisionBodySchema = z.object({
    environment: z.enum(["local", "pre-dev", "dev", "production-test"]),
    role: z.enum(orisoProvisioningRoles),
    replaceStaleRole: z.boolean().optional().default(false),
    completeAccountSetup: z.boolean().optional().default(false),
    applicationUsername: z.string().trim().min(1).max(255).refine((value) => !/\s/.test(value)).optional(),
    applicationPassword: z.string().min(1).max(512)
      .refine((value) => value.trim().length > 0)
      .optional()
  }).strict().refine((body) => body.applicationUsername === undefined || (body.applicationPassword !== undefined && !body.completeAccountSetup && !body.replaceStaleRole));
  const orisoLinkedRecord = (
    email: string,
    records: TestAccessRecord[],
    environment: OrisoProvisioningEnvironment
  ) =>
    linkedFromStore(email, records)
      .find((record) => record.project === "oriso" && record.environment === environment) ?? null;
  const orisoProvisioningHttpError = (error: unknown, res: express.Response) => {
    if (!(error instanceof OrisoProvisioningError)) return false;
    const status = error.code === "invite_template_missing" ? 409
      : error.code === "account_credentials_mismatch" || error.code === "account_creation_conflict" || error.code === "record_username_incompatible"
        || ["account_setup_required", "account_setup_binding_mismatch", "account_setup_mail_unavailable", "account_setup_outcome_unknown"].includes(error.code) ? 409
      : error.code === "admin_record_unavailable" || error.code === "provisioning_agency_unavailable" ? 503
      : 502;
    res.status(status).json({ error: error.code });
    return true;
  };
  installOrisoAdminDeletionRoutes(api, {
    requireAdmin: requireAdminSession, requireProvisioning: requireOrisoProvisioningSession,
    canUseEnvironment: (entitlements, environment) => canProvisionOriso(entitlements as HumanEntitlements, environment),
    accounts: (user) => scopedAccountViews(user),
    isOrisoAccount: (account) => viewProject({ ...account, metadata: database.getMetadata(account.email) }) === "oriso",
    provider: registryProvider, writer: registryWriter, services: orisoProvisioningServices,
    guardMutation: guardAccountMutation, projectLinked: publicLinkedAccount,
    markPending: (record, actorId, startedAt) => database.markOrisoAdminDeletionPending(record.id, record.environment, record.email!, actorId, startedAt),
    markDeleted: (record, actorId, deletedAt) => database.markOrisoAdminDeleted(record.id, record.environment, record.email!, actorId, deletedAt),
    now: options.now ?? (() => new Date())
  });
  api.get("/accounts/:email/oriso-provisioning", requireOrisoProvisioningSession, async (req, res, next) => {
    const user = res.locals.humanUser as HumanUser;
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    const current = scopedAccountViews(user).find((account) => account.email.toLowerCase() === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    const environment = environmentForOrisoEmail(email);
    if (!environment) return res.status(422).json({ error: "environment_not_supported" });
    if (!canProvisionOriso(res.locals.humanEntitlements as HumanEntitlements, environment)) {
      return res.status(403).json({ error: "oriso_provisioning_environment_denied" });
    }
    if (viewProject(current) !== "oriso") return res.status(422).json({ error: "mailbox_project_mismatch" });
    const orisoProvisioning = orisoProvisioningServices[environment];
    res.set("Cache-Control", "no-store");
    if (!orisoProvisioning) {
      return res.json({
        configured: false,
        supportedRoles: [...orisoProvisioningRoles],
        environment,
        state: null,
        provisioningRole: null,
        linked: null,
        requiresApplicationPassword: false
      });
    }
    try {
      const records = await registryProvider.list();
      reconcileRecords(records);
      const linked = orisoLinkedRecord(email, records, environment);
      const managedState = linked?.totpSecret ? readyStateForProvisionedRecord(linked) : null;
      const state = linked && (database.isOrisoAdminDeleted(linked.id) || database.isOrisoAdminDeletionPending(linked.id)) ? null : managedState ?? await orisoProvisioning.status(email);
      const provisioningRole = state?.role ?? (linked ? provisioningRoleForRecord(linked) : null);
      const requiresAccountSetup = Boolean(linked && linked.provisioningStatus !== "ready"
        && (state?.nextStep === "complete-account-setup" || linked.accountSetup));
      res.json({
        configured: true,
        supportedRoles: [...orisoProvisioningRoles],
        environment,
        state,
        provisioningRole,
        linked: linked ? publicLinkedAccount(linked) : null,
        requiresAccountSetup,
        requiresApplicationPassword: Boolean(
          !requiresAccountSetup
          &&
          provisioningRole
          && (
            !linked
            || (!linked.totpSecret && linked.provisioningStatus === "failed")
          )
        )
      });
    } catch (error) {
      if (orisoProvisioningHttpError(error, res)) return;
      next(error);
    }
  });
  api.post("/accounts/:email/oriso-provisioning", requireOrisoProvisioningSession, guardAccountMutation(async (req, res, next) => {
    const user = res.locals.humanUser as HumanUser;
    const email = decodeURIComponent(String(req.params.email)).trim().toLowerCase();
    const current = scopedAccountViews(user).find((account) => account.email.toLowerCase() === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    let body: z.infer<typeof orisoProvisionBodySchema>;
    try {
      body = orisoProvisionBodySchema.parse(req.body);
    } catch {
      return res.status(400).json({ error: "validation_failed" });
    }
    const environment = environmentForOrisoEmail(email);
    if (!environment) return res.status(422).json({ error: "environment_not_supported" });
    if (!canProvisionOriso(res.locals.humanEntitlements as HumanEntitlements, environment)) {
      return res.status(403).json({ error: "oriso_provisioning_environment_denied" });
    }
    if (body.environment !== environment) return res.status(422).json({ error: "environment_mismatch", environment });
    if (viewProject(current) !== "oriso") return res.status(422).json({ error: "mailbox_project_mismatch" });
    const orisoProvisioning = orisoProvisioningServices[environment];
    if (!orisoProvisioning) return res.status(503).json({ error: "oriso_provisioning_unavailable" });
    if (!registryWriter?.updateRecord || (!body.completeAccountSetup && !registryWriter.createRecord)) {
      return res.status(503).json({ error: "record_creation_unavailable" });
    }
    try {
      // A mailbox that already carries a record for its routed environment is only re-provisioned
      // with the same role; a different role would leave record and ORISO
      // identity in contradiction.
      const existingRecords = await registryProvider.list();
      const matchingRecords = linkedApplicationRecordsForEmail(email, existingRecords)
        .filter((record) => record.project === "oriso" && record.environment === environment);
      if (matchingRecords.some((record) => database.isTestAccessLinkSuppressed(record))) {
        return res.status(409).json({ error: "test_access_record_unlinked" });
      }
      const existingRecord = orisoLinkedRecord(email, existingRecords, environment) ?? matchingRecords.at(0) ?? null;
      if (body.applicationUsername !== undefined && existingRecord && body.applicationUsername !== existingRecord.username) {
        return res.status(409).json({ error: "record_username_conflict" });
      }
      const requestedRoles = recordRolesForProvisioningRole(body.role);
      if (body.completeAccountSetup) {
        res.set("Cache-Control", "no-store");
        const origin = req.get("Origin");
        if (origin && origin !== (options.expectedOrigin ?? "https://dreambau.com")) {
          return res.status(403).json({ error: "origin_denied" });
        }
        if (!existingRecord || !existingRecord.accountSetup || existingRecord.roles.join(",") !== requestedRoles.join(",")
          || !["counsellor", "agency-admin"].includes(body.role)
          || existingRecord.provisioningStatus === "ready"
          || (existingRecord.totpSecret && !existingRecord.accountSetup)
          || body.replaceStaleRole || body.applicationPassword
          || database.isOrisoAdminDeleted(existingRecord.id) || database.isOrisoAdminDeletionPending(existingRecord.id)) {
          return res.status(409).json({ error: "account_setup_binding_mismatch" });
        }
        if (!orisoProvisioning.completeAccountSetup || !registryWriter.stageAccountSetup) {
          return res.status(503).json({ error: "account_setup_unavailable" });
        }
        let record = existingRecord;
        const nowDate = options.now?.() ?? new Date();
        try {
          record = await orisoProvisioning.completeAccountSetup({ record,
            readMail: async () => {
              const message = await mailReader.latest(current, "counsellor-onboarding");
              if (!message) throw new OrisoProvisioningError("account_setup_mail_unavailable");
              return message.text;
            },
            storePassword: async (password, binding) => {
              const stagedAt = binding.submittedAt;
              if (!stagedAt) throw new OrisoProvisioningError("account_setup_store_failed");
              await registryWriter.stageAccountSetup!(record, password, binding);
              record = { ...record, secret: password, accountSetup: binding, provisioningStatus: "pending", updatedAt: stagedAt };
              database.recordAccountAccess({ accountId: record.id, email, actorId: user.id,
                action: "application_password_updated", createdAt: stagedAt, context: { environment } });
            }
          });
          const nameParts = current.displayName.trim().split(/\s+/);
          const result = await orisoProvisioning.provision({ record, role: body.role,
            firstName: nameParts[0], lastName: nameParts.slice(1).join(" ") || "-", existingAccountOnly: true,
            storeTotp: async (secret) => {
              await registryWriter.enrollTotp(record, secret, nowDate.toISOString());
              record = { ...record, totpSecret: secret, updatedAt: nowDate.toISOString() };
            }
          });
          if (result.created || result.state.state !== "ready" || !record.totpSecret) throw new OrisoProvisioningError("totp_verification_failed");
          record = { ...record, provisioningStatus: "ready", updatedAt: nowDate.toISOString() };
          await registryWriter.updateRecord(record);
          const records = [...existingRecords.filter((item) => item.id !== record.id), record];
          reconcileRecords(records);
          database.recordAccountAccess({ accountId: record.id, email, actorId: user.id, action: "oriso_account_provisioned", createdAt: nowDate.toISOString(), context: { environment } });
          return res.json({ created: false, recordCreated: false, state: result.state, provisioningRole: body.role,
            linked: publicLinkedAccount(record), requiresApplicationPassword: false, requiresAccountSetup: false,
            metadata: metadataWithLinkedRoles(database.getMetadata(email), linkedForAccountView(current, records, user)) });
        } catch (error) {
          // Keep the private candidate and attempt marker even when the remote
          // password setup outcome is unknown. A retry only verifies this candidate.
          if (record.accountSetup) {
            try { await registryWriter.markProvisioningFailed?.(record, nowDate.toISOString()); } catch { /* Retain pending intent. */ }
          }
          throw error;
        }
      }
      if (existingRecord && existingRecord.roles.join(",") !== requestedRoles.join(",")) {
        if (!body.replaceStaleRole) {
          return res.status(409).json({ error: "record_role_conflict", linked: publicLinkedAccount(existingRecord) });
        }
        if (!isProvisioningUsernameCompatible(existingRecord, body.role)) {
          return res.status(409).json({ error: "record_username_incompatible" });
        }
        const liveState = await orisoProvisioning.status(email);
        if (liveState) {
          return res.status(409).json({
            error: "record_role_conflict_live_account",
            linked: publicLinkedAccount(existingRecord)
          });
        }
        if (!registryWriter.replaceRecord) {
          return res.status(503).json({ error: "record_replacement_unavailable" });
        }
      }
      const records = existingRecords;
      let linkedRecord = existingRecord;
      const nowDate = options.now?.() ?? new Date();
      let recordCreated = false;
      const recordReplacementExpected = existingRecord
        && existingRecord.roles.join(",") !== requestedRoles.join(",")
        && body.replaceStaleRole
        ? existingRecord
        : null;
      let recordReplaced = false;
      let replacementMayHaveCreatedAccount = false;
      const createLinkedRecord = async (secret: string) => {
        const record = buildProvisionedRecord({
          email,
          displayName: current.displayName,
          role: body.role,
          adminBaseUrl: orisoProvisioning.target.adminBaseUrl,
          appBaseUrl: orisoProvisioning.target.appBaseUrl,
          responsiblePerson: user.email,
          now: nowDate,
          secret,
          environment,
          username: body.applicationUsername
        });
        try {
          await registryWriter.createRecord!(record);
          return record;
        } catch {
          return null;
        }
      };
      const onboardingState = (!existingRecord || body.applicationPassword)
        ? await orisoProvisioning.status(email)
        : null;

      // An invitation that already exists belongs to the human onboarding
      // flow. Its password was (or will be) chosen there, so generating a new
      // unrelated password and attempting direct creation can only leave a
      // misleading half-record behind. Link the actual credential first and
      // let the existing inline TOTP step complete the handoff.
      if (!existingRecord && onboardingState && !body.applicationPassword) {
        return res.status(409).json({ error: "application_password_required" });
      }
      if (
        existingRecord
        && !existingRecord.totpSecret
        && existingRecord.provisioningStatus === "failed"
        && !body.applicationPassword
      ) {
        return res.status(409).json({ error: "application_password_required" });
      }
      if (body.applicationPassword) {
        if (existingRecord?.totpSecret || existingRecord?.provisioningStatus === "ready") {
          return res.status(409).json({ error: "managed_record_password_locked" });
        }
        const canRepairFromRecord = Boolean(
          !onboardingState
          && existingRecord
          && existingRecord.provisioningStatus === "failed"
          && !existingRecord.totpSecret
          && provisioningRoleForRecord(existingRecord) === body.role
        );
        if (
          !canRepairFromRecord
          && (!onboardingState || !onboardingState.role || onboardingState.role !== body.role)
        ) {
          return res.status(409).json({ error: "oriso_onboarding_state_mismatch" });
        }
        if (!linkedRecord) {
          linkedRecord = await createLinkedRecord(body.applicationPassword);
          if (!linkedRecord) return res.status(502).json({ error: "record_creation_failed" });
          recordCreated = true;
        } else {
          if (!registryWriter.updateApplicationPassword) {
            return res.status(503).json({ error: "record_password_update_unavailable" });
          }
          try {
            await registryWriter.updateApplicationPassword(
              linkedRecord,
              body.applicationPassword,
              nowDate.toISOString()
            );
          } catch {
            return res.status(502).json({ error: "record_password_update_failed" });
          }
          linkedRecord = {
            ...linkedRecord,
            secret: body.applicationPassword,
            provisioningStatus: "pending",
            updatedAt: nowDate.toISOString()
          };
          database.recordAccountAccess({
            accountId: linkedRecord.id,
            email,
            actorId: user.id,
            action: "application_password_updated",
            createdAt: nowDate.toISOString(),
            context: { environment }
          });
        }
        reconcileRecords([...records.filter((record) => record.id !== linkedRecord!.id), linkedRecord]);
        if (recordCreated) {
          database.recordAccountAccess({
            accountId: linkedRecord.id,
            email,
            actorId: user.id,
            action: "record_linked",
            createdAt: nowDate.toISOString(),
            context: { environment }
          });
        }
        const linkedView = publicLinkedAccount(linkedRecord);
        if (!linkedView) return res.status(500).json({ error: "record_projection_failed" });
        res.set("Cache-Control", "no-store");
        return res.status(recordCreated ? 201 : 200).json({
          created: false,
          recordCreated,
          state: onboardingState,
          provisioningRole: body.role,
          linked: linkedView,
          requiresApplicationPassword: false
        });
      }
      if (!linkedRecord) {
        linkedRecord = await createLinkedRecord(generateApplicationPassword());
        if (!linkedRecord) return res.status(502).json({ error: "record_creation_failed" });
        recordCreated = true;
      } else if (recordReplacementExpected) {
        const roleRecord = buildProvisionedRecord({
          email,
          displayName: current.displayName,
          role: body.role,
          adminBaseUrl: orisoProvisioning.target.adminBaseUrl,
          appBaseUrl: orisoProvisioning.target.appBaseUrl,
          responsiblePerson: user.email,
          now: nowDate,
          secret: linkedRecord.secret,
          environment
        });
        linkedRecord = {
          ...linkedRecord,
          kind: roleRecord.kind,
          displayName: roleRecord.displayName,
          roles: roleRecord.roles,
          permissionsDescription: roleRecord.permissionsDescription,
          loginUrl: roleRecord.loginUrl,
          provisioningStatus: "pending",
          updatedAt: nowDate.toISOString()
        };
        // Empty invitation status alone cannot prove a direct account absent.
        // Persist intent for recovery, but restore it on definitive pre-effect
        // rejection below. Once creation may have started, keep the pending
        // record so the next same-role request converges instead of falling
        // back into the old-role conflict.
        try {
          await registryWriter.replaceRecord!(recordReplacementExpected, linkedRecord);
          recordReplaced = true;
        } catch {
          return res.status(502).json({ error: "record_replacement_failed" });
        }
      }
      const nameParts = current.displayName.trim().split(/\s+/);
      let provisioned: Awaited<ReturnType<OrisoProvisioningService["provision"]>>;
      try {
        provisioned = await orisoProvisioning.provision({
          record: linkedRecord,
          firstName: nameParts[0] || email.split("@")[0],
          lastName: nameParts.slice(1).join(" ") || "-",
          role: body.role,
          rejectExistingAccount: Boolean(recordReplacementExpected),
          // A rejected login does not prove that a retained incomplete account
          // is absent. Continue that same account without another creation try.
          existingAccountOnly: Boolean(existingRecord
            && ["pending", "failed"].includes(existingRecord.provisioningStatus ?? "")
            && existingRecord.roles.join(",") === requestedRoles.join(",")
            && !recordReplacementExpected),
          onCreationAttempt: (state) => { replacementMayHaveCreatedAccount = state === "started"; },
          storeSetupBinding: async (binding) => {
            if (!registryWriter.bindAccountSetup) throw new OrisoProvisioningError("account_setup_store_failed");
            await registryWriter.bindAccountSetup(linkedRecord!, binding, nowDate.toISOString());
            linkedRecord = { ...linkedRecord!, accountSetup: binding, updatedAt: nowDate.toISOString() };
          },
          storeTotp: async (totpSecret) => {
            await registryWriter.enrollTotp(linkedRecord!, totpSecret, nowDate.toISOString());
            linkedRecord = {
              ...linkedRecord!,
              totpSecret,
              provisioningStatus: "pending",
              updatedAt: nowDate.toISOString()
            };
          }
        });
        replacementMayHaveCreatedAccount ||= provisioned.created;
        // status(email) covers the invitation surface. Directly created users
        // are additionally detected by provision()'s credential probe. Never
        // rewrite the record if that probe authenticated an existing account,
        // including one created concurrently after the status check.
        if (recordReplacementExpected && !provisioned.created) {
          try {
            await registryWriter.replaceRecord!(linkedRecord, recordReplacementExpected);
            recordReplaced = false;
          } catch {
            return res.status(502).json({ error: "record_replacement_failed" });
          }
          return res.status(409).json({
            error: "record_role_conflict_live_account",
            linked: publicLinkedAccount(recordReplacementExpected)
          });
        }
        const readyRecord = {
          ...linkedRecord,
          provisioningStatus: "ready" as const,
          updatedAt: nowDate.toISOString()
        };
        await registryWriter.updateRecord(readyRecord);
        linkedRecord = readyRecord;
      } catch (error) {
        if (recordReplacementExpected && recordReplaced && !replacementMayHaveCreatedAccount) {
          // Credential/profile/admin-auth failures and explicit create conflicts
          // leave a live or unverified identity guarded by its previous roles.
          // The writer re-reads under its lock and refuses changed roles/state;
          // unrelated concurrent credentials/lifetime fields remain untouched.
          try {
            await registryWriter.replaceRecord!(linkedRecord, recordReplacementExpected);
            linkedRecord = recordReplacementExpected;
            recordReplaced = false;
          } catch {
            return res.status(502).json({ error: "record_replacement_failed" });
          }
        } else if (linkedRecord.provisioningStatus !== "ready") {
          try {
            // Failure writes compare the attempt's expected state. A newer
            // successful request may already have made this record READY.
            // If conditional writes are unavailable, retain pending intent.
            await registryWriter.markProvisioningFailed?.(linkedRecord, nowDate.toISOString());
          } catch {
            // Preserve the original provisioning error. A failed status update
            // must never turn a recoverable ORISO failure into a misleading one.
          }
        }
        throw error;
      }
      reconcileRecords([...records.filter((record) => record.id !== linkedRecord!.id), linkedRecord]);
      if (provisioned.created) database.recordApplicationPasswordSetAt(linkedRecord, (options.now?.() ?? new Date()).toISOString());
      database.recordAccountAccess({
        accountId: linkedRecord.id,
        email,
        actorId: user.id,
        action: "oriso_account_provisioned",
        createdAt: nowDate.toISOString(),
        context: { environment }
      });
      if (recordCreated) {
        database.recordAccountAccess({
          accountId: linkedRecord.id,
          email,
          actorId: user.id,
          action: "record_linked",
          createdAt: nowDate.toISOString(),
          context: { environment }
        });
      }
      // Only a brand-new, fully verified product account documents the agency
      // returned by its creation preflight. Existing/failed records stay unknown.
      if (recordCreated && provisioned.created && provisioned.state.state === "ready"
        && linkedRecord.totpSecret && provisioned.agencyNames?.length
        && ["counsellor", "agency-admin", "advice-seeker"].includes(body.role)) {
        const current = database.getMetadata(email);
        database.upsertMetadata(email, { agencies: [...new Set([...current.agencies, ...provisioned.agencyNames])] });
      }
      database.clearOrisoAdminDeletion(linkedRecord.id);
      const linkedView = publicLinkedAccount(linkedRecord);
      if (!linkedView) return res.status(500).json({ error: "record_projection_failed" });
      res.set("Cache-Control", "no-store");
      res.status(provisioned.created ? 201 : 200).json({
        created: provisioned.created,
        recordCreated,
        recordReplaced,
        state: provisioned.state,
        provisioningRole: body.role,
        metadata: metadataWithLinkedRoles(database.getMetadata(email), linkedForAccountView(current, [...records.filter((record) => record.id !== linkedRecord!.id), linkedRecord], user)),
        linked: linkedView,
        requiresApplicationPassword: false
      });
    } catch (error) {
      if (orisoProvisioningHttpError(error, res)) return;
      next(error);
    }
  }));
  api.patch("/accounts/:email", requireActiveHumanSession, async (req, res) => {
    const email = decodeURIComponent(String(req.params.email));
    const current = scopedAccountViews(res.locals.humanUser).find((account) => account.email === email);
    if (!current) return res.status(404).json({ error: "account_not_found" });
    try {
      const patch = metadataPatchSchema.parse(req.body);
      const destination = viewProject({ ...current, metadata: { ...current.metadata, ...patch } });
      if (!res.locals.humanUser.projects.includes(destination)) return res.status(403).json({ error: "scope_denied" });
      const records = await registryProvider.list();
      reconcileRecords(records);
      const value = database.upsertMetadata(email, patch);
      await regenerate();
      res.json(metadataWithLinkedRoles(value, linkedForAccountView({ ...current, metadata: value }, records, res.locals.humanUser)));
    } catch (error) { handleValidation(error, res); }
  });
  api.post("/accounts/bulk-status", requireActiveHumanSession, async (req, res) => {
    try { const body = z.object({ emails: z.array(z.string().email()).min(1), status: z.enum(lifecycleStatuses) }).parse(req.body); const allowed = new Set(scopedAccountViews(res.locals.humanUser).map((account) => account.email)); if (body.emails.some((email) => !allowed.has(email))) return res.status(403).json({ error: "scope_denied" }); const updated = database.bulkStatus(body.emails, body.status); await regenerate(); res.json({ updated }); } catch (error) { handleValidation(error, res); }
  });
  const accountMutationInProgress = (record: TestAccessRecord) =>
    accountMutations.has(`${record.environment}:${record.email?.trim().toLowerCase()}`);
  const candidateCleanup = async (user: HumanUser) => {
    const records = await registryProvider.list();
    reconcileRecords(records);
    const candidates = scopedAccountViews(user).filter((account) =>
      viewProject(account) === "oriso" && account.metadata.lifecycleStatus === "delete_candidate"
    );
    const linked = candidates.flatMap((account) => linkedFromStore(account.email, records))
      .filter((record) => record.project === "oriso" && (record.environment === "dev" || record.environment === "pre-dev"))
      .sort((left, right) => left.id.localeCompare(right.id));
    const eligible = linked.filter((record) =>
      !protectedRecordIds.has(record.id) && !database.testRuns.hasAccountLease(record)
        && !database.isOrisoAdminDeletionPending(record.id) && !accountMutationInProgress(record)
    );
    const revision = createHash("sha256").update(JSON.stringify(
      eligible.map((record) => [record.id, record.email, record.createdAt, record.updatedAt])
    )).digest("hex");
    return { eligible, revision, skipped: linked.length - eligible.length };
  };
  api.get("/accounts/delete-candidate-cleanup", requireAdminSession, async (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const { eligible, revision, skipped } = await candidateCleanup(res.locals.humanUser);
      res.json({ revision, skipped, links: eligible.map(({ id, email, environment }) => ({ id, email, environment })) });
    } catch (error) { next(error); }
  });
  api.post("/accounts/delete-candidate-cleanup", requireAdminSession, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const origin = req.get("Origin");
    if (origin && origin !== (options.expectedOrigin ?? "https://dreambau.com")) {
      return res.status(403).json({ error: "origin_denied" });
    }
    const input = z.object({ revision: z.string().regex(/^[0-9a-f]{64}$/) }).strict().safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "validation_failed" });
    try {
      const user = res.locals.humanUser as HumanUser;
      const { eligible, revision } = await candidateCleanup(user);
      if (input.data.revision !== revision || eligible.some(accountMutationInProgress)) {
        return res.status(409).json({ error: "cleanup_preview_stale" });
      }
      const count = database.unlinkTestAccessRecords(eligible, user.id, (options.now?.() ?? new Date()).toISOString(), "candidate");
      await regenerate().catch(() => console.error("account catalogue export refresh failed after candidate cleanup"));
      res.json({ count });
    } catch (error) {
      if (error instanceof Error && error.message === "cleanup_preview_stale") {
        return res.status(409).json({ error: "cleanup_preview_stale" });
      }
      next(error);
    }
  });
  const individualLinkReset = z.object({
    accountId: z.string().min(1).max(240),
    revision: z.string().regex(/^[0-9a-f]{64}$/)
  }).strict();
  api.delete("/accounts/:email/test-access-link/:environment", requireActiveHumanSession, (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if ((res.locals.session as SessionPrincipal).method !== "passkey") return res.status(403).json({ error: "passkey_required" });
    if ((res.locals.humanUser as HumanUser).role !== "admin") return res.status(403).json({ error: "admin_required" });
    const origin = req.get("Origin");
    if (origin && origin !== (options.expectedOrigin ?? "https://dreambau.com")) return res.status(403).json({ error: "origin_denied" });
    if (req.params.environment !== "dev" && req.params.environment !== "pre-dev") return res.status(400).json({ error: "validation_failed" });
    next();
  }, guardAccountMutation(async (req, res, next) => {
    const input = individualLinkReset.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: "validation_failed" });
    const email = String(req.params.email).trim().toLowerCase();
    const user = res.locals.humanUser as HumanUser;
    const account = scopedAccountViews(user).find((view) => view.email.toLowerCase() === email && viewProject(view) === "oriso");
    if (!account) return res.status(404).json({ error: "account_not_found" });
    try {
      const records = await registryProvider.list();
      reconcileRecords(records);
      const selected = linkedForAccountView(account, records, user).find((record) =>
        record.id === input.data.accountId && record.environment === req.params.environment
      );
      if (!selected) return res.status(404).json({ error: "linked_account_not_found" });
      if (protectedRecordIds.has(selected.id)) return res.status(403).json({ error: "protected_record" });
      if (linkRevision(selected) !== input.data.revision) return res.status(409).json({ error: "cleanup_preview_stale" });
      database.unlinkTestAccessRecords([selected], user.id, (options.now?.() ?? new Date()).toISOString(), "individual");
      const metadata = metadataWithLinkedRoles(database.getMetadata(email), linkedForAccountView(account, records, user));
      await regenerate().catch(() => console.error("account catalogue export refresh failed after individual link reset"));
      res.json({ accountId: selected.id, metadata });
    } catch (error) {
      if (error instanceof Error && error.message === "cleanup_preview_stale") {
        return res.status(409).json({ error: "cleanup_preview_stale" });
      }
      next(error);
    }
  }));
  api.get("/taxonomies", requireActiveHumanSession, (_req, res) => res.json(database.getTaxonomies()));
  const requireTaxonomyProjectSession: express.RequestHandler = (req, res, next) =>
    requireActiveHumanSession(req, res, () => {
      const project = taxonomyProjectSchema.safeParse(req.params.project);
      if (!project.success) return handleValidation(project.error, res);
      if (!(res.locals.humanUser as HumanUser).projects.includes(project.data)) return res.status(403).json({ error: "scope_denied" });
      res.locals.taxonomyProject = project.data;
      next();
    });
  const projectTypesPath = "/taxonomies/conversationTypes/:project";
  api.get(projectTypesPath, requireTaxonomyProjectSession, (_req, res) => {
    res.json({ values: database.getProjectConversationTypes(res.locals.taxonomyProject as TaxonomyProject) });
  });
  api.patch(projectTypesPath, requireTaxonomyProjectSession, async (req, res) => {
    try {
      const result = database.patchProjectConversationType(res.locals.taxonomyProject as TaxonomyProject, conversationTypePatchSchema.parse(req.body));
      if ("error" in result) return res.status(result.error === "conversation_type_not_found" ? 404 : 409).json(result);
      await regenerate();
      return res.json(result);
    } catch (error) { return handleValidation(error, res); }
  });
  const loginTargetsPath = "/taxonomies/loginTargets/:project";
  api.get(loginTargetsPath, requireTaxonomyProjectSession, (_req, res) => {
    res.json({ values: database.getProjectLoginTargets(res.locals.taxonomyProject as TaxonomyProject) });
  });
  api.post(loginTargetsPath, requireTaxonomyProjectSession, (req, res) => {
    try {
      const values = database.addProjectLoginTarget(res.locals.taxonomyProject as TaxonomyProject, loginTargetSchema.parse(req.body));
      if (!values) return res.status(409).json({ error: "login_target_exists" });
      return res.json({ values });
    } catch (error) { return handleValidation(error, res); }
  });
  api.get("/machine-identities/usage", requireAdminSession, (_req, res) => res.json(database.getMachineIdentityUsage()));
  const coordinationProjects = (user: HumanUser) =>
    user.projects.filter((project): project is CoordinationProject =>
      ["oriso", "orimo", "dreambau"].includes(project)
    );
  const scopedCoordination = (user: HumanUser) => {
    const catalog = coordinationForProjects(coordinationProjects(user));
    return {
      ...catalog,
      items: catalog.items.map((item) => ({
        ...item,
        ...database.getCoordinationMetadata(item.id)
      }))
    };
  };
  const scopedCoordinationItem = (itemId: string, user: HumanUser) => {
    const item = coordinationItemById(itemId);
    if (!item) return { status: 404 as const };
    if (!item.projects.some((project) => coordinationProjects(user).includes(project))) {
      return { status: 403 as const };
    }
    return { status: 200 as const, item };
  };
  const coordinationTagSchema = z.object({
    tag: z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{N} ._/-]*$/u)
  });
  const coordinationDiscussionSchema = z.object({
    label: z.string().trim().min(1).max(80),
    url: z.string().url().refine((value) => {
      const hostname = new URL(value).hostname;
      return hostname === "github.com" || hostname.endsWith(".slack.com") || hostname === "matrix.dreambau.com";
    }, "discussion host is not allowed")
  });
  api.use("/context-studio", requireActiveHumanSession, studioRouter(database.contextStudio, () => passkeyStore.listUsers()));
  api.get("/coordination", requireActiveHumanSession, async (_req, res) => {
    const user = res.locals.humanUser;
    res.set("Cache-Control", "no-store").json({
      ...scopedCoordination(user),
      ...(coordinationProjects(user).includes("oriso") ? { security: await readSecurityRegister() } : {})
    });
  });
  api.get("/coordination/runtime", requireActiveHumanSession, async (_req, res, next) => {
    try {
      const loader = options.runtimeStatusLoader ?? loadRuntimeStatuses;
      res.json(await loader(coordinationProjects(res.locals.humanUser)));
    } catch (error) {
      next(error);
    }
  });
  api.post("/coordination/items/:itemId/tags", requireActiveHumanSession, (req, res) => {
    const scoped = scopedCoordinationItem(String(req.params.itemId), res.locals.humanUser);
    if (scoped.status !== 200) return res.status(scoped.status).json({ error: scoped.status === 403 ? "scope_denied" : "coordination_item_not_found" });
    try {
      const { tag } = coordinationTagSchema.parse(req.body);
      res.status(201).json(database.addCoordinationTag(scoped.item.id, tag));
    } catch (error) {
      handleValidation(error, res);
    }
  });
  api.post("/coordination/items/:itemId/discussions", requireActiveHumanSession, (req, res) => {
    const scoped = scopedCoordinationItem(String(req.params.itemId), res.locals.humanUser);
    if (scoped.status !== 200) return res.status(scoped.status).json({ error: scoped.status === 403 ? "scope_denied" : "coordination_item_not_found" });
    try {
      const discussion = coordinationDiscussionSchema.parse(req.body);
      res.status(201).json(database.addCoordinationDiscussion(scoped.item.id, discussion));
    } catch (error) {
      handleValidation(error, res);
    }
  });
  api.use("/release-lists", requireActiveHumanSession, createReleaseListRouter(database.releaseLists));
  api.put("/taxonomies/:kind", requireAdminSession, async (req, res) => {
    try { const kind = taxonomyKindSchema.parse(String(req.params.kind)); const { values } = taxonomyValuesSchema.parse(req.body); const result = database.putTaxonomy(kind, values); await regenerate(); res.json(result); } catch (error) { handleValidation(error, res); }
  });
  api.get("/export/markdown", requireActiveHumanSession, (_req, res) => res.type("text/markdown; charset=utf-8").send(generateMarkdown(scopedAccountViews(res.locals.humanUser), database.getTaxonomies())));
  app.use("/testmails/api", api);
  // Understand-Kit subscription endpoint — a top-level surface of its own, not
  // part of the test-mail dashboard. Same bearer tokens, read-only.
  const understandKitDir = options.understandKitDir === undefined
    ? process.env.UNDERSTAND_KIT_DIR
      ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../understand-kit")
    : options.understandKitDir;
  // dist/server/app.js → dist/cli; from source (tsx) there is no bundle and
  // the endpoint answers 503 until scripts/build-test-access-bundle.sh ran.
  const testAccessCliDir = options.testAccessCliDir === undefined
    ? process.env.TEST_ACCESS_CLI_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../cli")
    : options.testAccessCliDir;
  if (understandKitDir) {
    app.use("/understand/api/v1", createUnderstandKitRouter({
      kitDir: understandKitDir,
      cliDir: testAccessCliDir ?? undefined,
      identities: machineIdentitySource,
      onAuthenticated: (identity) => database.recordMachineIdentityUse(identity.id),
      now: options.now
    }));
  }
  app.get("/testmails/testmails.md", requireActiveHumanSession, (_req, res) => res.type("text/markdown; charset=utf-8").send(generateMarkdown(scopedAccountViews(res.locals.humanUser), database.getTaxonomies())));
  const docsMirrorDir = options.docsMirrorDir === undefined ? process.env.DOCS_MIRROR_DIR ?? null : options.docsMirrorDir;
  if (docsMirrorDir) app.use("/testmails/docs", requireActiveHumanSession, createDocsMirrorRouter(docsMirrorDir));

  const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client");
  app.use("/testmails", express.static(clientDir, { index: false }));
  app.get(["/testmails", "/testmails/", "/testmails/*splat"], (_req, res) => res.sendFile(path.join(clientDir, "index.html")));
  return app;
}

function handleValidation(error: unknown, res: express.Response) {
  if (error instanceof z.ZodError) return res.status(400).json({ error: "validation_failed", fieldErrors: error.flatten().fieldErrors });
  throw error;
}
