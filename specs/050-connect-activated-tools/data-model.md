# Data Model: Connect-Activated WhatsApp Tools

Nothing is saved. All state is in memory and belongs to one runtime.

| State | Type | Owner | Lifetime |
|---|---|---|---|
| `connectionTools` | `Set<string>` | extension factory | filled during registration, then only read |
| `connectionToolsActivated` | `boolean`, initially `false` | extension factory | one runtime; never reset |
| `deliberatelyOff` | `boolean` (existing) | extension factory | unchanged |
| `suspendedOutboundTools` | `Map<string, Set<string>>` (existing) | process | unchanged |
| active tools | `string[]` | Pi | read and written through `pi` |

**Rules**

- `connectionTools` contains exactly the nine tools in the spec's Terms section.
- `connectionToolsActivated` becomes `true` only when activation runs, never when it is skipped because WhatsApp is Off.

## Transitions

| Event | Not yet activated | Already activated |
|---|---|---|
| Connected, not Off | add all nine; mark as activated | no change |
| Connected, Off | no change; stays not activated | no change |
| Connecting, failed or disconnected | no change | no change |
| Off | withdraw and remember any active send tools | same |
| Connect chosen after Off | restore the remembered send tools, if any, before the connection succeeds; stays not activated | same restore |
| Reload or session replacement | new runtime, not activated; Pi decides the starting tools | same |
