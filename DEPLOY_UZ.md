# ARKO-WEB — ishga tushirish bo'yicha to'liq yo'riqnoma

Tizim 3 qismdan iborat:

| Qism | Qayerda | Vazifasi |
|---|---|---|
| **MongoDB** | Railway | Barcha ma'lumotlar (ishchilar, adreslar, ish kunlari, WhatsApp sessiyasi) |
| **Backend** (`/backend`) | Railway | API, WhatsApp bot, OpenAI, PDF, haftalik hisobot — 24/7 ishlaydi |
| **Frontend** (`/frontend`) | Vercel | Sayt: ishchilar ilovasi (`/`) va admin panel (`/admin`) |

Saytdagi manzillar:
- `https://SIZNING-SAYT.vercel.app/` — **ishchilar** (telefon + PIN bilan kiradi, telefonga ilova qilib o'rnatadi)
- `https://SIZNING-SAYT.vercel.app/admin` — **admin** (siz). WhatsApp QR kod: **Admin → WhatsApp ulash (QR)**

Bir marta kirgandan keyin sessiya saqlanadi — "Chiqish" (Uitloggen) bosilmaguncha qayta so'ramaydi.

---

## 0. Oldindan tayyorlab qo'ying

1. **GitHub** akkaunt — https://github.com
2. **Railway** akkaunt — https://railway.com (GitHub bilan kiring). 24/7 ishlashi uchun **Hobby plan ($5/oy)** kerak.
3. **Vercel** akkaunt — https://vercel.com (GitHub bilan kiring). Eslatma: bepul Hobby plan rasman faqat notijorat (shaxsiy) loyihalar uchun; firma uchun Vercel **Pro** tavsiya etiladi.
4. **OpenAI API kaliti** — https://platform.openai.com/api-keys (balansga ozgina pul qo'ying, gpt-4o-mini juda arzon).
5. **Bot uchun alohida telefon raqam** — WhatsApp o'rnatilgan, ish guruhiga qo'shilgan. Shaxsiy raqamingizni ishlatmang.
6. Kompyuterda **Git** o'rnatilgan (bor).

---

## 1. Kodni GitHub'ga yuklash

Kod kompyuteringizda allaqachon git commit qilingan. Faqat GitHub'ga yuborish qoldi.

1. https://github.com/new oching → **Repository name**: `arko-web` → **Private** ni tanlang → README qo'shMANG → **Create repository**.
2. PowerShell'da (repo manzilini o'zingiznikiga almashtiring):

```powershell
cd "C:\Users\QWERTY\Desktop\arko web"
```
```powershell
git remote add origin https://github.com/SIZNING-LOGIN/arko-web.git
```
```powershell
git push -u origin main
```

Birinchi marta GitHub login oynasi chiqadi — brauzerda tasdiqlang.

> `.env` fayllar GitHub'ga yuklanmaydi (`.gitignore`da). Parollar va kalitlar faqat Railway/Vercel sozlamalarida turadi.

---

## 2. Railway: MongoDB + Backend

### 2.1 Loyiha va MongoDB
1. https://railway.com/new → **Deploy from GitHub repo** → `arko-web` ni tanlang (birinchi marta GitHub ruxsatini so'raydi).
2. Yaratilgan servis nomini **backend** qiling (servis → Settings → Service Name).
3. Loyiha ichida **+ Create** (yoki **New**) → **Database** → **MongoDB**. Servis nomi `MongoDB` bo'lib qoladi.

### 2.2 Backend sozlamalari
`backend` servisi → **Settings**:
- **Root Directory**: `/backend`
- **Config-as-code → Railway Config File**: `/backend/railway.json` (Dockerfile bilan build, health check, 1 nusxa)
- **Replicas: 1** bo'lishi SHART (2 ta bo'lsa WhatsApp bir-birini uzib yuboradi).

### 2.3 Backend o'zgaruvchilari
`backend` → **Variables** → **Raw Editor** ga quyidagini qo'ying va qiymatlarni o'zgartiring:

