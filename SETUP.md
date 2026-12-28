# Setting up

Do these in order. Don't add real clothes or photos until step 6 is done. Never paste a password or key into chat, or save one in this repository.

1. **Password rules.** In Supabase, open Authentication > Sign In / Providers > Email. Set the minimum length to 14 and require lower case, upper case and digits. Check that new sign-ups are off.
2. **Photo helper (optional).** Without it, you type the details yourself.
   - Make a key in Google AI Studio, in a project with billing on. The paid tier isn't used to train Google's models.
   - Set a monthly spend cap for the project, and turn logging off on the Logs page.
   - In Supabase, open Edge Functions > Secrets. Add the key with the name `GEMINI_API_KEY`.
3. **Turn on the website.** In this repository's Settings:
   - Pages: set Source to "GitHub Actions". On GitHub Free the repository must be public. It holds code only.
   - Secrets and variables > Actions > Variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never use the secret key here.
   - Advanced Security: turn on secret scanning and push protection.
4. **Put it online.** Open Actions > "Put the app online" > Run workflow.
5. **Make the two logins.** In Supabase, open Authentication > Users > Add user, and make one for each parent. Then open the SQL editor, paste `supabase/setup/household.sql`, type the two emails there and run it.
6. **Log in straight away, on both phones.** Each person scans the code with an authenticator app. Then use the browser's Share or menu button to add the app to the Home Screen.

## Backups

In the app, open More > Backup and export. Make a locked backup each month, and keep it off the phone. Keep its password in a password manager: nobody can open the file without it. The backup holds the wardrobe and photos, not the logins.

To restore, set up an empty household with the steps above, then choose the file under Restore.
On Supabase's free plan there are no automatic backups, and a project pauses after a week without use. You can wake it from the dashboard.
