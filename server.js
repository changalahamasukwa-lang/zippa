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
const COURIER_CODE = process.env.COURIER_CODE || '', ADMIN_CODE = process.env.ADMIN_CODE || '';   // both optional master codes
const AFILE = path.join(__dirname, 'admin.json');
let codes = fs.existsSync(AFILE) ? JSON.parse(fs.readFileSync(AFILE, 'utf8')) : [];
let users = fs.existsSync(UFILE) ? JSON.parse(fs.readFileSync(UFILE, 'utf8')) : [];
const sessions = new Map();
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const norm = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('260') && d.length === 12) d = '0' + d.slice(3); return d; };
const publicUser = u => ({id: u.id, name: u.name, phone: u.phone, role: u.role});
const sid = req => (/(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '') || [])[1];
const userFrom = req => users.find(u => u.id === sessions.get(sid(req)) && !u.suspended) || null;
function startSession(req, res, u) {
  const token = crypto.randomBytes(32).toString('hex'); sessions.set(token, u.id);
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`);
}

app.post('/api/signup', (req, res) => {
  const b = req.body || {}, name = String(b.name || '').trim().slice(0, 60), phone = norm(b.phone);
  const role = ['courier', 'admin'].includes(b.role) ? b.role : 'customer', pw = String(b.password || '');
  if (!name || phone.length < 9 || phone.length > 15) return res.status(400).json({error: 'Enter your name and a valid phone number.'});
  if (pw.length < 6) return res.status(400).json({error: 'Password must be at least 6 characters.'});
  const issued = codes.find(c => c.code === String(b.code || '').trim().toUpperCase() && !c.usedBy);
  if (role === 'courier' && !issued && !(COURIER_CODE && b.code === COURIER_CODE)) return deny(res, role, name, phone, 'Invalid or used code', 'Invalid or already used registration code.');
  if (role === 'courier' && issued && issued.phone && issued.phone !== phone) return deny(res, role, name, phone, 'Code used with a different phone number', 'This code was sent to a different phone number. Use the number it was sent to.');
  if (role === 'admin' && !(ADMIN_CODE && b.code === ADMIN_CODE)) return deny(res, role, name, phone, 'Wrong administrator code', ADMIN_CODE ? 'Wrong administrator code.' : 'Administrator sign-up is not set up. Add ADMIN_CODE on Render.');
  if (users.some(u => u.phone === phone)) return res.status(409).json({error: 'This phone number already has an account. Sign in instead.'});
  const salt = crypto.randomBytes(16).toString('hex');
  const u = {id: crypto.randomBytes(6).toString('hex'), name, phone, role, salt, hash: hashPw(pw, salt)};
  users.push(u); fs.writeFileSync(UFILE, JSON.stringify(users, null, 2));
  if (role === 'courier' && issued) { issued.usedBy = u.id; issued.usedAt = new Date().toISOString(); saveCodes(); }
  startSession(req, res, u); res.status(201).json(publicUser(u));
});
app.post('/api/login', (req, res) => {
  const b = req.body || {}, u = users.find(x => x.phone === norm(b.phone));
  const ok = u && crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  if (!ok) return res.status(401).json({error: 'Wrong phone number or password.'});
  if (u.suspended) return res.status(403).json({error: 'This account is suspended. Contact the administrator.'});
  startSession(req, res, u); res.json(publicUser(u));
});
app.get('/api/me', (req, res) => { const u = userFrom(req); u ? res.json(publicUser(u)) : res.status(401).json({error: 'Not signed in.'}); });
app.post('/api/logout', (req, res) => { sessions.delete(sid(req)); res.setHeader('Set-Cookie', 'sid=; Max-Age=0; Path=/'); res.json({ok: true}); });

// Everything else under /api needs a signed-in user; most of it is for couriers only.
app.use('/api', (req, res, next) => {
  const p = req.path, m = req.method;
  if ((p === '/settings' && m === 'GET') || (['/courier-requests', '/forgot', '/reset'].includes(p) && m === 'POST')) return next();
  req.user = userFrom(req);
  if (!req.user) return res.status(401).json({error: 'Please sign in first.'});
  if (p.startsWith('/admin')) return req.user.role === 'admin' ? next() : res.status(403).json({error: 'Administrators only.'});
  const customerOk = (p === '/orders' && m === 'POST') || (/^\/orders\/[^/]+$/.test(p) && m === 'GET');
  if (!customerOk && req.user.role !== 'courier') return res.status(403).json({error: 'Couriers only.'});
  next();
});

app.post('/api/orders', (req, res) => {
  if (settings.paused) return res.status(503).json({error: settings.pauseMessage});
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
let settings = {deliveryMinutes: 30, fee: 25, freeOver: 300, paused: false, pauseMessage: 'Ordering is paused for a moment. Please try again soon.',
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

// Administrator tools
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => 'ZP-' + Array.from(crypto.randomBytes(6), b => ALPHA[b % ALPHA.length]).join('');
const saveCodes = () => fs.writeFileSync(AFILE, JSON.stringify(codes, null, 2));

let requests = [], attempts = [];          // in memory: cleared when the server restarts
const deny = (res, role, name, phone, why, msg) => {
  attempts.unshift({role, name, phone, why, at: new Date().toISOString()}); attempts.length = Math.min(attempts.length, 30);
  return res.status(403).json({error: msg});
};
app.post('/api/courier-requests', (req, res) => {          // public: someone asks to become a courier
  const b = req.body || {}, name = String(b.name || '').trim().slice(0, 60), phone = norm(b.phone);
  if (!name || phone.length < 9 || phone.length > 15) return res.status(400).json({error: 'Enter your name and a valid phone number first.'});
  if (users.some(u => u.phone === phone)) return res.status(409).json({error: 'This phone number already has an account.'});
  if (!requests.some(r => r.phone === phone) && requests.length < 100)
    requests.unshift({id: crypto.randomBytes(5).toString('hex'), name, phone, at: new Date().toISOString()});
  res.status(201).json({ok: true});
});
app.post('/api/admin/requests/:id/approve', (req, res) => {
  const r = requests.find(x => x.id === req.params.id);
  if (!r) return res.status(404).json({error: 'Request not found.'});
  const c = {code: newCode(), label: r.name, phone: r.phone, email: '', createdAt: new Date().toISOString(), usedBy: null};
  codes.unshift(c); saveCodes(); requests = requests.filter(x => x !== r); res.status(201).json(c);
});
app.delete('/api/admin/requests/:id', (req, res) => { requests = requests.filter(x => x.id !== req.params.id); res.json({ok: true}); });

let resets = [], resetCodes = [];           // in memory: cleared when the server restarts
const resetTries = new Map();
app.post('/api/forgot', (req, res) => {      // public: same answer whether or not the number has an account
  const phone = norm((req.body || {}).phone), u = users.find(x => x.phone === phone);
  if (u && u.role !== 'admin' && !resets.some(r => r.userId === u.id) && resets.length < 100)
    resets.unshift({id: crypto.randomBytes(5).toString('hex'), userId: u.id, name: u.name, phone: u.phone, role: u.role, at: new Date().toISOString()});
  res.json({ok: true});
});
app.post('/api/reset', (req, res) => {
  const b = req.body || {}, phone = norm(b.phone), given = String(b.code || '').trim(), pw = String(b.password || '');
  if (pw.length < 6) return res.status(400).json({error: 'Password must be at least 6 characters.'});
  const t = resetTries.get(phone) || {n: 0, until: 0};
  if (Date.now() < t.until) return res.status(429).json({error: 'Too many wrong tries. Wait 15 minutes and try again.'});
  const u = users.find(x => x.phone === phone);
  let ok = false;
  if (u && u.role === 'admin') ok = !!ADMIN_CODE && given === ADMIN_CODE;      // administrators recover with ADMIN_CODE
  else if (u) {
    const r = resetCodes.find(x => x.userId === u.id && x.code === given.toUpperCase() && x.expires > Date.now());
    if (r) { ok = true; resetCodes = resetCodes.filter(x => x !== r); }
  }
  if (!ok) {
    if (++t.n >= 5) { t.n = 0; t.until = Date.now() + 15 * 60 * 1000; }
    resetTries.set(phone, t);
    return deny(res, u ? u.role : 'unknown', u ? u.name : '', phone, 'Failed password reset', 'Wrong phone number or reset code.');
  }
  u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(pw, u.salt);
  for (const [tok, id] of sessions) if (id === u.id) sessions.delete(tok);       // sign out everywhere
  resetTries.delete(phone); resets = resets.filter(r => r.userId !== u.id);
  fs.writeFileSync(UFILE, JSON.stringify(users, null, 2)); res.json({ok: true});
});
app.post('/api/admin/users/:id/reset', (req, res) => {
  const u = users.find(x => x.id === req.params.id);
  if (!u || u.role === 'admin') return res.status(404).json({error: 'User not found.'});
  const code = newCode().replace('ZP-', 'RS-');
  resetCodes = resetCodes.filter(x => x.userId !== u.id).concat({userId: u.id, code, expires: Date.now() + 24 * 3600 * 1000});
  resets = resets.filter(r => r.userId !== u.id);
  res.status(201).json({code, name: u.name, phone: u.phone});
});
app.delete('/api/admin/resets/:id', (req, res) => { resets = resets.filter(r => r.id !== req.params.id); res.json({ok: true}); });

app.get('/api/admin/overview', (req, res) => {
  const today = new Date().toDateString();
  res.json({
    today: orders.filter(o => new Date(o.createdAt).toDateString() === today).length,
    open: orders.filter(o => o.status !== 'delivered').length,
    delivered: orders.filter(o => o.status === 'delivered').length,
    customers: users.filter(u => u.role === 'customer').length,
    couriers: users.filter(u => u.role === 'courier').length,
    online: new Set(sessions.values()).size, requests, attempts, resets,
    paused: !!settings.paused, pauseMessage: settings.pauseMessage,
    recent: orders.slice(0, 8).map(o => ({id: o.id, name: o.name, status: o.status, total: o.total, createdAt: o.createdAt})),
    users: users.map(u => ({id: u.id, name: u.name, phone: u.phone, role: u.role, suspended: !!u.suspended})),
    codes: codes.map(c => ({...c, usedByName: (users.find(u => u.id === c.usedBy) || {}).name}))
  });
});
app.post('/api/admin/codes', (req, res) => {
  const b = req.body || {}, phone = norm(b.phone), email = String(b.email || '').trim().slice(0, 100);
  if (phone.length < 9 || phone.length > 15) return res.status(400).json({error: "Enter the courier's WhatsApp phone number."});
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({error: 'That email address does not look right.'});
  const c = {code: newCode(), label: String(b.label || '').trim().slice(0, 60), phone, email, createdAt: new Date().toISOString(), usedBy: null};
  codes.unshift(c); saveCodes(); res.status(201).json(c);
});
app.delete('/api/admin/codes/:code', (req, res) => {
  const i = codes.findIndex(c => c.code === req.params.code && !c.usedBy);
  if (i < 0) return res.status(404).json({error: 'Code not found or already used.'});
  codes.splice(i, 1); saveCodes(); res.json({ok: true});
});
app.patch('/api/admin/users/:id', (req, res) => {
  const u = users.find(x => x.id === req.params.id);
  if (!u || u.role === 'admin') return res.status(404).json({error: 'User not found.'});
  u.suspended = !!(req.body || {}).suspended;
  if (u.suspended) for (const [t, id] of sessions) if (id === u.id) sessions.delete(t);   // sign them out now
  fs.writeFileSync(UFILE, JSON.stringify(users, null, 2)); res.json({ok: true});
});
app.post('/api/admin/pause', (req, res) => {
  const b = req.body || {};
  settings = {...settings, paused: !!b.paused, pauseMessage: String(b.message || '').trim().slice(0, 200) || 'Ordering is paused for a moment. Please try again soon.'};
  fs.writeFileSync(SFILE, JSON.stringify(settings, null, 2)); res.json({paused: settings.paused});
});

app.listen(process.env.PORT || 3000, () => console.log('Zippa is running at http://localhost:3000'));