```env
NODE_ENV=production
PORT=4000
MONGO_URL=${{MongoDB.MONGO_URL}}
MONGO_DB_NAME=arko
JWT_SECRET=BU_YERGA_64_BELGILI_TASODIFIY_MATN
ADMIN_NAME=Admin
ADMIN_PHONE=06XXXXXXXX
ADMIN_PASSWORD=KAMIDA_8_BELGILI_PAROL
MANAGER_PHONE=316XXXXXXXX
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
NOMINATIM_USER_AGENT=ARKO-WEB/1.0 (sizning-email-yoki-sayt)
TIMEZONE=Europe/Amsterdam
GEOFENCE_RADIUS_M=200
WA_SESSION_ID=arko-main
```

`JWT_SECRET` yaratish (PowerShell):
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

- `ADMIN_PHONE` / `ADMIN_PASSWORD` — `/admin` ga kirish uchun. Admin hisobi birinchi ishga tushganda bir marta yaratiladi.
- `MANAGER_PHONE` — PDF hisobotlar va Extra xabarlari keladigan WhatsApp raqam (keyin admin panelda ham o'zgartirsa bo'ladi).
- `GOOGLE_MAPS_API_KEY` — ixtiyoriy. Bo'lmasa bepul OpenStreetMap ishlatiladi.

### 2.4 Backend domeni
`backend` → **Settings → Networking → Generate Domain** → port so'rasa `4000`. Natija masalan: `https://arko-backend-production.up.railway.app`

**Tekshirish:** brauzerda `https://...up.railway.app/api/health` oching → `{"ok":true,"db":"up",...}` chiqishi kerak.

Agar chiqmasa: `backend` → **Deployments** → oxirgi deploy → **View Logs** — xato o'sha yerda yoziladi.

---

## 3. Vercel: Frontend (sayt)

1. https://vercel.com/new → GitHub'dan `arko-web` → **Import**.
2. **Root Directory** → **Edit** → `frontend` ni tanlang. Framework avtomatik **Next.js** bo'ladi.
3. **Environment Variables**:
   - `BACKEND_URL` = 2.4-qadamdagi Railway manzili, oxirida `/` va `/api` YO'Q. Masalan: `https://arko-backend-production.up.railway.app`
4. **Deploy**. 1–2 daqiqada `https://arko-web-xxxx.vercel.app` tayyor bo'ladi.

> `BACKEND_URL`ni keyin o'zgartirsangiz: Vercel → Deployments → ⋯ → **Redeploy** qiling (u build vaqtida o'qiladi).

O'z domeningiz bo'lsa (masalan `arko.nl`): Vercel → Project → **Settings → Domains** → qo'shing va ko'rsatilgan DNS yozuvlarini domen sotuvchingizda kiriting.

---

## 4. WhatsApp'ni ulash (QR kod)

1. `https://SIZNING-SAYT.vercel.app/admin` → `ADMIN_PHONE` + `ADMIN_PASSWORD` bilan kiring.
2. Chap menyu → **WhatsApp ulash (QR)**. Bir necha soniyada QR kod chiqadi.
3. **Bot telefonida**: WhatsApp → Sozlamalar (⋮) → **Bog'langan qurilmalar** → **Qurilma ulash** → QR kodni skanerlang.
4. "Ulangan ✅" chiqadi. Sessiya MongoDB'da saqlanadi — Railway qayta ishga tushsa ham uzilmaydi.
5. **Instellingen & AI** sahifasida:
   - **Planningsgroep** — menejer reja yozadigan guruhni tanlang.
   - **WhatsApp-nummer manager** — saqlang, keyin **Testbericht naar manager** bosing → menejerga test xabar kelishi kerak.
6. AI'ni tekshirish: shu sahifadagi matn maydoniga reja yozib **Test** bosing (hech narsa saqlanmaydi).

---

## 5. Ishchilarni qo'shish va telefonga o'rnatish

1. Admin → **Schilders & rooster** → **Nieuwe schilder**: ism, **WhatsApp'dagi laqablari** (menejer guruhda qanday yozsa: "Burak", "Bürak"), telefon, 4–6 xonali PIN, kunlik stavka (€), mashinasi bormi.
2. Har bir ishchiga yuboring: sayt manzili (`https://SIZNING-SAYT.vercel.app`), telefon raqami va PIN.
3. Ishchi telefonida o'rnatish (Play Market kerak emas):
   - **Android (Chrome)**: saytni oching → pastdagi **"Telefonga o'rnatish"** tugmasi, yoki ⋮ menyu → **Ilovani o'rnatish / Bosh ekranga qo'shish**.
   - **iPhone (Safari)**: saytni oching → **Ulashish ⬆️** → **Bosh ekranga qo'shish (Add to Home Screen)**.
   - Bosh ekranda "ARKO" ikonkasi paydo bo'ladi, oddiy ilovadek ochiladi.
