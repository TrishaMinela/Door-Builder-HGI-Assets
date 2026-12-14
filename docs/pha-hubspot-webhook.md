# Prairie Home Alliance HubSpot webhook

Prairie Home Alliance (PHA), which is Peoria Siding & Window (dealer slug `psw`), gets a second copy of each Door Builder lead, sent straight to its HubSpot webhook in an 11-field format. Every other dealer, and PSW's existing Zapier copy, is unchanged.

## Status

Built and tested. **Off.** Nothing is sent to HubSpot until all of these are true:

1. The Portal database change `NOT_APPLIED_20261215000000_dealer_lead_webhook_destinations.sql` is applied by name on HGI Portal Dev (`udbcnpjtwhmjzpjjhoph`). Never `supabase db push`.
2. A Super Admin saves the HubSpot URL in Portal > Dealer Details (PSW) > Leads > HubSpot Webhook. Saving keeps it off.
3. A Super Admin turns it on there (typed confirmation).
4. The Door Builder Vercel project has `DOOR_BUILDER_HUBSPOT_DELIVERY_ENABLED=true`.

Turning off either switch (Portal card or env var) stops HubSpot delivery at once. Zapier, email and Supabase keep working either way.

## Payload (`hubspot_pha_v1`)

Exactly 11 keys, all strings, in this order: `submitted_at, first_name, last_name, email, phone, postal_code, notes, source_brand, door_configuration, door_finish, door_hardware`.

- `door_configuration`: Door Configuration, Door Line, Door Style, Sidelite Placement, Sidelite Slab, Sidelite Glass, Main Door Glass.
- `door_finish`: Door Finish Type, Door Finish Color, Jamb Type, Jamb Finish Type, Jamb Finish Color.
- `door_hardware`: Hardware, Lock Setup, Door Swing, Hinge Option.

Each is one `Label: value` line per item joined with `\n`. Values are copied from the standard 29-key Door Builder payload, so they read exactly as Zapier and Supabase see them. Items that do not apply keep the standard wording (`No Sidelites`, `Not applicable`) so every line is always present. A line break inside a value is turned into a space so a value cannot add a fake line.

`notes` is the customer's own comment. The generated "Working with a dealer: …" line that the standard payload adds is left out. Door details never go in `notes`.

Code: `server/phaHubSpotPayload.ts`.

## Website source (`source_brand`)

One PHA dealer account and one visualizer serve six websites. Each website links or embeds the PSW visualizer with its own `source` value:

| Website | Visualizer link |
| --- | --- |
| peoriasiding.com | https://www.hgidoorbuilder.com/psw?source=peoriasiding |
| cramersiding.com | https://www.hgidoorbuilder.com/psw?source=cramersiding |
| jbdsiding.com | https://www.hgidoorbuilder.com/psw?source=jbdsiding |
| americansidingandwindow.com | https://www.hgidoorbuilder.com/psw?source=americansidingandwindow |
| stjoesiding.com | https://www.hgidoorbuilder.com/psw?source=stjoesiding |
| prairiehomealliance.com | https://www.hgidoorbuilder.com/psw?source=prairiehomealliance |

