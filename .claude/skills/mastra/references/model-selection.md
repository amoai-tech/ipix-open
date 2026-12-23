# Model Selection Reference

Use this reference when choosing or validating Mastra model strings.

## Model format

Always use `"provider/model-name"` when defining models with Mastra's model router.

## Verify provider keys and model names

Start the example below from the repository root, then enter `agent-mastra` and keep that application as the working directory. The script is located at `.claude/skills/mastra/scripts/provider-registry.mjs` relative to the repository root. If already in `agent-mastra`, skip the `cd` command. For another application, run from its directory and pass the absolute script path.

```bash
cd agent-mastra
node ../.claude/skills/mastra/scripts/provider-registry.mjs --list
node ../.claude/skills/mastra/scripts/provider-registry.mjs --provider openai
node ../.claude/skills/mastra/scripts/provider-registry.mjs --provider anthropic
node ../.claude/skills/mastra/scripts/provider-registry.mjs --provider mastra
```

For Mastra Gateway setup, see [`gateway.md`](gateway.md).

Before writing any model ID, whether the user named it or you chose it, run the script to verify that the provider key and model name are valid. Do not write model names from memory because they change frequently.

## Recommended defaults

If the user did not name a model, use the provider's recommended default. These are the models `mastra init` writes for each provider:

| Provider  | Recommended default           |
| --------- | ----------------------------- |
| OpenAI    | `openai/gpt-6.2-sol`          |
| Anthropic | `anthropic/claude-sonnet-5-5` |
| Google    | `google/gemini-4-neon`        |

`--provider` prints the provider's recommended default, and `--list` prints all three, when the installed registry lists the model and has not deprecated it. If the script prints no recommendation for a provider, pick a current model from its list. Verify the recommended default with the script like any other model ID.

For new-project scaffolds, see [`create-mastra.md`](create-mastra.md).
