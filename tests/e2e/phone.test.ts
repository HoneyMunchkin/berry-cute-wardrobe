import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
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

let sky: any = { feels: 16, high: 22, low: 11, uv: 9, rain: 0, wind: 22 };
const forecast = () => { const t0 = Math.floor(Date.now() / 1000), fill = (v: number) => Array(48).fill(v); return { current: { apparent_temperature: sky.feels, precipitation: sky.rain ? 1 : 0, weather_code: sky.code ?? 1, is_day: sky.night ? 0 : 1, wind_speed_10m: sky.wind },
  daily: { temperature_2m_max: [sky.high], temperature_2m_min: [sky.low] }, hourly: { time: fill(0).map((_, i) => t0 + i * 3600), uv_index: fill(sky.uv), precipitation_probability: fill(sky.rain), wind_speed_10m: fill(sky.wind) } }; };
const names = async () => (await page.locator('.fit .pieces button').evaluateAll((bs: Element[]) => bs.map((b) => b.getAttribute('aria-label')!.replace('. Swap or open', '')))) as string[];
const open = async (s?: any) => { sky = s ?? sky; await page.goto('about:blank'); await page.goto(SITE); await page.getByRole('heading', { name: 'Today’s outfit' }).waitFor(); if (sky) await page.getByText(new RegExp('^Feels like ' + sky.feels)).waitFor(); };

