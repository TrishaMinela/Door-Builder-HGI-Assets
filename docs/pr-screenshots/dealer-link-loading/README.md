# Dealer-link loading screen: before and after

Synthetic responses only (every `/api/dealer-context` call is answered locally; no real dealer, database or lead was touched).

- `before/` is the current `visualizer` (`2e94b7e`). `after/` is this PR.
- States: `dealer-loading` (just opened), `dealer-slow` (still waiting after 6 s; the new screen adds a note after 4 s), `dealer-invalid` (the lookup says the link is not a dealer), `dealer-error` (the network request fails).
- Sizes: desktop 1440x900, tablet 820x1180, mobile 390x844 (full page, so the footer is included).
- `root-app` is the HGI root. The root never asks for a dealer, so it has no loading screen; the shot shows it opening straight into the app (identical before and after).
- Before, a network failure showed the "This dealer link is unavailable." message (see `before/dealer-error-*`). After, it shows a connection message with Retry.
