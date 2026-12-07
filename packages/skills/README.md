# @millwork-ts/skills

Installs the Millwork skills for coding agents.

```bash
npm i -D @millwork-ts/skills && npx millwork-skills
```

It writes these files into `.claude/`:

| File                               | What it is                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `skills/millwork/SKILL.md`         | How to use codecs, shapes, values and the WarpDrive fields.                                         |
| `skills/millwork-codegen/SKILL.md` | How to generate the app code from an OpenAPI, JSON:API or GraphQL contract with `millwork-codegen`. |

Run the command again after an upgrade to get the new text. `--dry-run` lists what it writes.

Guide: **https://ember-workbench.dev/millwork/guide/** · MIT
