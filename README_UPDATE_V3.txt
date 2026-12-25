MELO 3.0 — GITHUB PAGES UPGRADE

CHANGES
- Fix: meal cards with long AI names and macro details cannot widen the phone viewport.
- Set protein, carbohydrate, fat and fiber goals in Settings; daily bars show totals / goal.
- Describe goals/preferences (including dislikes or allergies) in Settings.
- Request 3 Gemini personalized meal ideas on Today, with recipes & macro estimates. Ideas are suggestions only, never marked as eaten.
- Record up to 30 seconds of voice in the meal composer. Optionally add a photo and text too. Gemini analyzes the audio/photo/text together and transcribes the audio to meal notes.
- Existing photos/meals remain in the SAME IndexedDB database and retain export/import compatibility.

HOW TO UPDATE YOUR EXISTING GITHUB PAGES APP
1. IMPORTANT: In your current installed Melo app, Settings > Export backup and save the JSON.
2. Download this ZIP, extract it, and open the extracted folder.
3. Visit your EXISTING Melo GitHub repository. Do not create a new repository.
4. Upload the updated files and the icons folder into the repository ROOT (index.html next to app.js). Replace the old files. Commit changes.
5. Wait for GitHub Actions/Pages deployment to report success.
6. On the phone, close the installed Melo app. Open the GitHub Pages link in Safari or Chrome, reload it, and return to installed Melo. Check Settings bottom says Melo v3.0.
7. Do NOT uninstall, clear website data or change GitHub repository address. These may erase local meals.
8. The same saved Gemini key should continue working. No new key is required.

VOICE
- On HTTPS, allow microphone permission. Tap 'Record voice note', speak, then 'Stop recording'.
- Optionally preview the audio, type text, add a photo. Tap 'Analyze my meal'.
- The audio is sent to Gemini at Analyze, with the photo. The AI returns a short transcript.
- Audio is NOT saved with the meal, only the meal notes/photo and nutrition results.
- Safari usually records AAC/MP4; Chrome/Android records WebM. Melo uses the supported MIME type.
- Voice + Gemini model compatibility is device/model-dependent, and still needs an end-to-end live test on your own devices. If Gemini rejects audio with a 400, tap Remove and use typed text or the phone's keyboard dictation while we troubleshoot.

PRIVACY & BACKUP
- Only pictures and logged meal info are stored in the installed app on that phone.
- Meal photos, text, voice clip and goals/preferences are sent to Gemini only when invoking corresponding AI actions.
- GitHub Pages does not securely hide your API key. Existing direct-browser-key setup is for private testing only. Avoid committing keys to GitHub.
- Back up from Settings regularly. Do not uninstall the existing installed app before checking data!
- Nutrition estimates are approximate. App targets are user-selected, not medical guidance.
