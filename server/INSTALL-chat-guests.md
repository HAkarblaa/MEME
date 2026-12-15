# Update MEME messages on the Adam API: visitors without an account

Plan only first. Show the owner the plan and the exact diff and wait for approval before changing
files or restarting anything. Back up every file you change. Do not send test messages.
Messages are already installed (server/INSTALL-chat.md). This update lets visitors without an
account write, with limits, and pushes the admin's reply to the visitor's own device.

Source files (branch `claude/guest-messages` of github.com/hakarblaa/lamsa-beauty):
- https://raw.githubusercontent.com/hakarblaa/lamsa-beauty/claude/guest-messages/server/chat.cjs (replace the installed one)
- https://raw.githubusercontent.com/hakarblaa/lamsa-beauty/claude/guest-messages/server/meme.cjs (port only: `publish(..., owner, endpoint)` and the new `alert()` with `endpoint`)
- tests: tests/chat.cjs and tests/chat-push.cjs on the same branch

## Steps
1. Replace the live chat.cjs. Its tables are upgraded automatically on start (new `guests` and `hits` tables).
2. In the live meme.cjs: `publish()` takes an optional `endpoint` (a visitor's reply goes only to devices with
   that endpoint, `admin=0`), and `alert()` accepts `owner:'guest:<key>'` with `endpoint`.
3. In the live server adapter:
   - `/api/meme/chat` and `/api/meme/chat-file` must also accept requests **without** a session (visitors).
     Pass the verified user id when there is a session, otherwise `null`.
   - Call `chat.request(body, userIdOrNull, {ip})` and `chat.upload(bytes, contentType, userIdOrNull, {guest, ip})`,
     where `guest` is the `?guest=` query parameter of `/api/meme/chat-file`, and `ip` is the real client address
     (the first value of X-Forwarded-For set by Caddy, not the container's peer address).
4. Run tests/chat.cjs and tests/chat-push.cjs against the live files in an isolated copy, as before.
5. After the approved restart, verify read-only:
   - `POST /api/meme/chat` with `{"op":"thread"}` and no session returns 401 `افتح صفحة راسلنا من جديد.`
   - `POST /api/meme/chat` with `{"op":"thread","guest":"g-00000000000000000000000000000000"}` returns `[]`.
6. Copy the updated files into /opt/adam-live/server like install-adam-chat.sh did, with backups. Report what changed.
