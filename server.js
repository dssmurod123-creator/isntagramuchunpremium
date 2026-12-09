const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const path = require('path');
const { load, save, log, refreshExpirations, seedAdmin } = require('./db');

const app = express();
app.set('trust proxy', 1);

// Railway healthcheck: bazaga tegmaydi, tez javob beradi
app.get('/healthz', (req, res) => res.status(200).send('ok'));
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) throw new Error('SESSION_SECRET environment variable is required');

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }
}));

// Har bir so'rovda premium muddatlarini tekshirib turamiz
app.use((req, res, next) => {
  const db = load();
  refreshExpirations(db);
  seedAdmin(db);
  next();
});

const TARIFLAR = {
  kunlik: { nomi: '1 kunlik', narx: 5000, kunlar: 1 },
  oylik: { nomi: '1 oylik', narx: 50000, kunlar: 30 }
};

function fmt(n) {
  return Number(n).toLocaleString('ru-RU').replace(/,/g, ' ');
}

function layout(title, body, opts = {}) {
  const nav = opts.user
    ? `<div class="navlinks">
        <span class="muted">${opts.user.isAdmin ? 'Admin: ' + opts.user.login : opts.user.ism}</span>
        <a class="btn btn-ghost" href="/logout">Chiqish</a>
      </div>`
    : `<div class="navlinks">
        <a href="/login">Kirish</a>
        <a class="btn btn-primary" href="/register">Ro'yxatdan o'tish</a>
      </div>`;
  return `<!doctype html>
<html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} - InstaPrem</title>
<link rel="stylesheet" href="/style.css?v=original-20261207"></head>
<body>
<div class="bg-glow"></div>
<div class="wrap">
<nav><a class="logo" href="/">Insta<span>Prem</span></a>${nav}</nav>
${body}
<footer class="site-footer muted">&copy; InstaPrem ${new Date().getFullYear()} ${opts.user ? '' : '&middot; <a href="/admin/login">Admin kirish</a>'}</footer>
</div>
</body></html>`;
}

function flash(msg) {
  return msg ? `<div class="flash">${msg}</div>` : '';
}

function requireLogin(req, res, next) {
  const db = load();
  if (!req.session.userId) return res.redirect('/login');
  const user = db.users.find(u => u.id === req.session.userId && !u.isAdmin);
  if (!user) return res.redirect('/login');
  req.currentUser = user;
  next();
}

function requireAdmin(req, res, next) {
  const db = load();
  if (!req.session.userId) return res.redirect('/admin/login');
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user || !user.isAdmin) return res.status(403).send(layout('Ruxsat yoq', '<div class="card center"><h2>Sizda ruxsat yoq</h2><a class="btn btn-primary" href="/">Bosh sahifaga</a></div>'));
  req.currentUser = user;
  next();
}

// ---------- BOSH SAHIFA ----------
app.get('/', (req, res) => {
  const body = `
  <section style="padding:60px 0 40px">
    <div class="badge badge-ok">Tez va xavfsiz</div>
    <h1 style="font-size:46px;max-width:620px;margin:16px 0">Instagram Premium xizmatlari bir joyda</h1>
    <p class="muted" style="font-size:16px;max-width:520px">Ro'yxatdan o'ting, tarifni tanlang va buyurtmangiz holatini shaxsiy panelingizda kuzating.</p>
    <a class="btn btn-primary" href="/register">Boshlash</a>
  </section>
  <div class="grid3">
    <div class="card"><div class="muted">Boshlang'ich</div><div class="big">${fmt(TARIFLAR.kunlik.narx)} so'm</div><div class="muted">1 kunlik premium</div></div>
    <div class="card" style="border-color:#FF4D88"><div class="muted" style="color:#FF4D88">Eng ommabop</div><div class="big">${fmt(TARIFLAR.oylik.narx)} so'm</div><div class="muted">1 oylik premium</div></div>
    <div class="card"><div class="muted">Qanday ishlaydi</div><div class="muted" style="margin-top:10px">1. Ro'yxatdan o'ting<br>2. Tarif tanlang<br>3. To'lovni amalga oshiring<br>4. Premium faollashadi</div></div>
  </div>`;
  res.send(layout('Bosh sahifa', body, { user: req.session.userId ? load().users.find(u => u.id === req.session.userId) : null }));
});

