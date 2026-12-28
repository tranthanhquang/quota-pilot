import { accountIdSchema, profileDirectory } from '../../config/index.js';
import { join } from 'node:path';
import { withLock } from '../../security/local.js';
import type { Store } from '../../storage/store.js';
import type { ProviderFactory, QuotaProvider } from '../../providers/provider.interface.js';
import type { Account, Identity, QuotaSnapshot, TestResult } from '../../types/index.js';
import { AppError, safeError } from '../../utils/errors.js';
import { compareQuota } from '../quota/quota.js';

export function verifyIdentity(account: Account, identity: Identity): void {
  if (account.providerUserId !== null) {
    if (account.providerUserId !== identity.providerUserId) throw new AppError('IDENTITY');
  } else if (account.email !== null) {
    if (account.email !== identity.email) throw new AppError('IDENTITY');
  } else if (identity.providerUserId === null && identity.email === null) throw new AppError('IDENTITY');
}

type StatusSource = 'manual' | 'automatic';

export class AccountService {
  constructor(private readonly store: Store, private readonly root: string, private readonly factory: ProviderFactory) {}

  private recordError(id: string, error: unknown, source?: StatusSource): AppError {
    const safe = safeError(error);
    this.store.transaction(() => {
      if (safe.code === 'AUTH' || safe.code === 'IDENTITY') this.store.setAuth(id, 'expired');
      this.store.event(id, safe.code === 'AUTH' || safe.code === 'IDENTITY' ? 'auth_error' : safe.code === 'RATE_LIMIT' ? 'rate_limit_error' : 'error', { code: safe.code, ...(source ? { source } : {}) });
    });
    return safe;
  }

  private async using<T>(selector: string, operation: (account: Account, provider: QuotaProvider) => Promise<T>, source?: StatusSource): Promise<T> {
    const selected = this.store.account(selector);
    return withLock(profileDirectory(this.root, selected.id), async () => {
      let provider: QuotaProvider | undefined;
      try {
        const account = this.store.account(selected.id);
        provider = await this.factory(profileDirectory(this.root, account.id));
        return await operation(account, provider);
      } catch (error) {
        const safe = safeError(error);
        if (safe.code === 'LOCKED') throw error;
        throw this.recordError(selected.id, error, source);
      }
      finally { await provider?.close(); }
    });
  }

  async login(options: { alias?: string; account?: string; deviceAuth?: boolean; attemptId?: string }, onUrl: (url: string, userCode?: string) => void): Promise<Account> {
    if (options.alias && options.account) throw new AppError('INVALID_INPUT');
    if (options.attemptId !== undefined && !accountIdSchema.safeParse(options.attemptId).success) throw new AppError('INVALID_INPUT');
    // Browser profiles share Codex's loopback callback; lock before creating/logging out an account.
    if (!options.deviceAuth) return withLock(join(this.root, '.browser-login'), () => this.loginAccount(options, onUrl));
    return this.loginAccount(options, onUrl);
  }

  private async loginAccount(options: { alias?: string; account?: string; deviceAuth?: boolean; attemptId?: string }, onUrl: (url: string, userCode?: string) => void): Promise<Account> {
    const selected = options.account ? this.store.account(options.account) : this.store.create(options.alias);
    return this.using(selected.id, async (account, provider) => {
      if (options.account) {
        await provider.logout();
        this.store.setAuth(account.id, 'logged_out');
      }
      const identity = await provider.login(onUrl, options.deviceAuth);
      try { verifyIdentity(account, identity); }
      catch (error) { await provider.logout(); throw error; }
      this.store.transaction(() => {
        this.store.authenticated(account.id, identity);
        this.store.event(account.id, 'login', { status: 'authenticated', ...(options.attemptId ? { attemptId: options.attemptId } : {}) });
      });
      return this.store.account(account.id);
    });
  }

  private async authenticated(account: Account, provider: QuotaProvider): Promise<void> {
    if (account.authStatus !== 'authenticated' && account.authStatus !== 'expired') throw new AppError('AUTH');
    const identity = await provider.identity();
    verifyIdentity(account, identity);
    this.store.updateIdentity(account.id, identity);
  }

  async status(selector: string, source: StatusSource = 'manual'): Promise<QuotaSnapshot> {
    return this.using(selector, async (account, provider) => {
      await this.authenticated(account, provider);
      const snapshot = await provider.quota();
      this.store.snapshot(account.id, snapshot);
      return snapshot;
    }, source);
  }

  async test(selector: string): Promise<TestResult> {
    return this.using(selector, async (account, provider) => {
      await this.authenticated(account, provider);
      const before = await provider.quota();
      this.store.snapshot(account.id, before);
      let response: string | null = null;
      let errorCode: string | null = null;
      let after: QuotaSnapshot | null = null;
      let afterErrorCode: string | null = null;
      try { response = await provider.test(); }
      catch (error) { errorCode = this.recordError(account.id, error).code; }
      try { after = await provider.quota(); }
      catch (error) { afterErrorCode = this.recordError(account.id, error).code; }
      if (after) this.store.snapshot(account.id, after);
      const result: TestResult = { status: errorCode ? 'failed' : after ? 'completed' : 'partial', response, errorCode, afterErrorCode, before, after,
        comparison: after ? compareQuota(before, after) : null };
      this.store.transaction(() => {
        if (response !== null && !errorCode) this.store.successfulRequest(account.id);
        // Store normalized evidence only; model text is displayed, never added to history.
        this.store.event(account.id, 'test_request', { ...result, response: undefined });
      });
      return result;
    });
  }

  async rename(selector: string, alias: string): Promise<Account> {
    const account = this.store.account(selector);
    return withLock(profileDirectory(this.root, account.id), async () => this.store.rename(account.id, alias));
  }

  async logout(selector: string, confirmed: boolean, remove = false): Promise<void> {
    if (!confirmed) throw new AppError('CONFIRMATION');
    await this.using(selector, async (account, provider) => {
      await provider.logout();
      this.store.transaction(() => {
        if (remove) this.store.remove(account.id);
        else { this.store.setAuth(account.id, 'logged_out'); this.store.event(account.id, 'logout', { historyRetained: true }); }
      });
    });
  }
}
