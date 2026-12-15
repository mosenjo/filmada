# Native contributions (operations)

The Worker is deployed separately from GitHub Pages. On 2026-12-15 the operator confirmed live editor login, anonymous submission with matching receipt, and rejection after the moderation fix. Live checks of the final French and English public pages remain required after publication. No account or contact details are collected from the public contributor; the Cloudflare challenge may process network/browser data. The current Decap CMS stays available separately.

## Account-side setup
- In the Filmada Cloudflare account, create a D1 database and apply contributions/schema.sql. Bind it as DB.
- Create a Worker from contributions/worker.mjs. Set a daily cron trigger for retention. Disable workers.dev and preview URLs; configure only contributions.filmada.org as its custom domain. Do not change the existing apex DNS or GitHub Pages setup. Keep the alternate Worker URLs disabled and verify Access and runtime safeguards before changing routes.
- Create a managed Turnstile widget for filmada.org and www.filmada.org. Set TURNSTILE_SITE_KEY as a variable, TURNSTILE_SECRET as an encrypted secret. Never commit secrets.
- Protect contributions.filmada.org/editor/* using a Cloudflare Access self-hosted application, email one-time PIN, explicit named editor allowlist. No bypass policy. Set ACCESS_TEAM_DOMAIN (team.cloudflareaccess.com, no scheme), ACCESS_AUD and EDITOR_EMAILS (comma-separated, preferably encrypted). The Worker independently validates the JWT signature, issuer, audience, expiration and editor allowlist.
- Configure rate limiting on /submit where available, review quota limits, alerting and D1 backups. Pending and approved rows require human review and deletion when no longer needed. Rejected/published rows are removed by the daily cron after 90 days; review backup retention separately.
- Verify the Cloudflare account, zone, cost limits and rollback before changing DNS. No installation commands are required for this dashboard-based setup.

## Publication
Editors see private submissions, approve or reject and add editorial notes. Approval does not publish. A trusted repository editor converts the approved facts into the existing structured JSON and French translation data, checks sources and privacy, and submits a validated pull request. After merge the editor marks the submission published using the actual commit SHA. The reference is a manual editorial record, not verified by the Worker. No GitHub token is required for this first version. Fully automated editorial publication without GitHub is not implemented. Do not copy raw submissions into a public issue or PR. Designated repository editors need their own GitHub access, not the steward's personal credentials.

## Release checks
- Check French and English, anonymous contributor, mobile, challenge failure, network failure and successful receipt, field preservation, duplicate retry handling, no GitHub redirect, direct correction links.
- Confirm unknown origins, oversized/invalid requests and reused challenge tokens cannot write. Verify no public listing. Confirm anonymous, unauthorized, forged, expired and wrong-audience JWTs cannot read or mutate rows. Confirm cross-origin review denied, duplicate review conflicts, safe rendering of HTML input, correct retention trigger.
- Run npm run check, npm run build, node --test contributions/worker.test.mjs. Inspect real browser and deployed staging before merge, and repeat public checks after release. Never use real submissions in tests.
- Rollback: revert this PR, leave the existing GitHub form operational and disable the new intake endpoint; protect and export or delete any queued private data before removing the database.
