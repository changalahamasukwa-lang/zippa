const K = n => 'K' + Number(n).toFixed(2);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const NEXT = {confirmed: ['preparing', 'Start preparing'], preparing: ['on_the_way', 'Picked up, on the way'], on_the_way: ['delivered', 'Mark delivered']};
const LABEL = {confirmed: 'New', preparing: 'Preparing', on_the_way: 'On the way', delivered: 'Delivered'};
const box = document.querySelector('#orders');

async function load() {
  try {
    const orders = await (await fetch('/api/orders')).json();
    box.innerHTML = orders.length ? orders.map(o => {
      const n = NEXT[o.status];
      return `<div class="order"><div><b>#${esc(o.id.toUpperCase())}</b> ${LABEL[o.status]}
        <small>${esc(o.name)}, ${esc(o.phone)}</small><small>${esc(o.address)}${o.lat != null ? ` <a href="https://www.openstreetmap.org/?mlat=${Number(o.lat)}&mlon=${Number(o.lng)}#map=17/${Number(o.lat)}/${Number(o.lng)}" target="_blank" rel="noopener">View on map</a>` : ''}</small>
        <small>${o.items.map(i => esc(i.qty) + ' x ' + esc(i.name)).join(', ')}</small>
        <small>${K(o.total)}, ${esc(o.payment)}</small></div>
        ${n ? `<button class="btn" data-id="${esc(o.id)}" data-s="${n[0]}">${n[1]}</button>` : ''}</div>`;
    }).join('') : '<p class="empty">No orders yet. New orders show up here.</p>';
  } catch { box.innerHTML = '<p class="empty">Cannot reach the server. Run npm start, then open http://localhost:3000/courier.html.</p>'; }
}

box.onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  await fetch('/api/orders/' + b.dataset.id, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({status: b.dataset.s})});
  load();
};
load(); setInterval(load, 3000);
