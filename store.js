// Saves orders, accounts, codes and settings. With DATABASE_URL set they go to a Postgres database
// and survive Render restarts. Without it they go to local files, which Render erases on restart.
const fs = require('fs'), path = require('path');
const cache = {};
let pool = null, chain = Promise.resolve();

exports.init = async () => {
  const url = process.env.DATABASE_URL;
  if (url) {
    const {Pool} = require('pg');
    pool = new Pool({connectionString: url.split('?')[0], max: 3,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : {rejectUnauthorized: false}});
    if (pool.on) pool.on('error', e => console.error('Database connection error:', e.message));
    await pool.query('CREATE TABLE IF NOT EXISTS kv (name TEXT PRIMARY KEY, data JSONB NOT NULL)');
    for (const r of (await pool.query('SELECT name, data FROM kv')).rows) cache[r.name] = r.data;
    console.log('Storage: database (data survives restarts)');
  } else {
    for (const n of ['orders', 'users', 'codes', 'settings']) {
      const f = path.join(__dirname, n + '.json');
      if (fs.existsSync(f)) cache[n] = JSON.parse(fs.readFileSync(f, 'utf8'));
    }
    console.log('Storage: local files (data is erased when Render restarts)');
  }
  return {
    get: (name, fallback) => (cache[name] === undefined ? fallback : cache[name]),
    set: (name, data) => {
      cache[name] = data;
      if (!pool) return fs.writeFileSync(path.join(__dirname, name + '.json'), JSON.stringify(data, null, 2));
      const json = JSON.stringify(data);          // writes run one after another so the newest always wins
      chain = chain.then(() => pool.query(
        'INSERT INTO kv (name, data) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data', [name, json]))
        .catch(e => console.error('Save failed:', e.message));
    }
  };
};
