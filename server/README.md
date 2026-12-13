# MEME integration for the Adam API

## Catalog images and startup

The storefront calls the existing public `lamsa_storefront` RPC without credentials. The Adam adapter should preserve `products[].thumbnail` on workspace writes and public storefront reads. The value is an absolute public WebP URL using the same media path as `image`. Full images remain available for detail views. The workspace endpoint should honor the requested field list so the first admin request can omit accounting. Keep reservations fresh for every launch and enforce prices, quantities and account status on the checkout RPCs.

### Migration on the adam-live host

1. Confirm that the local listener on port 18002 belongs to adam-live. Check the service source and staging behavior for revision-conditional updates, thumbnail preservation, and persistent storage behind `/api/media`. Confirm CORS allows anonymous media reads from the storefront and that media URLs are immutable. Take and verify a database and media backup using the host's backup system.
2. Keep the migration script and its sibling `../catalog-media.js` outside the public web root. Run on Node 24. For the command-line image codec, install `sharp` in a separate tools directory and expose that directory's `node_modules` via `NODE_PATH`. No changes to the running service's dependencies are needed. Supply a short-lived admin session via `ADAM_ADMIN_TOKEN` and set `MEME_BACKUP_DIR` to an absolute private directory outside the checkout and web root.
3. Run `node server/migrate-media.cjs` to check the admin role and save a verified workspace snapshot only. Run `node server/migrate-media.cjs --apply` to create a new backup and migrate. The command uses the loopback API, verifies re-downloaded images by hash and decoding, and changes only catalog and revision in one conditional update. It leaves uploaded files intact on failure. It never writes customer or order records.
4. Compare the workspace and public storefront product IDs, original image URLs, thumbnails, prices, stock and reservations. Confirm a second run makes no changes. If recovery is needed, inspect the current revision before restoring only the backed-up catalog. Reconcile any intervening edits first. Never blindly restore the whole database over newer orders.

The admin dashboard can also migrate with the browser's WebP encoder. It saves and reads back an admin workspace backup before uploading. Keep this file private. Use one migration path at a time.

### Local measurements

Run `node tests/startup.cjs` from the repository root for inline photos, then `node tests/startup.cjs --urls` for the migrated fixture. The latter uses real browser canvas conversion, simulated media storage, and verified reads. Both runs use a temporary Chrome profile, a signed-in customer fixture, 100 ms API latency and 8 Mbit/s per simulated response. The benchmark records the first frame with product cards, the first enabled add button and the first loaded card image. It reports a first run and the median of five subsequent launches. The URL run prepares its fixture in the browser before navigating to the storefront. These are local timings. They exclude Play launcher overhead and production network conditions.

Run `node tests/migration.cjs` for backup, access, corruption, revision conflict and idempotency checks with an injected codec. The Chrome fixture covers real WebP resize and verification.

This module targets Node 24 and an Express-compatible Adam service. The production server source has not been inspected. Confirm the middleware, authentication, response shapes and catalog validation against that source before mounting. Install with `npm ci --ignore-scripts` inside server. Keep the private data directory outside the repository and web root, writable only by the API service.

```js
const {createMeme} = require('./server/meme.cjs');
const meme = createMeme({
  directory: '/var/lib/adam-meme',
  origin: 'https://adam.hakrb.cc',
  isAdmin: async userId => await store.isStoreAdmin(userId),
  orderOwner: async orderId => await store.customerIdForOrder(orderId)
});
meme.mount(app, {
  session: verifyOptionalAdamSession,
  aiJson: express.json({limit:'13mb'}),
  json: express.json({limit:'12kb'}),
  raw: express.raw({type:['video/mp4','video/webm'],limit:'50mb'})
});
```

The example uses adapter names for the host's trusted session middleware and live role lookup. Verify the bearer token before assigning req.user.id. Anonymous devices can subscribe to customer messages. Role lookup must return a boolean from the same authority as is_store_admin. The module checks roles again when delivering to admin devices. Mount after the site's CORS and rate limiting middleware, before the original Adam routes. Allow https://hakrb.cc, Authorization and Content-Type, including OPTIONS for binary uploads.

