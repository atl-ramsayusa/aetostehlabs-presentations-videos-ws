const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const cron = require('node-cron');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ==================== DATABASE ====================
const db = new sqlite3.Database('./aetos_social.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS campaigns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    message TEXT,
    media_url TEXT,
    platform TEXT CHECK(platform IN ('facebook','instagram','whatsapp','telegram','all')),
    target_cities TEXT,
    target_audience TEXT,
    status TEXT DEFAULT 'draft',
    scheduled_at DATETIME,
    sent_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS social_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id INTEGER,
    platform TEXT,
    post_id TEXT,
    status TEXT DEFAULT 'pending',
    posted_at DATETIME,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    phone TEXT,
    city TEXT,
    state TEXT,
    platform TEXT,
    tags TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Seed sample campaigns - only if table is empty
  db.get('SELECT COUNT(*) as count FROM campaigns', [], (err, row) => {
    if (row && row.count === 0) {
      const sampleCampaigns = [
        ['Diwali Smart Home Offer', 'Transform your home this Diwali with Tata Power EZHome! Smart switches from ₹2,500. No rewiring needed. 2-year warranty. Contact: Aetos Techlabs LLP', 'all', 'Bengaluru,Chennai,Hyderabad', 'homeowners'],
        ['Pongal Smart Living', 'Pongal special: Upgrade to smart home with Tata Power EZHome. Motion sensors save 20% on electricity bills. Book free consultation!', 'all', 'Coimbatore,Chennai', 'homeowners'],
        ['Ugadi Smart Home Launch', 'Ugadi offer: Smart touch panels & convertor switches. Retrofittable, no wall damage. Alexa & Google compatible. Aetos Techlabs LLP - South India Distributor', 'all', 'Bengaluru,Hyderabad,Vijayawada', 'homeowners'],
      ];
      sampleCampaigns.forEach(c => {
        db.run(`INSERT INTO campaigns (name, message, platform, target_cities, target_audience) VALUES (?,?,?,?,?)`, c);
      });
    }
  });
});

// ==================== API ROUTES ====================

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Aetos Bulk Social Media', region: 'South India (Ex-Kerala)' });
});

// --- Campaigns ---
app.get('/api/campaigns', (req, res) => {
  db.all('SELECT * FROM campaigns ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/campaigns', (req, res) => {
  const { name, message, media_url, platform, target_cities, target_audience, scheduled_at } = req.body;
  db.run(`INSERT INTO campaigns (name, message, media_url, platform, target_cities, target_audience, scheduled_at) VALUES (?,?,?,?,?,?,?)`,
    [name, message, media_url, platform || 'all', target_cities, target_audience, scheduled_at],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Campaign created' });
    });
});

app.put('/api/campaigns/:id', (req, res) => {
  const { status, scheduled_at } = req.body;
  db.run(`UPDATE campaigns SET status=?, scheduled_at=? WHERE id=?`, [status, scheduled_at, req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes });
    });
});

// --- Contacts ---
app.get('/api/contacts', (req, res) => {
  db.all('SELECT * FROM contacts ORDER BY city', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/contacts', (req, res) => {
  const { name, phone, city, state, platform, tags } = req.body;
  db.run(`INSERT INTO contacts (name, phone, city, state, platform, tags) VALUES (?,?,?,?,?,?)`,
    [name, phone, city, state, platform, tags],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Contact added' });
    });
});

// --- Bulk Send (WhatsApp) ---
app.post('/api/bulk-whatsapp', async (req, res) => {
  const { message, city_filter } = req.body;
  let query = 'SELECT phone FROM contacts WHERE platform="whatsapp"';
  const params = [];
  if (city_filter) {
    query += ' AND city=?';
    params.push(city_filter);
  }
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ 
      status: 'queued', 
      recipients: rows.length, 
      message: `Bulk WhatsApp send queued for ${rows.length} contacts in ${city_filter || 'all cities'}` 
    });
  });
});

// --- Post to Facebook/Instagram ---
app.post('/api/post-social', async (req, res) => {
  const { campaign_id, platform, message, media_url } = req.body;
  // In production, this would call Facebook Graph API / Instagram API
  // For now, log the post
  db.run(`INSERT INTO social_posts (campaign_id, platform, status, posted_at) VALUES (?,?,?,CURRENT_TIMESTAMP)`,
    [campaign_id, platform, 'posted'],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ 
        success: true, 
        post_id: `post_${this.lastID}`, 
        platform, 
        message: `Posted to ${platform}` 
      });
    });
});

// --- Dashboard ---
app.get('/api/dashboard', (req, res) => {
  const stats = {};
  db.get('SELECT COUNT(*) as count FROM campaigns', [], (err, row) => { stats.totalCampaigns = row ? row.count : 0; });
  db.get('SELECT COUNT(*) as count FROM campaigns WHERE status="active"', [], (err, row) => { stats.activeCampaigns = row ? row.count : 0; });
  db.get('SELECT COUNT(*) as count FROM contacts', [], (err, row) => { stats.totalContacts = row ? row.count : 0; });
  db.get('SELECT COALESCE(SUM(sent_count),0) as total FROM campaigns', [], (err, row) => { stats.totalSent = row ? row.total : 0; });
  setTimeout(() => res.json(stats), 100);
});

app.get('/', (req, res) => {
  res.send(`
    <html>
    <head><title>Aetos Bulk Social Media</title></head>
    <body style="font-family: Arial; padding: 20px;">
      <h1>Aetos Techlabs LLP — Bulk Social Media Platform</h1>
      <p>Tata Power EZHome — South India (Ex-Kerala) Distribution</p>
      <h3>API Endpoints:</h3>
      <ul>
        <li>GET /api/health — Health check</li>
        <li>GET /api/campaigns — List campaigns</li>
        <li>POST /api/campaigns — Create campaign</li>
        <li>PUT /api/campaigns/:id — Update campaign</li>
        <li>GET /api/contacts — List contacts</li>
        <li>POST /api/contacts — Add contact</li>
        <li>POST /api/bulk-whatsapp — Bulk WhatsApp send</li>
        <li>POST /api/post-social — Post to FB/Instagram</li>
        <li>GET /api/dashboard — Dashboard stats</li>
      </ul>
    </body>
    </html>
  `);
});

// ==================== CRON JOBS ====================
// Daily campaign check at 8 AM
cron.schedule('0 8 * * *', () => {
  console.log('Checking scheduled campaigns...');
  db.all(`SELECT * FROM campaigns WHERE status='scheduled' AND scheduled_at <= datetime('now')`, [], (err, rows) => {
    if (err) return;
    rows.forEach(c => {
      console.log(`Campaign ready to send: ${c.name} (${c.platform})`);
    });
  });
});

app.listen(PORT, () => {
  console.log(`Aetos Bulk Social Media running on http://localhost:${PORT}`);
});