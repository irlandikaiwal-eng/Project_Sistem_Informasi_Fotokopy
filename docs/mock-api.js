/* =====================================================================
   Sistem Informasi Jasa Fotokopy - versi GitHub Pages
   GitHub Pages hanya menyajikan file statis dan tidak dapat menjalankan
   server.js. Skrip ini menangani semua permintaan /api/* langsung di
   browser dengan aturan yang sama seperti server.js. Data disimpan di
   penyimpanan browser masing-masing pengunjung (localStorage + IndexedDB).
   Kata sandi tidak ditulis di sini; hanya hash bersalt yang disimpan.
   ===================================================================== */
(function () {
  "use strict";

  // ---------- penyimpanan aman ----------
  const memStore = {};
  const memLS = {
    getItem: k => (k in memStore ? memStore[k] : null),
    setItem: (k, v) => { memStore[k] = String(v); },
    removeItem: k => { delete memStore[k]; },
    clear: () => { Object.keys(memStore).forEach(k => delete memStore[k]); },
  };
  let LS = memLS;
  try {
    const t = "__sijf_test__";
    window.localStorage.setItem(t, "1"); window.localStorage.removeItem(t);
    LS = window.localStorage;
  } catch (e) {
    try { Object.defineProperty(window, "localStorage", { value: memLS, configurable: true }); } catch (_) {}
  }
  const DB_KEY = "sijf_pages_db_v1", SES_KEY = "sijf_pages_sessions_v1";

  // file disimpan di IndexedDB (cadangan: memori)
  const memFiles = {};
  let idb = null;
  const idbReady = new Promise(resolve => {
    try {
      const req = indexedDB.open("sijf_pages_files", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => { idb = req.result; resolve(); };
      req.onerror = () => resolve();
    } catch (e) { resolve(); }
  });
  async function putFile(key, dataUrl) {
    memFiles[key] = dataUrl; await idbReady;
    if (!idb) return;
    try { await new Promise((ok, no) => { const tx = idb.transaction("files", "readwrite"); tx.objectStore("files").put(dataUrl, key); tx.oncomplete = ok; tx.onerror = no; }); } catch (e) {}
  }
  async function getFile(key) {
    if (memFiles[key]) return memFiles[key];
    await idbReady; if (!idb) return null;
    try { return await new Promise(ok => { const r = idb.transaction("files").objectStore("files").get(key); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; }
  }

  // ---------- hash kata sandi (SHA-256 + salt) ----------
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
  async function sha(text) {
    if (crypto.subtle) return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
    let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0; return "x" + h.toString(16);
  }
  async function hashPassword(pw, salt = randHex(16)) { return `${salt}:${await sha(salt + ":" + pw)}`; }
  async function verifyPassword(pw, stored) { const [salt, h] = String(stored).split(":"); return !!salt && (await sha(salt + ":" + pw)) === h; }

  // ---------- data awal (sama dengan seedDatabase() di server.js) ----------
  const SEED_HASH = {
    admin: "c6396c4cbcac4cf2e6ec2d9be0aae0be:39279e250ed81cce941faee0b9c2d8aeb6d1d15df25d724d3743bf22f6d7e0c4",
    customer: "bcad572d18208305bf85eefbc77dd6d6:0dfe93ebd64300745dd89c755a80a9b563de2fe7ff97444990f39dc7acb384fd",
  };
  async function seedDatabase() {
    const now = new Date().toISOString();
    const ago = ms => new Date(Date.now() - ms).toISOString();
    return {
      users: [
        { id: "U001", name: "Rani Pratama", email: "pelanggan@sisteminformasijasafotokopi.id", passwordHash: SEED_HASH.customer, role: "customer", phone: "0812-3456-7890", createdAt: now },
        { id: "A001", name: "Admin Toko", email: "admin@sisteminformasijasafotokopi.id", passwordHash: SEED_HASH.admin, role: "admin", phone: "0812-0000-1111", createdAt: now },
      ],
      tariffs: [
        { id: "T001", name: "Fotokopi Hitam Putih", unit: "lembar", price: 400, active: true },
        { id: "T002", name: "Print Hitam Putih", unit: "lembar", price: 700, active: true },
        { id: "T003", name: "Print Warna", unit: "lembar", price: 2000, active: true },
        { id: "T004", name: "Jilid Spiral", unit: "buku", price: 12000, active: true },
        { id: "T005", name: "Laminasi A4", unit: "lembar", price: 6000, active: true },
        { id: "T006", name: "Scan Dokumen", unit: "lembar", price: 1500, active: true },
      ],
      orders: [
        { id: "ORD-1001", customerId: "U001", fileName: "Proposal-Skripsi.pdf", storedFile: null, serviceId: "T001", serviceName: "Fotokopi Hitam Putih", paper: "A4", paperWeight: "80 gsm", color: "Hitam Putih", sides: "Bolak-balik", pages: 48, copies: 2, notes: "Jepit bagian kiri", total: 38400, status: "process", progress: 60, createdAt: ago(86400000), updatedAt: now },
        { id: "ORD-1002", customerId: "U001", fileName: "Materi-Presentasi.pdf", storedFile: null, serviceId: "T003", serviceName: "Print Warna", paper: "A4", paperWeight: "80 gsm", color: "Warna", sides: "Satu sisi", pages: 12, copies: 1, notes: "", total: 24000, status: "ready", progress: 100, createdAt: ago(172800000), updatedAt: now },
      ],
      payments: [
        { id: "PAY-1001", orderId: "ORD-1001", customerId: "U001", method: "Transfer Bank", amount: 38400, proofName: "bukti-transfer.jpg", storedProof: null, status: "pending", createdAt: now, verifiedAt: null, verifiedBy: null },
      ],
      expenses: [
        { id: "EXP-1001", category: "Bahan Baku", description: "Pembelian kertas A4 5 rim", amount: 285000, date: now.slice(0, 10), createdBy: "A001", createdAt: now },
      ],
    };
  }

  let db = null, sessions = {};
  const ready = (async () => {
    try { db = JSON.parse(LS.getItem(DB_KEY) || "null"); } catch (e) { db = null; }
    if (!db || !Array.isArray(db.users)) { db = await seedDatabase(); saveDb(); }
    try { sessions = JSON.parse(LS.getItem(SES_KEY) || "{}") || {}; } catch (e) { sessions = {}; }
  })();
  function saveDb() { try { LS.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {} }
  function saveSessions() { try { LS.setItem(SES_KEY, JSON.stringify(sessions)); } catch (e) {} }

  window.SIJF_RESET = async function () {
    try { LS.removeItem(DB_KEY); LS.removeItem(SES_KEY); LS.removeItem("fotokopi_token"); try { sessionStorage.removeItem("fotokopi_token"); } catch (e) {} } catch (e) {}
    try { if (idb) idb.transaction("files", "readwrite").objectStore("files").clear(); } catch (e) {}
    location.reload();
  };

  // ---------- helper (port dari server.js) ----------
  class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const publicUser = ({ passwordHash, ...safe }) => safe;
  const nextId = (prefix, rows) => `${prefix}-${rows.reduce((n, r) => Math.max(n, Number(String(r.id).replace(/\D/g, "")) || 0), 1000) + 1}`;
  const cleanName = name => String(name || "dokumen").split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
  const extOf = n => { const m = /\.[^.]+$/.exec(n); return m ? m[0].toLowerCase() : ""; };
  const MAX_UPLOAD_BYTES = 7 * 1024 * 1024;
  const ORDER_EXT = new Set([".pdf", ".doc", ".docx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png"]);
  const PROOF_EXT = new Set([".jpg", ".jpeg", ".png", ".pdf"]);
  const MIME = { ".pdf": "application/pdf", ".doc": "application/msword", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".ppt": "application/vnd.ms-powerpoint", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

  async function saveBase64File(base64, originalName, prefix, allowed) {
    if (!base64) return null;
    const safeName = cleanName(originalName), ext = extOf(safeName);
    if (!allowed.has(ext)) throw new HttpError(400, "Format file tidak didukung.");
    const m = String(base64).match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!m) throw new HttpError(400, "Data file tidak valid.");
    const mime = m[1].toLowerCase(), expected = MIME[ext];
    if (expected && mime !== expected && !(ext === ".jpg" && mime === "image/pjpeg")) throw new HttpError(400, "Tipe file tidak sesuai dengan ekstensi.");
    const bytes = Math.floor(m[2].replace(/[\r\n=]/g, "").length * 3 / 4);
    if (!bytes) throw new HttpError(400, "File kosong atau tidak valid.");
    if (bytes > MAX_UPLOAD_BYTES) throw new HttpError(413, "File maksimal 7 MB");
    const key = `${prefix}-${Date.now()}-${safeName}`;
    await putFile(key, base64);
    return key;
  }

  function orderView(order) {
    const customer = db.users.find(u => u.id === order.customerId);
    const latest = db.payments.filter(p => p.orderId === order.id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).at(-1);
    const { storedFile, ...safe } = order;
    return { ...safe, fileAvailable: Boolean(storedFile), customerName: customer?.name || "-", customerEmail: customer?.email || "-", paymentStatus: latest?.status || "unpaid", paymentId: latest?.id || null };
  }

  const localDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  function reportData() {
    const paid = db.payments.filter(p => p.status === "verified");
    const revenue = paid.reduce((s, r) => s + Number(r.amount), 0);
    const expenses = db.expenses.reduce((s, r) => s + Number(r.amount), 0);
    const byService = {}; db.orders.forEach(o => { byService[o.serviceName] = (byService[o.serviceName] || 0) + 1; });
    const recent = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - i)); const day = localDay(d);
      return { date: day, orders: db.orders.filter(o => localDay(o.createdAt) === day).length, revenue: paid.filter(p => localDay(p.createdAt) === day).reduce((s, p) => s + Number(p.amount), 0) };
    });
    return { revenue, expenses, profit: revenue - expenses, orderCount: db.orders.length, completedCount: db.orders.filter(o => o.status === "completed").length, pendingPayments: db.payments.filter(p => p.status === "pending").length, byService, recent };
  }

  function auth(headers) {
    const token = String(headers.authorization || "").replace(/^Bearer\s+/i, "");
    const s = sessions[token];
    if (!s || s.expiresAt < Date.now()) return null;
    return db.users.find(u => u.id === s.userId) || null;
  }
  function requireUser(headers, role) {
    const user = auth(headers);
    if (!user) throw new HttpError(401, "Sesi tidak valid. Silakan masuk kembali.");
    if (role && user.role !== role) throw new HttpError(403, "Anda tidak memiliki akses ke fitur ini.");
    return user;
  }

  // ---------- batas percobaan masuk (5 kali gagal = diblokir 15 menit) ----------
  const fails = {}; const registerHits = [];
  function blockedFor(key) { const f = fails[key]; if (!f || !f.until) return 0; const left = f.until - Date.now(); if (left <= 0) { delete fails[key]; return 0; } return Math.ceil(left / 60000); }
  function recordFail(key) { const f = fails[key] || { count: 0, until: 0 }; f.count += 1; if (f.count >= 5) { f.until = Date.now() + 15 * 60000; f.count = 0; } fails[key] = f; }

  // ---------- router API (sama dengan server.js) ----------
  async function api(method, route, headers, body) {
    if (route === "/api/login" && method === "POST") {
      const key = String(body.email || "").toLowerCase();
      const wait = blockedFor(key);
      if (wait) throw new HttpError(429, `Terlalu banyak percobaan masuk. Coba lagi dalam ${wait} menit.`);
      const user = db.users.find(r => r.email.toLowerCase() === key && r.role === body.role);
      if (!user || !(await verifyPassword(String(body.password || ""), user.passwordHash))) { recordFail(key); throw new HttpError(401, "Email, kata sandi, atau peran tidak sesuai."); }
      delete fails[key];
      const token = randHex(32); sessions[token] = { userId: user.id, expiresAt: Date.now() + 8 * 3600 * 1000 }; saveSessions();
      return [200, { token, user: publicUser(user) }];
    }
    if ((route === "/api/register" || route === "/api/users") && method === "POST") {
      if (route === "/api/users") requireUser(headers, "admin");
      if (route === "/api/register") {
        const hits = registerHits.filter(t => Date.now() - t < 3600000);
        if (hits.length >= 5) throw new HttpError(429, "Terlalu banyak pendaftaran dari perangkat ini. Coba lagi nanti.");
        hits.push(Date.now()); registerHits.length = 0; registerHits.push(...hits);
      }
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const phone = String(body.phone || "").trim();
      const password = String(body.password || "");
      if (!name || name.length > 100) throw new HttpError(400, "Nama wajib diisi (maksimal 100 karakter).");
      if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Format email tidak valid.");
      if (phone.length > 20) throw new HttpError(400, "Nomor telepon terlalu panjang.");
      if (password.length < 8 || password.length > 100) throw new HttpError(400, "Kata sandi harus 8 sampai 100 karakter.");
      if (db.users.some(u => u.email.toLowerCase() === email)) throw new HttpError(409, "Email sudah terdaftar.");
      const customer = { id: `U${Date.now()}`, name, email, passwordHash: await hashPassword(password), role: "customer", phone, createdAt: new Date().toISOString() };
      db.users.push(customer); saveDb();
      return [201, { user: publicUser(customer) }];
    }
    if (route === "/api/password" && method === "PUT") {
      const user = requireUser(headers);
      const key = `pw|${user.id}`;
      const wait = blockedFor(key);
      if (wait) throw new HttpError(429, `Terlalu banyak percobaan. Coba lagi dalam ${wait} menit.`);
      if (!(await verifyPassword(String(body.oldPassword || ""), user.passwordHash))) { recordFail(key); throw new HttpError(400, "Kata sandi lama salah."); }
      delete fails[key];
      const newPassword = String(body.newPassword || "");
      if (newPassword.length < 8 || newPassword.length > 100) throw new HttpError(400, "Kata sandi baru harus 8 sampai 100 karakter.");
      user.passwordHash = await hashPassword(newPassword); saveDb();
      const current = String(headers.authorization || "").replace(/^Bearer\s+/i, "");
      Object.keys(sessions).forEach(t => { if (sessions[t].userId === user.id && t !== current) delete sessions[t]; }); saveSessions();
      return [200, { ok: true }];
    }
    if (route === "/api/logout" && method === "POST") {
      delete sessions[String(headers.authorization || "").replace(/^Bearer\s+/i, "")]; saveSessions(); return [200, { ok: true }];
    }
    if (route === "/api/me" && method === "GET") return [200, { user: publicUser(requireUser(headers)) }];
    if (route === "/api/tariffs" && method === "GET") { requireUser(headers); return [200, { tariffs: db.tariffs }]; }
    if (route === "/api/tariffs" && method === "POST") {
      requireUser(headers, "admin");
      if (!body.name || !(Number(body.price) >= 0)) throw new HttpError(400, "Nama dan harga tarif wajib diisi.");
      const row = { id: nextId("T", db.tariffs), name: String(body.name), unit: String(body.unit || "lembar"), price: Number(body.price), active: body.active !== false };
      db.tariffs.push(row); saveDb(); return [201, { tariff: row }];
    }
    const tm = route.match(/^\/api\/tariffs\/([^/]+)$/);
    if (tm && method === "PUT") {
      requireUser(headers, "admin");
      const row = db.tariffs.find(t => t.id === tm[1]); if (!row) throw new HttpError(404, "Tarif tidak ditemukan.");
      Object.assign(row, { name: String(body.name || row.name), unit: String(body.unit || row.unit), price: Number(body.price ?? row.price), active: body.active ?? row.active });
      saveDb(); return [200, { tariff: row }];
    }
    if (tm && method === "DELETE") {
      requireUser(headers, "admin");
      const i = db.tariffs.findIndex(t => t.id === tm[1]); if (i < 0) throw new HttpError(404, "Tarif tidak ditemukan.");
      db.tariffs.splice(i, 1); saveDb(); return [200, { ok: true }];
    }
    if (route === "/api/orders" && method === "GET") {
      const user = requireUser(headers);
      const rows = user.role === "admin" ? db.orders : db.orders.filter(o => o.customerId === user.id);
      return [200, { orders: rows.map(orderView).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }];
    }
    const of = route.match(/^\/api\/orders\/([^/]+)\/file$/);
    if (of && method === "GET") {
      const user = requireUser(headers);
      const order = db.orders.find(r => r.id === of[1]); if (!order) throw new HttpError(404, "Pesanan tidak ditemukan.");
      if (user.role !== "admin" && order.customerId !== user.id) throw new HttpError(403, "Anda tidak memiliki akses ke file ini.");
      const data = order.storedFile && await getFile(order.storedFile);
      if (!data) throw new HttpError(404, "File pesanan tidak tersedia.");
      return ["FILE", data, order.fileName];
    }
    if (route === "/api/orders" && method === "POST") {
      const user = requireUser(headers, "customer");
      const tariff = db.tariffs.find(t => t.id === body.serviceId && t.active);
      const pages = Number(body.pages), copies = Number(body.copies);
      if (!tariff || !body.fileName || !body.fileData || !Number.isSafeInteger(pages) || pages < 1 || pages > 10000 || !Number.isSafeInteger(copies) || copies < 1 || copies > 1000) throw new HttpError(400, "Layanan, file, jumlah halaman, dan jumlah salinan wajib diisi dengan benar.");
      const id = nextId("ORD", db.orders);
      const storedFile = await saveBase64File(body.fileData, body.fileName, id, ORDER_EXT);
      const now = new Date().toISOString();
      const row = { id, customerId: user.id, fileName: cleanName(body.fileName), storedFile, serviceId: tariff.id, serviceName: tariff.name, paper: String(body.paper || "A4"), paperWeight: String(body.paperWeight || "80 gsm"), color: String(body.color || "Hitam Putih"), sides: String(body.sides || "Satu sisi"), pages, copies, notes: String(body.notes || "").slice(0, 1000), total: tariff.price * pages * copies, status: "new", progress: 10, createdAt: now, updatedAt: now };
      db.orders.push(row); saveDb(); return [201, { order: orderView(row) }];
    }
    const os = route.match(/^\/api\/orders\/([^/]+)\/status$/);
    if (os && method === "PUT") {
      requireUser(headers, "admin");
      const row = db.orders.find(o => o.id === os[1]); if (!row) throw new HttpError(404, "Pesanan tidak ditemukan.");
      const allowed = { new: 10, waiting_payment: 25, process: 60, ready: 100, completed: 100, cancelled: 0 };
      if (!(body.status in allowed)) throw new HttpError(400, "Status pesanan tidak valid.");
      row.status = body.status; row.progress = allowed[body.status]; row.updatedAt = new Date().toISOString(); saveDb();
      return [200, { order: orderView(row) }];
    }
    if (route === "/api/payments" && method === "GET") {
      const user = requireUser(headers);
      const rows = user.role === "admin" ? db.payments : db.payments.filter(p => p.customerId === user.id);
      return [200, { payments: rows.map(p => ({ id: p.id, orderId: p.orderId, customerId: p.customerId, method: p.method, amount: p.amount, proofName: p.proofName, proofAvailable: Boolean(p.storedProof), status: p.status, createdAt: p.createdAt, verifiedAt: p.verifiedAt, verifiedBy: p.verifiedBy, customerName: db.users.find(u => u.id === p.customerId)?.name || "-" })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }];
    }
    const pp = route.match(/^\/api\/payments\/([^/]+)\/proof$/);
    if (pp && method === "GET") {
      const user = requireUser(headers);
      const p = db.payments.find(x => x.id === pp[1]); if (!p) throw new HttpError(404, "Pembayaran tidak ditemukan.");
      if (user.role !== "admin" && p.customerId !== user.id) throw new HttpError(403, "Anda tidak memiliki akses ke file ini.");
      const data = p.storedProof && await getFile(p.storedProof);
      if (!data) throw new HttpError(404, "Bukti pembayaran tidak tersedia.");
      return ["FILE", data, p.proofName];
    }
    if (route === "/api/payments" && method === "POST") {
      const user = requireUser(headers, "customer");
      const order = db.orders.find(o => o.id === body.orderId && o.customerId === user.id);
      if (!order || ["cancelled", "completed"].includes(order.status)) throw new HttpError(404, "Pesanan tidak ditemukan atau tidak dapat dibayar.");
      if (!["Transfer Bank", "QRIS", "Tunai di Toko"].includes(body.method)) throw new HttpError(400, "Metode pembayaran tidak valid.");
      if (db.payments.some(p => p.orderId === order.id && p.status !== "rejected")) throw new HttpError(409, "Pembayaran untuk pesanan ini sudah dicatat.");
      if (body.method !== "Tunai di Toko" && !body.proofData) throw new HttpError(400, "Bukti pembayaran wajib diunggah untuk pembayaran non-tunai.");
      const id = nextId("PAY", db.payments);
      const storedProof = body.proofData ? await saveBase64File(body.proofData, body.proofName || "bukti-pembayaran.pdf", id, PROOF_EXT) : null;
      const row = { id, orderId: order.id, customerId: user.id, method: body.method, amount: order.total, proofName: cleanName(body.proofName || "Pembayaran tunai"), storedProof, status: "pending", createdAt: new Date().toISOString(), verifiedAt: null, verifiedBy: null };
      db.payments.push(row); order.status = "waiting_payment"; order.progress = 25; order.updatedAt = new Date().toISOString(); saveDb();
      const { storedProof: _s, ...pub } = row; return [201, { payment: pub }];
    }
    const pv = route.match(/^\/api\/payments\/([^/]+)\/verify$/);
    if (pv && method === "PUT") {
      const user = requireUser(headers, "admin");
      const row = db.payments.find(p => p.id === pv[1]); if (!row) throw new HttpError(404, "Pembayaran tidak ditemukan.");
      if (!["verified", "rejected"].includes(body.status)) throw new HttpError(400, "Status verifikasi tidak valid.");
      row.status = body.status; row.verifiedAt = new Date().toISOString(); row.verifiedBy = user.id;
      const order = db.orders.find(o => o.id === row.orderId);
      if (order && body.status === "verified" && ["new", "waiting_payment"].includes(order.status)) { order.status = "process"; order.progress = 60; }
      saveDb(); const { storedProof: _s, ...pub } = row; return [200, { payment: pub }];
    }
    if (route === "/api/expenses" && method === "GET") { requireUser(headers, "admin"); return [200, { expenses: [...db.expenses].sort((a, b) => b.date.localeCompare(a.date)) }]; }
    if (route === "/api/expenses" && method === "POST") {
      const user = requireUser(headers, "admin");
      if (!body.description || !(Number(body.amount) > 0)) throw new HttpError(400, "Keterangan dan nominal pengeluaran wajib diisi.");
      const row = { id: nextId("EXP", db.expenses), category: String(body.category || "Lainnya"), description: String(body.description), amount: Number(body.amount), date: String(body.date || localDay(new Date())), createdBy: user.id, createdAt: new Date().toISOString() };
      db.expenses.push(row); saveDb(); return [201, { expense: row }];
    }
    if (route === "/api/reports" && method === "GET") { requireUser(headers, "admin"); return [200, reportData()]; }
    if (route === "/api/users" && method === "GET") {
      requireUser(headers, "admin");
      return [200, { users: db.users.filter(u => u.role === "customer").map(c => ({ ...publicUser(c), orderCount: db.orders.filter(o => o.customerId === c.id).length, totalSpent: db.payments.filter(p => p.customerId === c.id && p.status === "verified").reduce((s, p) => s + Number(p.amount || 0), 0) })) }];
    }
    throw new HttpError(404, "Endpoint tidak ditemukan.");
  }

  // ---------- ganti fetch untuk /api/* ----------
    function dataUrlToBlob(d) {
    const m = String(d).match(/^data:([^;,]+);base64,(.*)$/s);
    const bin = atob(m[2].replace(/\s/g, "")); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] });
  }
  const realFetch = window.fetch ? window.fetch.bind(window) : null;
  const jsonResponse = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
  window.fetch = async function (input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    let path; try { path = new URL(url, location.href).pathname; } catch (e) { path = url; }
    const idx = path.indexOf("/api/");
    if (idx < 0) return realFetch(input, init);
    const route = path.slice(idx);
    await ready;
    const headers = {}; const h = init.headers || {};
    Object.keys(h).forEach(k => { headers[k.toLowerCase()] = h[k]; });
    let body = {};
    if (init.body) { try { body = JSON.parse(init.body); } catch (e) { return jsonResponse(400, { error: "Format JSON tidak valid" }); } }
    try {
      const out = await api(String(init.method || "GET").toUpperCase(), route, headers, body);
      if (out[0] === "FILE") { const blob = dataUrlToBlob(out[1]); return new Response(blob, { status: 200, headers: { "Content-Type": blob.type } }); }
      return jsonResponse(out[0], out[1]);
    } catch (err) {
      if (err instanceof HttpError) return jsonResponse(err.status, { error: err.message });
      console.error(err); return jsonResponse(500, { error: "Terjadi kesalahan pada sistem." });
    }
  };

})();
