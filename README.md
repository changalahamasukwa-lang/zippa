# Zippa: delivery site

A simple delivery app in the style of Yango / Tigmoo, priced in Zambian kwacha (K). Customers order on the site, couriers update orders on a dashboard, and the customer's tracker follows the order status.

## Run locally
1. Install Node.js 18 or newer.
2. `npm install` then `npm start`.
3. Customer site: http://localhost:3000. Courier dashboard: http://localhost:3000/courier.html.

## Deploy on Render
1. Put this folder in a GitHub repository (`index.html` stays inside `public/`, `server.js` at the top level).
2. On render.com: New > Web Service > connect the repository.
3. Settings: Runtime Node, Build Command `npm install`, Start Command `npm start`, Instance Type Free. (Or use New > Blueprint, which reads `render.yaml`.)
4. Click Deploy. Your site is live at https://YOUR-NAME.onrender.com, and the courier dashboard at /courier.html.

Notes for the free plan:
- The service sleeps after 15 minutes of no traffic, and the first visit afterwards takes about a minute. Open the site before presenting.
- Orders are stored in a local file, which Render erases on every restart or redeploy. That is fine for a demo.
- The courier dashboard has no login, so anyone with the link can use it.

## Map
The tracker uses Leaflet with OpenStreetMap tiles. No API key is needed. When a customer enters an address, Nominatim finds it on the map (Zambia only) and OSRM draws the road route from the demo shop. The shop location is `SHOP` at the top of the map section in `public/js/app.js`. These free services are fine for a class project but not for heavy traffic.

## Files
- `public/`: `index.html`, `courier.html`, `css/style.css`, `js/app.js`, `js/courier.js`
- `server.js`: orders API, saved to `orders.json`
- `render.yaml`: optional Render blueprint

## Customize
Products, currency and fees are at the top of `public/js/app.js`. Colors are in `:root` in `public/css/style.css`.
