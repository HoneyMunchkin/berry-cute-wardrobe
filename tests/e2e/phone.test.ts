import { createRequire } from 'node:module';
import { mkdirSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { admin, sql, totp } from '../security/helpers';

// Walks the built app on a phone-sized screen, with sample items on the local copy. Needs Playwright, `npm run preview:local` and sample photos in SAMPLES.
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const SITE = 'http://localhost:5173/', SAMPLES = process.env.SAMPLES!, SHOTS = process.env.SHOTS!;
const email = `phone-${Date.now()}@example.test`, password = `Sample-${Date.now()}-Aa1`;
let browser: any, page: any, id: string; const problems: string[] = [];
const shot = async (n: string, full = false) => { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: full }); };
const pick = (name: string) => page.getByRole('combobox', { name, exact: true });
const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

beforeAll(async () => {
  const html = await (await fetch(SITE)).text();
  if (!html.includes('http://127.0.0.1:54321') || html.includes('supabase.co')) throw new Error('This test only runs on a local build. Run npm run build:local first.');
  mkdirSync(SHOTS, { recursive: true });
  id = (await admin.auth.admin.createUser({ email, password, email_confirm: true })).data.user!.id;
  sql(`with h as (insert into public.households (name) values ('Sample home') returning id) insert into public.household_members select id, '${id}', 'owner' from h`);
  browser = await chromium.launch(); page = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e: Error) => problems.push(String(e)));
  page.on('console', (m: any) => m.type() === 'error' && problems.push(m.text()));
});
afterAll(() => browser?.close());

let secret = '';
it('logs in with a password, then an authenticator code', async () => {
  await page.goto(SITE); await shot('01-login');
  await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill('nope'); await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByText('That email and password don’t match').waitFor();
  await page.getByLabel('Password').fill(password); await page.getByRole('button', { name: 'Log in' }).click();
  secret = await page.locator('.secret').innerText(); await shot('02-authenticator', true);
  await page.getByLabel('6-digit code').fill(totp(secret)); await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('The drawers are empty').waitFor(); await shot('03-empty', true); await fits();
});
it('adds a child and a measurement', async () => {
  await page.getByRole('button', { name: 'Add your child' }).click();
  await page.getByLabel('Nickname').fill('Pip'); await page.getByLabel('Date of birth').fill('2026-08-20'); await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Height and weight').click(); await page.getByLabel('Height (cm)').fill('61'); await page.getByLabel('Weight (kg)').fill('5.8');
  await page.getByRole('button', { name: 'Save measurement' }).click(); await page.getByText('61 cm, 5.8 kg').waitFor(); await shot('04-child', true); await fits();
});
it('adds an item from a photo, with the AI draft and by hand', async () => {
  const files = readdirSync(SAMPLES).filter((f) => /\.jpe?g$/.test(f)).slice(0, 5);
  const rows = [['Floral romper', 'onesie', '000'], ['Knitted romper', 'onesie', '000'], ['Mustard jumper', 'top', '00'], ['Cotton sleepsuit', 'sleepwear', '000'], ['Gingham sunhat', 'hat', '00']];
  for (const [n, f] of files.entries()) {
    await page.goto(`${SITE}#/add`); await page.locator('input[type=file]').setInputFiles(`${SAMPLES}/${f}`); await page.locator('.shots img').waitFor();
    if (n === 0) {
      await page.getByRole('button', { name: 'Fill in details from the photo' }).click(); await page.getByText('Drafted by AI').waitFor();
      expect(await page.getByLabel('Name', { exact: true }).inputValue()).toBe('Pink romper alert(1)');
      expect(await pick('NZ size').inputValue()).toBe(''); await shot('05-add', true); await fits();
    }
    await page.getByLabel('Name', { exact: true }).fill(rows[n][0]); await pick('Type').selectOption(rows[n][1]); await pick('NZ size').selectOption(`_${rows[n][2]}`);
    if (n === 2) await pick('Fit').selectOption('nearly_outgrown');
    await page.getByRole('button', { name: 'Save item' }).click(); await page.getByRole('heading', { name: 'History' }).waitFor();
  }
  await page.waitForFunction(() => [...document.images].some((i) => i.naturalWidth > 0)); await shot('06-item', true); await fits();
});
it('changes status, undoes it, and moves an item to Past items and back', async () => {
  await page.getByRole('button', { name: 'Put in the wash' }).click(); await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('button', { name: 'Put in the wash' }).waitFor();
  await page.getByRole('button', { name: 'Change status' }).click(); await pick('Status').selectOption('given_away'); await page.getByLabel('Note (optional)').fill('Cousin'); await shot('07-status');
  await page.getByRole('button', { name: 'Save status' }).click(); await page.getByRole('button', { name: 'Bring back' }).waitFor(); await page.getByText('Given away. Cousin').waitFor();
  await page.goto(`${SITE}#/clothes`); await page.getByText('4 items').waitFor(); expect(await page.getByText('Gingham sunhat').count()).toBe(0);
  await page.goto(`${SITE}#/past`); await page.getByText('Gingham sunhat').first().waitFor(); await shot('08-past'); await page.getByRole('button', { name: 'Bring back' }).click(); await page.getByText('No past items').waitFor();
});
it('browses, searches and filters, and keeps the filter after opening an item', async () => {
  await page.goto(`${SITE}#/clothes`); await page.getByText('5 items').waitFor(); await page.waitForFunction(() => document.images.length >= 4 && [...document.images].every((i) => i.naturalWidth > 0)); await shot('09-clothes', true); await fits();
  await page.getByRole('button', { name: 'Filter' }).click();
  expect(await page.locator('.chips').first().getByRole('button').allInnerTexts()).toEqual(['000', '00']);
  await page.getByRole('button', { name: '000', exact: true }).click(); await shot('10-filter'); await page.getByRole('button', { name: 'Show 3' }).click();
  await page.getByText('3 of 5 items').waitFor(); await page.locator('.grid a').first().click(); await page.getByRole('heading', { name: 'History' }).waitFor(); await page.getByRole('button', { name: 'Back' }).click(); await page.getByText('3 of 5 items').waitFor();
  await page.getByLabel('Search clothes').fill('knitted'); await page.getByText('1 of 5 items').waitFor();
  await page.goto(`${SITE}#/`); await page.getByText('nearly outgrown').waitFor(); await shot('11-home', true); await fits();
});
it('stores photos without location data, and only app files offline', async () => {
  const p = sql(`select path from public.item_photos p join public.household_members m using (household_id) where m.user_id = '${id}' limit 1`);
  const b = Buffer.from(await (await admin.storage.from('wardrobe').download(p)).data!.arrayBuffer());
  expect(b.includes('Exif')).toBe(false); expect(b.includes('GPS')).toBe(false);
  const kept: string[] = await page.evaluate(async () => { const out: string[] = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return out; });
  expect(kept.every((u) => u.startsWith(SITE))).toBe(true);
});
it('logs out and leaves nothing behind', async () => {
  await page.goto(`${SITE}#/more`); await shot('12-more'); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Log out' }).click()]); await page.getByLabel('Email').waitFor();
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(password); await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByText('Enter your code').waitFor(); expect(await page.locator('.qr').count()).toBe(0);
});
it('shows no errors along the way', () => { expect(problems.filter((p) => !p.includes('status of 400'))).toEqual([]); });
