const express = require('express'), fs = require('fs'), path = require('path');
const app = express(), FILE = path.join(__dirname, 'orders.json');
const STATUSES = ['confirmed', 'preparing', 'on_the_way', 'delivered'];
let orders = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
const save = () => fs.writeFileSync(FILE, JSON.stringify(orders, null, 2));
const find = id => orders.find(o => o.id === id);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const crypto = require('crypto');
const UFILE = path.join(__dirname, 'users.json');
const COURIER_CODE = process.env.COURIER_CODE || 'ZIPPA2026';
let users = fs.existsSync(UFILE) ? JSON.parse(fs.readFileSync(UFILE, 'utf8')) : [];
const sessions = new Map();
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const norm = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('260') && d.length === 12) d = '0' + d.slice(3); return d; };
const publicUser = u => ({id: u.id, name: u.name, phone: u.phone, role: u.role});
const sid = req => (/(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
const userFrom = req => users.find(u => u.id === sessions.get(sid(req))) || null;
function startSession(req, res, u) {
  const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, u.id);
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`);
}

app.post('/api/signup', (req, res) => {
  const b = req.body || {}, name = String(b.name || '').trim().slice(0, 60), phone = norm(b.phone);
  const role = b.role === 'courier' ? 'courier' : 'customer', pw = String(b.password || '');
  if (!name || phone.length < 9 || phone.length > 15) return res.status(400).json({error: 'Enter your name and a valid phone number.'});
  if (pw.length < 6) return res.status(400).json({error: 'Password must be at least 6 characters.'});
  if (role === 'courier' && b.code !== COURIER_CODE) return res.status(403).json({error: 'Wrong courier code.'});
  if (users.some(u => u.phone === phone)) return res.status(409).json({error: 'This phone number already has an account. Sign in instead.'});
  const salt = crypto.randomBytes(16).toString('hex');
  const u = {id: crypto.randomBytes(6).toString('hex'), name, phone, role, salt, hash: hashPw(pw, salt)};
  users.push(u); fs.writeFileSync(UFILE, JSON.stringify(users, null, 2));
  startSession(req, res, u); res.status(201).json(publicUser(u));
});
app.post('/api/login', (req, res) => {
  const b = req.body || {}, u = users.find(x => x.phone === norm(b.phone));
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  if (!ok) return res.status(401).json({error: 'Wrong phone number or password.'});
  startSession(req, res, u); res.json(publicUser(u));
});
app.get('/api/me', (req, res) => { const u = userFrom(req); u ? res.json(publicUser(u)) : res.status(401).json({error: 'Not signed in.'}); });
app.post('/api/logout', (req, res) => { sessions.delete(sid(req)); res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/'); res.json({ok: true}); });

// Everything else under /api needs a signed-in user; most of it is for couriers only.
app.use('/api', (req, res, next) => {
  const p = req.path, m = req.method;
  if (p === '/settings' && m === 'GET') return next();
  req.user = userFrom(req);
  if (!req.user) return res.status(401).json({error: 'Please sign in first.'});
  const customerOk = (p === '/orders' && m === 'POST') || (/^\/orders\/[^/]+$/.test(p) && m === 'GET');
  if (!customerOk && req.user.role !== 'courier') return res.status(403).json({error: 'Couriers only.'});
  next();
});

app.post('/api/orders', (req, res) => {
  const {name, phone, address, payment, items, total, lat, lng} = req.body || {};
  if (!name || !phone || !address || !Array.isArray(items) || !items.length)
    return res.status(400).json({error: 'Name, phone, address and items are required.'});
  const order = {id: Date.now().toString(36), name, phone, address, payment, items, total, lat, lng, userId: req.user.id, status: 'confirmed', createdAt: new Date().toISOString()};
  orders.unshift(order); save(); res.status(201).json(order);
});
app.get('/api/orders', (_, res) => res.json(orders));
app.get('/api/orders/:id', (req, res) => {
  const o = find(req.params.id);
  o && (req.user.role === 'courier' || o.userId === req.user.id) ? res.json(o) : res.status(404).json({error: 'Order not found.'});
});
app.patch('/api/orders/:id', (req, res) => {
  const o = find(req.params.id);
  if (!o) return res.status(404).json({error: 'Order not found.'});
  if (!STATUSES.includes(req.body.status)) return res.status(400).json({error: 'Invalid status.'});
  o.status = req.body.status;
  if (o.status !== 'confirmed' && !o.courier && settings.courier) o.courier = settings.courier;  // customer sees who is delivering
  save(); res.json(o);
});
const SFILE = path.join(__dirname, 'settings.json');
let settings = {deliveryMinutes: 30, fee: 25, freeOver: 300,
  terms: 'We deliver within Lusaka. Please keep your phone on so the courier can reach you.\nPay by mobile money, card or cash on delivery.',
  ...(fs.existsSync(SFILE) ? JSON.parse(fs.readFileSync(SFILE, 'utf8')) : {})};
app.get('/api/settings', (_, res) => { const {courier, ...pub} = settings; res.json(pub); });  // courier phone stays private
app.put('/api/settings', (req, res) => {
  const {deliveryMinutes, fee, freeOver, terms} = req.body || {};
  const num = v => (v !== '' && v != null && Number.isFinite(+v) && +v >= 0 ? +v : null);
  if ([deliveryMinutes, fee, freeOver].some(v => num(v) === null))
    return res.status(400).json({error: 'Minutes, fee and free-delivery amount must be numbers.'});
  settings = {...settings, deliveryMinutes: num(deliveryMinutes), fee: num(fee), freeOver: num(freeOver), terms: String(terms || '').slice(0, 600)};
  fs.writeFileSync(SFILE, JSON.stringify(settings, null, 2)); res.json(settings);
});

app.get('/api/courier', (_, res) => res.json(settings.courier || {}));
app.put('/api/courier', (req, res) => {
  const clean = v => String(v || '').trim().slice(0, 60), b = req.body || {};
  const courier = {name: clean(b.name), phone: clean(b.phone), vehicle: clean(b.vehicle), plate: clean(b.plate)};
  if (!courier.name || !courier.phone) return res.status(400).json({error: 'Name and phone number are required.'});
  settings = {...settings, courier}; fs.writeFileSync(SFILE, JSON.stringify(settings, null, 2)); res.json(courier);
});

app.listen(process.env.PORT || 3000, () => console.log('Zippa is running at http://localhost:3000'));
