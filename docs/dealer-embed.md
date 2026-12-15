# Embed the HGI Door Finder

An HGI administrator must approve each exact HTTPS parent origin for the existing dealer slug before installation. These examples do not grant permission. Use the canonical application host. The normal builder and standalone Finder remain available in their own tabs.

## Dealer website

Copy [door-builder-embed.js](./door-builder-embed.js) to the dealer site's static files. Include the script once, after the iframe or with `defer`. Give the container the full available width.

```html
<iframe data-hgi-door
  title="Find and customize your entry door"
  src="https://www.hgidoorbuilder.com/embed/euro-tech"
  allow="camera"
  referrerpolicy="no-referrer"
  style="display:block;width:100%;height:820px;border:0">
</iframe>
<script defer src="/door-builder-embed.js"></script>
```

Allow the app origin in the website's CSP `frame-src` and the local helper in `script-src`. Move the inline sizing into the site's stylesheet if required. Keep scrolling enabled. The initial 820 px height remains scrollable if the helper is unavailable. Avoid fixed-height or overflow-hidden wrappers. Camera availability depends on HTTPS, device, user consent and the parent's Permissions Policy. The native file picker remains available. If a CMS adds a sandbox it must allow scripts, same-origin access, forms, downloads and popups for the legal links. Test on the actual published domain, including any intermediate CMS frames.

For PSW use `https://www.hgidoorbuilder.com/embed/psw?source=peoriasiding`. The existing six values are `peoriasiding`, `cramersiding`, `jbdsiding`, `americansidingandwindow`, `stjoesiding` and `prairiehomealliance`. Use exactly one approved value. Missing, repeated or invalid parameters leave the source blank. Parent domains do not determine attribution. Other dealers ignore source.

## HGI and Dealer Portal

1. Verify dealer ownership and the existing public slug in the Portal. Collect exact approved HTTPS origins, including www and bare domains separately. Never grant a wildcard or a shared untrusted website builder domain.
2. Configure server-only Door Builder Vercel variable `HGI_EMBED_ORIGINS` as a JSON object. For example, using reserved example domains only
   ```json
   {"euro-tech":["https://www.eurotech.example"],"psw":["https://peoria.example","https://www.peoria.example"]}
   ```
   Use lowercase canonical origins without trailing slashes, paths, credentials or default ports. Up to 32 origins per dealer. An absent, empty or invalid dealer list denies framing. Changing the variable requires a fresh deployment. Remove a dealer entry and redeploy to revoke access.
3. No migration, new dealer record or Portal change is required. A future Super Admin interface could collect verified domains and provide copyable markup after approval. Keep publishing the allowlist under deployment control. Never trust an editable marketing link or query parameter as authorization.
4. Before production approval, use a separate preview with safe mocks. Check the final document's HTTP Content-Security-Policy header on approved, unlisted, standalone and cached routes. Check for conflicting proxy policies or X-Frame-Options. Verify Chrome, iOS Safari and Android upload, camera picker, PDF/PNG saving, modals, customizer and scrolling. Check a denied parent and nested unapproved ancestor. Do not enable real lead or AI traffic for QA.

## Implementation and verification

Vercel middleware sets `frame-ancestors` per route. Standalone HTML denies framing. Every ancestor must match the embed's list. A direct visit may still open a public dealer page. The route rewrites to the same SPA. DealerContextGate verifies availability and the returned slug before rendering the existing four steps. Dealer Mode and the public contact bypass are unavailable in embeds. No new submission endpoint or integration switch is involved.

The parent sends `{type:"hgi:measure",version:1}` to the exact application origin. The child binds to its immediate HTTPS parent and replies with `{type:"hgi:height",version:1,height:840}` on root-size changes. The helper checks origin, frame identity, version and integer bounds (1–30000 px). Neither side accepts settings or lead data through messaging. The helper never scrolls the host page.

Finder progress, recommendations, images and submission attempts are scoped by dealer. The customizer opens inside the same document with an in-memory handoff. Refresh returns to the saved Finder step when storage is available. In-progress customizer edits are memory-only. If third-party storage is denied the current page still works, but reload can lose progress and the previous submission identifier. Never assume a lost response means a lead failed. No request is replayed on reload or history navigation. Start over clears the Finder session.

Run `npm run build` and `node --import tsx scripts/verifyDealerEmbed.ts` with local Chrome installed. The test intercepts all network traffic and supplies synthetic artwork, dealer responses, generation results and submissions. It simulates the framing header using the middleware policy. It cannot establish deployed routing, visual fidelity of production artwork, or physical device behavior.
