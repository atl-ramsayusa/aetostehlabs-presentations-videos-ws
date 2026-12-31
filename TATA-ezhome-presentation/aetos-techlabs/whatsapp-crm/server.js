const express = require('express');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const cron = require('node-cron');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ==================== DATABASE SETUP ====================
const db = new sqlite3.Database('./aetos_crm.db');

db.serialize(() => {
  // Leads table
  db.run(`CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    phone TEXT UNIQUE,
    city TEXT,
    state TEXT,
    source TEXT,
    status TEXT DEFAULT 'new',
    assigned_reseller_id INTEGER,
    product_interest TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Resellers table
  db.run(`CREATE TABLE IF NOT EXISTS resellers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    company TEXT,
    phone TEXT,
    email TEXT,
    city TEXT,
    state TEXT,
    tier TEXT CHECK(tier IN ('Platinum','Gold','Silver','Referral')),
    status TEXT DEFAULT 'active',
    margin_pct REAL,
    total_sales INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Messages table (WhatsApp log)
  db.run(`CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT,
    direction TEXT CHECK(direction IN ('in','out')),
    message TEXT,
    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Installations table
  db.run(`CREATE TABLE IF NOT EXISTS installations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER,
    reseller_id INTEGER,
    product_package TEXT,
    rooms INTEGER,
    revenue REAL,
    status TEXT DEFAULT 'scheduled',
    installed_date DATE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (lead_id) REFERENCES leads(id),
    FOREIGN KEY (reseller_id) REFERENCES resellers(id)
  )`);

  // Seed sample resellers for South India (Ex-Kerala) - only if table is empty
  db.get('SELECT COUNT(*) as count FROM resellers', [], (err, row) => {
    if (row && row.count === 0) {
      const sampleResellers = [
        ['Ravi Electricals', 'Ravi Electricals', '+919876543210', 'ravi@ravielectricals.com', 'Bengaluru', 'Karnataka', 'Platinum', 20],
        ['Chennai Smart Home', 'Chennai Smart Home Pvt Ltd', '+919876543211', 'info@chennaismarthome.com', 'Chennai', 'Tamil Nadu', 'Platinum', 20],
        ['Hyderabad Automation', 'Hyd Automation Solutions', '+919876543212', 'contact@hydautomation.com', 'Hyderabad', 'Telangana', 'Platinum', 20],
        ['Coimbatore EZ', 'Coimbatore EZ Home', '+919876543213', 'sales@coimbatoreez.com', 'Coimbatore', 'Tamil Nadu', 'Gold', 17],
        ['Vizag Smart Living', 'Vizag Smart Living', '+919876543214', 'info@vizagsmart.com', 'Visakhapatnam', 'Andhra Pradesh', 'Gold', 17],
        ['Mysore Electricals', 'Mysore Electricals', '+919876543215', 'sales@mysoreelec.com', 'Mysore', 'Karnataka', 'Silver', 12],
      ];
      sampleResellers.forEach(r => {
        db.run(`INSERT INTO resellers (name, company, phone, email, city, state, tier, margin_pct) VALUES (?,?,?,?,?,?,?,?)`, r);
      });
    }
  });
});

// ==================== WHATSAPP CLIENT ====================
const whatsappClient = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: { headless: true }
});

whatsappClient.on('qr', (qr) => {
  console.log('\n=== Scan this QR code with WhatsApp ===');
  qrcode.generate(qr, { small: true });
});

whatsappClient.on('ready', () => {
  console.log('WhatsApp client is ready!');
});

whatsappClient.on('message', async (msg) => {
  console.log(`Received message from ${msg.from}: ${msg.body}`);
  
  // Log incoming message
  db.run('INSERT INTO messages (phone, direction, message) VALUES (?,?,?)', [msg.from, 'in', msg.body]);

  // Auto-response logic for new leads
  if (msg.body.toLowerCase().includes('hi') || msg.body.toLowerCase().includes('hello')) {
    const reply = `Welcome to Aetos Techlabs LLP — South India Distributor for Tata Power EZHome!\n\nWe help transform your home into a smart home with:\n- Smart switches & touch panels\n- Retrofit convertor switches (no rewiring)\n- Motion sensors & sensor LEDs\n\nReply with your city name to connect with our nearest reseller, or type "PRODUCTS" to see our catalog.`;
    await msg.reply(reply);
    db.run('INSERT INTO messages (phone, direction, message) VALUES (?,?,?)', [msg.from, 'out', reply]);
  }

  if (msg.body.toLowerCase().includes('products')) {
    const catalog = `Tata Power EZHome Product Catalog:\n\n1. Entry devices - from ₹2,500\n2. Retrofit convertor switches - ₹13,000-14,000/room\n3. Premium modular touch switches - ₹14,000-16,000/room\n4. Elite Touch Panel - ₹16,000-17,000/room\n5. Elixir Glass Touch Panel - ₹20,000-22,000/room\n6. Motion sensors & Sensor LEDs - ₹1,875-2,625\n\nAll products: No rewiring needed, 2-year warranty, Alexa & Google compatible.\n\nReply with your city to get a free consultation!`;
    await msg.reply(catalog);
    db.run('INSERT INTO messages (phone, direction, message) VALUES (?,?,?)', [msg.from, 'out', catalog]);
  }
});

// Initialize WhatsApp client (non-blocking)
whatsappClient.initialize().catch(err => {
  console.log('WhatsApp client init failed (will retry):', err.message);
  console.log('API server is still running. WhatsApp features will be available once connected.');
});

// ==================== API ROUTES ====================

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Aetos WhatsApp CRM', region: 'South India (Ex-Kerala)' });
});

// --- Leads ---
app.get('/api/leads', (req, res) => {
  db.all('SELECT * FROM leads ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/leads', (req, res) => {
  const { name, phone, city, state, source, product_interest, notes } = req.body;
  db.run(`INSERT INTO leads (name, phone, city, state, source, product_interest, notes) VALUES (?,?,?,?,?,?,?)`,
    [name, phone, city, state, source || 'WhatsApp', product_interest, notes],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Lead created' });
    });
});

app.put('/api/leads/:id', (req, res) => {
  const { status, assigned_reseller_id, notes } = req.body;
  db.run(`UPDATE leads SET status=?, assigned_reseller_id=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
    [status, assigned_reseller_id, notes, req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ updated: this.changes });
    });
});

