import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codexEnvironment } from '../../security/local.js';
import { codexCommand } from '../../providers/codex/command.js';

export interface Diagnostic { check: string; status: 'OK' | 'WARN' | 'FAIL'; detail: string }

export async function doctor(root: string): Promise<Diagnostic[]> {
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  const results: Diagnostic[] = [
    { check: 'Node.js', status: major > 22 || (major === 22 && minor >= 16) ? 'OK' : 'FAIL', detail: process.versions.node },
    { check: 'SQLite/data', status: 'OK', detail: root },
  ];
  const probe = await mkdtemp(join(tmpdir(), 'gpt-quota-doctor-'));
  try {
    const command = codexCommand('version');
    const { stdout } = await promisify(execFile)(command.command, command.args, { cwd: probe, env: codexEnvironment(probe), timeout: 5000, windowsHide: true });
    const version = stdout.trim().match(/^codex-cli (\d+\.\d+\.\d+)$/)?.[1];
    results.push({ check: 'Codex CLI', status: !version ? 'FAIL' : version === '0.180.0' ? 'OK' : 'WARN', detail: version ?? 'Không nhận diện được phiên bản' });
  } catch { results.push({ check: 'Codex CLI', status: 'FAIL', detail: 'Không chạy được codex --version; cài @openai/codex@0.180.0' }); }
  finally { await rm(probe, { recursive: true, force: true }); }
  results.push({ check: 'OS keyring', status: 'WARN', detail: 'Chỉ keyring; chưa xác minh đăng nhập thật. Không fallback plaintext.' });
  results.push({ check: 'Managed hooks', status: 'WARN', detail: 'Cần quản trị viên audit command hooks trước nghiệm thu môi trường yêu cầu không host command.' });
  return results;
}
