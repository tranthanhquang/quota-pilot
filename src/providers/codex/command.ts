export function codexCommand(action: 'server' | 'version', platform = process.platform): { command: string; args: string[] } {
  if (platform === 'win32') {
    // Windows npm installs a .cmd shim; only these fixed strings reach cmd.exe.
    return { command: process.env.ComSpec ?? process.env.COMSPEC ?? 'cmd.exe',
      args: ['/d', '/s', '/c', action === 'server' ? 'codex app-server --listen stdio://' : 'codex --version'] };
  }
  return { command: 'codex', args: action === 'server' ? ['app-server', '--listen', 'stdio://'] : ['--version'] };
}
