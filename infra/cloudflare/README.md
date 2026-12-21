# Private phone preview

Set `QUEUE_UP_WORKER_NAME` or save your Worker name in `infra/cloudflare/.wrangler/worker-name.txt`. Run `./infra/cloudflare/deploy.ps1` from PowerShell after Wrangler login. This deploys the practice files directly without linking Git. It requires Workers Free and an available workers.dev subdomain. The Wrangler configuration runs the authentication check before static assets. Never turn off that check.

The generated access code lives in `.wrangler/iphone-code.txt` beside this README. Keep the whole `.wrangler` directory private. Anyone with the code can access the app. A browser session lasts 30 days. Rotate both secrets by moving the credentials JSON outside the repository and redeploying. Rotation cannot erase previously downloaded copies.

Use Safari to unlock the site and choose Share → Add to Home Screen. Open the installed app while connected, unlock again if needed and wait for Ready offline. Device storage holds drafts and code. Removing website data may remove practice progress. The hosted preview has no account API, LeetCode sync or server-driven reminders.

Run `node --test infra/cloudflare/worker.test.mjs` to check the authentication gate locally.
