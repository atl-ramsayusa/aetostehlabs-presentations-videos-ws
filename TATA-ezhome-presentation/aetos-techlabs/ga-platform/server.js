const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ==================== DATABASE ====================
const db = new sqlite3.Database('./aetos_ga.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT,
    page TEXT,
    city TEXT,
    state TEXT,
    source TEXT,
    medium TEXT,
    campaign TEXT,
    reseller_id INTEGER,
    customer_phone TEXT,
    metadata TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS conversions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER,
    conversion_type TEXT CHECK(conversion_type IN ('lead','consultation','installation','purchase')),
    value REAL,
    reseller_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS city_performance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city TEXT,
    state TEXT,
    visits INTEGER DEFAULT 0,
    leads INTEGER DEFAULT 0,
    installations INTEGER DEFAULT 0,
    revenue REAL DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Seed city performance data for South India (Ex-Kerala) - only if table is empty
  db.get('SELECT COUNT(*) as count FROM city_performance', [], (err, row) => {
    if (row && row.count === 0) {
      const cities = [
        ['Bengaluru', 'Karnataka'], ['Mysore', 'Karnataka'], ['Hubli', 'Karnataka'], ['Belagavi', 'Karnataka'],
        ['Chennai', 'Tamil Nadu'], ['Coimbatore', 'Tamil Nadu'], ['Madurai', 'Tamil Nadu'], ['Trichy', 'Tamil Nadu'], ['Salem', 'Tamil Nadu'],
        ['Hyderabad', 'Telangana'], ['Warangal', 'Telangana'],
        ['Visakhapatnam', 'Andhra Pradesh'], ['Vijayawada', 'Andhra Pradesh'], ['Guntur', 'Andhra Pradesh'], ['Tirupati', 'Andhra Pradesh'], ['Kakinada', 'Andhra Pradesh'],
        ['Puducherry', 'Puducherry'],
      ];
      cities.forEach(([city, state]) => {
        db.run(`INSERT INTO city_performance (city, state) VALUES (?,?)`, [city, state]);
      });
    }
  });
});

// ==================== TRACKING ENDPOINT (JavaScript Pixel) ====================
app.get('/track.js', (req, res) => {
  res.type('application/javascript');
  res.send(`
    (function() {
      var aetosTrack = function(eventType, data) {
        data = data || {};
        var payload = {
          event_type: eventType,
          page: window.location.pathname,
          city: data.city || '',
          state: data.state || '',
          source: data.source || document.referrer || 'direct',
          medium: data.medium || '',
          campaign: data.campaign || '',
          reseller_id: data.reseller_id || null,
          customer_phone: data.customer_phone || '',
          metadata: JSON.stringify(data.metadata || {})
        };
        fetch('${req.protocol}://${req.get('host')}/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).catch(function(e){});
      };
      window.aetosTrack = aetosTrack;
      // Auto-track page view
      aetosTrack('pageview');
    })();
  `);
});

// ==================== API ROUTES ====================

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Aetos GA Platform', region: 'South India (Ex-Kerala)' });
});

