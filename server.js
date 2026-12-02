const express = require('express'), fs = require('fs'), path = require('path');
const app = express(), FILE = path.join(__dirname, 'orders.json');
const STATUSES = ['confirmed', 'preparing', 'on_the_way', 'delivered'];
let orders = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
const save = () => fs.writeFileSync(FILE, JSON.stringify(orders, null, 2));
const find = id => orders.find(o => o.id === id);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/orders', (req, res) => {
  const {name, phone, address, payment, items, total, lat, lng} = req.body || {};
  if (!name || !phone || !address || !Array.isArray(items) || !items.length)
    return res.status(400).json({error: 'Name, phone, address and items are required.'});
  const order = {id: Date.now().toString(36), name, phone, address, payment, items, total, lat, lng, status: 'confirmed', createdAt: new Date().toISOString()};
  orders.unshift(order); save(); res.status(201).json(order);
});
app.get('/api/orders', (_, res) => res.json(orders));
app.get('/api/orders/:id', (req, res) => {
  const o = find(req.params.id);
  o ? res.json(o) : res.status(404).json({error: 'Order not found.'});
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
