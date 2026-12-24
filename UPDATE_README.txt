MELO 2.1 — GITHUB PAGES UPDATE AND GEMINI FIX

WHAT CHANGED
- An explicit Paste key button, Show/Hide key, and long-press paste fallback for iPhone.
- Test AI connection button tests the key and the Gemini model BEFORE analyzing a photo.
- API diagnostics distinguish 400/401 invalid input, 403 permissions/billing, 404 model, 429 quota, 500/503 service outages, and network failures.
- Default model gemini-3.5-flash-lite; optional gemini-3.8-flash fallback.
- New service worker cache, versioned JS/CSS to help GitHub Pages update reliably.
- No change to meal database or local storage keys.

UPDATE AN EXISTING GITHUB REPO
1. On the iPhone, Melo > Settings > Export backup and save the JSON somewhere safe.
2. Open your current GitHub repository (e.g. melo-food-app).
3. Extract this ZIP on your computer. Upload the EXTRACTED contents, not the ZIP.
4. In repository: Add file > Upload files; drag index.html, app.js, styles.css, sw.js, manifest.webmanifest, .nojekyll, icons/ and this README if desired.
5. Confirm overwrite/replacement of matching file names and click Commit changes.
6. Pages deployment will publish automatically; no new repository and no reinstall needed.
7. On your wife's iPhone: connect to internet; close Melo fully, open your GitHub Pages website in Safari, reload it, then reopen installed Melo. Settings bottom should say Melo v2.1.
8. Melo > Settings: copy key in https://aistudio.google.com/apikey on iPhone; tap Paste key, Allow Paste if requested. If denied, Show key and long-press within input > Paste.
9. Tap Test AI connection. If success, tap Save settings. Try a photo.

IF IT STILL FAILS
400/401: key malformed or partial. Copy it again; don't type manually.
403: check your project access/usage/permissions/billing in Google AI Studio. Key may exist but project not have inference access.
404: choose Gemini 3.8 Flash in the model dropdown and test again.
429: check Rate Limits/Billing in AI Studio; an API key alone does not guarantee free quota.
NETWORK: try Safari, turn off VPN/content blockers, use mobile data vs Wi-Fi.

SECURITY: Never share a key in screenshots, messages, or repository files. A direct-browser API key is only a personal prototype and can be extracted from browser storage or scripts. For long-term use, use a protected backend.
