import { mkdtemp, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";
import {
  ORISO_CHAT_UNLOCK_WAIT,
  ORISO_REQUIRED_AUTH_STATE,
  activateLoginSubmit,
  isOtpChallenge,
  playwrightLogin,
  resolveVisible,
  runPlaywrightLoginBroker
} from "../src/server/playwright-login-broker.js";

// Mirrors the live ORISO admin login: React assigns dynamic ids, the fields are
// only identifiable semantically, and a search combobox sits above them.
const SEMANTIC_LOGIN_FORM = `<!doctype html>
  <form id="login">
    <input type="search" id="rc_select_0" role="combobox" aria-label="Select login language">
    <label for="_r_1_">Tenant code</label>
    <input type="text" id="_r_1_" placeholder="Tenant code">
    <label for="_r_3_">Username</label>
    <input type="text" id="_r_3_" autocomplete="username" placeholder="Username/Email">
    <label for="_r_4_">Password</label>
    <input type="password" id="_r_4_" autocomplete="current-password" placeholder="Password">
    <button type="button" aria-label="toggle password visibility"></button>
    <button type="submit">Sign in</button>
  </form>
  <script>document.querySelector('#login').addEventListener('submit', (event) => {
    event.preventDefault();
    const user = document.querySelector('#_r_3_').value;
    const password = document.querySelector('#_r_4_').value;
    setTimeout(() => { location.href = '/app?u=' + encodeURIComponent(user) + '&p=' + encodeURIComponent(password); }, 150);
  });</script>`;

function fakeLocator(visible: boolean, label: string) {
  const locator = {
    label,
    first: () => locator,
    isVisible: vi.fn(async () => visible)
  };
  return locator;
}

describe("Playwright login broker", () => {
  it.each(["none", "before", "during"])("recovers a pre-submit form reset only before a request was dispatched (dispatch=%s)", async (dispatch) => {
    let loginRequests = 0;
    let dispatchedRequests = 0;
    let resets = 0;
    const server = createServer((req, res) => {
      if (req.url === "/credential-attempt" && req.method === "POST") {
        dispatchedRequests += 1;
        res.statusCode = 400;
        res.end("rejected");
        return;
      }
      if (req.url === "/reset-observed") {
        resets += 1;
        res.end("ok");
        return;
      }
      if (req.url === "/app?username=test-user&password=test-password") {
        loginRequests += 1;
        res.setHeader("Set-Cookie", "keycloak=fixture-token; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><main></main><script>
        let reset = false;
        function render() {
          document.querySelector('main').innerHTML = '<form><input autocomplete="username" name="username"><input type="password" name="password"><button type="submit" disabled>Sign in</button></form>';
          const form = document.querySelector('form');
          form.addEventListener('input', () => {
            form.querySelector('button').disabled = !form.username.value || !form.password.value;
          });
          form.querySelector('button').addEventListener('pointerover', () => {
            if (!reset) {
              reset = true;
              if (${dispatch === "before"}) fetch('/credential-attempt', { method: 'POST' });
              fetch('/reset-observed');
              render();
              if (${dispatch === "during"}) {
                document.querySelector('input[name="username"]').hidden = true;
                setTimeout(() => {
                  fetch('/credential-attempt', { method: 'POST' });
                  document.querySelector('input[name="username"]').hidden = false;
                }, 2600);
              }
            }
          });
          form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (form.username.value && form.password.value)
              location.href = '/app?' + new URLSearchParams(new FormData(form));
          });
        }
        render();
      </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-reset-login-"));
    const statePath = join(root, "state.json");
    try {
      const login = playwrightLogin({
        username: "test-user", password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/admin/login`, statePath,
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); },
        requiredAuthState: { cookieNames: ["keycloak"], localStorageKeys: [] }
      });
      if (dispatch !== "none") {
        await expect(login).rejects.toThrow(/stalled at/);
        expect(dispatchedRequests).toBe(1);
        expect(loginRequests).toBe(0);
        expect(resets).toBe(1);
        return;
      }
      await login;
      expect(resets).toBe(1);
      expect(loginRequests).toBe(1);
      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(state.cookies).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: "keycloak", value: "fixture-token" })
      ]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 25_000);

  it("uses the configured browser proxy instead of silently connecting directly", async () => {
    const seen: string[] = [];
    const proxy = createServer((req, res) => {
      seen.push(req.url ?? "");
      const path = new URL(req.url ?? "/", "http://fixture.invalid").pathname;
      if (path === "/app") { res.end("signed in"); return; }
      res.setHeader("content-type", "text/html"); res.end(SEMANTIC_LOGIN_FORM);
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const address = proxy.address();
    const directory = await mkdtemp(join(tmpdir(), "broker-proxy-state-"));
    try {
      await playwrightLogin({ username: "fixture-user", password: "fixture-password", loginUrl: "http://broker-proxy-only.invalid/login",
        statePath: join(directory, "state.json"), getOtp: async () => { throw new Error("OTP must not be requested"); },
        proxy: { server: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`, bypass: "<-loopback>" }
      });
      expect(seen).toContain("http://broker-proxy-only.invalid/login");
      expect(seen.some((url) => url.startsWith("http://broker-proxy-only.invalid/app"))).toBe(true);
    } finally { await new Promise<void>((resolve) => proxy.close(() => resolve())); }
  }, 12_000);

  it("re-resolves a semantic login button when React detaches the first match", async () => {
    const detached = {
      first: () => detached,
      isVisible: vi.fn(async () => true),
      click: vi.fn(async () => { throw new Error("element was detached from the DOM"); })
    };
    const replacement = {
      first: () => replacement,
      isVisible: vi.fn(async () => true),
      click: vi.fn(async () => {})
    };
    const candidates = vi.fn()
      .mockReturnValueOnce([detached])
      .mockReturnValueOnce([replacement]);
    const fallback = vi.fn(async () => {});

    await activateLoginSubmit(
      candidates as never,
      fallback,
      async () => false,
      100,
      async () => {}
    );

    expect(detached.click).toHaveBeenCalledOnce();
    expect(replacement.click).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("does not submit twice when a failed click already started the login transition", async () => {
    const detachedAfterDispatch = {
      first: () => detachedAfterDispatch,
      isVisible: vi.fn(async () => true),
      click: vi.fn(async () => { throw new Error("element was detached from the DOM"); })
    };
    const candidates = vi.fn(() => [detachedAfterDispatch]);
    const fallback = vi.fn(async () => {});

    await activateLoginSubmit(
      candidates as never,
      fallback,
      async () => true,
      100,
      async () => {}
    );

    expect(candidates).toHaveBeenCalledOnce();
    expect(detachedAfterDispatch.click).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("resolves the first visible candidate and skips invisible ones", async () => {
    const hidden = fakeLocator(false, "legacy");
    const visible = fakeLocator(true, "semantic");
    const later = fakeLocator(true, "fallback");

    const resolved = await resolveVisible([hidden, visible, later] as never, "username", 1_000);

    expect((resolved as unknown as { label: string }).label).toBe("semantic");
    expect(later.isVisible).not.toHaveBeenCalled();
  });

  it("fails with a named field error when no candidate ever becomes visible", async () => {
    const sleep = vi.fn(async () => {});
    await expect(
      resolveVisible([fakeLocator(false, "none")] as never, "password", 0, sleep)
    ).rejects.toThrow(/login form field "password" was not found/);
  });

  it("cancels a visibility poll when the surrounding login already settled", async () => {
    await expect(
      resolveVisible(
        [fakeLocator(false, "none")] as never,
        "otp",
        1_000,
        async () => {},
        () => true
      )
    ).rejects.toThrow(/polling was cancelled/);
  });

  it("treats a locator that throws while probing as not visible", async () => {
    const broken = { first: () => broken, isVisible: vi.fn(async () => { throw new Error("detached"); }) };
    const good = fakeLocator(true, "semantic");

    const resolved = await resolveVisible([broken, good] as never, "username", 1_000);

    expect((resolved as unknown as { label: string }).label).toBe("semantic");
  });

  it("does not confuse an application element named otp with an identity-provider challenge", () => {
    expect(isOtpChallenge("https://app.oriso-dev.site/app", "https://app.oriso-dev.site", true)).toBe(false);
    expect(isOtpChallenge("https://identity.oriso-dev.site/realms/oriso/login-actions/authenticate", "https://app.oriso-dev.site", true)).toBe(true);
    expect(isOtpChallenge("https://admin.oriso-dev.site/admin/login", "https://admin.oriso-dev.site/admin/login", true)).toBe(true);
    expect(isOtpChallenge("https://admin.oriso-dev.site/admin/login/", "https://admin.oriso-dev.site/admin/login", true)).toBe(true);
  });

  it("treats a same-origin second factor revealed on the login screen as a challenge", () => {
    const login = "https://admin.oriso-dev.site/admin/login";
    // Still on the login screen: the ORISO admin reveals its OTP field inline.
    expect(isOtpChallenge(login, login, true, login)).toBe(true);
    // Navigated on: an element named otp is part of the application, not a challenge.
    expect(isOtpChallenge("https://admin.oriso-dev.site/admin/dashboard", login, true, login)).toBe(false);
    // An invisible field is never a challenge.
    expect(isOtpChallenge(login, login, false, login)).toBe(false);
  });

  it.each([
    { environment: "dev", url: "https://dev.oriso.org/login", allowed: true },
    { environment: "pre-dev", url: "https://predev.oriso.org/login", allowed: false },
    { environment: "dev", url: "https://other.example.test/login", allowed: false }
  ])("hands off only a Dev device ID and keeps its bearer in the private snapshot", async ({ environment, url, allowed }) => {
    const root = await mkdtemp(join(tmpdir(), "broker-transfer-test-"));
    const accountId = `oriso/${environment}/fixture-counsellor`;
    const deviceId = "ORISO_WEB_" + "A".repeat(24);
    const accessToken = "fixture-owned-bearer";
    const write = vi.fn();
    const fetch = vi.fn(async (requestUrl: string) => requestUrl.includes("/accounts?")
      ? Response.json([{ id: accountId, project: "oriso", environment, username: "fixture", loginUrl: url }])
      : Response.json({ secret: "fixture-password" })) as unknown as typeof globalThis.fetch;
    const login = vi.fn(async ({ statePath }: { statePath: string }) => {
      await import("node:fs/promises").then(({ writeFile }) =>
        writeFile(statePath, JSON.stringify({ accessToken })));
      return { ownedMatrixDeviceId: deviceId };
    });
    try {
      const status = await runPlaywrightLoginBroker(accountId, {
        baseUrl: "https://dreambau.com/testmails/api/v1",
        identity: "fixture-identity",
        readKeychainToken: () => "fixture-machine-token",
        fetch,
        login,
        scheduleCleanup: () => {},
        write,
        writeError: vi.fn(),
        stateRoot: root
      }, true);
      expect(status).toBe(allowed ? 0 : 1);
      if (allowed) {
        const json = write.mock.calls[0][0] as string;
        expect(JSON.parse(json)).toMatchObject({ accountId, ownedMatrixDeviceId: deviceId });
        expect(json).not.toContain(accessToken);
      } else {
        expect(login).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(write).not.toHaveBeenCalled();
      }
    } finally {
      await import("node:fs/promises").then(({ rm }) => rm(root, { recursive: true, force: true }));
    }
  });

  it("creates a private state handle without printing credentials or tokens", async () => {
    const root = await mkdtemp(join(tmpdir(), "login-broker-test-"));
    const output: string[] = [];
    const errors: string[] = [];
    const scheduleCleanup = vi.fn();
    const password = "target-password-do-not-leak";
    const token = "machine-token-do-not-leak";
    const login = vi.fn(async ({ statePath }: { statePath: string }) => {
      await import("node:fs/promises").then(({ writeFile }) => writeFile(statePath, '{"cookies":[]}'));
    });

    const result = await runPlaywrightLoginBroker("oriso/pre-dev/test-consultant-001", {
      baseUrl: "https://dreambau.com/testmails/api/v1",
      identity: "codex-m4-oriso",
      readKeychainToken: () => token,
      fetch: vi.fn(async (url: string) => {
        if (url.endsWith("/accounts?project=oriso&environment=pre-dev")) {
          return Response.json([{
            id: "oriso/pre-dev/test-consultant-001",
            project: "oriso",
            environment: "pre-dev",
            username: "test-consultant-001",
            loginUrl: "https://app.oriso-dev.site"
          }]);
        }
        return Response.json({ id: "oriso/pre-dev/test-consultant-001", secret: password });
      }) as unknown as typeof fetch,
      login,
      scheduleCleanup,
      stateRoot: root,
      write: (value) => output.push(value),
      writeError: (value) => errors.push(value),
      now: () => new Date("2026-07-15T08:00:00.000Z")
    });

    expect(result).toBe(0);
    expect(login).toHaveBeenCalledWith(expect.objectContaining({
      username: "test-consultant-001",
      password,
      loginUrl: "https://app.oriso-dev.site",
      ignoreHTTPSErrors: true,
      requiredAuthState: {
        cookieNames: ["keycloak", "oriso_admin_access_token"],
        localStorageKeys: ["auth.keycloak"]
      },
      awaitChatUnlock: ORISO_CHAT_UNLOCK_WAIT
    }));
    const response = JSON.parse(output.join(""));
    expect(response).toMatchObject({
      accountId: "oriso/pre-dev/test-consultant-001",
      expiresAt: "2026-07-15T08:15:00.000Z"
    });
    expect(response.storageState).toContain(root);
    expect((await stat(response.storageState)).mode & 0o777).toBe(0o600);
    expect(scheduleCleanup).toHaveBeenCalledWith(expect.stringContaining(root), 15 * 60 * 1000);
    expect(await readFile(response.storageState, "utf8")).toBe('{"cookies":[]}');
    expect(output.join("") + errors.join("")).not.toContain(password);
    expect(output.join("") + errors.join("")).not.toContain(token);
  });

  it("waits for a real post-submit transition before writing browser state", async () => {
    let appRequests = 0;
    const server = createServer((req, res) => {
      if (req.url === "/app") {
        appRequests += 1;
        res.setHeader("Set-Cookie", "logged_in=1; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><form id="login"><input id="username"><input id="passwordInput"><button>Login</button></form>
        <script>document.querySelector('#login').addEventListener('submit', (event) => {
          event.preventDefault(); setTimeout(() => { location.href = '/app'; }, 150);
        });</script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-real-login-"));
    const statePath = join(root, "state.json");
    try {
      await playwrightLogin({
        username: "test-user", password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`, statePath,
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); }
      });
      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(appRequests).toBe(1);
      expect(state.cookies).toEqual(expect.arrayContaining([expect.objectContaining({ name: "logged_in", value: "1" })]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 20_000);

  it("waits for delayed ORISO auth persistence before writing browser state", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/app") {
        res.setHeader("Content-Type", "text/html");
        res.end(`<!doctype html><p>signed in</p>
          <script>
            setTimeout(() => {
              localStorage.setItem('auth.keycloak', 'delayed-access-token');
            }, 250);
          </script>`);
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><form id="login">
          <input id="username">
          <input id="passwordInput" type="password">
          <button>Login</button>
        </form>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => {
            event.preventDefault();
            location.href = '/app';
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-delayed-auth-"));
    const statePath = join(root, "state.json");
    try {
      await playwrightLogin({
        username: "test-user",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath,
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); },
        requiredAuthState: {
          cookieNames: ["keycloak"],
          localStorageKeys: ["auth.keycloak"]
        }
      });

      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(state.origins).toEqual(expect.arrayContaining([
        expect.objectContaining({
          origin: `http://127.0.0.1:${address.port}`,
          localStorage: expect.arrayContaining([
            expect.objectContaining({
              name: "auth.keycloak",
              value: "delayed-access-token"
            })
          ])
        })
      ]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 20_000);

  it("rejects an ORISO login transition without restorable authentication state", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/app") {
        res.end("signed in without persisted authentication");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html><form id="login">
          <input id="username">
          <input id="passwordInput" type="password">
          <button>Login</button>
        </form>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => {
            event.preventDefault();
            location.href = '/app';
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-missing-auth-"));
    try {
      await expect(playwrightLogin({
        username: "test-user",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath: join(root, "state.json"),
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); },
        requiredAuthState: {
          cookieNames: ["keycloak"],
          localStorageKeys: ["auth.keycloak"]
        }
      })).rejects.toThrow(/no reusable authentication state/i);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 20_000);

  // The ORISO Admin shares its host with the counselling app, so it keeps its
  // session in a cookie of its own: httpOnly, on /admin, set by its auth BFF
  // after the page loaded, and nothing in localStorage. `keycloak` is the name
  // the Admin used before it moved to `oriso_admin_access_token`.
  it.each(["keycloak", "oriso_admin_access_token"])(
    "accepts the ORISO Admin session cookie %s as restorable state",
    async (cookieName) => {
      const server = createServer((req, res) => {
        if (req.method === "POST" && req.url === "/admin/auth/session") {
          res.setHeader(
            "Set-Cookie",
            `${cookieName}=admin-access-token; Path=/admin; HttpOnly; SameSite=Strict`
          );
          res.end("{}");
          return;
        }
        if (req.url === "/admin/dashboard") {
          res.setHeader("Content-Type", "text/html");
          res.end(`<!doctype html><p>signed in</p>
            <script>
              setTimeout(() => { fetch('/admin/auth/session', { method: 'POST' }); }, 250);
            </script>`);
          return;
        }
        res.setHeader("Content-Type", "text/html");
        res.end(`<!doctype html><form id="login">
            <input id="username">
            <input id="passwordInput" type="password">
            <button>Login</button>
          </form>
          <script>
            document.querySelector('#login').addEventListener('submit', (event) => {
              event.preventDefault();
              location.href = '/admin/dashboard';
            });
          </script>`);
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("test server did not bind");
      const root = await mkdtemp(join(tmpdir(), "playwright-admin-cookie-"));
      const statePath = join(root, "state.json");
      try {
        await playwrightLogin({
          username: "test-admin",
          password: "test-password",
          loginUrl: `http://127.0.0.1:${address.port}/admin/login`,
          statePath,
          ignoreHTTPSErrors: false,
          getOtp: async () => { throw new Error("OTP should not be requested"); },
          requiredAuthState: ORISO_REQUIRED_AUTH_STATE
        });

        const state = JSON.parse(await readFile(statePath, "utf8"));
        expect(state.cookies).toEqual(expect.arrayContaining([
          expect.objectContaining({
            name: cookieName,
            value: "admin-access-token",
            path: "/admin",
            httpOnly: true
          })
        ]));
      } finally {
        await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
    },
    20_000
  );

  it("logs in against dynamic React ids using semantic selectors and ignores the search field", async () => {
    let received: URL | null = null;
    const server = createServer((req, res) => {
      if (req.url?.startsWith("/app")) {
        received = new URL(req.url, "http://127.0.0.1");
        res.setHeader("Set-Cookie", "logged_in=1; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(SEMANTIC_LOGIN_FORM);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-semantic-login-"));
    const statePath = join(root, "state.json");
    try {
      await playwrightLogin({
        username: "abe.simpson@dreambau.de",
        password: "semantic-test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath,
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); }
      });

      // Proves the username landed in the semantic field, not the search combobox.
      expect(received!.searchParams.get("u")).toBe("abe.simpson@dreambau.de");
      expect(received!.searchParams.get("p")).toBe("semantic-test-password");
      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(state.cookies).toEqual(expect.arrayContaining([expect.objectContaining({ name: "logged_in", value: "1" })]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 30_000);

  it("clicks a visible Anmelden button without submit semantics", async () => {
    let received: URL | null = null;
    const server = createServer((req, res) => {
      if (req.url?.startsWith("/app")) {
        received = new URL(req.url, "http://127.0.0.1");
        res.setHeader("Set-Cookie", "logged_in=1; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html>
        <form id="login">
          <label for="username">E-Mail</label>
          <input id="username" autocomplete="username">
          <label for="password">Passwort</label>
          <input id="password" type="password" autocomplete="current-password">
          <button id="login-button" type="button"><span aria-hidden="true">&#x2192;</span> Anmelden</button>
        </form>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => event.preventDefault());
          document.querySelector('#login-button').addEventListener('click', () => {
            const user = document.querySelector('#username').value;
            location.href = '/app?u=' + encodeURIComponent(user);
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-material-login-"));
    try {
      await playwrightLogin({
        username: "lisa.simpson@dreambau.de",
        password: "material-test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath: join(root, "state.json"),
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); }
      });

      expect(received?.searchParams.get("u")).toBe("lisa.simpson@dreambau.de");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 30_000);

  it("completes an inline same-origin two-factor login by fetching the code from the broker", async () => {
    let received: URL | null = null;
    const server = createServer((req, res) => {
      if (req.url?.startsWith("/app")) {
        received = new URL(req.url, "http://127.0.0.1");
        res.setHeader("Set-Cookie", "logged_in=1; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      // The OTP field only appears after the first submit, on the same origin.
      res.end(`<!doctype html>
        <form id="login">
          <input type="text" id="_r_3_" autocomplete="username" placeholder="Username/Email">
          <input type="password" id="_r_4_" autocomplete="current-password" placeholder="Password">
          <input type="text" id="_r_5_" placeholder="One-time password" style="display:none">
          <button type="submit">Sign in</button>
        </form>
        <script>
          const form = document.querySelector('#login');
          const otp = document.querySelector('#_r_5_');
          form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (otp.style.display === 'none') { otp.style.display = 'block'; return; }
            setTimeout(() => { location.href = '/app?code=' + encodeURIComponent(otp.value); }, 100);
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-inline-otp-"));
    const getOtp = vi.fn(async () => "654321");
    try {
      await playwrightLogin({
        username: "abe.simpson@dreambau.de",
        password: "inline-otp-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath: join(root, "state.json"),
        ignoreHTTPSErrors: false,
        getOtp
      });

      expect(getOtp).toHaveBeenCalledTimes(1);
      expect(received!.searchParams.get("code")).toBe("654321");
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 30_000);

  it("completes a password-only login although the login screen shows an otp field", async () => {
    // Regression: ORISO renders its inline #otp input with a real bounding box
    // even for accounts without a second factor, so visibility alone made the
    // broker request an OTP. The hub answers 404 for records without a TOTP
    // secret or mailbox, which failed a login that only ever needed a password.
    let appRequests = 0;
    const server = createServer((req, res) => {
      if (req.url === "/app") {
        appRequests += 1;
        res.setHeader("Set-Cookie", "logged_in=1; Path=/; HttpOnly");
        res.end("signed in");
        return;
      }
      res.setHeader("Content-Type", "text/html");
      // The OTP field is visible from the start and stays irrelevant; the
      // navigation is slow enough that the URL is still unchanged right after
      // the submit, which is exactly what used to look like a challenge.
      res.end(`<!doctype html>
        <form id="login">
          <input type="text" id="username" autocomplete="username" placeholder="Username/Email">
          <input type="password" id="passwordInput" autocomplete="current-password" placeholder="Password">
          <input type="text" id="otp" autocomplete="one-time-code" aria-label="One-time password">
          <button type="submit">Sign in</button>
        </form>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => {
            event.preventDefault();
            setTimeout(() => { location.href = '/app'; }, 900);
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-phantom-otp-"));
    const statePath = join(root, "state.json");
    const getOtp = vi.fn(async () => "123456");
    try {
      await playwrightLogin({
        username: "test-user",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath,
        ignoreHTTPSErrors: false,
        getOtp
      });

      expect(getOtp).not.toHaveBeenCalled();
      expect(appRequests).toBe(1);
      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(state.cookies).toEqual(expect.arrayContaining([expect.objectContaining({ name: "logged_in", value: "1" })]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 30_000);

  it("reports the visible stall when a real challenge has no OTP source", async () => {
    // A login that truly needs a second factor but whose record carries none
    // must fail with the page state, not with the hub's 404 for the lookup.
    const server = createServer((_req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end(`<!doctype html>
        <form id="login">
          <input type="text" id="username" autocomplete="username" placeholder="Username/Email">
          <input type="password" id="passwordInput" autocomplete="current-password" placeholder="Password">
          <input type="text" id="otp" autocomplete="one-time-code" aria-label="One-time password">
          <button type="submit">Sign in</button>
        </form>
        <div role="alert">One-time code required</div>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => event.preventDefault());
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-otp-missing-"));
    try {
      await expect(playwrightLogin({
        username: "test-user",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/`,
        statePath: join(root, "state.json"),
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("Test Access API failed with HTTP 404"); }
      })).rejects.toThrow(/stalled at/);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 40_000);

  it("supports the same-origin ORISO Admin password and App-TOTP forms", async () => {
    let submissions = 0;
    const server = createServer((req, res) => {
      if (req.url === "/admin/tenants") {
        res.end("signed in");
        return;
      }
      if (req.url === "/admin/login" && req.method === "POST") {
        submissions += 1;
        if (submissions === 1) {
          res.setHeader("Content-Type", "text/html");
          res.end('<form method="post"><input placeholder="One-time password"><button type="submit">Login</button></form>');
          return;
        }
        res.statusCode = 302;
        res.setHeader("Location", "/admin/tenants");
        res.setHeader("Set-Cookie", "admin_logged_in=1; Path=/; HttpOnly");
        res.end();
        return;
      }
      res.setHeader("Content-Type", "text/html");
      res.end('<form method="post" action="/admin/login"><input autocomplete="username"><input autocomplete="current-password" type="password"><button type="submit">Login</button></form>');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const root = await mkdtemp(join(tmpdir(), "playwright-admin-login-"));
    const statePath = join(root, "state.json");
    const getOtp = vi.fn(async () => "123456");
    try {
      await playwrightLogin({
        username: "platform-admin",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/admin/login`,
        statePath,
        ignoreHTTPSErrors: false,
        getOtp
      });
      const state = JSON.parse(await readFile(statePath, "utf8"));
      expect(submissions).toBe(2);
      expect(getOtp).toHaveBeenCalledOnce();
      expect(state.cookies).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: "admin_logged_in", value: "1" })
      ]));
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }, 20_000);

  it("fails closed and redacts output for missing identity, token, account, secret and OTP", async () => {
    const cases = [
      { identity: "", token: "token", records: [], secret: "password", otp: "123456", login: undefined },
      { identity: "codex-m4-oriso", token: "", records: [], secret: "password", otp: "123456", login: undefined },
      { identity: "codex-m4-oriso", token: "token", records: [], secret: "password", otp: "123456", login: undefined },
      { identity: "codex-m4-oriso", token: "token", records: [{ id: "oriso/pre-dev/test-consultant-001", project: "oriso", environment: "pre-dev", username: "user", loginUrl: "https://app.example.test" }], secret: "", otp: "123456", login: undefined },
      { identity: "codex-m4-oriso", token: "token", records: [{ id: "oriso/pre-dev/test-consultant-001", project: "oriso", environment: "pre-dev", username: "user", loginUrl: "https://app.example.test" }], secret: "password", otp: "", login: async (request: any) => { await request.getOtp(); } }
    ];
    for (const entry of cases) {
      const output: string[] = [];
      const errors: string[] = [];
      const result = await runPlaywrightLoginBroker("oriso/pre-dev/test-consultant-001", {
        baseUrl: "https://dreambau.com/testmails/api/v1",
        identity: entry.identity,
        readKeychainToken: () => entry.token,
        fetch: vi.fn(async (url: string) => url.includes("/accounts?")
          ? Response.json(entry.records)
          : url.endsWith("/secret") ? Response.json({ secret: entry.secret }) : Response.json({ code: entry.otp })) as unknown as typeof fetch,
        login: entry.login,
        stateRoot: await mkdtemp(join(tmpdir(), "broker-failure-")),
        write: (value) => output.push(value),
        writeError: (value) => errors.push(value)
      });
      expect(result).toBe(1);
      expect(output).toEqual([]);
      expect(errors.join("")).not.toContain(entry.token || "never-match");
      expect(errors.join("")).not.toContain(entry.secret || "never-match");
      expect(errors.join("")).not.toContain(entry.otp || "never-match");
      expect(errors.join("")).not.toContain("user");
    }
  });
});

// ORISO-Frontend#1741: a session saved before the chat unlocked asks for a recovery key.
const FIXTURE_DEVICE_ID = "ORISO_WEB_" + "A".repeat(24);
const FIXTURE_MATRIX_TOKEN = "fixture-matrix-token";
describe("ORISO chat unlock before saving the session", () => {
  /** Logs in to a fixture app; `matrixDelayMs` slows the Matrix replies by path. */
  async function loginToApp(
    appScript: string,
    matrixDelayMs: (path: string) => number,
    wait: Partial<typeof ORISO_CHAT_UNLOCK_WAIT>,
    transferMatrixDevice = false
  ) {
    const server = createServer((req, res) => {
      if (req.url?.startsWith("/service/matrix/me/token?")) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ deviceId: FIXTURE_DEVICE_ID, accessToken: FIXTURE_MATRIX_TOKEN }));
        return;
      }
      if (req.url?.startsWith("/_matrix/client/")) {
        setTimeout(() => {
          res.setHeader("Content-Type", "application/json");
          res.end("{}");
        }, matrixDelayMs(req.url));
        return;
      }
      res.setHeader("Content-Type", "text/html");
      if (req.url?.startsWith("/sessions/")) {
        res.end(`<!doctype html><p>app</p><script>
          localStorage.setItem('auth.keycloak', 'fixture-token');
          const unlock = () => {
            const open = indexedDB.open('fixture-crypto', 1);
            open.onupgradeneeded = () => open.result.createObjectStore('keys');
            open.onsuccess = () => {
              const tx = open.result.transaction('keys', 'readwrite');
              tx.objectStore('keys').put('unlocked', 'backup');
            };
          };
          ${appScript}
        </script>`);
        return;
      }
      res.end(`<!doctype html><form id="login">
          <input id="username">
          <input id="passwordInput" type="password">
          <button>Login</button>
        </form>
        <script>
          document.querySelector('#login').addEventListener('submit', (event) => {
            event.preventDefault();
            location.href = '/sessions/consultant/sessionView';
          });
        </script>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test server did not bind");
    const statePath = join(await mkdtemp(join(tmpdir(), "playwright-chat-unlock-")), "state.json");
    try {
      const started = Date.now();
      const { ownedMatrixDeviceId } = await playwrightLogin({
        username: "test-counsellor",
        password: "test-password",
        loginUrl: `http://127.0.0.1:${address.port}/login`,
        transferMatrixDevice,
        statePath,
        ignoreHTTPSErrors: false,
        getOtp: async () => { throw new Error("OTP should not be requested"); },
        requiredAuthState: ORISO_REQUIRED_AUTH_STATE,
        awaitChatUnlock: { ...ORISO_CHAT_UNLOCK_WAIT, ...wait }
      });
      const elapsedMs = Date.now() - started;
      const state = JSON.parse(await readFile(statePath, "utf8"));
      const origin = state.origins.find((entry: { origin: string }) => entry.origin.endsWith(`:${address.port}`));
      return { indexedDB: JSON.stringify(origin?.indexedDB ?? []), elapsedMs, ownedMatrixDeviceId };
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }

  it.each([
    { transfer: true, requestedId: FIXTURE_DEVICE_ID, savedToken: FIXTURE_MATRIX_TOKEN, expected: FIXTURE_DEVICE_ID },
    { transfer: false, requestedId: FIXTURE_DEVICE_ID, savedToken: FIXTURE_MATRIX_TOKEN, expected: undefined },
    { transfer: true, requestedId: "ORISO_WEB_" + "B".repeat(24), savedToken: FIXTURE_MATRIX_TOKEN, expected: undefined },
    { transfer: true, requestedId: FIXTURE_DEVICE_ID, savedToken: "unobserved-token", expected: undefined }
  ])("transfers ownership only for an explicitly requested proven device ($transfer, $requestedId, $expected)", async ({
    transfer,
    requestedId,
    savedToken,
    expected
  }) => {
    const result = await loginToApp(`
      fetch('/service/matrix/me/token?deviceId=' + ${JSON.stringify(requestedId)})
        .then(response => response.json())
        .then(device => {
          localStorage.setItem('matrix_device_id', device.deviceId);
          localStorage.setItem('matrix_access_token', ${JSON.stringify(savedToken)});
          return fetch('/_matrix/client/v3/room_keys/version');
        }).then(unlock);
    `, () => 0, { quietMs: 150, maxMs: 3_000 }, transfer);
    expect(result.indexedDB).toContain("unlocked");
    expect(result.ownedMatrixDeviceId).toBe(expected);
  }, 15_000);

  it("waits for the app's Matrix traffic to settle and keeps its IndexedDB keys", async () => {
    const result = await loginToApp(`
      fetch('/_matrix/client/v3/sync');
      setTimeout(() => { unlock(); fetch('/_matrix/client/v3/room_keys/keys'); }, 1500);
    `, (path) => path.includes("/sync") ? 25_000 : 0, { quietMs: 2_500, maxMs: 30_000 });
    expect(result.indexedDB).toContain("unlocked");
    // The /sync long-poll is still open; the wait must not hold out for it.
    expect(result.elapsedMs).toBeLessThan(15_000);
  }, 45_000);

  // Review: a slow key-backup call is not silence; its keys land after the reply.
  it("waits for a slow key-backup reply instead of timing silence from its start", async () => {
    const result = await loginToApp(`
      fetch('/_matrix/client/v3/room_keys/version').then(unlock);
    `, (path) => path.includes("room_keys") ? 4_000 : 0, { quietMs: 1_500, maxMs: 15_000 });
    expect(result.indexedDB).toContain("unlocked");
  }, 30_000);

  // Review: a call the app starts right on entry must count, or the wait runs to its limit.
  it("sees a Matrix call the app starts on entry and does not run to the limit", async () => {
    const result = await loginToApp(`
      fetch('/_matrix/client/v3/room_keys/version').then(unlock);
    `, () => 0, { quietMs: 1_500, maxMs: 20_000 });
    expect(result.indexedDB).toContain("unlocked");
    expect(result.elapsedMs).toBeLessThan(12_000);
  }, 40_000);
});