// ---------- RO'YXATDAN O'TISH ----------
app.get('/register', (req, res) => {
  const err = req.query.err;
  const body = `<div class="card auth-card">
    <div class="eyebrow">YANGI HISOB</div><h2>Ro'yxatdan o'tish</h2>
    <p class="muted">Instagram username va faqat ushbu sayt uchun yangi parol yarating. Instagram parolingizni kiritmang.</p>
    ${flash(err)}
    <form method="post" action="/register">
      <label>Ism</label><input name="ism" required autofocus autocomplete="given-name">
      <label>Familiya</label><input name="familiya" required autocomplete="family-name">
      <label>Instagram username</label><input name="instaLogin" required placeholder="@username" autocomplete="username">
      <label>Sayt paroli</label><input type="password" name="password" required minlength="8" autocomplete="new-password">
      <button class="btn btn-primary" style="margin-top:18px;width:100%">Hisob yaratish</button>
    </form>
    <p class="muted" style="margin-top:14px">Hisobingiz bormi? <a href="/login">Kirish</a></p>
  </div>`;
  res.send(layout("Ro'yxatdan o'tish", body));
});

app.post('/register', (req, res) => {
  const { ism, familiya, instaLogin, password } = req.body;
  if (!ism || !familiya || !instaLogin || !password || password.length < 8) {
    return res.redirect('/register?err=' + encodeURIComponent('Barcha maydonlarni to\'ldiring. Sayt paroli kamida 8 belgidan iborat bo\'lsin.'));
  }
  const db = load();
  const normalizedLogin = instaLogin.trim().replace(/^@/, '').toLowerCase();
  if (db.users.find(u => !u.isAdmin && (u.instaLogin || '').toLowerCase().replace(/^@/, '') === normalizedLogin)) {
    return res.redirect('/register?err=' + encodeURIComponent('Bu username allaqachon ro\'yxatdan o\'tgan'));
  }
  const user = {
    id: uuid(), ism: ism.trim(), familiya: familiya.trim(), instaLogin: '@' + normalizedLogin,
    passwordHash: bcrypt.hashSync(password, 12), isAdmin: false,
    royxatdanOtganVaqt: new Date().toISOString(), oxirgiKirish: new Date().toISOString()
  };
  db.users.push(user);
  log(db, `Yangi foydalanuvchi ro'yxatdan o'tdi: ${user.ism} ${user.familiya} (${user.instaLogin})`);
  save(db);
  req.session.userId = user.id;
  res.redirect('/dashboard');
});

app.get('/login', (req, res) => {
  const err = req.query.err;
  const body = `<div class="card auth-card">
    <div class="eyebrow">XUSH KELIBSIZ</div><h2>Hisobga kirish</h2>
    ${flash(err)}
    <form method="post" action="/login">
      <label>Instagram username</label><input name="instaLogin" required placeholder="@username" autofocus autocomplete="username">
      <label>Sayt paroli</label><input type="password" name="password" required autocomplete="current-password">
      <button class="btn btn-primary" style="margin-top:18px;width:100%">Kirish</button>
    </form>
    <p class="muted" style="margin-top:14px">Hisobingiz yo'qmi? <a href="/register">Ro'yxatdan o'tish</a></p>
  </div>`;
  res.send(layout('Kirish', body));
});

app.post('/login', (req, res) => {
  const { instaLogin, password } = req.body;
  const db = load();
  const normalizedLogin = (instaLogin || '').trim().replace(/^@/, '').toLowerCase();
  const user = db.users.find(u => !u.isAdmin && (u.instaLogin || '').toLowerCase().replace(/^@/, '') === normalizedLogin);
  if (!user || !user.passwordHash || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return res.redirect('/login?err=' + encodeURIComponent("Username yoki sayt paroli noto'g'ri. Eski hisoblar uchun qayta ro'yxatdan o'tish talab qilinadi."));
  }
  user.oxirgiKirish = new Date().toISOString();
  log(db, `Kirish: ${user.ism} ${user.familiya} (${user.instaLogin})`);
  save(db);
  req.session.userId = user.id;
  res.redirect('/dashboard');
});

// ---------- ADMIN KIRISH (alohida login/parol) ----------
app.get('/admin/login', (req, res) => {
  const err = req.query.err;
  const body = `<div class="card auth-card">
    <h2>Admin panel</h2>
    <p class="muted" style="margin-top:-4px">Faqat administrator uchun.</p>
    ${flash(err)}
    <form method="post" action="/admin/login">
      <label>Login</label><input name="login" required autofocus>
      <label>Parol</label><input type="password" name="parol" required>
      <button class="btn btn-primary" style="margin-top:18px;width:100%">Kirish</button>
    </form>
  </div>`;
  res.send(layout('Admin kirish', body));
});

