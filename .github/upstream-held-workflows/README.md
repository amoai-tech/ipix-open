# Upstream workflows held out of iPix (OpenBot v1.3.0)

These are byte-exact copies of the OpenBot v1.3.0 workflows (commit
`7165e4020aebaf0b17558483e682bba416cb10b2`) that start on their own: on a schedule, on a push, on
every pull request or after another workflow. GitHub only runs files directly in
`.github/workflows/`, so nothing here runs.

They are held because each one is CopilotKit's own operations: Depot runners, CopilotKit's GitHub
Apps and secrets, automatic reverts of main (`main-red-revert`), superseding pull requests, release
freezes and a required `## Changelog` note. Turned on unreviewed, they would spend runner minutes,
fail for missing secrets, or change iPix branches without a person.

To adopt one: review it, map its runners (`depot-*` to GitHub's standard runners), confirm the
secrets and Apps it needs exist, then move it to `.github/workflows/` in its own pull request.
The upgrade reconciliation report lists each one: docs/ipix/17-openbot-v1.3.0-upgrade.md.
