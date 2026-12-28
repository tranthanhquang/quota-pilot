# Contributing to Quota Pilot

Thanks for helping improve Quota Pilot.

## Before opening a pull request

1. Read the [README](README.md) and the relevant documentation.
2. Keep credentials, OAuth URLs, account data, VPS details and generated files out of commits.
3. Make focused changes and explain user-facing behavior in the pull request.
4. Run the checks that apply to your change:

```bash
npm ci
npm run build
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
```

Docker changes should also run `npm run test:docker` on a machine with Docker Compose.

## Pull requests

Use a clear title and include the problem, the resulting behavior and the verification you ran. UI changes should include screenshots with synthetic data only. Do not include access keys, OpenAI credentials, callback URLs containing state, SQLite/profile files or private deployment information.

## Scope

Quota Pilot is a local-first tool. Provider contracts are experimental, so changes must preserve explicit account selection, identity checks, keyring-backed credentials and the confirmation flow for quota-consuming test requests.
