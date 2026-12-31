// Joins src/ into one file that opens with a double click: node build.js
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, 'src', f));
const parts = { LOGO: 'data:image/png;base64,' + read('logo.png').toString('base64'), ENGINE: read('engine.js').toString(), APP: read('app.js').toString() };
const out = read('page.html').toString().replace(/\{\{(\w+)\}\}/g, (_, k) => parts[k]);
fs.writeFileSync(path.join(__dirname, 'Aetos-Smart-Patient-Room-demo.html'), out);