app.post('/admin/login', (req, res) => {
  const { login, parol } = req.body;
  const db = load();
  const admin = db.users.find(u => u.isAdmin && u.login === login);
  if (!admin || !bcrypt.compareSync(parol || '', admin.parolHash)) {
    return res.redirect('/admin/login?err=' + encodeURIComponent("Login yoki parol noto'g'ri"));
  }
  admin.oxirgiKirish = new Date().toISOString();
  log(db, `Admin tizimga kirdi: ${admin.login}`);
  save(db);
  req.session.userId = admin.id;
  res.redirect('/admin');
});

app.get('/logout', (req, res) => {
  const db = load();
  const user = db.users.find(u => u.id === req.session.userId);
  const wasAdmin = user && user.isAdmin;
  if (user) log(db, user.isAdmin ? `Admin chiqdi: ${user.login}` : `Chiqdi: ${user.ism} ${user.familiya}`);
  save(db);
  req.session.destroy(() => res.redirect(wasAdmin ? '/admin/login' : '/'));
});

// ---------- FOYDALANUVCHI PANELI ----------
function sidebarUser(active) {
  const items = [
    ['/dashboard', 'Bosh sahifa'],
    ['/dashboard#buyurtma', 'Yangi buyurtma'],
  ];
  return `<aside>${items.map(([href, name]) => `<a href="${href}" class="${active === name ? 'active' : ''}">${name}</a>`).join('')}</aside>`;
}

app.get('/dashboard', requireLogin, (req, res) => {
  const db = load();
  const myOrders = db.orders.filter(o => o.userId === req.currentUser.id).sort((a, b) => new Date(b.yaratilgan) - new Date(a.yaratilgan));
  const activeOrder = myOrders.find(o => o.status === 'faol');
  const err = req.query.err;

  const statusBadge = (s) => ({
    kutilmoqda: '<span class="badge badge-wait">To\'lov kutilmoqda</span>',
    faol: '<span class="badge badge-ok">Faol</span>',
    tugagan: '<span class="badge badge-end">Tugagan</span>',
    bekor: '<span class="badge badge-cancel">Bekor qilindi</span>'
  }[s] || s);

  const ordersRows = myOrders.length ? myOrders.map(o => `
    <tr>
      <td>#${o.id.slice(0, 6)}</td>
      <td>${o.tarifNomi}</td>
      <td>${fmt(o.narx)} so'm</td>
      <td>${statusBadge(o.status)}</td>
      <td class="muted">${o.tugaydi ? new Date(o.tugaydi).toLocaleString('uz-UZ') : '-'}</td>
    </tr>`).join('') : `<tr><td colspan="5" class="muted">Hali buyurtma yoq</td></tr>`;

  const body = `
  <div class="sidebar-layout">
    ${sidebarUser('Bosh sahifa')}
    <main>
      <h1>Salom, ${req.currentUser.ism}</h1>
      <p class="muted" style="margin-top:-8px">Instagram: ${req.currentUser.instaLogin}</p>
      ${flash(err)}
      <div class="grid3" style="margin:20px 0">
        <div class="card"><div class="muted">Premium holati</div><div class="big">${activeOrder ? 'Faol' : 'Yoq'}</div>${activeOrder ? `<div class="muted">Tugash: ${new Date(activeOrder.tugaydi).toLocaleString('uz-UZ')}</div>` : ''}</div>
        <div class="card"><div class="muted">Jami buyurtmalar</div><div class="big">${myOrders.length}</div></div>
        <div class="card"><div class="muted">Jami to'langan</div><div class="big">${fmt(myOrders.filter(o => o.status === 'faol' || o.status === 'tugagan').reduce((s, o) => s + o.narx, 0))} so'm</div></div>
      </div>

      <div class="card" id="buyurtma">
        <h3>Premium sotib olish</h3>
        <p class="muted">Xizmat <b>${req.currentUser.instaLogin}</b> hisobiga ulanadi. Tarifni tanlang:</p>
        <form method="post" action="/order">
          <label>Tarif</label>
          <select name="tarif">
            <option value="kunlik">1 kunlik - ${fmt(TARIFLAR.kunlik.narx)} so'm</option>
            <option value="oylik">1 oylik - ${fmt(TARIFLAR.oylik.narx)} so'm</option>
          </select>
          <button class="btn btn-primary" style="margin-top:18px">Buyurtma berish</button>
        </form>
        <p class="muted" style="margin-top:12px">Buyurtma yuborilgach, to'lovni admin tasdiqlagandan so'ng premium avtomatik faollashadi.</p>
      </div>

      <div class="card">
        <h3>Buyurtmalarim</h3>
        <table><tr><th>ID</th><th>Tarif</th><th>Narx</th><th>Holat</th><th>Tugash vaqti</th></tr>${ordersRows}</table>
      </div>
    </main>
  </div>`;
  res.send(layout('Foydalanuvchi paneli', body, { user: req.currentUser }));
});

