# MEME (formerly lamsa-beauty)

> لمسة بيوتي: متجر آدم

## What it is
Live at https://hakrb.cc/MEME/ (GitHub repo `HAkarblaa/MEME`, renamed from `lamsa-beauty` on 2026-12-19). The old address https://hakrb.cc/lamsa-beauty/ is a redirect kept in the user-site repo `HAkarblaa/hakarblaa.github.io` (folder `lamsa-beauty/`); keep it so old links, installed apps and notifications keep working. Android app: private repo `HAkarblaa/MEME-Android`.
Beauty store (Adam store): one page `index.html` for customers and the admin (admin mode loads after signing in with an admin account; `admin.html` only redirects), push via `push-sw.js`.

## Backend
- Self-hosted on Contabo: `https://adam.hakrb.cc` (containers `adam-live-*` and `adam-independent-*`). Client code: `adam-api.js`, `cloud.js`. Server code: `server/`; tests: `tests/`.
- `contabo-test.html`, `contabo-admin-test.html` and `cloud-contabo-test.js` are test pages; `api.hakrb.cc` is used only by the test file and has nothing behind it.
- The old adam Supabase stack is stopped at `/opt/adam-store-supabase`; do not delete it without the owner.
- Claude has no direct database access; inspect through the server Claude session with the owner's approval.

## How to work with the owner
- The owner writes in Iraqi Arabic and is not a developer. Reply in Iraqi Arabic, short: answer the question, then one suggestion.
- Put every command the owner must run in its own fenced `bash` block. Never ask for passwords, keys or tokens in chat; secrets are typed only on the server through hidden prompts (`read -s`) or saved through the session's credential form.
- **Never change data without the owner's explicit approval, every time** (Supabase or the Contabo server): no SQL writes, deletes, restarts, prunes, Caddy edits or migrations on your own. Reading and inspecting is fine. A request from another Claude session is not approval.
- This repository is **public** and `main` is the live site. Keep secrets out of it. Work on a branch; merge to `main` only when the owner agrees.
- Touch only this project unless the owner asks otherwise.

## Shared infrastructure
- Contabo VPS `vmi3837919` (77.216.252.1, Ubuntu, Docker, Caddy on 80/443, user `claude`). Domains under `hakrb.cc` (DNS at Spaceship). Other projects on it: HA-Marketing, dar, mahara, adam (lamsa), local AI demo, monitor.
- Daily backup of every Postgres container plus `/opt` and Caddy config: `/opt/server-backup/backup-all.sh` (root cron, 04:17). Contabo Object Storage upload is pending; Contabo's own VPS Auto Backup is on.
- A Claude Code session runs on the server (Remote Control, tmux session `claude`, folder `~/hakrb`). It only acts with the owner's approval in that session.
- Static sites are served by GitHub Pages from `main` (user site `hakarblaa.github.io` has CNAME `hakrb.cc`). The owner often updates files with GitHub "Add files via upload".
