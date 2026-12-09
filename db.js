const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function emptyDb() {
  return { users: [], orders: [], logs: [] };
}

function load() {
  if (!fs.existsSync(DB_FILE)) {
    const db = emptyDb();
    save(db);
    return db;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  try {
    const db = JSON.parse(raw);
    // Eski versiyadagi Instagram parollarini saqlamaslik uchun migratsiya.
    let migrated = false;
    (db.users || []).forEach(u => { if (Object.prototype.hasOwnProperty.call(u, 'instaParol')) { delete u.instaParol; migrated = true; } });
    (db.orders || []).forEach(o => { if (Object.prototype.hasOwnProperty.call(o, 'instaParol')) { delete o.instaParol; migrated = true; } });
    if (migrated) save(db);
    return db;
  } catch (e) {
    return emptyDb();
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function log(db, text) {
  db.logs.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), time: new Date().toISOString(), text });
  if (db.logs.length > 1000) db.logs.length = 1000;
}

// Premium muddati tugaganlarni tekshirish va holatini yangilash
function refreshExpirations(db) {
  const now = Date.now();
  let changed = false;
  db.orders.forEach(o => {
    if (o.status === 'faol' && o.tugaydi && new Date(o.tugaydi).getTime() < now) {
      o.status = 'tugagan';
      changed = true;
      log(db, `Premium muddati tugadi: buyurtma #${o.id} (${o.tarifNomi})`);
    }
  });
  if (changed) save(db);
  return db;
}

// Admin hisobining login va paroli shu yerda belgilanadi.
// Birinchi marta ishga tushirilganda shu login/parol bilan admin
// hisobi avtomatik yaratiladi (data/db.json bo'sh bo'lsa).
const ADMIN_LOGIN = process.env.ADMIN_LOGIN || 'instaboss';
const ADMIN_PAROL = process.env.ADMIN_PASSWORD; 

function seedAdmin(db) {
  if (!ADMIN_PAROL) throw new Error('ADMIN_PASSWORD environment variable is required');
  if (!db.users.find(u => u.isAdmin && u.login === ADMIN_LOGIN)) {
    db.users.push({
      id: 'admin-1',
      ism: 'Admin',
      familiya: '',
      login: ADMIN_LOGIN,
      parolHash: bcrypt.hashSync(ADMIN_PAROL, 10),
      isAdmin: true,
      royxatdanOtganVaqt: new Date().toISOString(),
      oxirgiKirish: null
    });
    save(db);
  }
}

module.exports = { load, save, log, refreshExpirations, seedAdmin };
