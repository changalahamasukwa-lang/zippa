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
  o.status = req.body.status; save(); res.json(o);
});
app.listen(process.env.PORT || 3000, () => console.log('Zippa is running at http://localhost:3000'));
