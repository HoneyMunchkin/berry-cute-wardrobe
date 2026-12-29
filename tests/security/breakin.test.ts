import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, JPEG, KEY, person, sql, token, URL_, type Person } from './helpers';

const TABLES = ['households', 'household_members', 'children', 'measurements', 'items', 'item_photos', 'item_events', 'ai_usage', 'settings', 'outfits', 'outfit_items', 'wear_log', 'wishes', 'gift_cards', 'sets'];
const BUCKET = 'wardrobe';
let a: Person, b: Person, child: string, item: string, path: string, outfit: string;

const newItem = (p: Person, extra = {}) => ({ household_id: p.household, name: 'Sample bodysuit', type: 'bodysuit', ...extra });

beforeAll(async () => {
  [a, b] = await Promise.all([person('family-a'), person('family-b')]);
  const c = await a.full.from('children').insert({ household_id: a.household, nickname: 'Pip', birth_date: '2026-08-20' }).select('id').single();
  if (c.error) throw c.error; child = c.data.id;
  const i = await a.full.from('items').insert(newItem(a, { child_id: child })).select('id').single();
  if (i.error) throw i.error; item = i.data.id;
  path = `${a.household}/${randomUUID()}.jpg`;
  const up = await a.full.storage.from(BUCKET).upload(path, JPEG, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
  const ph = await a.full.from('item_photos').insert({ household_id: a.household, item_id: item, path }); if (ph.error) throw ph.error;
  await a.full.from('measurements').insert({ household_id: a.household, child_id: child, height_cm: 61 });
  const o = await a.full.from('outfits').insert({ household_id: a.household, child_id: child, place: 'outdoors', saved: true }).select('id').single(); if (o.error) throw o.error; outfit = o.data.id;
  for (const r of [await a.full.from('outfit_items').insert({ household_id: a.household, outfit_id: outfit, item_id: item }), await a.full.from('wear_log').insert({ household_id: a.household, outfit_id: outfit }),
    await a.full.from('settings').insert({ household_id: a.household, place_name: 'Christchurch', latitude: -43.53, longitude: 172.63 }), await a.full.from('wishes').insert({ household_id: a.household, name: 'Hat' }), await a.full.from('gift_cards').insert({ household_id: a.household, shop: 'Sample shop', amount: 50, balance: 50 }), await a.full.from('sets').insert({ household_id: a.household, name: 'Bunny' })]) if (r.error) throw r.error;
});

describe('normal use works', () => {
  it('a verified member sees their own items, and changes are logged', async () => {
    const u = await a.full.from('items').update({ status: 'in_wash', status_note: 'Milk' }).eq('id', item).select('status').single();
    expect(u.data?.status).toBe('in_wash');
    const e = await a.full.from('item_events').select('kind,from_status,to_status,note,actor').eq('item_id', item).order('id');
    expect(e.data?.map((x) => x.kind)).toEqual(['added', 'status']);
    expect(e.data?.[1]).toMatchObject({ from_status: 'in_use', to_status: 'in_wash', note: 'Milk', actor: a.id });
  });
});

describe('a. logged out', () => {
  it.each(TABLES)('cannot read, add, change or delete in %s', async (t) => {
    const col = t === 'households' ? 'id' : 'household_id';
    for (const r of [await anon().from(t).select('*').limit(1), await anon().from(t).insert({}),
      await anon().from(t).update({ [col]: a.household }).eq(col, a.household), await anon().from(t).delete().eq(col, a.household)])
      expect(r.error?.code).toBe('42501');
  });
  it('cannot list, open, link to or add photos', async () => {
    const s = anon().storage.from(BUCKET);
    expect((await s.list(a.household)).data ?? []).toHaveLength(0);
    expect((await s.download(path)).error).toBeTruthy();
    expect((await s.createSignedUrl(path, 60)).error).toBeTruthy();
    expect((await s.upload(`${a.household}/${randomUUID()}.jpg`, JPEG, { contentType: 'image/jpeg' })).error).toBeTruthy();
    expect((await fetch(`${URL_}/storage/v1/object/public/${BUCKET}/${path}`)).ok).toBe(false);
  });
  it('cannot sign up', async () => {
    expect((await anon().auth.signUp({ email: `x-${randomUUID()}@example.test`, password: 'Long-enough-Pass1' })).error).toBeTruthy();
  });
  it('login errors do not reveal whether an email exists', async () => {
    const known = await anon().auth.signInWithPassword({ email: a.email, password: 'Wrong-password-1' });
    const unknown = await anon().auth.signInWithPassword({ email: `nobody-${randomUUID()}@example.test`, password: 'Wrong-password-1' });
    expect([known.error?.status, known.error?.code, known.error?.message]).toEqual([unknown.error?.status, unknown.error?.code, unknown.error?.message]);
  });
});

describe('b. password only, no authenticator code', () => {
  it.each(TABLES.filter((t) => t !== 'ai_usage'))('reads nothing from %s', async (t) => {
    expect((await a.passwordOnly.from(t).select('*')).data).toEqual([]);
  });
  it('cannot add or change items', async () => {
    expect((await a.passwordOnly.from('items').insert(newItem(a))).error?.code).toBe('42501');
    expect((await a.passwordOnly.from('items').update({ name: 'Hacked' }).eq('id', item).select()).data).toEqual([]);
  });
  it('cannot open or add photos', async () => {
    const s = a.passwordOnly.storage.from(BUCKET);
    expect((await s.download(path)).error).toBeTruthy();
    expect((await s.createSignedUrl(path, 60)).error).toBeTruthy();
    expect((await s.upload(`${a.household}/${randomUUID()}.jpg`, JPEG, { contentType: 'image/jpeg' })).error).toBeTruthy();
  });
  it('cannot claim MFA or a household by editing user_metadata', async () => {
    await a.passwordOnly.auth.updateUser({ data: { aal: 'aal2', household_id: a.household, role: 'owner' } });
    await a.passwordOnly.auth.refreshSession();
    expect((await a.passwordOnly.from('items').select('id')).data).toEqual([]);
  });
});

describe('c. another household', () => {
  it.each(TABLES.filter((t) => t !== 'ai_usage'))('sees none of ours in %s', async (t) => {
    const col = t === 'households' ? 'id' : 'household_id';
    expect((await b.full.from(t).select('*').eq(col, a.household)).data).toEqual([]);
  });
  it('cannot edit ours or add to ours', async () => {
    expect((await b.full.from('items').update({ name: 'Hacked' }).eq('id', item).select()).data).toEqual([]);
    expect((await b.full.from('items').insert(newItem(a))).error?.code).toBe('42501');
    expect((await b.full.from('children').insert({ household_id: a.household, nickname: 'X', birth_date: '2026-01-01' })).error?.code).toBe('42501');
    expect((await b.full.from('ai_usage').insert({ household_id: a.household })).error?.code).toBe('42501');
  });
  it('cannot attach their own rows to our child or item', async () => {
    expect((await b.full.from('items').insert(newItem(b, { child_id: child }))).error?.code).toBe('23503');
    expect((await b.full.from('item_photos').insert({ household_id: b.household, item_id: item, path: `${b.household}/${randomUUID()}.jpg` })).error?.code).toBe('23503');
    // A cut-out can only be a file in its own household's folder, and only on its own household's photo.
    const hat = (await b.full.from('items').insert({ household_id: b.household, name: 'X', type: 'hat' }).select('id').single()).data!.id;
    for (const cutout of [path, 'x.png', `${b.household}/../${path}`]) expect((await b.full.from('item_photos').insert({ household_id: b.household, item_id: hat, path: `${b.household}/${randomUUID()}.jpg`, cutout })).error?.code).toBe('23514');
    expect((await b.full.from('item_photos').update({ cutout: `${b.household}/${randomUUID()}.png` }).eq('path', path).select()).data).toEqual([]);
  });
  it('cannot use our outfits, items or settings', async () => {
    const mine = { household_id: b.household };
    expect((await b.full.from('outfits').insert({ ...mine, child_id: child, place: 'sleep' })).error?.code).toBe('23503');
    expect((await a.full.from('outfits').insert({ household_id: a.household, child_id: child, place: 'moon' })).error?.code).toBe('23514'); expect((await a.full.from('outfits').insert({ household_id: a.household, child_id: child, place: 'daycare' })).error).toBeNull();
    expect((await b.full.from('outfit_items').insert({ ...mine, outfit_id: outfit, item_id: item })).error?.code).toBe('23503');
    expect((await b.full.from('wear_log').insert({ ...mine, outfit_id: outfit })).error?.code).toBe('23503');
    expect((await b.full.from('wishes').insert({ ...mine, child_id: child, name: 'X' })).error?.code).toBe('23503');
    const ours = (await a.full.from('sets').select('id')).data![0].id, own = await b.full.from('items').insert({ ...mine, name: 'X', type: 'hat' }).select('id').single();
    expect((await b.full.from('sets').select()).data).toEqual([]);
    expect((await b.full.from('items').update({ set_id: ours }).eq('id', own.data!.id)).error?.code).toBe('23503');
    expect((await b.full.from('sets').update({ name: 'X' }).eq('id', ours).select()).data).toEqual([]);
    for (const photos of [[path], ['x.jpg'], [`${b.household}/../${path}`], Array(4).fill(`${b.household}/11111111-1111-8111-a111-111111111111.jpg`)]) expect((await b.full.from('sets').insert({ ...mine, name: 'X', photos })).error?.code).toBe('23514');
    expect((await b.full.from('gift_cards').select()).data).toEqual([]); expect((await b.full.from('gift_cards').update({ balance: 0 }).eq('household_id', a.household).select()).data).toEqual([]);
    expect((await b.full.from('gift_cards').insert({ household_id: a.household, shop: 'X', amount: 5, balance: 5 })).error?.code).toBe('42501');
    expect((await b.full.from('settings').update({ place_name: 'X' }).eq('household_id', a.household).select()).data).toEqual([]);
    expect((await b.full.from('outfits').update({ name: 'X' }).eq('id', outfit).select()).data).toEqual([]);
    for (const t of ['settings', 'outfits', 'wear_log', 'wishes', 'gift_cards', 'sets']) expect((await a.full.from(t).update({ household_id: b.household }).eq('household_id', a.household)).error?.code).toBe('42501');
  });
  it('cannot list, open, link to, replace or add to our photos', async () => {
    const s = b.full.storage.from(BUCKET);
    expect((await s.list(a.household)).data ?? []).toHaveLength(0);
    expect((await s.download(path)).error).toBeTruthy();
    expect((await s.createSignedUrl(path, 60)).error).toBeTruthy();
    expect((await s.upload(path, JPEG, { contentType: 'image/jpeg', upsert: true })).error).toBeTruthy();
    expect((await s.upload(`${a.household}/${randomUUID()}.jpg`, JPEG, { contentType: 'image/jpeg' })).error).toBeTruthy();
  });
});

describe('d. structure, deletes and roles', () => {
  it.each(TABLES)('a member cannot hard delete from %s', async (t) => {
    const col = t === 'households' ? 'id' : 'household_id';
    expect((await a.full.from(t).delete().eq(col, a.household)).error?.code).toBe('42501');
  });
  it('a member cannot delete, move or replace a photo file', async () => {
    const s = a.full.storage.from(BUCKET);
    await s.remove([path]);
    expect((await s.move(path, `${a.household}/${randomUUID()}.jpg`)).error).toBeTruthy();
    expect((await s.upload(path, JPEG, { contentType: 'image/jpeg', upsert: true })).error).toBeTruthy();
    expect((await s.download(path)).error).toBeNull();
  });
  it('a member cannot change roles, join a household or edit the activity log', async () => {
    const own = a.household;
    for (const r of [
      await a.passwordOnly.from('household_members').update({ role: 'owner' }).eq('user_id', a.id),
      await a.full.from('household_members').update({ role: 'member' }).eq('user_id', a.id),
      await b.full.from('household_members').insert({ household_id: own, user_id: b.id, role: 'owner' }),
      await a.full.from('households').update({ name: 'X' }).eq('id', own),
      await a.full.from('item_events').update({ note: 'X' }).eq('household_id', own),
      await a.full.from('item_events').insert({ household_id: own, item_id: item, kind: 'added' }),
      await a.full.from('ai_usage').select('*'),
    ]) expect(r.error?.code).toBe('42501');
  });
  it('normal logins hold no power to create, alter or drop anything', () => {
    for (const role of ['anon', 'authenticated']) {
      for (const stmt of ['create table public.x (id int)', 'alter table public.items add column x int', 'alter table public.items disable row level security',
        'drop table public.items', 'truncate public.items', 'drop policy items_select on public.items', 'create function public.x() returns int language sql as $$select 1$$',
        'create policy x on public.items for select using (true)', 'create schema x', 'alter role authenticated bypassrls',
        'drop function private.session_ok() cascade', `select * from auth.users limit 1`]) {
        expect(() => sql(`begin; set local role ${role}; ${stmt}; rollback;`), `${role}: ${stmt}`).toThrow();
      }
    }
  });
  it('new tables and functions start with no access', () => {
    const out = sql(`begin; create table public.zz (id int); create function public.zz_f() returns int language sql as 'select 1';
      select has_table_privilege(r, 'public.zz', 'select,insert,update,delete,truncate') or has_function_privilege(r, 'public.zz_f()', 'execute')
      from unnest(array['anon','authenticated']) r; rollback;`);
    expect(out.split('\n')).toEqual(['f', 'f']);
  });
  it('every table has row-level security, and helper functions are out of reach of the API', async () => {
    expect(sql(`select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity`)).toBe('0');
    expect(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)).toBe('0');
    expect(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and not coalesce(proconfig @> array['search_path=""'], false)`)).toBe('0');
    expect((await a.full.schema('private' as 'public').rpc('my_households')).error).toBeTruthy();
  });
});

describe('e. moving an item to another household', () => {
  it('is refused by the column permissions', async () => {
    expect((await a.full.from('items').update({ household_id: b.household }).eq('id', item)).error?.code).toBe('42501');
  });
  it('is also refused by the row policy, even if the column permission were granted by mistake', async () => {
    const claims = JSON.stringify({ ...JSON.parse(Buffer.from((await token(a.full)).split('.')[1], 'base64url').toString()) });
    const run = (hh: string) => sql(`begin; grant update (household_id) on public.items to authenticated;
      select set_config('request.jwt.claims', '${claims}', true) is null; set local role authenticated;
      update public.items set household_id = '${hh}', child_id = null where id = '${(run as unknown as { id: string }).id}' returning name; rollback;`);
    // An item with no photos or history rows would still be blocked by the policy itself.
    (run as unknown as { id: string }).id = item;
    expect(run(a.household)).toContain('Sample bodysuit');
    expect(() => run(b.household)).toThrow(/row-level security/);
  });
});

describe('f. photo links', () => {
  it('work briefly, then stop', async () => {
    const { data, error } = await a.full.storage.from(BUCKET).createSignedUrl(path, 2);
    expect(error).toBeNull();
    expect((await fetch(data!.signedUrl)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 3500));
    expect((await fetch(data!.signedUrl)).ok).toBe(false);
  });
  it('cannot be altered to open another file', async () => {
    const { data } = await a.full.storage.from(BUCKET).createSignedUrl(path, 60);
    expect((await fetch(data!.signedUrl.replace(path, `${a.household}/${randomUUID()}.jpg`))).ok).toBe(false);
  });
  it('the bucket refuses other file types, big files and guessable names', async () => {
    const s = a.full.storage.from(BUCKET), n = () => `${a.household}/${randomUUID()}`;
    expect((await s.upload(`${n()}.jpg`, Buffer.from('<svg/>'), { contentType: 'image/svg+xml' })).error).toBeTruthy();
    expect((await s.upload(`${n()}.jpg`, Buffer.alloc(2_200_000, 1), { contentType: 'image/jpeg' })).error).toBeTruthy();
    expect((await s.upload(`${a.household}/pip.jpg`, JPEG, { contentType: 'image/jpeg' })).error).toBeTruthy();
  });
});

describe('g. the photo description function', () => {
  const call = (headers: Record<string, string>, body: unknown = { images: [JPEG.toString('base64')] }) =>
    fetch(`${URL_}/functions/v1/describe-item`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  it('refuses no login, a fake login and a password-only login', async () => {
    expect((await call({ apikey: KEY })).status).toBe(401);
    expect((await call({ apikey: KEY, Authorization: `Bearer ${KEY}` })).status).toBe(401);
    const [h, , s] = (await token(a.passwordOnly)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: a.id, role: 'authenticated', aal: 'aal2', exp: 4e9 })).toString('base64url');
    expect((await call({ apikey: KEY, Authorization: `Bearer ${h}.${forged}.${s}` })).status).toBe(401);
    expect((await call({ apikey: KEY, Authorization: `Bearer ${await token(a.passwordOnly)}` })).status).toBe(403);
  });
  it('refuses other websites and bad input', async () => {
    const ok = { apikey: KEY, Authorization: `Bearer ${await token(a.full)}` };
    expect((await call({ ...ok, Origin: 'https://evil.example' })).status).toBe(403);
    for (const bad of [{}, { images: [] }, { images: ['not base64!'] }, { images: [Buffer.from('<script>alert(1)</script>').toString('base64')] },
      { images: Array(4).fill(JPEG.toString('base64')) }, { images: [JPEG.toString('base64')], household_id: b.household }])
      expect((await call(ok, bad)).status).toBe(400);
  });
  it('drafts from a photo, but strips hostile AI output and never guesses size or fabric', async () => {
    const r = await call({ apikey: KEY, Authorization: `Bearer ${await token(a.full)}` });
    expect(r.status).toBe(200);
    const { draft } = await r.json();
    expect(draft.name).toBe('Pink romper alert(1)');
    expect(draft.description).toBe('Soft romper. See');
    expect(draft).toMatchObject({ type: null, label_size: null, nz_size: null, fabric: null, brand: null, colours: ['pink'] });
    expect(Object.keys(draft)).not.toContain('status');
  });
  it('drafts a set piece by piece, with the same limits on what the AI can say', async () => {
    const send = (body: object) => fetch(`${URL_}/functions/v1/describe-item`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${tokenNow}` }, body: JSON.stringify(body) });
    const tokenNow = await token((await person('family-set')).full), images = [JPEG.toString('base64')];
    const r = await send({ images, set: true }); expect(r.status).toBe(200); const { draft } = await r.json();
    expect(draft).toMatchObject({ name: 'Bunny set', nz_size: null, fabric: null, brand: null });
    expect(draft.pieces.map((p: any) => [p.name, p.type, p.has_cords])).toEqual([['Bunny top', 'top', false], ['Bunny leggings', 'bottoms', false], ['Bunny hat', 'hat', true]]);
    expect(draft.pieces[1].description).toBe('Soft bunny leggings. bBold/b'); for (const p of draft.pieces) expect(Object.keys(p)).not.toEqual(expect.arrayContaining(['status'])); expect(JSON.stringify(draft)).not.toContain('set_id');
    for (const bad of [{ images, set: 'yes' }, { images, set: true, extra: 1 }, { set: true }]) expect((await send(bad)).status).toBe(400);
  });
  it('refuses a login with no household', async () => {
    const c = await person('family-c');
    sql(`delete from public.household_members where user_id = '${c.id}'`);
    expect((await call({ apikey: KEY, Authorization: `Bearer ${await token(c.full)}` })).status).toBe(403);
  });
  it('limits how often each person can use it, even with calls at the same time', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => b.full.from('ai_usage').insert({ household_id: b.household })));
    expect(results.filter((r) => !r.error)).toHaveLength(6);
    expect((await call({ apikey: KEY, Authorization: `Bearer ${await token(b.full)}` })).status).toBe(429);
  });
});

