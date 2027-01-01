# Quickstart: Validating Connect-Activated Tools

Run from the repository root with dependencies installed. The automated checks use synthetic accounts and need no WhatsApp login. Expected behaviour is numbered C1 to C17 in the [contract](./contracts/tool-activation.md).

## 1. Affected tests

```sh
npm test -- tests/unit/whatsapp-ng.message-end.test.ts tests/unit/whatsapp-ng.extension.test.ts tests/unit/phone-control.rpc.test.ts --maxWorkers=2
```

Expected: all pass, covering C1 to C17.

## 2. Full checks

```sh
npm test -- --maxWorkers=2
npm run lint
npm run typecheck
git diff --check
```

Expected: no failures. Report any skipped tests. Check the changed Markdown links by hand.

## 3. Optional operator check

This uses your real WhatsApp profile, so run it only when you choose to, with no other Pi session using that profile.

1. Start a new Pi session with auto-connect disabled and ask which WhatsApp tools it has. Expected: none.
2. Choose `/whatsapp` → **Connection** → **Connect WhatsApp**, then ask again. Expected: all nine.
3. Turn WhatsApp off and ask again. Expected: the three send tools are gone and the other six remain.

Do not send a message as part of this check.
