import { spawn } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { z } from 'zod';
import { codexEnvironment, prepareProfile } from '../../security/local.js';
import { normalizeQuota } from '../../core/quota/quota.js';
import type { Identity, QuotaSnapshot } from '../../types/index.js';
import { AppError, terminalText, upstreamError } from '../../utils/errors.js';
import type { QuotaProvider } from '../provider.interface.js';
import { RpcClient } from './rpc.js';
import { codexCommand } from './command.js';

const accountSchema = z.object({
  account: z.object({ type: z.literal('chatgpt'), email: z.string().nullable(), planType: z.string() }).nullable(),
  userId: z.string().nullable().optional(),
});
const loginSchema = z.object({ type: z.literal('chatgpt'), loginId: z.string(), authUrl: z.url() });
const deviceLoginSchema = z.object({ type: z.literal('chatgptDeviceCode'), loginId: z.string(), verificationUrl: z.url(), userCode: z.string().min(1).max(128) });
const loginCompletedSchema = z.object({ loginId: z.string().nullable(), success: z.boolean(), error: z.string().nullable().optional() });
const itemSchema = z.object({ type: z.string(), text: z.string().optional() });
const turnSchema = z.object({ id: z.string(), status: z.string(), items: z.array(itemSchema).optional(), error: z.unknown().optional() });
const completionSchema = z.object({ threadId: z.string(), turn: turnSchema });
const requirementsSchema = z.object({ requirements: z.object({
  hooks: z.record(z.string(), z.unknown()).nullable(),
  cliAuthCredentialsStore: z.string().nullable(), chatgptBaseUrl: z.string().nullable(), modelProvider: z.string().nullable(),
}).nullable() });

function officialChatgptBase(value: string | null | undefined): boolean {
  return value == null || value.replace(/\/$/, '') === 'https://chatgpt.com/backend-api';
}

function validated<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('PROTOCOL');
  return result.data;
}

export class CodexProvider implements QuotaProvider {
  private constructor(private readonly rpc: RpcClient, private readonly workspace: string) {}

  static async connect(profile: string): Promise<CodexProvider> {
    const workspace = await prepareProfile(profile);
    const command = codexCommand('server');
    const rpc = new RpcClient(command.command, command.args, workspace, codexEnvironment(profile));
    try {
      const initialized = await rpc.request('initialize', {
        clientInfo: { name: 'gpt_quota_manager', title: 'GPT Quota Manager', version: '1.12.28' },
        capabilities: { experimentalApi: true },
      });
      const init = validated(z.object({ userAgent: z.string(), codexHome: z.string() }), initialized);
      if (await realpath(init.codexHome) !== await realpath(profile)) throw new AppError('UNSUPPORTED');
      rpc.notify('initialized');
      const effective = validated(z.object({ config: z.object({
        cli_auth_credentials_store: z.literal('keyring'), forced_login_method: z.literal('chatgpt'),
        model_provider: z.literal('openai'), chatgpt_base_url: z.string().nullable().optional(),
        openai_base_url: z.string().nullable().optional(),
      }) }), await rpc.request('config/read', { includeLayers: false, cwd: workspace }));
      if (effective.config.openai_base_url != null || !officialChatgptBase(effective.config.chatgpt_base_url)) throw new AppError('UNSUPPORTED');
      const policy = validated(requirementsSchema, await rpc.request('configRequirements/read')).requirements;
      if (policy && ((policy.cliAuthCredentialsStore !== null && policy.cliAuthCredentialsStore !== 'keyring') ||
        (policy.modelProvider !== null && policy.modelProvider !== 'openai') || !officialChatgptBase(policy.chatgptBaseUrl))) throw new AppError('UNSUPPORTED');
      return new CodexProvider(rpc, workspace);
    } catch (error) { await rpc.close(); throw error; }
  }

  // Explicit constructor seam for spawned protocol fixtures; production connect always runs Codex.
  static fromTransport(rpc: RpcClient, workspace: string): CodexProvider { return new CodexProvider(rpc, workspace); }

  async identity(): Promise<Identity> {
    const raw = await this.rpc.request('account/read', { refreshToken: false });
    const result = accountSchema.safeParse(raw);
    if (!result.success || !result.data.account) throw new AppError('AUTH');
    return { providerUserId: result.data.userId ?? null, email: result.data.account.email, plan: result.data.account.planType };
  }

