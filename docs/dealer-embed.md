# HGI dealer visualizer

## Copy and paste

After the feature is released, paste this block into a WordPress Custom HTML block, Elementor HTML widget, WPBakery Raw HTML element or GoHighLevel Custom HTML/JS element that allows scripts. Any website can use it. HGI does not approve the parent domain. Use the published page for testing. Editors may add their own frames, strip scripts or change the script URL.

```html
<iframe data-hgi-door title="Find and customize your door"
  src="https://www.hgidoorbuilder.com/embed/euro-tech"
  width="100%" height="820" style="display:block;border:0"
  allow="camera" referrerpolicy="no-referrer"></iframe>
<script defer src="https://www.hgidoorbuilder.com/door-builder-v1.js"></script>
```

Vite emits the versioned helper at the HGI origin. Keep both URLs on the same origin. Exclude the helper from script bundling, mirroring or inlining. A dealer may load the helper once after multiple frames. Allow the HGI origin in the website's frame-src and script-src. If scripts are stripped, use the iframe alone. It scrolls within 820 px. Avoid scrolling="no", fixed-height wrappers and CSS rules that force iframe height. If iframes are stripped, link to the standalone dealer URL. A CMS sandbox needs scripts, same-origin access, forms, downloads and popups for legal links. Camera options depend on HTTPS, permissions, the browser and the device.

For PSW replace only the iframe URL with `https://www.hgidoorbuilder.com/embed/psw?source=peoriasiding`. Use exactly one of peoriasiding, cramersiding, jbdsiding, americansidingandwindow, stjoesiding or prairiehomealliance. Missing, repeated or invalid values leave the source blank. Other dealers ignore source. The parent domain never supplies attribution.

## Dealer link and framing

Use the existing Portal dealer slug. No parent-domain list and no Portal migration are required. `HGI_EMBED_ORIGINS` is not read. Leaving that variable set, or deleting it, does not change who can embed.

`/embed/<dealer>` rewrites to `/index.html` and is served `private, no-store`. The response sends no `Content-Security-Policy` and no `X-Frame-Options`, so any website can frame it. Standalone pages (`/`, `/index.html`, `/findmydoor`, `/euro-tech`, `/psw`, and other `/:slug` routes, including an old `?embed=1` query) stay as they are on the current visualizer: no frame-ancestors directive and no `X-Frame-Options`. `/door-builder-v1.js` is JavaScript with `public, max-age=300, must-revalidate` and `X-Content-Type-Options: nosniff`, and it has no framing header.

The app still checks the dealer, then opens the same Door Builder used at `/<dealer>`: Door, Finish, Glass, and Hardware, starting on Choose Your Door Configuration. It does not open Find My Door or the standalone home screen. A lowercase slug that is not an active public dealer receives the embed document, then the existing lookup says the link is unavailable. It does not open a dealer finder or builder. Reserved names such as `api`, uppercase slugs, and extra path segments are not dealer embed routes. The server still authorizes lead delivery. The parent domain never supplies attribution.

Any website can also frame this public lead form, including a hostile page. A framing header cannot both allow every dealer site and block hostile sites. The parent cannot read or fill the fields. A submission still requires the customer to enter contact details inside the frame. The snippet uses `referrerpolicy="no-referrer"`.

The child accepts a message only from the immediate parent window, only from an HTTPS origin, and only when `ancestorOrigins` agrees. It then pins that origin. The parent accepts a message only from that frame and only from the helper's exact origin. Only version 1 `hgi:measure` and `hgi:height` messages are accepted. Height must be an integer from 1 to 30000. The only data sent to the parent is `{ type: "hgi:height", version: 1, height }`. The helper does not move a dealer page the visitor has scrolled. If the browser shifts a page that is still at the top when the frame grows, the helper puts that page back at the top. Customer details, photos, drafts, session secrets, and dealer records stay on the HGI origin. An HTTP parent can still display the iframe; height sync waits for an HTTPS parent because insecure message origins are ignored.

## Recovery and privacy

The embed reuses Finder and builder draft logic. Customer details, the photo, door choices, recommendations, generated images, form progress and submission attempts stay in frame memory. If available, IndexedDB holds AES-GCM encrypted records with random media identifiers. The random key and a pending/sent flag are scoped to the tab, dealer, PSW source and safe/live mode. If sessionStorage fails, the frame tries its own history entry. No customer fields or keys go to the parent or URL. Same-origin trusted scripts can access the live session. Encryption does not protect against malicious code running on the application origin.

Recovery expires eight hours after session creation. Expired records are removed on a later database open. Start over clears the current design. A complete storage block, discarded frame history, quota failure, cleared browser data or an interrupted write can lose progress. Keep the tab open. With a surviving receipt and missing photo the customer sees a warning instead of a fresh submission. A full reload with no surviving identifier cannot distinguish a returning customer. Confirm a previous delivery with the dealer before starting a new request. No automatic retry or hidden lead creation occurs. An intentional changed quote may produce a new submission.

## Preview verification

1. Run `npm run build` then `node --import tsx scripts/verifyDealerEmbed.ts` with Chrome. The harness intercepts all requests and supplies synthetic assets and API responses.
2. Scope FIND_MY_DOOR_SAFE_MODE=1 to the PR branch in Preview if a preview is requested. Do not set HGI_EMBED_ORIGINS for embedding. This branch disables automatic Git deployments. Never promote a test deployment.
3. Inspect authenticated response headers on /, /index.html, /findmydoor, /psw, /embed/euro-tech, /embed/psw?dealer=euro-tech, /embed/unknown and /door-builder-v1.js. Standalone routes keep the current visualizer framing headers (no frame-ancestors, no X-Frame-Options) plus the existing cache and transport headers. `/embed/<slug>` is 200 HTML, `Cache-Control: private, no-store`, with no Content-Security-Policy and no X-Frame-Options. The helper is 200 JavaScript, `Cache-Control: public, max-age=300, must-revalidate`, `X-Content-Type-Options: nosniff`, and no framing header. An unknown slug uses those same embed headers and then shows that the link is unavailable. A login redirect is inconclusive.
4. On a published staging page, replace both origins in the snippet with the preview hostname. Keep deployment protection on. Confirm finder-session-safe and intercept all AI and lead APIs with mocks before interacting. Confirm an arbitrary HTTPS parent can embed, an unknown slug does not open a dealer journey, and a message with extra fields or the wrong origin does not resize the frame. Check iOS Safari and Android picker, scroll, modals and downloads on real devices.
5. Before production, confirm any additional CDN policies do not add a framing header. Existing standalone iframe URLs stay framable. HGI_EMBED_ORIGINS can stay unset. Production ignores the mock flag. Do not use production for test submissions.