beforeAll(async () => {
  const html = await (await fetch(SITE)).text();
  if (!html.includes('http://127.0.0.1:54321') || html.includes('supabase.co')) throw new Error('This test only runs on a local build. Run npm run build:local first.');
  mkdirSync(SHOTS, { recursive: true });
  id = (await admin.auth.admin.createUser({ email, password, email_confirm: true })).data.user!.id;
  sql(`with h as (insert into public.households (name) values ('Sample home') returning id) insert into public.household_members select id, '${id}', 'owner' from h`);
  browser = await chromium.launch(); page = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined })).newPage();
  page.setDefaultTimeout(8000);
  await page.context().route('https://api.open-meteo.com/**', (r: any) => sky ? r.fulfill({ json: forecast() }) : r.abort());
  await page.context().route('https://geocoding-api.open-meteo.com/**', (r: any) => r.fulfill({ json: { results: [{ name: 'Nelson', latitude: -41.27078, longitude: 173.28404, admin1: 'Tasman', country: 'New Zealand' }] } }));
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
  // Not born yet: a future date of birth is refused, Clear empties it, and the due date alone saves.
  const born = page.locator('label:has-text("Date of birth") input'), due = page.locator('label:has-text("Due date") input');
  await page.getByLabel('Nickname').fill('Pip'); await born.fill('2099-06-01'); await due.fill('2099-06-01'); await page.getByRole('button', { name: 'Save' }).click(); await page.getByText('is in the future').waitFor(); await shot('24-dates', true);
  // Date boxes are stacked, so they can't overlap whatever width a phone gives them.
  const [x, y] = [await born.boundingBox(), await due.boundingBox()]; expect(y.y).toBeGreaterThanOrEqual(x.y + x.height); expect(x.x).toBe(y.x);
  await page.getByRole('button', { name: 'Clear date of birth' }).click(); expect(await born.inputValue()).toBe(''); await page.getByRole('button', { name: 'Save' }).click(); await page.getByText(/^due in/).waitFor();
  expect(sql(`select birth_date is null, due_date from public.children c join public.household_members m using (household_id) where user_id = '${id}'`)).toBe('t|2099-06-01');
  await page.getByRole('button', { name: /Edit/ }).first().click(); await born.fill('2026-08-20'); await page.getByRole('button', { name: 'Clear due date' }).click(); await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Height and weight').click(); await page.getByLabel('Height (cm)').fill('61'); await page.getByLabel('Weight (kg)').fill('5.8');
  await page.getByRole('button', { name: 'Save measurement' }).click(); await page.getByText('61 cm, 5.8 kg').waitFor(); await shot('04-child', true); await fits();
});
it('adds an item from a photo, with the AI draft and by hand', async () => {
  const files = readdirSync(SAMPLES).filter((f) => /\.jpe?g$/.test(f)).slice(0, 5);
  const rows = [['Floral romper', 'romper', '000'], ['Knitted romper', 'romper', '000'], ['Mustard jumper', 'top', '00'], ['Cotton sleepsuit', 'sleepsuit', '000'], ['Gingham sunhat', 'hat', '00']];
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
it('fills in empty boxes from a photo that is already saved, and keeps what was typed', async () => {
  const mine = sql(`select i.id from public.items i join public.item_photos p on p.item_id = i.id join public.household_members m on m.household_id = i.household_id where m.user_id = '${id}' and i.name = 'Gingham sunhat'`);
  await page.goto(`${SITE}#/edit/${mine}`); await page.getByText('It only fills in empty boxes').waitFor(); const name = await page.getByLabel('Name', { exact: true }).inputValue(), type = await pick('Type').inputValue();
  await page.getByLabel('Name', { exact: true }).fill('My own name'); await page.getByLabel('Description').fill('');
  await page.getByRole('button', { name: 'Fill in details from the photo' }).click(); await page.getByText('AI filled in the empty boxes').waitFor();
  expect(await page.getByLabel('Description').inputValue()).toBe('Soft romper. See'); expect(await page.getByLabel('Name', { exact: true }).inputValue()).toBe('My own name'); expect(await pick('Type').inputValue()).toBe(type);
  await shot('28-saved-photo-ai'); await fits(); await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Save changes' }).click(); await page.getByText('Changes saved').waitFor(); expect(sql(`select description from public.items where id = '${mine}'`)).toBe('Soft romper. See');
  // The background came off when it was added. It can be put back, then taken off again from the saved photo.
  const cut = () => sql(`select coalesce(cutout,'none') from public.item_photos where item_id = '${mine}'`), first = cut(); expect(first).toMatch(/\.png$/);
  const tick = async () => { await page.goto(`${SITE}#/edit/${mine}`); await page.getByLabel('Remove the background').click(); await page.getByRole('button', { name: 'Save changes' }).click({ timeout: 15000 }); await page.getByRole('heading', { name: 'History' }).waitFor(); };
  await tick(); expect(cut()).toBe('none'); await tick(); expect(cut()).toMatch(/\.png$/); expect(cut()).not.toBe(first);
  await page.goto(`${SITE}#/edit/${mine}`); await page.waitForFunction(() => (document.querySelector('.cut-view img') as HTMLImageElement)?.naturalWidth > 0); await shot('31-cutout-form', true); await fits();
  await page.goto(`${SITE}#/item/${mine}`); await page.getByRole('heading', { name: 'History' }).waitFor();
});
it('goes back once after an edit, saved from the top or cancelled', async () => {
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid a').first().click(); const here = page.getByRole('heading', { name: 'History' }), box = page.getByLabel('Description'); await here.waitFor(); const url = page.url();
  const open = async () => { await page.getByRole('button', { name: 'Edit details' }).click(); await box.waitFor(); };
  await open(); expect(await pick('Fit').inputValue()).toBe('fits_now'); expect(await pick('Fit').locator('option').allInnerTexts()).not.toContain('Not set'); expect(await page.getByLabel(/^Cost|^How many/).count()).toBe(0); const was = await box.inputValue(); await box.fill('Saved from the top'); await page.evaluate(() => scrollTo(0, 0)); await shot('41-edit'); await fits();
  await page.route('**/rest/v1/items?*', (r: { abort: () => unknown }) => r.abort()); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByRole('alert').waitFor(); await page.waitForTimeout(300); expect(await page.getByRole('alert').evaluate((e: Element) => e.getBoundingClientRect().top < innerHeight && e.getBoundingClientRect().top > 0)).toBe(true); await page.unroute('**/rest/v1/items?*');
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Changes saved').waitFor(); await here.waitFor(); await page.getByText('Saved from the top').first().waitFor(); expect(page.url()).toBe(url);
  await page.goBack(); await page.getByLabel(/Search/).first().waitFor(); expect(page.url()).toContain('#/clothes');
  await page.goto(url); await here.waitFor(); await open(); await page.reload(); await box.waitFor(); await box.fill(was); await page.getByRole('button', { name: 'Save changes' }).click(); await here.waitFor();
  await open(); await page.getByRole('button', { name: 'Cancel' }).click(); await here.waitFor(); await page.goBack(); await page.getByLabel(/Search/).first().waitFor(); expect(page.url()).toContain('#/clothes');
  await page.goto(url); await here.waitFor();
});
it('swings the washing line with the phone, once the phone says yes', async () => {
  // Stands in for an iPhone, which must be asked from a tap, and once more each time the app starts.
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, storageState: await page.context().storageState() }), p = await ctx.newPage(); p.setDefaultTimeout(8000); await ctx.route('https://api.open-meteo.com/**', (r: any) => r.abort());
  await p.addInitScript(() => { const w = window as any; w.asked = 0; w.answer = sessionStorage.getItem('answer') ?? 'granted'; w.DeviceOrientationEvent.requestPermission = async () => { w.asked++; if (!navigator.userActivation.isActive) throw new Error('no tap'); return w.answer; }; });
  const tilt = (beta: number, gamma: number) => p.evaluate(([beta, gamma]: number[]) => { dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma })); }, [beta, gamma]);
  const lean = () => p.locator('.pegged').first().evaluate((e: HTMLElement) => parseFloat(e.style.rotate) || 0), asked = () => p.evaluate(() => (window as any).asked), rest = () => p.waitForTimeout(3500);
  const button = p.getByRole('button', { name: 'Swing with the phone' }), pressed = () => button.getAttribute('aria-pressed');
  await p.goto(SITE); await button.waitFor(); expect(await pressed()).toBe('false'); await tilt(50, 40); await p.waitForTimeout(300); expect(await lean()).toBe(0); expect(await asked()).toBe(0);
  await p.evaluate(() => { (window as any).answer = 'denied'; }); await button.click(); await p.getByText('said no to motion').waitFor(); expect(await pressed()).toBe('false');
  await p.evaluate(() => { (window as any).answer = 'granted'; }); await button.click(); await p.waitForFunction(() => document.querySelector('.swing')?.getAttribute('aria-pressed') === 'true');
  expect(await p.getByText('said no to motion').count()).toBe(0);
  // Right side of the phone down: the clothes hang towards it, which is an anticlockwise turn. Then the other way, then level.
  await tilt(50, 40); await p.waitForTimeout(250); const mid = await lean(); expect(mid).toBeLessThan(-1); await rest(); expect(await lean()).toBeGreaterThan(-20); expect(await lean()).toBeLessThan(-17); await p.locator('.fit').evaluate((e: Element) => e.scrollIntoView()); await p.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/45-swing.png` });
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tilt(50, -40); await rest(); expect(await lean()).toBeGreaterThan(17); await tilt(50, 0); await rest(); expect(Math.abs(await lean())).toBeLessThan(.5);
  await p.evaluate(() => { dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 8, y: 0, z: 0 } })); }); await p.waitForTimeout(120); expect(Math.abs(await lean())).toBeGreaterThan(.5);
  // Next time the app opens, the first tap anywhere starts it again.
  await p.reload(); await button.waitFor(); expect(await pressed()).toBe('false'); await p.getByText('Today’s outfit').click(); await p.waitForFunction(() => document.querySelector('.swing')?.getAttribute('aria-pressed') === 'true'); expect(await asked()).toBe(1);
  await button.click(); expect(await pressed()).toBe('false'); await tilt(50, 40); await p.waitForTimeout(300); expect(await lean()).toBe(0);
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.reload(); await p.getByText('Today’s outfit').waitFor(); expect(await button.count()).toBe(0);
  await ctx.close();
});
it('moves between clothes with the arrows, swipes left to edit and right to the list', async () => {
  const home = page.url(), touch = await page.context().newCDPSession(page), title = () => page.locator('.bar h1').innerText(), named = (n: string) => page.getByRole('heading', { level: 1, name: n, exact: true }).waitFor();
  const swipe = async (x1: number, x2: number, y1 = 560, y2 = y1) => { await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] }); for (let k = 1; k <= 6; k++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * k / 6, y: y1 + (y2 - y1) * k / 6 }] }); await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(400); };
  const before = page.getByRole('button', { name: 'Item before' }), next = page.getByRole('button', { name: 'Next item' }), list = page.getByLabel(/Search/).first();
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid .name').first().waitFor(); const order = await page.locator('.grid .name').allInnerTexts(); expect(order.length).toBeGreaterThan(2);
  await page.locator('.grid a').first().click(); await named(order[0]); expect(await before.count()).toBe(0);
  await next.click(); await named(order[1]); await next.click(); await named(order[2]); await before.click(); await named(order[1]); await page.waitForFunction(() => (document.querySelector('.gallery img') as HTMLImageElement)?.naturalWidth > 0); await page.waitForTimeout(400); await shot('43-arrows'); await fits();
  // The arrows sit beside the photo, not over it, and move with the page.
  const box = async (l: typeof next) => (await l.boundingBox())!, y = (await box(next)).y; expect((await box(before)).x).toBeLessThan(4); expect((await box(next)).x + (await box(next)).width).toBeGreaterThan(386);
  await page.evaluate(() => scrollTo(0, 100)); await page.waitForTimeout(100); expect(Math.round(y - (await box(next)).y)).toBe(100); await page.evaluate(() => scrollTo(0, 0));
  // The left edge belongs to the phone, and scrolling up or down does nothing.
  await swipe(8, 300); expect(await title()).toBe(order[1]); await swipe(384, 200, 560, 640); await named('Edit item'); await page.getByRole('button', { name: 'Cancel' }).click(); await named(order[1]); await swipe(250, 180, 500, 250); expect(await title()).toBe(order[1]);
  // With more than one photo, a swipe moves through the photos first.
  await page.evaluate(() => { scrollTo(0, 0); const g = document.querySelector('.gallery')!; g.append(g.children[0].cloneNode(true)); });
  await swipe(300, 80, 300); await page.waitForTimeout(500); expect(await title()).toBe(order[1]); expect(await page.evaluate(() => document.querySelector('.gallery')!.scrollLeft)).toBeGreaterThan(100);
  await swipe(300, 80, 300); await named('Edit item'); await page.getByRole('button', { name: 'Cancel' }).click(); await named(order[1]);
  await swipe(80, 320); await list.waitFor(); expect(page.url()).toContain('#/clothes');
  // Opened from somewhere other than the list, a swipe right still goes to Clothes.
  await page.goto(`${SITE}#/`); await page.goto(home); await page.getByRole('heading', { name: 'History' }).waitFor(); await swipe(80, 320); await list.waitFor(); expect(page.url()).toContain('#/clothes');
  await page.goto(home); await page.getByRole('heading', { name: 'History' }).waitFor();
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
  await page.goto(`${SITE}#/outfits`); await page.getByRole('heading', { name: 'In the drawers' }).waitFor(); await page.getByText('nearly outgrown').waitFor(); await shot('36-drawers', true); await fits(); await page.goto(`${SITE}#/`); await page.getByText('Today’s outfit').waitFor(); expect(await page.getByText('In the drawers').count()).toBe(0); await shot('11-home', true); await fits();
});
it('suggests outfits: mild, hot, cold and wet, daycare and newborn sleep', async () => {
  sql(`insert into public.items (household_id, name, type, warmth, tog, room_min, room_max, fit, nz_size, colours)
    select household_id, x.* from public.household_members, (values
    ('Cream bodysuit','bodysuit','light',null::numeric,null::smallint,null::smallint,'fits_now','000',array['cream']), ('Stripe bodysuit','bodysuit','light',null,null,null,'fits_now','000',array['blue']), ('Merino cardigan','top','medium',null,null,null,'fits_now','000',array['grey']),
    ('Leggings','bottoms','medium',null,null,null,'fits_now','000',array['grey']), ('Rain suit','outerwear','medium',null,null,null,'fits_now','000',array['yellow']), ('Wool beanie','hat','warm',null,null,null,'fits_now','000',array['cream']),
    ('Light sleep bag','sleep_bag',null,1.0,20,24,'fits_now','000',array['pink'])) x where user_id = '${id}'`);
  await open(); await fits(); expect(await page.getByText('Slip two fingers').isVisible()).toBe(false); await shot('13-mild'); await page.getByText('More tips').click(); expect(await page.getByText('Slip two fingers').isVisible()).toBe(true); await shot('37-tips', true); expect((await names()).length).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Sleep' }).click(); expect(await names()).toEqual(['Cotton sleepsuit', 'Light sleep bag']); await shot('14-sleep', true);
  await page.getByRole('button', { name: 'Bedroom: more' }).click({ clickCount: 5 }); await page.getByText('Chosen for a 25° bedroom').waitFor(); expect(await names()).not.toContain('Light sleep bag');
  expect(await page.getByRole('button', { name: 'Car', exact: true }).count()).toBe(0);
  await page.getByRole('button', { name: 'Daycare' }).click(); await page.getByText('Plain and well-worn clothes come first').waitFor(); await page.waitForTimeout(1500); await shot('30-daycare', true); await fits();
  await open({ feels: 29, high: 31, low: 17, uv: 11, rain: 0, wind: 8 }); await shot('15-hot', true); expect(await names()).toHaveLength(2); expect(await names()).toContain('Gingham sunhat');
  await open({ feels: 4, high: 8, low: 1, uv: 1, rain: 90, wind: 45 }); await page.getByText('Going in the car? Take off Rain suit').waitFor(); await page.waitForTimeout(1500); await page.locator('.fit').screenshot({ path: `${SHOTS}/29-line.png` }); await shot('16-cold-wet', true); expect(await names()).toEqual(expect.arrayContaining(['Rain suit', 'Wool beanie'])); expect(await names()).not.toContain('Gingham sunhat'); await fits();
});
it('swaps, saves, notes what was worn and undoes it', async () => {
  await open({ feels: 16, high: 22, low: 11, uv: 9, rain: 0, wind: 22 }); await page.getByRole('button', { name: /^Another idea. Showing 1 of/ }).click(); await page.getByRole('button', { name: /^Another idea. Showing 2 of/ }).waitFor(); const before = await names();
  for (const gone of ['Swap item', /^Idea/]) expect(await page.getByRole('button', { name: gone }).count()).toBe(0);
  await page.locator('.fit .pieces button').first().click(); await shot('17-swap'); await page.locator('.sheet .pick-item').first().click(); const after = await names(); expect(after).not.toEqual(before);
  await page.getByRole('button', { name: 'Picked for today' }).click(); await page.getByRole('button', { name: 'Picked, tap to undo' }).waitFor(); expect(await names()).toEqual(after);
  await page.getByRole('button', { name: 'Save outfit' }).click(); await page.getByLabel('Name (optional)').fill('Park day'); await page.locator('.sheet').getByRole('button', { name: 'Save outfit' }).click(); await page.getByText('Outfit saved').waitFor();
  await page.goto(`${SITE}#/outfits`); await page.getByRole('heading', { name: 'Park day' }).waitFor(); await page.getByText('Worn lately').waitFor(); await shot('18-outfits', true); await fits();
  await page.goto(`${SITE}#/`); await page.getByText('Today’s outfit').waitFor();
});
it('changes the weather town, and copes when the weather is down', async () => {
  await page.goto(`${SITE}#/place`); await page.getByLabel('Find a town or city').fill('Nelson'); await page.getByRole('button', { name: 'Search' }).click(); await page.getByRole('button', { name: /Nelson/ }).click(); await page.getByText(/^Feels like 16° in Nelson/).waitFor();
  expect(sql(`select latitude || ',' || longitude from public.settings s join public.household_members m using (household_id) where user_id = '${id}'`)).toBe('-41.27,173.28');
  sky = null; await page.goto('about:blank'); await page.goto(SITE); await page.getByText('Can’t get the weather').waitFor(); await page.getByRole('button', { name: 'Feels like outside: more' }).click(); expect((await names()).length).toBeGreaterThan(0); await shot('19-no-weather', true);
});
it('shows gaps, and a duplicate warning', async () => {
  sky = { feels: 16, high: 22, low: 11, uv: 9, rain: 0, wind: 22 };
  await page.goto(`${SITE}#/next`); await page.getByRole('heading', { name: 'Size 00 compared with 000' }).waitFor(); await shot('20-gaps', true); await fits();
  // The wish list is gone from the app. Older entries still go through a backup.
  expect(await page.getByText(/wish list/i).count()).toBe(0); sql(`insert into public.wishes (household_id, name, nz_size) select household_id, 'Merino hat', '00' from public.household_members where user_id = '${id}'`);
  await page.goto(`${SITE}#/add`); await page.getByLabel('Name', { exact: true }).fill('leggings'); await pick('Type').selectOption('bottoms'); await pick('NZ size').selectOption('_000'); await page.getByText('You may already have this').waitFor(); await shot('22-duplicate', true);
});
it('adds a set from one photo, with AI drafts for every piece', async () => {
  await page.goto(`${SITE}#/more`); await page.goto(`${SITE}#/add`); await page.getByRole('button', { name: 'A set' }).click(); await page.locator('input[type=file]').setInputFiles(`${SAMPLES}/0.jpg`); await page.locator('.shots img').waitFor();
  await page.getByRole('button', { name: 'Fill in the set from the photo' }).click(); await page.getByText('Drafted by AI').waitFor();
  expect(await page.getByLabel('Set name').inputValue()).toBe('Bunny set'); expect(await page.locator('.part').count()).toBe(3); expect(await page.locator('.part textarea').first().inputValue()).toContain('Soft bunny top');
  expect(await page.locator('.part').nth(2).getByLabel(/cords/).isChecked()).toBe(true); expect(await pick('NZ size').inputValue()).toBe('');
  await pick('NZ size').selectOption('_000'); await shot('25-set-form', true); await fits(); await page.getByRole('button', { name: 'Save set, 3 pieces' }).click();
  await page.getByRole('heading', { name: '3 pieces' }).waitFor(); await page.waitForFunction(() => [...document.images].some((i) => i.naturalWidth > 0)); await shot('26-set', true); await fits();
  await page.getByRole('button', { name: 'Put set in the wash' }).click(); await page.getByText('3 pieces: in the wash').waitFor(); await page.getByRole('button', { name: 'Undo' }).click(); await page.getByRole('button', { name: 'Put set in the wash' }).waitFor();
  await page.getByRole('button', { name: 'Edit set' }).click(); await page.locator('.sheet').getByRole('button', { name: 'Remove photo' }).click(); await page.getByText('Photo removed').waitFor(); await page.locator('.sheet').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Undo' }).click(); await page.locator('.gallery').waitFor();
  // One piece by itself: shows the set's photo, leaves with its own copy, then goes back in.
  await page.getByRole('link', { name: 'Bunny hat' }).click(); await page.getByText('Photo of the whole set').waitFor(); await shot('27-piece', true);
  await page.getByRole('button', { name: 'Take out of the set' }).click(); await page.getByText('Taken out of Bunny set').waitFor(); expect(await page.getByText('Photo of the whole set').count()).toBe(0); await page.evaluate(() => scrollTo(0, 0)); await page.locator('.gallery img').waitFor();
  await page.getByRole('button', { name: 'Put in a set' }).click(); await page.locator('.sheet').getByRole('button', { name: 'Choose' }).click(); await page.getByText('Added to Bunny set').waitFor();
  await page.goto(`${SITE}#/more`); expect(await page.getByRole('link', { name: 'Sets' }).count()).toBe(0);
  await page.locator('.dock').getByRole('link', { name: 'Outfits' }).click(); await page.getByRole('link', { name: 'Sets', exact: true }).click(); await page.getByText('3 pieces').waitFor(); await fits();
  expect(await page.locator('.dock [aria-current]').innerText()).toBe('Outfits'); await page.waitForFunction(() => [...document.images].some((i) => i.naturalWidth > 0)); await page.getByRole('button', { name: 'Dismiss' }).click().catch(() => {}); await shot('34-sets-tab');
  await page.getByRole('button', { name: 'Add a set' }).click(); await page.getByLabel('Set name').waitFor();
});
it('sorts the clothes, and the arrows follow that order', async () => {
  await page.goto(`${SITE}#/clothes`); const sort = page.getByLabel('Sort by'), names = () => page.locator('.grid .name').allInnerTexts(); await sort.waitFor(); expect(await sort.inputValue()).toBe('newest'); const first = await names();
  await sort.selectOption('name'); const abc = await names(); expect(abc).toEqual([...first].sort((a, b) => a.localeCompare(b, 'en-NZ', { sensitivity: 'base', numeric: true }))); await shot('47-sort'); await fits();
  await page.locator('.grid a').first().click(); await page.getByRole('button', { name: 'Next item' }).click(); await page.getByRole('heading', { level: 1, name: abc[1], exact: true }).waitFor();
  await page.goto(`${SITE}#/clothes`); await page.reload(); await sort.waitFor(); expect(await sort.inputValue()).toBe('name'); await sort.selectOption('oldest'); const old = await names(); expect(old).toHaveLength(first.length);
  await sort.selectOption('age'); const sizes = (await page.locator('.grid .sub:nth-of-type(2)').allInnerTexts()).filter((s: string) => s.startsWith('Size')).map((s: string) => ['0000', '000', '00', '0', '1', '2'].indexOf(s.replace('Size ', ''))); expect(sizes).toEqual([...sizes].sort((a, b) => a - b)); await sort.selectOption('newest');
});
it('keeps a baby blanket with its own size, and never asks for a clothing size', async () => {
  await page.goto(`${SITE}#/add`); await page.getByLabel('Name', { exact: true }).fill('Muslin wrap'); await pick('Type').selectOption('blanket'); await page.getByText('never picked for an outfit').waitFor(); expect(await page.getByLabel('NZ size').count()).toBe(0); expect(await page.getByLabel('Fit', { exact: true }).count()).toBe(0);
  await page.getByLabel('Size (optional)').fill('100 x 80 cm'); await page.getByRole('button', { name: 'Save item' }).click(); await page.getByRole('heading', { name: 'History' }).waitFor(); expect(await page.locator('.sizetag').count()).toBe(0); await shot('48-blanket', true);
  await page.goto(`${SITE}#/clothes?type=blanket`); await page.getByText('100 x 80 cm').waitFor(); await page.goto(`${SITE}#/clothes?marks=no_size`); await page.getByText('Muslin wrap').waitFor({ state: 'detached' }); await page.getByRole('button', { name: 'Filter (1)' }).waitFor();
});
it('changes the picture beside the weather', async () => {
  const was = sky, day = { feels: 16, high: 22, low: 11, uv: 4, rain: 0, wind: 12 };
  for (const [name, o] of Object.entries({ sun: {}, suncloud: { code: 2 }, cloud: { code: 3 }, rain: { rain: 90 }, storm: { code: 95 }, snow: { code: 73 }, wind: { wind: 45 }, fog: { code: 45 }, moon: { night: true }, mooncloud: { code: 2, night: true } })) {
    await open({ ...day, ...o }); const art = page.locator('.weather .skyart'); expect(await art.getAttribute('class')).toBe(`paint skyart sky-${name}`);
    expect(await art.evaluate(async (e: Element) => { const i = new Image(); i.src = getComputedStyle(e).backgroundImage.slice(5, -2); await i.decode(); return i.naturalWidth; })).toBeGreaterThan(200);
    await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/w-${name}.png`, clip: { x: 0, y: 0, width: 390, height: 300 } }); await fits();
  }
  await open(was);
});
it('puts the keyboard away before a page changes, so the bottom bar stays put', async () => {
  const typing = () => page.evaluate(() => document.activeElement?.matches('input,textarea') ?? false), keyboard = (h: number | null) => page.evaluate((h: number | null) => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => h ?? innerHeight }); visualViewport!.dispatchEvent(new Event('resize')); }, h);
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid a').first().click(); await page.getByRole('button', { name: 'Edit details' }).click(); const name = page.getByLabel('Name', { exact: true });
  // Held on the form until the keyboard has gone, then moves on.
  await name.focus(); await keyboard(400); await page.evaluate(() => history.back()); await page.waitForTimeout(250); expect(await typing()).toBe(false); expect(await name.count()).toBe(1); await keyboard(null); await page.getByRole('heading', { name: 'History' }).waitFor({ timeout: 300 });
  // Moves on anyway if the phone never says so.
  await page.getByRole('button', { name: 'Edit details' }).click(); await name.focus(); await keyboard(400); await page.evaluate(() => history.back()); await page.getByRole('heading', { name: 'History' }).waitFor({ timeout: 2000 }); await keyboard(null);
  await page.getByRole('button', { name: 'Edit details' }).click(); await name.focus(); expect(await typing()).toBe(true); await page.getByRole('button', { name: 'Save', exact: true }).click(); expect(await typing()).toBe(false); await page.getByRole('heading', { name: 'History' }).waitFor();
  const dock = (await page.locator('.dock').boundingBox())!; expect(Math.round(dock.y + dock.height)).toBe(await page.evaluate(() => innerHeight));
});
it('offers romper, sleepsuit and onesie, and says which has feet', async () => {
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid a').filter({ hasText: 'Cotton sleepsuit' }).click(); await page.getByRole('heading', { name: 'History' }).waitFor(); await page.getByRole('button', { name: 'Edit details' }).click();
  const type = page.getByLabel('Type', { exact: false }).first(); await page.getByText('If it has no feet, choose Onesie').waitFor(); expect(await type.locator('option').allInnerTexts()).toEqual(expect.arrayContaining(['Bodysuit', 'Romper', 'Sleepsuit', 'Onesie', 'Other sleepwear']));
  await type.selectOption('onesie'); await page.getByText('Like a sleepsuit, but with no feet').waitFor(); await type.scrollIntoViewIfNeeded(); await shot('60-type'); await fits();
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.locator('dd').getByText('Onesie', { exact: true }).waitFor(); expect(sql("select type from public.items where name = 'Cotton sleepsuit'")).toBe('onesie');
});
it('keeps baby gear apart from the clothes, with a short form', async () => {
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid a').first().waitFor(); const clothes = await page.locator('.grid .name').count();
  await page.getByRole('link', { name: 'Baby gear' }).click(); await page.getByText('No baby gear yet').waitFor(); await page.getByRole('link', { name: 'Add an item' }).click();
  await page.getByRole('heading', { level: 1, name: 'Add baby gear' }).waitFor(); expect(await page.getByLabel(/NZ size|^Fit|Warmth|Season|Fabric/).count()).toBe(0); expect(await page.getByLabel('What is it?').locator('option').allInnerTexts()).not.toContain('Bodysuit');
  await page.locator('input[type=file]').setInputFiles(`${SAMPLES}/1.jpg`); await page.locator('.shots img').waitFor(); expect(await page.getByLabel('Remove the background').count()).toBe(0);
  await page.getByRole('button', { name: 'Fill in details from the photo' }).click(); await page.getByText('Drafted by AI').waitFor(); expect(await page.getByLabel('What is it?').inputValue()).toBe('');
  await page.getByLabel('Name', { exact: true }).fill('Sample car seat'); await page.getByLabel('What is it?').selectOption('car_seat'); await page.getByLabel('Where it’s kept').fill('Garage'); await page.getByLabel('Who from').fill('Nana'); await page.getByLabel('Note').fill('Expires March 2031'); await page.evaluate(() => scrollTo(0, 0)); await shot('53-gear-form', true); await fits();
  await page.getByRole('button', { name: 'Save item' }).click(); await page.getByRole('heading', { name: 'History' }).waitFor(); await page.getByText('Car seats have an expiry date').waitFor(); expect(await page.getByText(/No size yet|Put in a set|Put in the wash|^Fit$/).count()).toBe(0); await page.getByRole('button', { name: 'Dismiss' }).click(); await shot('54-gear', true); await fits();
  await page.getByRole('button', { name: 'Change status' }).click(); expect(await page.getByLabel('Status', { exact: true }).locator('option').allInnerTexts()).not.toContain('In the wash'); await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Store for later' }).click(); await page.getByRole('button', { name: 'Back in use' }).click(); await page.getByRole('button', { name: 'Store for later' }).waitFor();
  await page.getByRole('button', { name: 'Edit details' }).click(); await page.getByLabel('Brand').fill('Sample brand'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Sample brand').waitFor();
  await page.goto(`${SITE}#/add?kind=gear`); await page.getByLabel('Name', { exact: true }).fill('Sample stacking rings'); await page.getByLabel('What is it?').selectOption('toy'); await page.getByRole('button', { name: 'Save item' }).click(); await page.getByRole('heading', { name: 'History' }).waitFor();
  await page.goto(`${SITE}#/gear`); await page.getByText('2 items').waitFor(); expect(await page.getByLabel('Sort by').locator('option').allInnerTexts()).not.toContain('Age, youngest first'); await page.waitForFunction(() => (document.querySelector('.grid img') as HTMLImageElement)?.naturalWidth > 0); await page.waitForTimeout(300); await shot('55-gear-list'); await fits();
  await page.getByRole('button', { name: 'Filter' }).click(); await page.locator('.sheet[open]').getByRole('button', { name: 'Toy' }).click(); await page.getByRole('button', { name: 'Show 1' }).click(); await page.getByText('1 of 2 items').waitFor();
  await page.goto(`${SITE}#/clothes`); await page.locator('.grid a').first().waitFor(); expect(await page.locator('.grid .name').count()).toBe(clothes); expect(await page.getByText('Sample car seat').count()).toBe(0);
});
it('adds, spends from, edits and removes gift cards', async () => {
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), sheet = page.locator('.sheet[open]');
  const add = async (shop: string, much: string, from: string, when: string, kept = '') => { await page.getByRole('button', { name: 'Add a gift card' }).click(); await sheet.getByLabel('Shop').fill(shop); await sheet.getByLabel('How much').fill(much); await sheet.getByLabel('Who from').fill(from); if (when) await sheet.getByLabel('Expiry date', { exact: true }).fill(when); await sheet.getByLabel('Where it’s kept').fill(kept); if (shop === 'Sample Baby Shop') await shot('49-gift-form'); await sheet.getByRole('button', { name: 'Save gift card' }).click(); await page.getByRole('heading', { name: shop }).waitFor(); };
  await page.goto(`${SITE}#/more`); await page.getByRole('link', { name: 'Gift cards' }).click(); await page.getByText('No gift cards to spend').waitFor();
  await add('Sample Books', '20', '', ''); await add('Sample Department Store', '100', 'Nana', day(400), 'Drawer'); await add('Sample Baby Shop', '50', 'Aunty', day(20), 'Email');
  expect(await page.locator('.gift h3').allInnerTexts()).toEqual(['Sample Baby Shop', 'Sample Department Store', 'Sample Books']); await page.getByText('$170').waitFor(); await page.getByText('Expires in 20 days').waitFor();
  await page.getByRole('button', { name: 'Spend from Sample Baby Shop' }).click(); await sheet.getByLabel('How much did you spend?').fill('12.50'); await sheet.getByRole('button', { name: 'Save' }).click(); await page.getByText('$37.50 left at').waitFor(); await page.getByText('Was $50').waitFor(); await page.getByRole('button', { name: 'Dismiss' }).click(); await shot('50-gifts', true); await fits();
  await page.getByRole('button', { name: 'Spend from Sample Books' }).click(); await sheet.getByRole('button', { name: 'Used all of it' }).click(); await page.getByText('Used up or expired (1)').waitFor(); await page.getByRole('button', { name: 'Undo' }).click(); await page.getByText('$157.50').waitFor();
  await page.getByRole('button', { name: 'Edit Sample Books' }).click(); await sheet.getByLabel('Expiry date', { exact: true }).fill(day(-1)); await sheet.getByRole('button', { name: 'Save changes' }).click(); await page.getByText('Used up or expired (1)').click(); await page.getByText('Expired', { exact: true }).waitFor(); await page.getByText('$137.50').waitFor();
  await page.getByRole('button', { name: 'Edit Sample Department Store' }).click(); await sheet.getByRole('button', { name: 'Remove this card' }).click(); await page.getByText('Gift card removed').waitFor(); expect(await page.getByRole('heading', { name: 'Sample Department Store' }).count()).toBe(0);
  await page.goto(`${SITE}#/more`); await page.getByText('1 expires soon').waitFor(); await shot('51-more');
});
it('exports, makes a locked backup, and restores it into an empty wardrobe', async () => {
  const save = async (p: any) => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('link', { name: 'Save the file' }).click()]); const f = `${SHOTS}/${d.suggestedFilename()}`; await d.saveAs(f); return f; };
  await page.goto(`${SITE}#/backup`); await page.getByRole('button', { name: 'Photos and spreadsheet (ZIP)' }).click(); const z = await save(page);
  const listed = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps(z.namelist()))', z], { encoding: 'utf8' }));
  expect(listed).toHaveLength(9); expect(listed[0]).toBe('clothes.csv');
  const lock = 'sample backup words 1'; await page.getByLabel('Backup password').fill(lock); await page.getByLabel('Type it again').fill(lock); await page.getByRole('button', { name: 'Make a backup' }).click();
  await page.getByText('Ready and checked: 18 items and 8 photos.').waitFor({ timeout: 20000 }); await shot('23-backup', true); await fits(); const f = await save(page);
  const raw = readFileSync(f); for (const word of ['nickname', 'romper', 'Leggings', 'Bunny set']) expect(raw.includes(word)).toBe(false);
  // Refuses to touch a wardrobe with things in it.
  const put = async (p: any, w: string) => { await p.getByLabel('Backup file').setInputFiles(f); await p.getByLabel('Password for this file').fill(w); await p.getByRole('button', { name: 'Restore' }).click(); };
  await put(page, lock); await page.getByText('already has other things in it').waitFor();

  // A second, empty household stands in for a fresh start after losing everything.
  const mail = `fresh-${Date.now()}@example.test`, id2 = (await admin.auth.admin.createUser({ email: mail, password, email_confirm: true })).data.user!.id;
  sql(`with h as (insert into public.households (name) values ('Fresh') returning id) insert into public.household_members select id, '${id2}', 'owner' from h`);
  const ctx = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined }), p2 = await ctx.newPage(); p2.setDefaultTimeout(8000); await ctx.route('https://api.open-meteo.com/**', (r: any) => r.fulfill({ json: forecast() }));
  await p2.goto(SITE); await p2.getByLabel('Email').fill(mail); await p2.getByLabel('Password').fill(password); await p2.getByRole('button', { name: 'Log in' }).click();
  await p2.getByLabel('6-digit code').fill(totp(await p2.locator('.secret').innerText())); await p2.getByRole('button', { name: 'Continue' }).click(); await p2.getByText('The drawers are empty').waitFor(); await p2.goto(`${SITE}#/backup`);
  await put(p2, 'not the password'); await p2.getByText('doesn’t open this file').waitFor();
  // Cut the connection part-way, reload, then run it again.
  let n = 0; await ctx.route('**/storage/v1/object/wardrobe/**', (r: any) => r.request().method() === 'POST' && ++n === 3 ? r.abort() : r.fallback());
  await put(p2, lock); await p2.getByText('stopped part-way').waitFor(); await p2.reload(); await p2.getByLabel('Backup file').waitFor(); await put(p2, lock); await p2.getByText('Everything is back').waitFor({ timeout: 15000 }).catch(async () => { throw new Error(await p2.locator('main').innerText()); });
  // Every table compared, ignoring only ids and the times rows were written.
  const pieces: Record<string, string> = {
    children: "select nickname,birth_date,due_date from public.children where household_id=H", measurements: "select measured_on,height_cm,weight_kg,head_cm from public.measurements where household_id=H",
    items: "select to_jsonb(i)-'id'-'household_id'-'child_id'-'created_at'-'updated_at'-'created_by'-'archived_at'-'set_id'||jsonb_build_object('set',(select name from public.sets s where s.id=i.set_id),'kid',(select nickname from public.children c where c.id=i.child_id)) from public.items i where household_id=H",
    events: "select i.name,e.kind,e.from_status,e.to_status,e.event_date,e.note,row_number() over (partition by i.id order by e.id) from public.item_events e join public.items i on i.id=e.item_id where e.household_id=H",
    outfits: "select o.name,o.place,o.saved,i.name,x.position from public.outfits o join public.outfit_items x on x.outfit_id=o.id join public.items i on i.id=x.item_id where o.household_id=H",
    worn: "select w.worn_on,w.undone_at is null,o.place from public.wear_log w join public.outfits o on o.id=w.outfit_id where w.household_id=H", wishes: "select name,type,nz_size,note,got_at is null,archived_at is null from public.wishes where household_id=H",
    sets: "select s.name,x.n,o.metadata->>'size',o.metadata->>'eTag' from public.sets s cross join lateral unnest(s.photos) with ordinality x(path,n) join storage.objects o on o.name=x.path where s.household_id=H",
    gifts: "select shop,amount,balance,giver,expires_on,kept_in,note,archived_at is null from public.gift_cards where household_id=H",
    settings: "select place_name,latitude,longitude from public.settings where household_id=H", photos: "select i.name,p.position,o.metadata->>'size',o.metadata->>'eTag',(select c.metadata->>'eTag' from storage.objects c where c.name=p.cutout) from public.item_photos p join public.items i on i.id=p.item_id join storage.objects o on o.name=p.path where p.household_id=H" };
  for (const [what, q] of Object.entries(pieces)) { const read = (u: string) => sql(q.replace('=H', `=(select household_id from public.household_members where user_id='${u}')`)).split('\n').sort(); const was = read(id); expect(was[0], what).not.toBe(''); expect(read(id2), what).toEqual(was); }
  await p2.waitForFunction(() => [...document.images].some((i) => i.naturalWidth > 0)); await ctx.close();
}, 60000);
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
it('shows no errors along the way', () => { expect(problems.filter((p) => !p.includes('status of 400') && !p.includes('ERR_FAILED'))).toEqual([]); });
