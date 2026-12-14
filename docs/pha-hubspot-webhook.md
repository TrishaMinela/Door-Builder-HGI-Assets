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
- POST JSON with `Idempotency-Key: <submission ID>`, 8 s timeout, redirects not followed.
- Any 2xx is accepted (202 is HubSpot's normal answer; the status is logged).
- 408, 425, 429, 5xx, timeouts and network errors are retried: 3 attempts in total, waiting 2 s then 6 s, or `Retry-After` up to 10 s. Other 4xx and redirects are not retried.
- Every attempt is written to `dealer_lead_webhook_destination_deliveries` before it is sent. Unique indexes allow one success and one in-flight attempt per dealer + destination + submission ID, so retries and resubmitted forms cannot post twice. If that table cannot be written, nothing is sent.
- A field over 500 characters is never shortened. That lead is not sent to HubSpot and is recorded as failed with `FIELD_TOO_LONG`; it is still in Supabase and still goes through Zapier.
- The URL is stored only as AES-256-GCM ciphertext (`DOOR_BUILDER_WEBHOOK_ENCRYPTION_KEY`), must be HTTPS on `hubapi.com` or `hubspot.com`, and is never sent to the browser.
- `vercel.json` gives `api/submit-door-builder.ts` up to 60 s so background retries can finish.

Code: `server/dealerHubSpotWebhook.ts`.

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
| first_name, last_name, email, notes | no form limit today |

Customer free text has no length limit, so a long comment (or an unusually long name or email) can pass 500. Recommendation before turning delivery on: add a visible 500-character limit with a counter to the comment box on the PHA visualizer, or have HubSpot accept long notes another way. Until then those leads are flagged `FIELD_TOO_LONG` instead of being cut.

## Tests

`npm run test:pha-hubspot` (synthetic data and mocked HTTP only).