app.post('/order', requireLogin, (req, res) => {
  const { tarif } = req.body;
  if (!TARIFLAR[tarif]) {
    return res.redirect('/dashboard?err=' + encodeURIComponent("Tarifni tanlang"));
  }
  const db = load();
  const t = TARIFLAR[tarif];
  const order = {
    id: uuid(),
    userId: req.currentUser.id,
    instaLogin: req.currentUser.instaLogin,
    tarif, tarifNomi: t.nomi, narx: t.narx, kunlar: t.kunlar,
    status: 'kutilmoqda',
    yaratilgan: new Date().toISOString(),
    boshlandi: null,
    tugaydi: null
  };
  db.orders.push(order);
  log(db, `${req.currentUser.ism} ${req.currentUser.familiya} yangi buyurtma berdi: ${t.nomi} (${req.currentUser.instaLogin})`);
  save(db);
  res.redirect('/dashboard');
});

// ---------- ADMIN PANEL ----------
function sidebarAdmin(active) {
  const items = [['/admin', 'Dashboard'], ['/admin/users', 'Foydalanuvchilar'], ['/admin/logs', 'Jurnal']];
  return `<aside><div class="muted" style="padding:0 14px 14px">Admin panel</div>${items.map(([href, name]) => `<a href="${href}" class="${active === name ? 'active' : ''}">${name}</a>`).join('')}</aside>`;
}

app.get('/admin', requireAdmin, (req, res) => {
  const db = load();
  const orders = [...db.orders].sort((a, b) => new Date(b.yaratilgan) - new Date(a.yaratilgan));
  const pending = orders.filter(o => o.status === 'kutilmoqda').length;
  const active = orders.filter(o => o.status === 'faol').length;
  const income = orders.filter(o => o.status === 'faol' || o.status === 'tugagan').reduce((s, o) => s + o.narx, 0);

  const statusBadge = (s) => ({
    kutilmoqda: '<span class="badge badge-wait">Kutilmoqda</span>',
    faol: '<span class="badge badge-ok">Faol</span>',
    tugagan: '<span class="badge badge-end">Tugagan</span>',
    bekor: '<span class="badge badge-cancel">Bekor</span>'
  }[s] || s);

  const rows = orders.map(o => {
    const u = db.users.find(x => x.id === o.userId) || {};
    const actions = o.status === 'kutilmoqda'
      ? `<form method="post" action="/admin/order/${o.id}/confirm" style="display:inline"><button class="btn btn-primary" style="padding:6px 12px;font-size:12px">Tasdiqlash</button></form>
         <form method="post" action="/admin/order/${o.id}/reject" style="display:inline;margin-left:6px"><button class="btn btn-danger" style="padding:6px 12px;font-size:12px">Rad etish</button></form>`
      : `<span class="muted">-</span>`;
    return `<tr>
      <td>#${o.id.slice(0, 6)}</td>
      <td>${u.ism || '-'} ${u.familiya || ''}</td>
      <td>${o.instaLogin}</td>
      <td>${o.tarifNomi}</td>
      <td>${fmt(o.narx)} so'm</td>
      <td>${statusBadge(o.status)}</td>
      <td class="muted">${o.tugaydi ? new Date(o.tugaydi).toLocaleString('uz-UZ') : '-'}</td>
      <td>${actions}</td>
    </tr>`;
  }).join('') || `<tr><td colspan="8" class="muted">Buyurtmalar yoq</td></tr>`;

  const body = `
  <div class="sidebar-layout">
    ${sidebarAdmin('Dashboard')}
    <main>
      <h1>Dashboard</h1>
      <div class="grid4" style="margin:20px 0">
        <div class="card"><div class="muted">Foydalanuvchilar</div><div class="big">${db.users.filter(u => !u.isAdmin).length}</div></div>
        <div class="card"><div class="muted">Kutilayotgan</div><div class="big">${pending}</div></div>
        <div class="card"><div class="muted">Faol premium</div><div class="big">${active}</div></div>
        <div class="card"><div class="muted">Jami tushum</div><div class="big">${fmt(income)} so'm</div></div>
      </div>
      <div class="card">
        <h3>Barcha buyurtmalar</h3>
        <table><tr><th>ID</th><th>Foydalanuvchi</th><th>Instagram</th><th>Tarif</th><th>Narx</th><th>Holat</th><th>Tugash</th><th>Amal</th></tr>${rows}</table>
      </div>
    </main>
  </div>`;
  res.send(layout('Admin dashboard', body, { user: req.currentUser }));
});

