import { Command, Option } from 'commander';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { join } from 'node:path';
import { AccountService } from '../core/accounts/service.js';
import { doctor } from '../core/diagnostics/doctor.js';
import { dataDirectory, parseAlias } from '../config/index.js';
import { CodexProvider, openLoginBrowser } from '../providers/codex/provider.js';
import { privateDirectory } from '../security/local.js';
import type { Store } from '../storage/store.js';
import { AppError, safeError, terminalText } from '../utils/errors.js';
import { accountRows, printable, quotaRows } from './presentation.js';

async function confirmation(message: string, yes?: boolean): Promise<boolean> {
  if (yes === true) return true;
  if (!stdin.isTTY || !stdout.isTTY) throw new AppError('CONFIRMATION');
  const readline = createInterface({ input: stdin, output: stdout });
  try { return /^(y|yes)$/i.test((await readline.question(`${message} [y/N] `)).trim()); }
  finally { readline.close(); }
}

export function createProgram(): Command {
  const program = new Command().name('gpt-quota').description('Quản lý tài khoản và quota Codex cục bộ').version('1.12.28').showHelpAfterError();
  let store: Store | undefined;
  let service: AccountService | undefined;
  let root: string;
  async function context(): Promise<{ store: Store; service: AccountService; root: string }> {
    if (!store || !service) {
      root = dataDirectory();
      await privateDirectory(root);
      await privateDirectory(join(root, 'profiles'));
      // Set restrictive creation permissions before SQLite creates WAL/SHM files.
      process.umask(0o077);
      const { Store } = await import('../storage/store.js');
      store = new Store(root);
      service = new AccountService(store, root, CodexProvider.connect);
    }
    return { store, service, root };
  }
  const action = <Args extends unknown[]>(callback: (...args: Args) => Promise<void>) => async (...args: Args) => {
    try { await callback(...args); }
    finally { store?.close(); store = undefined; service = undefined; }
  };

  program.command('login').description('Đăng nhập ChatGPT bằng trình duyệt; profile độc lập')
    .option('--device-auth', 'Đăng nhập bằng mã thiết bị trên VPS/headless; không mở trình duyệt tại đây')
    .addOption(new Option('--alias <name>', 'Alias cho tài khoản mới').conflicts('account'))
    .addOption(new Option('--account <id-or-alias>', 'Đăng nhập lại đúng danh tính đã lưu').conflicts('alias'))
    .action(action(async (options: { alias?: string; account?: string; deviceAuth?: boolean }) => {
      if (options.alias) parseAlias(options.alias);
      const { service } = await context();
      const account = await service.login(options, (url, userCode) => {
        console.log(options.deviceAuth ? 'Mở URL trên máy cá nhân và nhập mã bên dưới (không chia sẻ mã):' : 'Mở URL sau nếu trình duyệt không tự mở (không chia sẻ URL đăng nhập):');
        console.log(url);
        if (userCode) console.log(`Mã thiết bị: ${userCode}`);
        if (!options.deviceAuth) openLoginBrowser(url);
      });
      console.table(accountRows([account]));
    }));

  program.command('accounts').description('Danh sách metadata tài khoản cục bộ').action(action(async () => {
    const { store } = await context(); console.table(accountRows(store.accounts()));
  }));

  program.command('alias').argument('<account>').argument('<name>').description('Đổi alias tài khoản')
    .action(action(async (account: string, name: string) => {
      parseAlias(name); const { service } = await context(); console.table(accountRows([await service.rename(account, name)]));
    }));

  program.command('status').description('Đọc quota; không gửi model request')
    .addOption(new Option('--account <id-or-alias>').conflicts('all'))
    .addOption(new Option('--all', 'Đọc tuần tự mọi tài khoản').conflicts('account'))
    .action(action(async (options: { account?: string; all?: boolean }) => {
      if (!options.account && !options.all) throw new AppError('INVALID_INPUT');
      const { store, service } = await context();
      const accounts = options.all ? store.accounts() : [store.account(options.account as string)];
      for (const account of accounts) {
        console.log(terminalText(`${account.alias} (${account.id})`));
        try { console.table(quotaRows(await service.status(account.id))); }
        catch (error) {
          const safe = safeError(error); console.error(`${safe.code}: ${safe.message}`); process.exitCode = 1;
        }
      }
    }));

  program.command('test').description('Gửi một request thủ công, tiêu thụ quota thật; không retry')
    .requiredOption('--account <id-or-alias>')
    .action(action(async (options: { account: string }) => {
      const { service } = await context(); const result = await service.test(options.account);
      console.log(printable(result));
      if (result.status !== 'completed') process.exitCode = 1;
    }));

  program.command('history').description('Lịch sử cục bộ; không gọi Codex').requiredOption('--account <id-or-alias>')
    .option('--limit <number>', 'Số events (1–1000)', '50')
    .action(action(async (options: { account: string; limit: string }) => {
      const limit = Number(options.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new AppError('INVALID_INPUT');
      const { store } = await context();
      for (const event of store.history(store.account(options.account).id, limit)) console.log(printable(event));
    }));

  for (const command of ['logout', 'remove'] as const) {
    program.command(command).description(command === 'logout' ? 'Xóa credentials cục bộ, giữ lịch sử' : 'Đăng xuất và xóa metadata/lịch sử tài khoản')
      .requiredOption('--account <id-or-alias>').option('--yes', 'Xác nhận thao tác rõ ràng')
      .action(action(async (options: { account: string; yes?: boolean }) => {
        const { store, service } = await context();
        const account = store.account(options.account);
        const confirmed = await confirmation(`${command} ${account.alias}?`, options.yes);
        await service.logout(account.id, confirmed, command === 'remove');
        console.log(command === 'logout' ? 'Đã đăng xuất; giữ lại lịch sử.' : 'Đã xóa tài khoản và lịch sử cục bộ.');
      }));
  }

  program.command('doctor').description('Kiểm tra môi trường; không đăng nhập hoặc gửi inference').action(action(async () => {
    const { root } = await context(); const results = await doctor(root);
    console.table(results); if (results.some(r => r.status === 'FAIL')) process.exitCode = 1;
  }));
  program.command('web-token').description('Hiển thị mã truy cập quản trị web; không chia sẻ mã này').option('--rotate', 'Tạo mã mới ngay lập tức').action(async (options: { rotate?: boolean }) => {
    const { webAccessToken } = await import('../web/access.js');
    console.log(await webAccessToken(dataDirectory(), options.rotate === true));
  });
  return program;
}