  async login(onUrl: (url: string, userCode?: string) => void, deviceAuth = false): Promise<Identity> {
    const raw = await this.rpc.request('account/login/start', { type: deviceAuth ? 'chatgptDeviceCode' : 'chatgpt' });
    const response = deviceAuth ? validated(deviceLoginSchema, raw) : validated(loginSchema, raw);
    const loginUrl = response.type === 'chatgptDeviceCode' ? response.verificationUrl : response.authUrl;
    const url = new URL(loginUrl);
    if (url.protocol !== 'https:' || !['auth.openai.com', 'auth0.openai.com', 'chatgpt.com'].includes(url.hostname) || url.username || url.password) throw new AppError('PROTOCOL');
    try {
      onUrl(loginUrl, response.type === 'chatgptDeviceCode' ? terminalText(response.userCode) : undefined);
      const completed = validated(loginCompletedSchema, await this.rpc.waitFor('account/login/completed', value => {
        const event = loginCompletedSchema.safeParse(value);
        return event.success && event.data.loginId === response.loginId;
      }, 180_000));
      if (!completed.success) throw upstreamError(completed.error ?? 'authentication failed');
      return await this.identity();
    } catch (error) {
      await this.rpc.request('account/login/cancel', { loginId: response.loginId }, 2000).catch(() => undefined);
      throw error;
    }
  }

  async quota(): Promise<QuotaSnapshot> {
    try { return normalizeQuota(await this.rpc.request('account/rateLimits/read')); }
    catch (error) {
      if (error instanceof AppError && error.code === 'UNSUPPORTED') return normalizeQuota({});
      throw error;
    }
  }

  async test(): Promise<string> {
    const policy = validated(requirementsSchema, await this.rpc.request('configRequirements/read'));
    const hooks = policy.requirements?.hooks;
    if (hooks && Object.values(hooks).some(value => value !== null && (!Array.isArray(value) || value.length !== 0))) throw new AppError('MANAGED_HOOKS');
    const response = validated(z.object({
      isolatedDynamicTools: z.boolean().optional(),
      thread: z.object({ id: z.string(), ephemeral: z.boolean() }),
      modelProvider: z.string(), instructionSources: z.array(z.string()).optional(),
    }), await this.rpc.request('thread/start', {
      modelProvider: 'openai', allowProviderModelFallback: false,
      cwd: this.workspace, sandbox: 'read-only', approvalPolicy: 'never',
      ephemeral: true, isolatedDynamicTools: true, dynamicTools: [], environments: [],
      baseInstructions: 'You are responding to a manual account connectivity check. Reply only with OK.',
      developerInstructions: 'Use only the supplied text. No tools, files, commands or external actions.',
    }));
    if (response.isolatedDynamicTools !== true || !response.thread.ephemeral || response.modelProvider !== 'openai' || !response.instructionSources || response.instructionSources.length !== 0) throw new AppError('UNSUPPORTED');
    const threadId = response.thread.id;
    const started = validated(z.object({ turn: turnSchema }), await this.rpc.request('turn/start', {
      threadId, input: [{ type: 'text', text: 'Reply with exactly OK.', text_elements: [] }],
    }));
    const completed = validated(completionSchema, await this.rpc.waitFor('turn/completed', value => {
      const event = completionSchema.safeParse(value);
      return event.success && event.data.threadId === threadId && event.data.turn.id === started.turn.id;
    }, 60_000));
    if (completed.turn.status !== 'completed') throw upstreamError(completed.turn.error ?? 'upstream turn failed');
    const items = [...(completed.turn.items ?? [])];
    const eventSchema = z.object({ threadId: z.string(), turnId: z.string(), item: itemSchema });
    for (const raw of this.rpc.takeNotifications('item/completed')) {
      const event = eventSchema.safeParse(raw);
      if (event.success && event.data.threadId === threadId && event.data.turnId === started.turn.id) items.push(event.data.item);
    }
    if (items.some(item => !['agentMessage', 'userMessage', 'reasoning'].includes(item.type))) throw new AppError('UNSUPPORTED');
    const responseTexts = [...new Set(items.filter(item => item.type === 'agentMessage' && item.text !== undefined).map(item => item.text as string))];
    if (!responseTexts.length) throw new AppError('PROTOCOL');
    return terminalText(responseTexts.join('\n'));
  }

  async logout(): Promise<void> { await this.rpc.request('account/logout'); }
  async close(): Promise<void> { await this.rpc.close(); }
}

export function openLoginBrowser(url: string): void {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]] :
    process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  const child = spawn(command as string, args as string[], { stdio: 'ignore', shell: false, windowsHide: true });
  child.on('error', () => undefined);
  child.unref();
}
