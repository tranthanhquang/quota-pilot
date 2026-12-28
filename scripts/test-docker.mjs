import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';

const root = fileURLToPath(new URL('..', import.meta.url));
const project = `gpt-quota-test-${process.pid}-${randomBytes(3).toString('hex')}`;
const image = `${project}:local`;
const temporary = await mkdtemp(join(tmpdir(), `${project}-`));
const passwordFile = join(temporary, 'keyring-password');
const password = randomBytes(32).toString('hex');
const probe = randomBytes(24).toString('hex');
const env = { ...process.env, GPT_QUOTA_IMAGE: image, GPT_QUOTA_KEYRING_PASSWORD_FILE: passwordFile };
const compose = ['compose', '--project-name', project, '--file', join(root, 'compose.yaml')];

function docker(args, { input, timeout = 30_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile('docker', args, { env, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      if (error) reject(Object.assign(new Error(`Docker ${args[0]} failed (exit ${error.code ?? 'unknown'}); no secret output logged.`), { code: error.code }));
      else resolve(stdout.trim());
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input ?? '');
  });
}
const run = (args, options) => docker([...compose, ...args], options);
const exec = (args, options) => run(['exec', '-T', 'quota', ...args], options);
const step = message => console.log(`[Docker] ${message}`);

let failure;
try {
  await writeFile(passwordFile, password, { mode: 0o444 });
  step('building isolated runtime image');
  await run(['build'], { timeout: 600_000 });
  const config = JSON.parse(await run(['config', '--format', 'json']));
  assert.equal(config.services.quota.read_only, true);
  assert(config.services.quota.ports.every(port => port.host_ip === '127.0.0.1'), 'web port must bind loopback only');
  assert(!JSON.stringify(config).includes(password), 'unlock secret must not be embedded in Compose');

  step('starting private D-Bus + encrypted keyring');
  await run(['up', '--detach', '--wait', '--wait-timeout', '45'], { timeout: 60_000 });
  assert.equal(await exec(['id', '-u']), '1000');
  assert.equal(await exec(['quota-healthcheck']), '');
  const id = await run(['ps', '--quiet', 'quota']);
  assert.equal(await docker(['inspect', '--format', '{{.HostConfig.ReadonlyRootfs}}', id]), 'true');
  const ports = JSON.parse(await docker(['inspect', '--format', '{{json .NetworkSettings.Ports}}', id]));
  assert.equal(ports['8787/tcp'][0].HostIp, '127.0.0.1');
  step('authenticated web UI is connected and rejects missing owner access key');
  await exec(['node', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {readFile} from 'node:fs/promises';
    const base='http://127.0.0.1:8787';
    assert((await (await fetch(base)).text()).includes('Quota Pilot'));
    assert.equal((await fetch(base+'/api/accounts')).status,401);
    const key=(await readFile(process.env.GPT_QUOTA_HOME+'/web-access-token','utf8')).trim();
    assert.equal((await fetch(base+'/api/accounts',{headers:{Authorization:'Bearer '+key}})).status,200);
  `]);

  step('real Linux Codex version/preflight, no OAuth or inference');
  assert.equal(await exec(['codex', '--version']), 'codex-cli 0.180.0');
  await exec(['gpt-quota', 'doctor']);
  await exec(['node', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {CodexProvider} from '/app/dist/providers/codex/provider.js';
    const profile=process.env.GPT_QUOTA_HOME+'/profiles/00000000-0000-4000-8000-000000000001';
    const provider=await CodexProvider.connect(profile);
    try { await assert.rejects(provider.identity(), {code:'AUTH'}); } finally { await provider.close(); }
  `]);

  step('storing synthetic metadata and encrypted keyring test item');
  await exec(['node', '--input-type=module', '-e', `
    import {Store} from '/app/dist/storage/store.js';
    const store=new Store(process.env.GPT_QUOTA_HOME);
    try {store.create('docker-persistence');} finally {store.close();}
  `]);
  await exec(['secret-tool', 'store', '--label=Container persistence test', 'application', project, 'purpose', 'persistence'], { input: probe });
  const lookup = () => exec(['secret-tool', 'lookup', 'application', project, 'purpose', 'persistence']);
  assert((await lookup()) === probe, 'keyring test item unreadable');
  await exec(['node', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import {readdir,readFile} from 'node:fs/promises';
    const path=process.env.XDG_DATA_HOME+'/keyrings';
    const files=(await readdir(path)).filter(name=>name.endsWith('.keyring'));
    assert(files.length>0,'persistent keyring file missing');
    let all=''; for(const name of files) all+=(await readFile(path+'/'+name)).toString('latin1');
    let value=''; for await(const chunk of process.stdin) value+=chunk;
    assert(!all.includes(value),'test item found in plaintext keyring');
  `], { input: probe });

  step('rejecting a second container against the same volume');
  await assert.rejects(run(['run', '--rm', '--no-deps', '-T', 'quota']), { code: 73 });

  step('recreating container and verifying persistent metadata/keyring');
  await run(['down']);
  await run(['up', '--detach', '--wait', '--wait-timeout', '45'], { timeout: 60_000 });
  assert((await lookup()) === probe, 'keyring item lost after recreation');
  assert((await exec(['gpt-quota', 'accounts'])).includes('docker-persistence'), 'metadata lost after recreation');

  step('wrong unlock password fails without replacing stored data');
  await run(['stop']);
  await chmod(passwordFile, 0o600);
  await writeFile(passwordFile, randomBytes(32).toString('hex'));
  await chmod(passwordFile, 0o444);
  await assert.rejects(run(['run', '--rm', '--no-deps', '-T', 'quota']), { code: 1 });
  await chmod(passwordFile, 0o600);
  await writeFile(passwordFile, password);
  await chmod(passwordFile, 0o444);
  await run(['up', '--detach', '--wait', '--wait-timeout', '45'], { timeout: 60_000 });
  assert((await lookup()) === probe, 'original keyring did not recover after correct password');
  assert((await exec(['gpt-quota', 'accounts'])).includes('docker-persistence'), 'metadata changed during failed unlock');

  step('missing unlock secret fails before service startup');
  await assert.rejects(docker(['run', '--rm', image]), { code: 1 });
  step('all assertions passed; no ChatGPT login/model request sent');
} catch (error) {
  failure = error;
} finally {
  try { await run(['down', '--volumes', '--remove-orphans']); }
  catch { failure ??= new Error('Could not clean up test-owned Compose project.'); }
  try { await docker(['image', 'rm', image]); }
  catch { failure ??= new Error('Could not remove test-owned image tag.'); }
  await rm(temporary, { recursive: true, force: true });
}
if (failure) { console.error(failure.message); process.exitCode = 1; }
