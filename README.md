# InstaPrem — Railway uchun tayyorlangan Node.js loyiha

## Muhim xavfsizlik

Sayt Instagram username'ni qabul qiladi, lekin Instagram parolini so'ramaydi va saqlamaydi. Foydalanuvchi hisobiga kirish uchun faqat shu saytga tegishli alohida parol yaratadi. Instagram parolini hech qachon uchinchi tomon saytiga kiritmang.

## Lokal ishga tushirish

Node.js 20+ kerak.

```bash
npm install
```

PowerShell:

```powershell
$env:SESSION_SECRET="uzun-tasodifiy-maxfiy-kalit"
$env:ADMIN_LOGIN="instaboss"
$env:ADMIN_PASSWORD="kuchli-va-takrorlanmas-admin-parol"
$env:DATA_DIR="./data"
npm start
```

Sayt: `http://localhost:3000`  
Admin: `http://localhost:3000/admin/login`

## Railway deploy

1. Loyihani GitHub repository'ga yuklang.
2. Railway'da **New Project → Deploy from GitHub Repo** orqali repository'ni ulang.
3. Railway service → **Variables** bo'limida quyidagilarni yarating:
   - `SESSION_SECRET` — uzun, tasodifiy va maxfiy qiymat.
   - `ADMIN_LOGIN` — admin login.
   - `ADMIN_PASSWORD` — kuchli admin paroli.
   - `DATA_DIR` — `/data`.
   - `NODE_ENV` — `production`.
4. Railway service → **Volumes** → **Add Volume**. Mount path sifatida aynan `/data` kiriting.
5. Deploy tugagach, **Settings → Networking → Generate Domain** orqali public domen yarating.
6. Saytni ochib `/admin/login` orqali admin sifatida kiring.

`railway.toml` start command va healthcheck sozlamalarini beradi. Railway `PORT` qiymatini avtomatik beradi; server `0.0.0.0` manzilida tinglaydi.

## Saqlash haqida

JSON ma'lumotlar `/data/db.json` ichida saqlanadi. Railway Volume ulanmasa, deploy yoki restart paytida ma'lumotlar yo'qolishi mumkin. Volume mount path va `DATA_DIR` bir xil — `/data` bo'lishi shart.

## Eski versiyadan yangilash

Eski versiyada Instagram parollari saqlangan bo'lishi mumkin. Yangi kod ularni xotiraga o'qiganda olib tashlaydi va endi yangi buyurtmalarga qo'shmaydi. Eski hisoblarda sayt paroli bo'lmagani uchun foydalanuvchilar qayta ro'yxatdan o'tishlari kerak. Eski `data/db.json` faylini ommaga ulashmang.

## Eslatma

Hozirgi loyiha buyurtmalarni admin qo'lda tasdiqlashiga asoslangan. Premium holati saytdagi ichki status bo'lib, Instagram tomonidan avtomatik tarzda obuna berilishini anglatmaydi. Haqiqiy to'lov provayderi va xizmat integratsiyasi alohida ishlab chiqilishi kerak.
