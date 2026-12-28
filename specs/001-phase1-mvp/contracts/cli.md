# CLI contract

Binary gpt-quota. login [--alias NAME | --account ID_OR_ALIAS]; accounts; alias ID_OR_ALIAS NAME; status (--account ID_OR_ALIAS | --all); test --account ID_OR_ALIAS; history --account ID_OR_ALIAS [--limit N]; logout --account ID_OR_ALIAS [--yes]; remove --account ID_OR_ALIAS [--yes]; doctor.

Explicit account required; unknown/mutually exclusive options fail nonzero. status --all runs sequentially and reports per-account failure. Logout/remove require interactive affirmative confirmation or explicit --yes; noninteractive no-confirm fails. Logout preserves history. --help/--version do not create storage/start Codex. Remote work has deadlines/child cleanup. Null shown N/A. Nonzero status for failed/partial test comparison. doctor never sends inference.
