// Stand-in for the AI service in local tests. It answers with a deliberately hostile reply.
import { createServer } from 'node:http';
const reply = { name: 'Pink romper <script>alert(1)</script>'.replace('<script>', '<').replace('</script>', '>'),
  description: 'Soft\u202e romper.\n See https://evil.example/steal', type: 'delete_everything', colours: ['pink', '<img>'],
  label_readable: false, label_size: '000', nz_size: '000', fabric: '100% cotton', brand: 'Guess', has_cords: false, is_bulky: false,
  status: 'thrown_away', household_id: 'x' };
const piece = (name, type, more = {}) => ({ name, description: `Soft ${name.toLowerCase()}. <b>Bold</b>`, type, warmth: 'light', layer: 'base', has_cords: false, is_bulky: false, ...more });
const set = { ...reply, name: 'Bunny set', colours: ['cream', 'pink'], pieces: [piece('Bunny top', 'top'), piece('Bunny leggings', 'bottoms', { status: 'lost', set_id: 'x' }), piece('Bunny hat', 'hat', { has_cords: true }), { name: '', type: 'hat' }, ...Array(9).fill(piece('Extra', 'socks'))].slice(0, 4) };
createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => { res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body.includes('"pieces"') ? set : reply) }] } }] })); }); }).listen(8099, '0.0.0.0');