4. Bir marta kirgandan keyin ilova qayta login so'ramaydi (ishchi "Chiqish" bosmaguncha).

Admin ham `/admin` ni telefonga xuddi shunday o'rnatishi mumkin.

---

## 6. Kundalik ish jarayoni

1. Menejer kechqurun guruhga yozadi:
   ```
   Burak Mehmet
   Populierenkade 4
   Wormerveer
   ```
   → AI ertangi kunga rejalashtiradi, adres xaritada chiqadi, menejerga tasdiq xabari keladi.
   (Soat 12:00 dan keyin yozilgan reja — ertangi kun uchun, ertalab yozilgani — bugun uchun. "yarın / morgen / pazartesi" kabi so'zlarni ham tushunadi.)
2. Ishchi ish joyida **GPS Check-In** bosadi (200 m ichida bo'lishi kerak), mashina bilan kelgan bo'lsa belgilaydi (+€50).
3. Kech qolsa **Extra +0.5 / +1.0** so'raydi → menejerga WhatsApp xabar + dashboardda chiqadi → **Tasdiqlash / O'zgartirish / Rad etish**.
4. Har yakshanba 20:00 da haftalik PDF hisobot menejer WhatsApp'iga avtomatik keladi.
5. Hisobotlar: Admin → **Rapporten** (ishchi bo'yicha / adres bo'yicha / kunlik), PDF yuklab olish yoki WhatsApp'ga yuborish.

---

## 7. Muammolar va yechimlar

| Muammo | Yechim |
|---|---|
| `/api/health` ochilmaydi | Railway → backend → Deployments → Logs. Ko'pincha `JWT_SECRET` qisqa (32+ belgi kerak) yoki `MONGO_URL` noto'g'ri. |
| Saytda "Geen verbinding met de server" | Vercel'dagi `BACKEND_URL` noto'g'ri → to'g'rilab **Redeploy**. |
| Admin login ishlamaydi | `ADMIN_PHONE`/`ADMIN_PASSWORD` birinchi deploydan OLDIN qo'yilgan bo'lishi kerak edi. Keyin qo'shgan bo'lsangiz: backend'ni **Restart** qiling (admin yo'q bo'lsa yaratiladi). |
| QR kod chiqmaydi | WhatsApp ulash sahifasida **Qayta ulash** bosing; Railway logs'ni tekshiring. |
| WhatsApp tez-tez uziladi | Backend **Replicas = 1** ekanini tekshiring. Bot raqami boshqa kompyuterda WhatsApp Web'ga ulanganmi — 4 tadan ortiq qurilma bo'lmasin. |
| Guruh xabarlari ishlanmaydi | Guruh tanlanganmi, `OPENAI_API_KEY` to'g'rimi, OpenAI balansi bormi — **Instellingen & AI**dagi "Laatste verwerkte berichten" ro'yxatida xato yoziladi. |
| Adres xaritada yo'q / check-in bo'lmaydi | Admin → **Adressen** → adresni tahrirlang yoki koordinatalarni qo'lda kiriting (Google Maps'da o'ng tugma → koordinatalarni nusxalash). |
| Ishchi "200 m dan uzoqdasiz" deydi | Telefon GPS'i yoqilganmi, tashqarida turibdimi. Zarur bo'lsa dashboard'da **Check-in** tugmasi bilan qo'lda belgilang. |
| PDF'da ş, ğ, ı harflari s, g, i bo'lib chiqadi | DejaVuSans.ttf faylini `backend/fonts/` ga qo'yib, Dockerfile'ga `COPY fonts ./fonts` qo'shing va `PDF_FONT_PATH=/app/fonts/DejaVuSans.ttf` o'rnating. |

---

## 8. Kodni yangilash

Kompyuterda o'zgartirgandan keyin:
```powershell
cd "C:\Users\QWERTY\Desktop\arko web"
```
```powershell
git add -A
```
```powershell
git commit -m "O'zgarish tavsifi"
```
```powershell
git push
```
Railway va Vercel o'zlari avtomatik qayta deploy qiladi. WhatsApp sessiyasi saqlanib qoladi.
