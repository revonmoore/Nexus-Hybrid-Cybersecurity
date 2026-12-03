'use strict';
/* Seeds a demonstration global network (marked source='demo'). Safe to run repeatedly. */
const pool = require('./db.cjs');
const SITES = [
  ['NJ1', 'New Jersey HQ', 'Union', 'United States', 40.6976, -74.2632, 1],
  ['LON', 'London Edge', 'London', 'United Kingdom', 51.5072, -0.1276, 0],
  ['FRA', 'Frankfurt Core', 'Frankfurt', 'Germany', 50.1109, 8.6821, 0],
  ['SIN', 'Singapore Hub', 'Singapore', 'Singapore', 1.3521, 103.8198, 0],
  ['TYO', 'Tokyo Edge', 'Tokyo', 'Japan', 35.6762, 139.6503, 0],
  ['SYD', 'Sydney Edge', 'Sydney', 'Australia', -33.8688, 151.2093, 0],
  ['GRU', 'Sao Paulo Edge', 'Sao Paulo', 'Brazil', -23.5505, -46.6333, 0],
  ['SFO', 'San Francisco Edge', 'San Francisco', 'United States', 37.7749, -122.4194, 0],
];
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

async function main() {
  const siteIds = {};
  for (const s of SITES) {
    await pool.execute('INSERT INTO noc_sites(code,name,city,country,latitude,longitude,is_hq) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name)', s);
    const [[r]] = await pool.execute('SELECT site_id FROM noc_sites WHERE code=?', [s[0]]);
    siteIds[s[0]] = r.site_id;
  }
  const dev = async (code, host, ip, type, vendor, role, rack, os, crit, pt, pu) => {
    await pool.execute("INSERT INTO monitored_devices(hostname,ip_address,hardware_type,vendor,location,status,source,monitoring_enabled) VALUES(?,?,?,?,?,'Online','demo',TRUE) ON DUPLICATE KEY UPDATE vendor=VALUES(vendor)", [host, ip, type, vendor, code]);
    const [[d]] = await pool.execute('SELECT device_id FROM monitored_devices WHERE hostname=?', [host]);
    await pool.execute('INSERT INTO noc_device_ext(device_id,site_id,role,rack,os_version,criticality,ports_total,ports_used) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE role=VALUES(role)', [d.device_id, siteIds[code], role, rack, os, crit, pt, pu]);
    return d.device_id;
  };
  const link = async (a, b, label) => { await pool.execute("INSERT IGNORE INTO topology_links(source_device_id,target_device_id,label,source) VALUES(?,?,?,'demo')", [a, b, label]); };
  const cores = {};
  let n = 0;
  for (const s of SITES) {
    const c = s[0].toLowerCase(); n++;
    const base = `10.${n}.0`;
    const rtr = await dev(s[0], `${c}-rtr-01`, `${base}.1`, 'Router', 'Vendor R', 'WAN edge router', 'R1', 'RouterOS 7.x', 5, 24, rnd(6, 14));
    const fw = await dev(s[0], `${c}-fw-01`, `${base}.2`, 'Firewall', 'Vendor F', 'Perimeter firewall', 'R1', 'FW 10.2', 5, 16, rnd(4, 10));
    const core = await dev(s[0], `${c}-sw-core`, `${base}.3`, 'Switch', 'Vendor S', 'Core switch', 'R2', 'SwOS 9.4', 5, 48, rnd(20, 40));
    const acc1 = await dev(s[0], `${c}-sw-acc1`, `${base}.4`, 'Switch', 'Vendor S', 'Access switch', 'R3', 'SwOS 9.4', 3, 48, rnd(12, 40));
    const acc2 = await dev(s[0], `${c}-sw-acc2`, `${base}.5`, 'Switch', 'Vendor S', 'Access switch', 'R3', 'SwOS 9.4', 3, 48, rnd(12, 40));
    const web = await dev(s[0], `${c}-srv-web`, `${base}.10`, 'Server', 'Vendor H', 'Web server', 'R4', 'Linux 6.x', 4, 4, 2);
    const db = await dev(s[0], `${c}-srv-db`, `${base}.11`, 'Server', 'Vendor H', 'Database server', 'R4', 'Linux 6.x', 5, 4, 2);
    const ap = await dev(s[0], `${c}-ap-01`, `${base}.20`, 'Access Point', 'Vendor W', 'Wireless AP', 'CEIL', 'APOS 6.1', 2, 2, 1);
    await link(rtr, fw, '10G'); await link(fw, core, '10G'); await link(core, acc1, '1G'); await link(core, acc2, '1G');
    await link(core, web, '10G'); await link(core, db, '10G'); await link(acc1, ap, '1G');
    cores[s[0]] = rtr;
  }
  const w = (a, b, l) => link(cores[a], cores[b], l);
  await w('NJ1', 'LON', 'Atlantic 100G'); await w('NJ1', 'SFO', 'Transcon 100G'); await w('NJ1', 'GRU', 'Americas 40G');
  await w('LON', 'FRA', 'EU 100G'); await w('FRA', 'SIN', 'Asia 40G'); await w('SIN', 'TYO', 'Pacific 40G');
  await w('SIN', 'SYD', 'Oceania 40G'); await w('SFO', 'TYO', 'Pacific 100G');
  const [[c]] = await pool.query('SELECT COUNT(*) AS n FROM monitored_devices WHERE source="demo"');
  console.log(`Seed complete: ${SITES.length} sites, ${c.n} demo devices. Start the worker with: npm run noc`);
  await pool.end();
}
main().catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
