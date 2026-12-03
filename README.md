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

## Courier dashboard
Open `/courier.html`. Orders are color coded by status. "Show routes" draws the fastest road route from the shop to the customer, plus alternatives, with distance and time (OSRM, no traffic data). "Delivery terms" sets the delivery time, fee, free-delivery amount and terms text, which the customer site then shows. Under "Your details" the courier saves name, phone, vehicle and plate. Customers see them, with Call and WhatsApp links, once the order is accepted. These details reset when Render restarts, so enter them again before a demo. The dashboard has no login. The shop position is `SHOP` in `public/js/courier.js` and `public/js/app.js`.

## Accounts
Customers and couriers sign in with a phone number and password (passwords are hashed). Open `/login.html` to sign in or create an account. Couriers need a one-time registration code from the administrator. Administrators sign up with the `ADMIN_CODE` you set as an environment variable on Render (Environment tab); without it nobody can become an administrator. `COURIER_CODE` is an optional code that works for any number of couriers.

## Administrator
Sign in at `/login.html` as an administrator to open `/admin.html`. There you can generate and revoke courier codes, see orders and accounts, pause or resume new orders (customers see your message), and suspend or reactivate accounts. Each courier code is tied to the courier's phone number. The WhatsApp and Email buttons on the admin page open WhatsApp or your email app with the message ready to send. Zippa does not send messages by itself. Someone who wants to deliver can ask for a code on the sign-up page. Those requests, and failed courier or administrator sign-ups, show on the admin page, and the browser tab title shows how many requests are waiting. These lists are cleared when the server restarts.

## Forgot password
Customers and couriers click Forgot password on the sign-in page to ask for a reset code (or you click Reset password on the admin page) and receive a one-time code by WhatsApp. Administrators reset with their `ADMIN_CODE`. Reset codes expire after 24 hours, and five wrong tries lock a phone number for 15 minutes. Customers only see their own orders. Accounts and sessions are lost when Render restarts the free service, so sign up again before a demo.

## Keeping accounts and orders
Render's free plan erases local files whenever the service restarts, sleeps or redeploys, so accounts would vanish. Create a free Postgres database (for example at neon.tech), copy its connection string, and add it on Render as the environment variable `DATABASE_URL`. Zippa then saves orders, accounts, codes and settings in the database. The admin page shows an orange warning until this is set. Sign-in sessions are still cleared on restart, so people may need to sign in again, but their accounts and passwords stay.

## Files
- `public/`: `index.html`, `courier.html`, `css/style.css`, `js/app.js`, `js/courier.js`
- `server.js`: orders API, saved to `orders.json`
- `render.yaml`: optional Render blueprint

## Customize
Products, currency and fees are at the top of `public/js/app.js`. Colors are in `:root` in `public/css/style.css`.