- Only those six values, exactly as written (lowercase), are accepted. Anything else is ignored.
- The browser keeps the value in sessionStorage for the visit, so it survives steps, Find My Door and reloads in the same tab. A new visit with a valid `source` replaces it; a new visit with an invalid one clears it.
- The server checks it again against the same list, and only for the PSW dealer resolved from the database. Other dealers never send, store or receive it.
- **Fallback:** missing or invalid means `source_brand` is an empty string. It is never guessed (not from ZIP, referrer or the dealer's own website), because a wrong brand is worse than a blank one that HubSpot can flag.
- Stored with the lead in Supabase as `door_configuration.sourceBrand` (the approved value or `null`), beside the unchanged `configuration`. No new column. Other dealers' saved configuration is byte-for-byte unchanged.

Code: `src/utils/sourceBrand.ts`, `src/main.tsx`, `src/utils/submission.ts`, `api/submit-door-builder.ts`.

## Delivery

- Runs after the lead is saved in Supabase, in the background (`waitUntil`), so it never delays or fails the customer's submission and never changes the Zapier calls.
- POST JSON with `Idempotency-Key: <submission ID>`, 8 s timeout, redirects never followed. The submission ID is **not** added to the body: the body must stay exactly the 11 agreed keys, and a 12th key would break that spec.
- Every attempt is written to `dealer_lead_webhook_destination_deliveries` before it is sent. Unique indexes allow one success, one in-flight attempt and each attempt number once per dealer + destination + submission ID, so resubmitted forms cannot post twice. If that table cannot be written, nothing is sent.

### Retries and needs_review

HubSpot does not document any idempotency-key support for "When a webhook is received" workflow triggers ([trigger setup](https://knowledge.hubspot.com/workflows/set-when-a-webhook-is-received-workflow-triggers), [enrollment and re-enrollment](https://knowledge.hubspot.com/workflows/set-your-workflow-enrollment-triggers)). We still send the header, but we assume a repeated POST can enroll the record again. So we only retry automatically when HubSpot certainly did not act on the request:

| Outcome | Result | Automatic retry |
| --- | --- | --- |
| 2xx (202 is normal) | succeeded | no |
| DNS failure, connection refused/unreachable, connect timeout before TLS was up (request never written) | failed for that attempt | yes, up to 3 attempts (2 s, 6 s) |
| 429 | failed for that attempt (`RATE_LIMITED`) | yes, honours `Retry-After` up to 10 s, same 3-attempt cap |
| Timeout after the request was written (including "accepted then timed out") | **needs_review** (`TIMEOUT`) | **no** |
| Connection reset or other network error after the request was written | **needs_review** | **no** |
| 5xx, 408, 425 | **needs_review** (`HTTP_ERROR`) | **no** |
| Sender threw unexpectedly | **needs_review** | **no** |
| Redirect (3xx) | failed (`REDIRECT_REFUSED`) | no |
| Other 4xx | failed (`HTTP_ERROR`) | no |
| TLS certificate error, host resolves to a blocked address, host differs from the pinned host | failed | no |
| A field over 500 characters | failed (`FIELD_TOO_LONG`), never shortened | no |

Why 5xx needs review: a 500/502/503/504 can come after HubSpot already enrolled the record (a gateway timeout in front of a working backend, for example), so retrying could start the workflow twice. Why 429 is retried: a 429 is an explicit "too many requests, try again later" rejection rather than a processing failure, so we treat it as not processed. HubSpot does not document this for workflow webhook triggers specifically; if that is not acceptable, moving 429 to needs_review is a one-line change in `classifyTransportResult`. "failed" means known not delivered; "needs_review" means it may have been delivered.

**429 retry bounds:** at most 3 attempts in total; `Retry-After` is honoured when HubSpot sends it (seconds or an HTTP date) and capped at 10 s; when it is missing or unreadable the default back-off is 2 s before attempt 2 and 6 s before attempt 3. Retries also stop when 45 s have passed since the delivery started (`HUBSPOT_RETRY_BUDGET_MS`): the delivery is then recorded as failed (known not delivered) and can be resent from the Portal. Worst allowed background run: 45 s budget + one 8 s attempt + one 5 s ledger timeout = 58 s, inside the function's 60 s `maxDuration`. The time before the background delivery starts (saving the lead, Zapier) is not counted in the budget, but a run cut off by `maxDuration` leaves its attempt row in flight until the lease expires, and it then shows as needs review, so it is never resent automatically. Tests: section 5b of `scripts/verifyPhaHubSpotPayload.ts`.

needs_review rows (and attempts whose lease ran out without a result) are listed under **Needs review** on the Portal HubSpot card, and failed deliveries whose latest attempt failed are listed under **Failed** and logged as `[hubspot-webhook] needs_review` in the Door Builder function logs. A Super Admin can **Resend…** one of them after typing `RESEND THIS LEAD` in the confirmation dialog: it is sent once with the same submission ID, through `claim_dealer_lead_webhook_resend`, which refuses if that submission already has a success, an attempt in flight or a newer attempt, if the payload was too long, or if the webhook address changed since.

### Webhook URL rules (no host allowlist)

The real endpoint has not been provided, so there is no HubSpot host allowlist. `server/safeWebhookTransport.ts` (byte-identical copy in the Portal) requires https, port 443 or none, no user name or password, no fragment, at most 2048 characters, and a DNS host name (no IP literals, no localhost or internal suffixes such as `.local`, `.internal`, `.home.arpa`). When a Super Admin saves the URL the Portal resolves the host, refuses it if any address is private/loopback/link-local/metadata/CGNAT/multicast/documentation (IPv4 and IPv6, including IPv4-mapped, NAT64 and 6to4), and pins the exact host (`webhook_host`). At send time the Door Builder refuses a URL whose host differs from the pinned host, resolves the host again, refuses if any address is blocked, and connects only to an address that passed (DNS rebinding cannot swap it). Redirects are never followed. The Portal's **Validate Only** button runs the same checks (URL rules plus a DNS lookup) and saves and sends nothing, ready for the real URL.

- The URL is stored only as AES-256-GCM ciphertext (`DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY`) and is never sent to the browser; the Portal shows `https://<host>/••••`.
- `vercel.json` gives `api/submit-door-builder.ts` up to 60 s so background retries can finish.

Code: `server/dealerHubSpotWebhook.ts`, `server/safeWebhookTransport.ts`.

## Field lengths (HubSpot limit 500)

Run `npm run report:pha-hubspot-lengths`. It takes the longest catalog value for every line (ignoring which options can be combined, so the real maximum is lower):

| Field | Worst case |
| --- | --- |
| door_configuration | 458 |
| door_hardware | 213 |
| door_finish | 152 |
| submitted_at | 24 |
| source_brand | 23 |
| phone | 20 (form limit) |
| postal_code | 10 (form limit) |
| notes | 500 on the PSW visualizer (counter + server check) |
| first_name, last_name | 100 each on the PSW visualizer (full name up to 100) |
| email | 254 on the PSW visualizer |

**PSW notes limit:** the PSW quote form shows "n / 500 characters" under Notes, turns red over 500 and will not submit; `api/submit-door-builder.ts` also returns 400 for a PSW lead whose own notes (without the automatic "Working with a dealer" line) are over 500. Characters are Unicode code points, as HubSpot counts them. Find My Door's own generated note is kept within 500 for PSW. Every other dealer and the main visualizer keep unlimited notes. Code: `src/utils/customerNotes.ts`, `src/components/QuoteForm.tsx`, `src/App.tsx`.

**PSW name and email limits:** the PSW quote form and the PSW Find My Door contact form show "n / 100 characters" under Full name and "n / 254 characters" under Email, turn red over the limit and will not submit. `api/submit-door-builder.ts` returns 400 before anything is saved or sent when a PSW lead's full name is over 100 characters, or its `first_name` or `last_name` (submitted or split from the full name) is over 100, or its email is over 254. Because the full name is split into first name (first word) and last name (the rest), both HubSpot name fields stay within 100. Other dealers and the main visualizer are unchanged. `FIELD_TOO_LONG` stays as the backstop for any field over 500.

## Tests

- `npm run test:pha-hubspot`: payload, source, retry table, 429 bounds and time budget, needs_review, notes limit, name/email limits, and the full submission handler with HubSpot failing, timing out, throwing or hanging (lead, master Zapier, PSW Zapier and customer response identical to HubSpot-off). Synthetic data and mocked HTTP only.
- `npm run test:safe-webhook-transport`: URL rules, blocked ranges, DNS rebinding, and real HTTPS behaviour against a throwaway local TLS server (accepted-then-timeout, reset, redirect, TLS error, refused, connect timeout).
- `npm run test:pha-source-brand:ui`: Playwright on a local Vite server with every `/api` call mocked in the browser. All six `source` values survive refresh, the build, the quote form and the Find My Door handoff; PSW notes counter and limit; other dealers unchanged.