app.post('/admin/order/:id/confirm', requireAdmin, (req, res) => {
  const db = load();
  const order = db.orders.find(o => o.id === req.params.id);
  if (order && order.status === 'kutilmoqda') {
    const now = new Date();
    const end = new Date(now.getTime() + order.kunlar * 24 * 60 * 60 * 1000);
    order.status = 'faol';
    order.boshlandi = now.toISOString();
    order.tugaydi = end.toISOString();
    log(db, `Admin to'lovni tasdiqladi: buyurtma #${order.id} (${order.tarifNomi}) - premium ${end.toLocaleString('uz-UZ')} gacha faol`);
    save(db);
  }
  res.redirect('/admin');
});

app.post('/admin/order/:id/reject', requireAdmin, (req, res) => {
  const db = load();
  const order = db.orders.find(o => o.id === req.params.id);
  if (order && order.status === 'kutilmoqda') {
    order.status = 'bekor';
    log(db, `Admin buyurtmani rad etdi: #${order.id}`);
    save(db);
  }
  res.redirect('/admin');
});

app.get('/admin/users', requireAdmin, (req, res) => {
  const db = load();
  const rows = db.users.filter(u => !u.isAdmin).map(u => {
    const userOrders = db.orders.filter(o => o.userId === u.id);
    const activeOrd = userOrders.find(o => o.status === 'faol');
    return `<tr>
      <td>${u.ism} ${u.familiya}</td>
      <td>${u.instaLogin}</td>
      <td class="muted">${new Date(u.royxatdanOtganVaqt).toLocaleString('uz-UZ')}</td>
      <td class="muted">${u.oxirgiKirish ? new Date(u.oxirgiKirish).toLocaleString('uz-UZ') : '-'}</td>
      <td>${userOrders.length}</td>
      <td>${activeOrd ? '<span class="badge badge-ok">Faol premium</span>' : '<span class="badge badge-end">Yoq</span>'}</td>
    </tr>`;
  }).join('') || `<tr><td colspan="6" class="muted">Foydalanuvchilar yoq</td></tr>`;

  const body = `
  <div class="sidebar-layout">
    ${sidebarAdmin('Foydalanuvchilar')}
    <main>
      <h1>Foydalanuvchilar</h1>
      <div class="card">
        <table><tr><th>Ism Familiya</th><th>Instagram</th><th>Ro'yxatdan o'tgan</th><th>Oxirgi kirish</th><th>Buyurtmalar soni</th><th>Premium</th></tr>${rows}</table>
      </div>
    </main>
  </div>`;
  res.send(layout('Foydalanuvchilar', body, { user: req.currentUser }));
});

app.get('/admin/logs', requireAdmin, (req, res) => {
  const db = load();
  const rows = db.logs.slice(0, 300).map(l => `<tr><td class="muted">${new Date(l.time).toLocaleString('uz-UZ')}</td><td>${l.text}</td></tr>`).join('') || `<tr><td colspan="2" class="muted">Jurnal bosh</td></tr>`;
  const body = `
  <div class="sidebar-layout">
    ${sidebarAdmin('Jurnal')}
    <main>
      <h1>Faoliyat jurnali</h1>
      <p class="muted">Kim ro'yxatdan o'tgani, kirgani va nima qilgani shu yerda ko'rinadi.</p>
      <div class="card"><table><tr><th>Vaqt</th><th>Hodisa</th></tr>${rows}</table></div>
    </main>
  </div>`;
  res.send(layout('Jurnal', body, { user: req.currentUser }));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`InstaPrem sayti ishga tushdi: http://0.0.0.0:${PORT}`);
  console.log('Admin panel: /admin/login');
});
