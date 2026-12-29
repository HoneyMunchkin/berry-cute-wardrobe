# Berry Cute Wardrobe

A private, installable web app for keeping track of a child's clothes. This repository holds code only: no photos, names, emails or keys.

- `src`: the app. `supabase/migrations`: the database rules. `supabase/functions`: the photo helper.
- `supabase/setup/household.sql`: links the two logins to one household. Emails are typed in the dashboard, never saved here.

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the exact pinned packages |
| `npm run local:start` | Starts a throwaway copy of the back end (needs Docker) |
| `npm run test:unit`, `npm run test:security` | Rule tests, and tests that try to break in to the local copy |
| `npm run build:local`, then `npm run preview:local` | Runs the app on the local copy at localhost:5173 |
| `npm run build` | Builds the real app, using the two values in `.env.local` |

Setting it up for real: see [SETUP.md](SETUP.md).

## If a secret is ever committed

Replace the key where it was made, straight away. Deleting the file is not enough, because it stays in the history.

Fonts: Figtree and Grandstander (SIL Open Font Licence). Icons: Tabler Icons (MIT). Background removal: U²-Net small model (Apache 2.0), run on the phone with ONNX Runtime Web (MIT). Strawberry sprig: “Fragaria: Dew” by Amanda Almira Newton, 1915, U.S. Department of Agriculture Pomological Watercolor Collection (public domain).