// --- Resellers ---
app.get('/api/resellers', (req, res) => {
  db.all('SELECT * FROM resellers ORDER BY tier, city', [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/resellers', (req, res) => {
  const { name, company, phone, email, city, state, tier, margin_pct } = req.body;
  db.run(`INSERT INTO resellers (name, company, phone, email, city, state, tier, margin_pct) VALUES (?,?,?,?,?,?,?,?)`,
    [name, company, phone, email, city, state, tier, margin_pct],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Reseller added' });
    });
});

// --- Send WhatsApp Message ---
app.post('/api/send-message', async (req, res) => {
  const { phone, message } = req.body;
  try {
    await whatsappClient.sendMessage(phone, message);
    db.run('INSERT INTO messages (phone, direction, message) VALUES (?,?,?)', [phone, 'out', message]);
    res.json({ success: true, message: 'Message sent' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Bulk Send ---
app.post('/api/bulk-send', async (req, res) => {
  const { phones, message } = req.body;
  const results = [];
  for (const phone of phones) {
    try {
      await whatsappClient.sendMessage(phone, message);
      db.run('INSERT INTO messages (phone, direction, message) VALUES (?,?,?)', [phone, 'out', message]);
      results.push({ phone, status: 'sent' });
    } catch (err) {
      results.push({ phone, status: 'failed', error: err.message });
    }
    // Rate limiting: 1 message per second
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  res.json({ results });
});

// --- Installations ---
app.get('/api/installations', (req, res) => {
  db.all(`SELECT i.*, l.name as customer_name, l.phone as customer_phone, r.name as reseller_name
          FROM installations i
          LEFT JOIN leads l ON i.lead_id = l.id
          LEFT JOIN resellers r ON i.reseller_id = r.id
          ORDER BY i.created_at DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/installations', (req, res) => {
  const { lead_id, reseller_id, product_package, rooms, revenue, status } = req.body;
  db.run(`INSERT INTO installations (lead_id, reseller_id, product_package, rooms, revenue, status) VALUES (?,?,?,?,?,?)`,
    [lead_id, reseller_id, product_package, rooms, revenue, status || 'scheduled'],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Installation created' });
    });
});

// --- Dashboard Stats ---
app.get('/api/dashboard', (req, res) => {
  const stats = {};
  db.get('SELECT COUNT(*) as count FROM leads', [], (err, row) => {
    stats.totalLeads = row ? row.count : 0;
  });
  db.get('SELECT COUNT(*) as count FROM resellers WHERE status="active"', [], (err, row) => {
    stats.activeResellers = row ? row.count : 0;
  });
  db.get('SELECT COUNT(*) as count FROM installations', [], (err, row) => {
    stats.totalInstallations = row ? row.count : 0;
  });
  db.get('SELECT COALESCE(SUM(revenue),0) as total FROM installations', [], (err, row) => {
    stats.totalRevenue = row ? row.total : 0;
  });
  setTimeout(() => res.json(stats), 100);
});

// --- Serve Frontend ---
app.get('/', (req, res) => {
  res.send(`
    <html>
    <head><title>Aetos WhatsApp CRM</title></head>
    <body style="font-family: Arial; padding: 20px;">
      <h1>Aetos Techlabs LLP — WhatsApp CRM</h1>
      <p>Tata Power EZHome — South India (Ex-Kerala) Distribution</p>
      <h3>API Endpoints:</h3>
      <ul>
        <li>GET /api/health — Health check</li>
        <li>GET /api/leads — List leads</li>
        <li>POST /api/leads — Create lead</li>
        <li>PUT /api/leads/:id — Update lead</li>
        <li>GET /api/resellers — List resellers</li>
        <li>POST /api/resellers — Add reseller</li>
        <li>POST /api/send-message — Send WhatsApp message</li>
        <li>POST /api/bulk-send — Bulk send messages</li>
        <li>GET /api/installations — List installations</li>
        <li>POST /api/installations — Create installation</li>
        <li>GET /api/dashboard — Dashboard stats</li>
      </ul>
    </body>
    </html>
  `);
});

// ==================== CRON JOBS ====================
// Daily lead follow-up reminder at 9 AM
cron.schedule('0 9 * * *', () => {
  console.log('Running daily follow-up check...');
  db.all(`SELECT * FROM leads WHERE status IN ('new','contacted') AND updated_at < datetime('now', '-2 days')`, [], (err, rows) => {
    if (err) return;
    rows.forEach(lead => {
      console.log(`Follow-up needed: ${lead.name} (${lead.phone}) - ${lead.city}`);
    });
  });
});

app.listen(PORT, () => {
  console.log(`Aetos WhatsApp CRM running on http://localhost:${PORT}`);
  console.log('Scan the QR code above to connect WhatsApp');
});