describe('sessions', () => {
  it('a copied login stops working after logout, and after 30 days', async () => {
    const d = await person('family-d');
    const r = await d.full.from('items').insert(newItem(d)); expect(r.error).toBeNull();
    const t = await token(d.full);
    const read = async () => (await fetch(`${URL_}/rest/v1/items?select=id`, { headers: { apikey: KEY, Authorization: `Bearer ${t}` } })).json();
    expect(await read()).toHaveLength(1);
    sql(`update auth.sessions set created_at = now() - interval '31 days' where user_id = '${d.id}'`);
    expect(await read()).toHaveLength(0);
    sql(`update auth.sessions set created_at = now() where user_id = '${d.id}'`);
    expect(await read()).toHaveLength(1);
    await d.full.auth.signOut();
    expect(await read()).toHaveLength(0);
  });
});

describe('database checks', () => {
  it('refuse unknown values, long text and impossible numbers', async () => {
    for (const bad of [{ status: 'burned' }, { nz_size: '99' }, { name: 'x'.repeat(81) }, { quantity: 0 }, { tog: 1, type: 'hat' }, { colours: ['<b>'] }, { room_min: 18, type: 'hat' }, { room_min: 24, room_max: 18, type: 'sleep_bag' }, { description: 'x'.repeat(401) }])
      expect((await a.full.from('items').insert(newItem(a, bad))).error?.code, JSON.stringify(bad)).toBe('23514');
    for (const bad of [{ balance: 51 }, { balance: -1 }, { amount: 0, balance: 0 }, { shop: ' ' }, { note: 'x'.repeat(201) }, { expires_on: '1900-01-01' }])
      expect((await a.full.from('gift_cards').insert({ household_id: a.household, shop: 'X', amount: 50, balance: 50, ...bad })).error?.code, JSON.stringify(bad)).toBe('23514');
    expect((await a.full.from('items').insert(newItem(a, { type: 'blanket' }))).error).toBeNull(); expect((await a.full.from('items').insert(newItem(a, { type: 'pram', fit: null }))).error).toBeNull(); expect((await a.full.from('items').insert(newItem(a, { type: 'curtain' }))).error?.code).toBe('23514');
  });
});
void admin;
