# Install MEME customer/admin messages on the Adam API

Plan only first. Show the owner the plan and the exact diff and wait for approval before
changing files or restarting anything. Back up every file you change. Do not send test messages.

Source files (branch `claude/messages` of github.com/hakarblaa/lamsa-beauty):
- https://raw.githubusercontent.com/hakarblaa/lamsa-beauty/claude/messages/server/chat.cjs (new)
- https://raw.githubusercontent.com/hakarblaa/lamsa-beauty/claude/messages/server/meme.cjs (only the new `alert()` function and `alert` in the returned object)
- https://raw.githubusercontent.com/hakarblaa/lamsa-beauty/claude/messages/tests/chat.cjs (test)

The live meme.cjs may differ from the repository. Port only the `alert()` addition.

## Steps
1. Find the live Adam API source (containers `adam-independent-*` / `adam-live-*`) and where meme.cjs is mounted.
2. Add `alert()` to the live meme.cjs.
3. Mount chat next to meme, after CORS and rate limiting, before the original Adam routes:
   ```js
   const {createChat} = require('./chat.cjs');
   const chat = createChat({
     directory: /* same private data directory as meme */,
     isAdmin: /* same admin check as meme */,
     alert: a => meme.alert(a),
     canWrite: /* true only for approved, not suspended, customer accounts */,
     origin: 'https://adam.hakrb.cc'
   });
   chat.mount(app, {
     session: /* same verified session middleware as meme */,
     json: express.json({limit: '12kb'}),
     raw: express.raw({type: Object.keys(chat.fileKinds), limit: '30mb'})
   });
   ```
4. New routes: `POST /api/meme/chat`, `POST /api/meme/chat-file`, `GET /api/meme/chat-files/:name`.
   CORS must allow https://hakrb.cc for them; Caddy must allow 30 MB request bodies for `/api/meme/chat-file`.
5. Needs Node 22.5+ (`node:sqlite`). Run tests/chat.cjs against the live chat.cjs if possible.
6. After the approved restart, verify read-only: `POST /api/meme/chat` without a session returns
   401 `{"error":"سجّل الدخول حتى تراسلنا."}`.
7. Report what you changed.
