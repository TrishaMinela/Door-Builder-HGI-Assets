# HGI dealer visualizer

## Copy and paste

Once HGI approves the parent origin and releases the feature, paste this block into a WordPress Custom HTML block, Elementor HTML widget, WPBakery Raw HTML element or GoHighLevel Custom HTML/JS element that allows scripts. Use the published page for testing. Editors may add their own frames, strip scripts or change the script URL.

```html
<iframe data-hgi-door title="Find and customize your door"
  src="https://www.hgidoorbuilder.com/embed/euro-tech"
  width="100%" height="820" style="display:block;border:0"
  allow="camera" referrerpolicy="no-referrer"></iframe>
<script defer src="https://www.hgidoorbuilder.com/door-builder-v1.js"></script>
```

Vite emits the versioned helper at the HGI origin. Keep both URLs on the same origin. Exclude the helper from script bundling, mirroring or inlining. A dealer may load the helper once after multiple frames. Allow the HGI origin in the website's frame-src and script-src. If scripts are stripped, use the iframe alone. It scrolls within 820 px. Avoid scrolling="no", fixed-height wrappers and CSS rules that force iframe height. If iframes are stripped, link to the standalone dealer URL. A CMS sandbox needs scripts, same-origin access, forms, downloads and popups for legal links. Camera options depend on HTTPS, permissions, the browser and the device.

For PSW replace only the iframe URL with `https://www.hgidoorbuilder.com/embed/psw?source=peoriasiding`. Use exactly one of peoriasiding, cramersiding, jbdsiding, americansidingandwindow, stjoesiding or prairiehomealliance. Missing, repeated or invalid values leave the source blank. Other dealers ignore source. The parent domain never supplies attribution.

## Approval and configuration

Use the existing Portal dealer slug and verify ownership of every allowed parent. In the Door Builder Vercel project set server-only HGI_EMBED_ORIGINS separately per environment. This example uses reserved domains. Replace them with approved exact origins before a production rollout.

```json
{"euro-tech":["https://eurotech.example"],"psw":["https://psw.example"]}
```

Use lowercase canonical HTTPS origins, no default port, slash, wildcard, path or credentials. Include bare and www origins individually where needed. All ancestors must be authorized. Avoid shared CMS domains that host pages outside the dealer's control. A missing, empty, or invalid list, a wildcard, an invalid port, or no entry for that slug denies framing of `/embed/<dealer>` only. Limit each dealer to 32 origins. Redeploy after changing the variable. No Portal migration or additional dealer record is required.

Middleware adds `Content-Security-Policy: frame-ancestors …` only on `/embed/<dealer>` responses. Standalone pages (`/`, `/index.html`, `/findmydoor`, `/euro-tech`, `/psw`, and other `/:slug` routes, including an old `?embed=1` query) stay as they are on the current visualizer: no frame-ancestors directive and no `X-Frame-Options`. An existing iframe of those URLs keeps working, so current iframe users do not need a framing migration. A direct top-level visit remains public. `/embed/:slug` still rewrites to `/index.html` and is served `private, no-store` with a CSP that contains frame-ancestors. The app verifies the returned dealer slug before displaying the existing Photo → Style → Glass → Door journey. The browser enforces the ancestor chain through CSP on the embed route. The child checks the immediate parent window, HTTPS origin and ancestorOrigins where available, then pins that origin. The parent checks the frame window and exact helper origin. Only version 1 hgi:measure and hgi:height messages are accepted. Height must be an integer from 1 to 30000. The helper never scrolls the parent or receives customer data.

## Recovery and privacy

The embed reuses Finder and builder draft logic. Customer details, the photo, door choices, recommendations, generated images, form progress and submission attempts stay in frame memory. If available, IndexedDB holds AES-GCM encrypted records with random media identifiers. The random key and a pending/sent flag are scoped to the tab, dealer, PSW source and safe/live mode. If sessionStorage fails, the frame tries its own history entry. No customer fields or keys go to the parent or URL. Same-origin trusted scripts can access the live session. Encryption does not protect against malicious code running on the application origin.

Recovery expires eight hours after session creation. Expired records are removed on a later database open. Start over clears the current design. A complete storage block, discarded frame history, quota failure, cleared browser data or an interrupted write can lose progress. Keep the tab open. With a surviving receipt and missing photo the customer sees a warning instead of a fresh submission. A full reload with no surviving identifier cannot distinguish a returning customer. Confirm a previous delivery with the dealer before starting a new request. No automatic retry or hidden lead creation occurs. An intentional changed quote may produce a new submission.

## Preview verification

1. Run `npm run build` then `node --import tsx scripts/verifyDealerEmbed.ts` with Chrome. The harness intercepts all requests and supplies synthetic assets and API responses.
2. Scope FIND_MY_DOOR_SAFE_MODE=1 and the example HGI_EMBED_ORIGINS to the PR branch in Preview. Request an authenticated preview deployment of the exact PR commit. This branch disables automatic Git deployments. Never promote this test deployment.
3. Inspect authenticated response headers on /, /index.html, /findmydoor, /psw, /embed/euro-tech, /embed/psw?dealer=euro-tech, /embed/unknown and /door-builder-v1.js. Standalone routes keep the current visualizer framing headers (no frame-ancestors, no X-Frame-Options) plus the existing cache and transport headers. Embed routes return distinct approved origins, denial for unknown or unmapped slugs, private no-store HTML, and a CSP that contains frame-ancestors. The helper stays JavaScript with its short cache and nosniff header, and it is not a framed document. A login redirect is inconclusive.
4. For a published staging page, approve only its exact origin in Preview, then redeploy. Replace both origins in the snippet with the same preview hostname. Keep deployment protection on. Confirm finder-session-safe and intercept all AI and lead APIs with mocks before interacting. Verify a denied origin and an unauthorized intermediate frame. Check iOS Safari and Android picker, scroll, modals and downloads on real devices.
5. Before production, confirm final parent approvals and any additional CDN policies. Existing standalone iframe URLs stay framable. Preserve all existing directives if another CSP is introduced. Production ignores the mock flag. Do not use production for test submissions.