// --- Track Event ---
app.post('/api/track', (req, res) => {
  const { event_type, page, city, state, source, medium, campaign, reseller_id, customer_phone, metadata } = req.body;
  db.run(`INSERT INTO events (event_type, page, city, state, source, medium, campaign, reseller_id, customer_phone, metadata) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [event_type, page, city, state, source, medium, campaign, reseller_id, customer_phone, metadata],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      // Update city performance
      if (city) {
        db.run(`UPDATE city_performance SET visits = visits + 1, updated_at = CURRENT_TIMESTAMP WHERE city = ?`, [city]);
      }
      res.json({ id: this.lastID, tracked: true });
    });
});

// --- Track Conversion ---
app.post('/api/conversion', (req, res) => {
  const { event_id, conversion_type, value, reseller_id } = req.body;
  db.run(`INSERT INTO conversions (event_id, conversion_type, value, reseller_id) VALUES (?,?,?,?)`,
    [event_id, conversion_type, value, reseller_id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, converted: true });
    });
});

// --- City Performance ---
app.get('/api/city-performance', (req, res) => {
  db.all('SELECT * FROM city_performance ORDER BY revenue DESC, visits DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.put('/api/city-performance/:city', (req, res) => {
  const { leads, installations, revenue } = req.body;
  db.run(`UPDATE city_performance SET leads = leads + ?, installations = installations + ?, revenue = revenue + ?, updated_at = CURRENT_TIMESTAMP WHERE city = ?`,
    [leads || 0, installations || 0, revenue || 0, req.params.city],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes });
    });
});

// --- Analytics Summary ---
app.get('/api/analytics', (req, res) => {
  const stats = {};
  db.get('SELECT COUNT(*) as count FROM events WHERE event_type="pageview"', [], (err, row) => { stats.totalPageViews = row ? row.count : 0; });
  db.get('SELECT COUNT(*) as count FROM events WHERE event_type="lead"', [], (err, row) => { stats.totalLeads = row ? row.count : 0; });
  db.get('SELECT COUNT(*) as count FROM conversions WHERE conversion_type="installation"', [], (err, row) => { stats.totalInstallations = row ? row.count : 0; });
  db.get('SELECT COALESCE(SUM(value),0) as total FROM conversions', [], (err, row) => { stats.totalRevenue = row ? row.total : 0; });
  db.get('SELECT COUNT(DISTINCT city) as count FROM events WHERE city IS NOT NULL AND city != ""', [], (err, row) => { stats.citiesTracked = row ? row.count : 0; });
  setTimeout(() => res.json(stats), 100);
});

// --- Reseller Performance ---
app.get('/api/reseller-performance', (req, res) => {
  db.all(`SELECT reseller_id, 
            COUNT(*) as total_events,
            SUM(CASE WHEN event_type='lead' THEN 1 ELSE 0 END) as leads,
            SUM(CASE WHEN event_type='conversion' THEN 1 ELSE 0 END) as conversions
          FROM events WHERE reseller_id IS NOT NULL GROUP BY reseller_id`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// --- Campaign Attribution ---
app.get('/api/campaign-attribution', (req, res) => {
  db.all(`SELECT campaign, source, medium,
            COUNT(*) as visits,
            SUM(CASE WHEN event_type='lead' THEN 1 ELSE 0 END) as leads
          FROM events WHERE campaign IS NOT NULL AND campaign != ''
          GROUP BY campaign, source, medium ORDER BY visits DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/', (req, res) => {
  res.send(`
    <html>
    <head><title>Aetos GA Platform</title></head>
    <body style="font-family: Arial; padding: 20px;">
      <h1>Aetos Techlabs LLP — Google Analytics Platform</h1>
      <p>Tata Power EZHome — South India (Ex-Kerala) Distribution</p>
      <h3>Tracking Pixel:</h3>
      <p>Add this to your website: &lt;script src="http://localhost:${PORT}/track.js"&gt;&lt;/script&gt;</p>
      <h3>API Endpoints:</h3>
      <ul>
        <li>GET /api/health — Health check</li>
        <li>POST /api/track — Track event</li>
        <li>POST /api/conversion — Track conversion</li>
        <li>GET /api/city-performance — City performance</li>
        <li>PUT /api/city-performance/:city — Update city stats</li>
        <li>GET /api/analytics — Analytics summary</li>
        <li>GET /api/reseller-performance — Reseller performance</li>
        <li>GET /api/campaign-attribution — Campaign attribution</li>
      </ul>
    </body>
    </html>
  `);
});

app.listen(PORT, () => {
  console.log(`Aetos GA Platform running on http://localhost:${PORT}`);
  console.log(`Tracking pixel: http://localhost:${PORT}/track.js`);
});