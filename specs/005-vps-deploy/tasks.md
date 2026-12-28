# VPS deployment checklist — authoritative

| ID | Status | Objective / acceptance | Depends on | Evidence |
|---|---|---|---|---|
| V01 | DONE | Secure SSH and target/pre-existing resource inventory | — | Strict known-host/key+private askpass; Ubuntu24.04 amd64/Docker ready, apps/quota-pilot absent, no quota volumes/containers,8787 unused; wg-easy healthy |
| V02 | DONE | Local gates and whitelisted release archive/SHA; protect credential file | V01 | build/lint/typecheck exit0; focused UI/access/HTTP tests28/28;32 whitelist files, source957c0b3df362…, archive dcf2f93f4da8…; no credentials/deps/screenshots |
| V03 | DONE | Isolated remote release/one-time keyring secret/Compose build/start | V02 | Archive +32 source hashes verified; tar mode-preservation correction, build exit0 native amd64; container healthy, secret/volume retained |
| V04 | DONE | Actual VPS health/auth/assets/keyring/Codex/restart + existing-service checks, promote release | V03 | Native amd64 healthy/security checks; HTTP401/200/403, exact assets, real Codex0.180.0 unauthenticated preflight, SQLite integrity; force-recreation keeps owner key/SQLite inode/encrypted random probe; probe deleted; wg-easy ID/start/restarts/health unchanged; current promoted and manage checked |
| V05 | DONE | Deployment/rollback access guide, tasks/context/handoff and local temp cleanup | V04 | VPS runbook + remote OPERATIONS.md/manage; tasks/context/handoff updated, links/source reviewed; real local SSH tunnel health200/website200/API401 then closed; documented web-token command exit0 (value withheld); task-only local helpers/archive/pointer and remote check/probe removed |

User SSH credentials do not authorize signing into ChatGPT/model consumption. Public web exposure, firewall/global Docker/SSH policy changes, destructive volume removal or unrelated cleanup are not in scope.

Release `20261227T145854Z-957c0b3df362`. Source SHA256 `957c0b3df362dda753ebf50c89e862c86ce82f65e9024545f35512c640f4b731`, whitelist32 files. Archive SHA256 `dcf2f93f4da8e198398681869aeab69665e31cae73a538781ed976556b7899c6`. Final image ID `sha256:cf50cbd7feed2bd0ff8662aef3c7406fd4cbc043ab5bc82b8e4bc96697fad7c3`, linux/amd64, Node24.24.0. These are artifact/runtime identities, not a Git revision (repository has no .git).

Initial start failed because GNU tar under umask077 changed package.json0644 to0600; preserved trusted archive modes with --same-permissions and rebuilt before successful verification. Volume and original unlock secret retained. No application-code change was necessary. Doctor retains WARN for actual ChatGPT login/managed hooks; direct codex --version warns PATH aliases cannot be written on read-only root, but version/preflight pass.
