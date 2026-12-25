MELO 3.1 — LINKED CALORIE AND MACRO TARGETS
===========================================

WHAT'S CHANGED
- Calories = protein (g) x 4 + carbs (g) x 4 + fat (g) x 9.
- Change the calorie goal: protein, carbs and fat scale proportionally (with 0.1 g rounding).
- Change protein, carbs or fat: daily calorie goal recalculates in real time.
- Fiber remains a separate goal and isn't counted twice.
- Impossible/incomplete targets cannot be saved.
- On the first update, your existing CALORIE goal is preserved and macros are
  gently rebalanced to match. For the original defaults, fat changes from
  50 g to about 53.3 g to keep 1,400 kcal with 90 g protein and 140 g carbs.
- Old backups that restore calorie and macros are also reconciled.
- Other Melo 3.0 features and the same IndexedDB meal log are unchanged.

UPDATE ON GITHUB PAGES
1. In Melo on the phone, use Settings > Export backup and keep that file.
2. Download and EXTRACT this ZIP on your computer.
3. Go to the SAME GitHub repository for Melo.
4. Upload the EXTRACTED contents in the repository root, replacing matching files.
   Do not upload the ZIP itself. Keep icons/ files and index.html paths intact.
5. Commit changes. Wait for GitHub Pages deploy to finish.
6. Close and reopen Melo while connected to the internet. In Settings, scroll
   down to confirm 'Melo v3.1'. If still old, refresh the Pages URL in the
   browser and reopen the installed app. Do not clear browser data or uninstall.
7. Under Settings > Daily energy & macros, edit either calories or macros.
   Verify the linked calculation, then Save settings.

IMPORTANT
This is a user-chosen planning goal, not a medical recommendation.
Atwater 4/4/9 calorie factors are approximations; fiber definitions, alcohol,
food labels, rounding and AI estimates can cause actual logged calories to
be different from 4/4/9 totals. Do not add fiber twice.
All photos/meals remain stored locally in the same browser origin.
The Gemini API key stays in local/session storage as before; never put it in GitHub.