- POST /api/meme/push accepts key, add, remove, inbox, unread and send operations. The customer inbox merges these notices with existing lamsa_notifications. Use different Chrome profiles for testing customer and admin subscriptions. One push endpoint belongs to one audience. Admin registration takes precedence.
- POST /api/meme/video accepts a raw MP4 or WebM with a matching container signature. Configure the proxy size limit accordingly. GET /api/meme/videos/:name serves the video with range support. Preserve videos, gallery, hidden and placement in both workspace writes and storefront reads. Existing images use /api/media.
- The observer checks successful JSON replies to signup, both checkout RPCs, lamsa_order_status cancellations and report inserts. Verify these routes emit committed IDs. For a different API framework or for changes outside those routes, invoke meme.event(kind,id) after a successful transaction, once per event. Kinds are registration, guest, order, cancel and report. Never expose this method as a public endpoint.
- SQLite holds subscriptions, inbox entries and delivery totals. Back up meme.sqlite, vapid.json and videos together. Keep the private key on Contabo. Removing media from a product unlinks it without deleting files that other records may reference.
- Delivery runs in the API process. A process interruption can leave an incomplete send. Inspect incomplete rows before retrying. Service acceptance does not confirm device display.

The host must enforce session expiry and account suspension, restrict workspace and order reads by role, and strip internal fields from the storefront. The order owner lookup must return the authenticated customer ID or null for guest orders. Account decisions and order status changes are observed on lamsa_review_account and lamsa_order_status. Device ownership comes exclusively from the verified session. Before modifying production, back up the database and persistent media and verify restoration separately.

POST /api/meme/assistant uses an HTTPS OpenAI-compatible base URL in HA_AI_BASE_URL, a server-only HA_AI_API_KEY, HA_AI_MODEL for vision and JSON responses, and HA_TRANSCRIPTION_MODEL for audio. Include the API version in the base URL. The provider receives submitted prompts and media. Local tools use the role's loaded orders and ledger, with no report data sent to the provider. Rate-limit requests per authenticated account.

Run `node tests/features.cjs`, `node tests/server.cjs` and `node tests/browser.cjs` from the repository root. The browser test uses Chrome on Windows, or the CHROME environment variable, with a temporary profile. It simulates the camera picker and bypasses autoplay restrictions for synthetic click events. No real notifications are sent.

Before releasing, use a separate test data directory and a single subscribed test device. Verify a closed Chrome window and the Play-signed app, inspect the correct account and order destinations, test seeking in uploaded videos, and verify the expected inbox and device count. Do not use a customer broadcast for device testing.

## Notification onboarding

The storefront and admin page use the same production `/api/meme/push` operations. Guests and customers share a device preference. Admins have a separate preference. “لاحقاً” postpones the prompt for 72 hours. Disabling notifications in the inbox suppresses it until the user enables them there again. Local preferences are not used for authorization. Guest sign-in updates the existing endpoint through the authenticated `add` operation.

The Android Studio ZIP is kept outside Git. Version 1.0.5 (code 7) uses the PWA launch URL `https://hakrb.cc/lamsa-beauty/?launch=1`. The app manifest keeps `POST_NOTIFICATIONS` and the exported Android Browser Helper `DelegationService`, and adds the non-exported activity `com.google.androidbrowserhelper.trusted.NotificationPermissionRequestActivity` inside `application`.

For a Play release, check the signing fingerprint for `iq.lamsabeauty.store` in the site's Digital Asset Links file. On Android 13 or later, test a fresh Play-signed installation with Chrome. Confirm that tapping the Arabic activation button opens the system prompt, that the notification switch for MEME changes, and that a test notification opens the correct role's page. Repeat with site notifications blocked and check the settings instructions.
