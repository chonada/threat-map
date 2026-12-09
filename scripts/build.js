// Fetches public threat feeds, geolocates the IPs and writes site/threat.json.
// Run: node scripts/build.js
// Sources: IPsum (github.com/stamparm/ipsum) and SANS ISC DShield (isc.sans.edu/api).
const fs = require('fs');
const path = require('path');
const geoip = require('geoip-lite');

const OUT = path.join(__dirname, '..', 'site', 'threat.json');
const UA = process.env.FEED_USER_AGENT || 'threat-map (personal project; GitHub Actions)';

async function get(url, type = 'text') {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return type === 'json' ? await res.json() : await res.text();
    } catch (e) {
      console.warn(`  ${url} attempt ${attempt} failed: ${e.message}`);
      if (attempt === 3) throw e;
      await new Promise(r => setTimeout(r, 5000 * attempt));
    }
  }
}

function locate(ip) {
  const g = geoip.lookup(ip);
  if (!g || !g.ll || (g.ll[0] === 0 && g.ll[1] === 0)) return null;
  return g;
}

async function main() {
  console.log('Fetching IPsum…');
  const ipsum = await get('https://raw.githubusercontent.com/stamparm/ipsum/master/ipsum.txt');
  const updated = (ipsum.match(/Last update: (.*)/) || [])[1] || '';

  // Group IPs listed on 2+ blacklists into half-degree map cells
  const cells = new Map(), countries = new Map();
  let total = 0, located = 0;
  for (const line of ipsum.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [ip, n] = line.split('\t');
    const lists = +n;
    if (!(lists >= 2)) continue;
    total++;
    const g = locate(ip);
    if (!g) continue;
    located++;
    const lat = Math.round(g.ll[0] * 2) / 2, lon = Math.round(g.ll[1] * 2) / 2;
    const key = lat + ',' + lon;
    let c = cells.get(key);
    if (!c) cells.set(key, c = { lat, lon, n: 0, w: 0, n3: 0, n5: 0, cc: g.country, city: g.city || '' });
    c.n++; c.w += lists;
    if (lists >= 3) c.n3++;
    if (lists >= 5) c.n5++;
    if (!c.city && g.city) c.city = g.city;
    const t = countries.get(g.country) || { n: 0, w: 0 };
    t.n++; t.w += lists;
    countries.set(g.country, t);
  }
  console.log(`  ${total} IPs on 2+ lists, ${located} located, ${cells.size} cells`);

  // DShield is optional: if it is down, keep going with IPsum alone
  let dshield = [], ports = [];
  try {
    console.log('Fetching DShield…');
    const top = await get('https://isc.sans.edu/api/topips/records/50?json', 'json');
    dshield = top.filter(r => r && r.source).map(r => {
      const g = locate(r.source) || {};
      return { ip: r.source, reports: +r.reports, targets: +r.targets, cc: g.country || '', city: g.city || '' };
    });
    const p = await get('https://isc.sans.edu/api/topports/records/15?json', 'json');
    ports = Object.values(p).filter(x => x && x.targetport !== undefined)
      .map(x => ({ port: +x.targetport, records: +x.records, sources: +x.sources }));
  } catch (e) {
    console.warn('  DShield skipped:', e.message);
  }

  const out = {
    generated: new Date().toISOString(),
    ipsumUpdated: updated,
    total, located,
    // [lat, lon, ips(2+ lists), sum of list counts, country, city, ips(3+), ips(5+)]
    cells: [...cells.values()].sort((a, b) => b.w - a.w)
      .map(c => [c.lat, c.lon, c.n, c.w, c.cc, c.city, c.n3, c.n5]),
    countries: [...countries.entries()].map(([k, v]) => [k, v.n, v.w]).sort((a, b) => b[1] - a[1]),
    dshield, ports,
  };
  if (located < 1000) throw new Error(`Only ${located} IPs located; refusing to publish a broken map`);
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`Wrote ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
}

main().catch(e => { console.error(e); process.exit(1); });
