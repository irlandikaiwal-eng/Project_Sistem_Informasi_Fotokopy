"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const ROOT = __dirname;
const DIST = path.join(ROOT, "dist");
const DATA_DIR = path.join(ROOT, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");
const PORT = Number(process.env.PORT || 3000);
const sessions = new Map();

// ---------------------------------------------------------------
// Keamanan (v1.3.1): pembatasan percobaan dan header keamanan
// ---------------------------------------------------------------
const LOGIN_MAX_FAILS = 5;                 // salah 5 kali ...
const LOGIN_BLOCK_MS = 15 * 60 * 1000;     // ... diblokir 15 menit
const REGISTER_MAX = 5;                    // maksimal 5 pendaftaran ...
const REGISTER_WINDOW_MS = 60 * 60 * 1000; // ... per jam per alamat IP
const loginFails = new Map();
const registerHits = new Map();

function clientIp(req) {
    // Di hosting (Render dll.) alamat asli pengunjung ditambahkan server hosting
    // sebagai entri TERAKHIR header x-forwarded-for (entri awal dapat dipalsukan)
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean).pop();
    return forwarded || req.socket.remoteAddress || "unknown";
}

function loginBlockedFor(key) {
    const row = loginFails.get(key);
    if (!row || !row.blockedUntil) return 0;
    if (row.blockedUntil <= Date.now()) { loginFails.delete(key); return 0; }
    return Math.ceil((row.blockedUntil - Date.now()) / 60000);
}

function recordLoginFail(key) {
    const row = loginFails.get(key) || { count: 0, blockedUntil: 0 };
    row.count += 1;
    if (row.count >= LOGIN_MAX_FAILS) { row.blockedUntil = Date.now() + LOGIN_BLOCK_MS; row.count = 0; }
    loginFails.set(key, row);
}

function registerAllowed(ip) {
    const now = Date.now();
    const hits = (registerHits.get(ip) || []).filter(t => now - t < REGISTER_WINDOW_MS);
    if (hits.length >= REGISTER_MAX) { registerHits.set(ip, hits); return false; }
    hits.push(now); registerHits.set(ip, hits);
    return true;
}

// Bersihkan data pembatasan dan sesi kedaluwarsa setiap 10 menit
setInterval(() => {
    const now = Date.now();
    loginFails.forEach((row, key) => { if (!row.blockedUntil || row.blockedUntil <= now) loginFails.delete(key); });
    registerHits.forEach((hits, ip) => { if (!hits.some(t => now - t < REGISTER_WINDOW_MS)) registerHits.delete(ip); });
    sessions.forEach((session, token) => { if (session.expiresAt < now) sessions.delete(token); });
}, 10 * 60 * 1000).unref();

const SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
//hashing dan verifikasi password
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
    return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

function verifyPassword(password, stored) {
    const [salt, hash] = String(stored).split(":");
    if (!salt || !hash) return false;
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function seedDatabase() {
    const now = new Date().toISOString();
    return {
        users: [
            { id: "U001", name: "Rani Pratama", email: "pelanggan@sisteminformasijasafotokopi.id", passwordHash: hashPassword(INITIAL_PASSWORDS.customer), role: "customer", phone: "0812-3456-7890", createdAt: now },
            { id: "A001", name: "Admin Toko", email: "admin@sisteminformasijasafotokopi.id", passwordHash: hashPassword(INITIAL_PASSWORDS.admin), role: "admin", phone: "0812-0000-1111", createdAt: now }
        ],
        tariffs: [
            { id: "T001", name: "Fotokopi Hitam Putih", unit: "lembar", price: 400, active: true },
            { id: "T002", name: "Print Hitam Putih", unit: "lembar", price: 700, active: true },
            { id: "T003", name: "Print Warna", unit: "lembar", price: 2000, active: true },
            { id: "T004", name: "Jilid Spiral", unit: "buku", price: 12000, active: true },
            { id: "T005", name: "Laminasi A4", unit: "lembar", price: 6000, active: true },
            { id: "T006", name: "Scan Dokumen", unit: "lembar", price: 1500, active: true }
        ],
        orders: [
            { id: "ORD-1001", customerId: "U001", fileName: "Proposal-Skripsi.pdf", storedFile: null, serviceId: "T001", serviceName: "Fotokopi Hitam Putih", paper: "A4", paperWeight: "80 gsm", color: "Hitam Putih", sides: "Bolak-balik", pages: 48, copies: 2, notes: "Jepit bagian kiri", total: 38400, status: "process", progress: 60, createdAt: new Date(Date.now() - 86400000).toISOString(), updatedAt: now },
            { id: "ORD-1002", customerId: "U001", fileName: "Materi-Presentasi.pdf", storedFile: null, serviceId: "T003", serviceName: "Print Warna", paper: "A4", paperWeight: "80 gsm", color: "Warna", sides: "Satu sisi", pages: 12, copies: 1, notes: "", total: 24000, status: "ready", progress: 100, createdAt: new Date(Date.now() - 172800000).toISOString(), updatedAt: now }
        ],
        payments: [
            { id: "PAY-1001", orderId: "ORD-1001", customerId: "U001", method: "Transfer Bank", amount: 38400, proofName: "bukti-transfer.jpg", status: "pending", createdAt: now, verifiedAt: null, verifiedBy: null }
        ],
        expenses: [
            { id: "EXP-1001", category: "Bahan Baku", description: "Pembelian kertas A4 5 rim", amount: 285000, date: new Date().toISOString().slice(0, 10), createdBy: "A001", createdAt: now }
        ]
    };
}

// Kata sandi akun awal TIDAK ditulis di kode.
// Isi lewat environment variable ADMIN_PASSWORD dan CUSTOMER_PASSWORD
// (misalnya di dashboard hosting). Jika kosong, dibuat kata sandi acak
// yang ditampilkan satu kali di terminal saat database pertama kali dibuat.
const INITIAL_PASSWORDS = {
    admin: process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url"),
    customer: process.env.CUSTOMER_PASSWORD || crypto.randomBytes(9).toString("base64url")
};

if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(seedDatabase(), null, 2));
    console.log("Database baru dibuat dengan akun awal:");
    console.log(`  Admin     : admin@sisteminformasijasafotokopi.id / ${process.env.ADMIN_PASSWORD ? "(dari ADMIN_PASSWORD)" : INITIAL_PASSWORDS.admin}`);
    console.log(`  Pelanggan : pelanggan@sisteminformasijasafotokopi.id / ${process.env.CUSTOMER_PASSWORD ? "(dari CUSTOMER_PASSWORD)" : INITIAL_PASSWORDS.customer}`);
    console.log("  Segera ganti kata sandi melalui menu Ganti kata sandi.");
}
let db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));

function saveDb() {
    const temp = `${DB_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(db, null, 2));
    fs.renameSync(temp, DB_FILE);
}

function publicUser(user) {
    const { passwordHash, ...safe } = user;
    return safe;
}

function json(res, status, data) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let raw = "";
        req.on("data", chunk => {
            raw += chunk;
            if (Buffer.byteLength(raw) > 10 * 1024 * 1024) reject(Object.assign(new Error("Ukuran data melebihi 10 MB"), { status: 413 }));
        });
        req.on("end", () => {
            if (!raw) return resolve({});
            try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error("Format JSON tidak valid"), { status: 400 })); }
        });
        req.on("error", reject);
    });
}

function auth(req) {
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const session = sessions.get(token);
    if (!session || session.expiresAt < Date.now()) return null;
    return db.users.find(user => user.id === session.userId) || null;
}

function requireUser(req, res, role) {
    const user = auth(req);
    if (!user) { json(res, 401, { error: "Sesi tidak valid. Silakan masuk kembali." }); return null; }
    if (role && user.role !== role) { json(res, 403, { error: "Anda tidak memiliki akses ke fitur ini." }); return null; }
    return user;
}

function nextId(prefix, rows) {
    const max = rows.reduce((n, row) => Math.max(n, Number(String(row.id).replace(/\D/g, "")) || 0), 1000);
    return `${prefix}-${max + 1}`;
}

function cleanName(name) {
    return path.basename(String(name || "dokumen")).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
}

const MAX_UPLOAD_BYTES = 7 * 1024 * 1024;
const ORDER_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png"]);
const PROOF_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".pdf"]);
const MIME_BY_EXTENSION = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png"
};

function saveBase64File(base64, originalName, prefix, allowedExtensions = ORDER_EXTENSIONS) {
    if (!base64) return null;
    const safeName = cleanName(originalName);
    const extension = path.extname(safeName).toLowerCase();
    if (!allowedExtensions.has(extension)) throw Object.assign(new Error("Format file tidak didukung."), { status: 400 });
    const match = String(base64).match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) throw Object.assign(new Error("Data file tidak valid."), { status: 400 });
    const mime = match[1].toLowerCase();
    const expectedMime = MIME_BY_EXTENSION[extension];
    if (expectedMime && mime !== expectedMime && !(extension === ".jpg" && mime === "image/pjpeg")) {
        throw Object.assign(new Error("Tipe file tidak sesuai dengan ekstensi."), { status: 400 });
    }
    if (match[2].length > Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 8) {
        throw Object.assign(new Error("File maksimal 7 MB"), { status: 413 });
    }
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length) throw Object.assign(new Error("File kosong atau tidak valid."), { status: 400 });
    if (buffer.length > MAX_UPLOAD_BYTES) throw Object.assign(new Error("File maksimal 7 MB"), { status: 413 });
    const file = `${prefix}-${Date.now()}-${safeName}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, file), buffer, { flag: "wx" });
    return file;
}

function orderView(order) {
    const customer = db.users.find(u => u.id === order.customerId);
    const latestPayment = db.payments
        .filter(payment => payment.orderId === order.id)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
        .at(-1);
    const { storedFile, ...safeOrder } = order;
    return {
        ...safeOrder,
        fileAvailable: Boolean(storedFile),
        customerName: customer?.name || "-",
        customerEmail: customer?.email || "-",
        paymentStatus: latestPayment?.status || "unpaid",
        paymentId: latestPayment?.id || null
    };
}

function sendUploadedFile(res, storedName, downloadName) {
    const safeStoredName = path.basename(String(storedName || ""));
    const fullPath = path.resolve(UPLOAD_DIR, safeStoredName);
    if (!safeStoredName || !fullPath.startsWith(`${path.resolve(UPLOAD_DIR)}${path.sep}`) || !fs.existsSync(fullPath)) {
        return json(res, 404, { error: "File tidak ditemukan." });
    }
    const extension = path.extname(safeStoredName).toLowerCase();
    const contentType = MIME_BY_EXTENSION[extension] || "application/octet-stream";
    res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": fs.statSync(fullPath).size,
        "Content-Disposition": `inline; filename="${cleanName(downloadName || safeStoredName)}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
    });
    fs.createReadStream(fullPath).pipe(res);
}

function reportData() {
    const paid = db.payments.filter(p => p.status === "verified");
    const revenue = paid.reduce((sum, row) => sum + Number(row.amount), 0);
    const expenses = db.expenses.reduce((sum, row) => sum + Number(row.amount), 0);
    const byService = {};
    db.orders.forEach(order => { byService[order.serviceName] = (byService[order.serviceName] || 0) + 1; });
    const recent = Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (6 - i));
        const day = d.toISOString().slice(0, 10);
        return { date: day, orders: db.orders.filter(o => o.createdAt.slice(0, 10) === day).length, revenue: paid.filter(p => p.createdAt.slice(0, 10) === day).reduce((s, p) => s + Number(p.amount), 0) };
    });
    return { revenue, expenses, profit: revenue - expenses, orderCount: db.orders.length, completedCount: db.orders.filter(o => o.status === "completed").length, pendingPayments: db.payments.filter(p => p.status === "pending").length, byService, recent };
}

async function api(req, res, url) {
    const method = req.method;
    const route = url.pathname;

    if (route === "/api/login" && method === "POST") {
        const body = await readBody(req);
        const limitKey = `${clientIp(req)}|${String(body.email || "").toLowerCase()}`;
        const waitMinutes = loginBlockedFor(limitKey);
        if (waitMinutes) return json(res, 429, { error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${waitMinutes} menit.` });
        const user = db.users.find(row => row.email.toLowerCase() === String(body.email || "").toLowerCase() && row.role === body.role);
        if (!user || !verifyPassword(String(body.password || ""), user.passwordHash)) {
            recordLoginFail(limitKey);
            return json(res, 401, { error: "Email, kata sandi, atau peran tidak sesuai." });
        }
        loginFails.delete(limitKey);
        const token = crypto.randomBytes(32).toString("hex");
        sessions.set(token, { userId: user.id, expiresAt: Date.now() + 8 * 60 * 60 * 1000 });
        return json(res, 200, { token, user: publicUser(user) });
    }
    // Daftar mandiri (tanpa login) dan tambah pelanggan oleh admin
    if ((route === "/api/register" || route === "/api/users") && method === "POST") {
        if (route === "/api/users" && !requireUser(req, res, "admin")) return;
        if (route === "/api/register" && !registerAllowed(clientIp(req))) return json(res, 429, { error: "Terlalu banyak pendaftaran dari perangkat ini. Coba lagi nanti." });
        const body = await readBody(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").trim().toLowerCase();
        const phone = String(body.phone || "").trim();
        const password = String(body.password || "");
        if (!name || name.length > 100) return json(res, 400, { error: "Nama wajib diisi (maksimal 100 karakter)." });
        if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { error: "Format email tidak valid." });
        if (phone.length > 20) return json(res, 400, { error: "Nomor telepon terlalu panjang." });
        if (password.length < 8 || password.length > 100) return json(res, 400, { error: "Kata sandi harus 8 sampai 100 karakter." });
        if (db.users.some(u => u.email.toLowerCase() === email)) return json(res, 409, { error: "Email sudah terdaftar." });
        const customer = { id: `U${Date.now()}`, name, email, passwordHash: hashPassword(password), role: "customer", phone, createdAt: new Date().toISOString() };
        db.users.push(customer);
        saveDb();
        return json(res, 201, { user: publicUser(customer) });
    }
    // Ganti kata sandi akun sendiri
    if (route === "/api/password" && method === "PUT") {
        const user = requireUser(req, res);
        if (!user) return;
        const body = await readBody(req);
        const newPassword = String(body.newPassword || "");
        const pwKey = `pw|${user.id}`;
        const pwWait = loginBlockedFor(pwKey);
        if (pwWait) return json(res, 429, { error: `Terlalu banyak percobaan. Coba lagi dalam ${pwWait} menit.` });
        if (!verifyPassword(String(body.oldPassword || ""), user.passwordHash)) { recordLoginFail(pwKey); return json(res, 400, { error: "Kata sandi lama salah." }); }
        loginFails.delete(pwKey);
        if (newPassword.length < 8 || newPassword.length > 100) return json(res, 400, { error: "Kata sandi baru harus 8 sampai 100 karakter." });
        user.passwordHash = hashPassword(newPassword);
        saveDb();
        const current = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
        sessions.forEach((session, token) => { if (session.userId === user.id && token !== current) sessions.delete(token); });
        return json(res, 200, { ok: true });
    }
    if (route === "/api/logout" && method === "POST") {
        const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
        sessions.delete(token);
        return json(res, 200, { ok: true });
    }
    if (route === "/api/me" && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        return json(res, 200, { user: publicUser(user) });
    }
    if (route === "/api/tariffs" && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        return json(res, 200, { tariffs: db.tariffs });
    }
    if (route === "/api/tariffs" && method === "POST") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const body = await readBody(req);
        if (!body.name || !(Number(body.price) >= 0)) return json(res, 400, { error: "Nama dan harga tarif wajib diisi." });
        const row = { id: nextId("T", db.tariffs), name: String(body.name), unit: String(body.unit || "lembar"), price: Number(body.price), active: body.active !== false };
        db.tariffs.push(row);
        saveDb();
        return json(res, 201, { tariff: row });
    }
    const tariffMatch = route.match(/^\/api\/tariffs\/([^/]+)$/);
    if (tariffMatch && method === "PUT") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const row = db.tariffs.find(t => t.id === tariffMatch[1]);
        if (!row) return json(res, 404, { error: "Tarif tidak ditemukan." });
        const body = await readBody(req);
        Object.assign(row, { name: String(body.name || row.name), unit: String(body.unit || row.unit), price: Number(body.price ?? row.price), active: body.active ?? row.active });
        saveDb();
        return json(res, 200, { tariff: row });
    }
    if (tariffMatch && method === "DELETE") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const index = db.tariffs.findIndex(t => t.id === tariffMatch[1]);
        if (index < 0) return json(res, 404, { error: "Tarif tidak ditemukan." });
        db.tariffs.splice(index, 1);
        saveDb();
        return json(res, 200, { ok: true });
    }
    if (route === "/api/orders" && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        const orders = user.role === "admin" ? db.orders : db.orders.filter(o => o.customerId === user.id);
        return json(res, 200, { orders: orders.map(orderView).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
    }
    const orderFile = route.match(/^\/api\/orders\/([^/]+)\/file$/);
    if (orderFile && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        const order = db.orders.find(row => row.id === orderFile[1]);
        if (!order) return json(res, 404, { error: "Pesanan tidak ditemukan." });
        if (user.role !== "admin" && order.customerId !== user.id) return json(res, 403, { error: "Anda tidak memiliki akses ke file ini." });
        if (!order.storedFile) return json(res, 404, { error: "File pesanan tidak tersedia." });
        return sendUploadedFile(res, order.storedFile, order.fileName);
    }
    //untuk membuat pesanan dan perhitungan biaya
    if (route === "/api/orders" && method === "POST") {
        const user = requireUser(req, res, "customer");
        if (!user) return;
        const body = await readBody(req);
        const tariff = db.tariffs.find(t => t.id === body.serviceId && t.active);
        const pages = Number(body.pages);
        const copies = Number(body.copies);
        if (!tariff || !body.fileName || !body.fileData || !Number.isSafeInteger(pages) || pages < 1 || pages > 10000 || !Number.isSafeInteger(copies) || copies < 1 || copies > 1000) {
            return json(res, 400, { error: "Layanan, file, jumlah halaman, dan jumlah salinan wajib diisi dengan benar." });
        }
        const id = nextId("ORD", db.orders);
        const storedFile = saveBase64File(body.fileData, body.fileName, id, ORDER_EXTENSIONS);
        const total = tariff.price * pages * copies;
        const row = { id, customerId: user.id, fileName: cleanName(body.fileName), storedFile, serviceId: tariff.id, serviceName: tariff.name, paper: String(body.paper || "A4"), paperWeight: String(body.paperWeight || "80 gsm"), color: String(body.color || "Hitam Putih"), sides: String(body.sides || "Satu sisi"), pages, copies, notes: String(body.notes || "").slice(0, 1000), total, status: "new", progress: 10, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        db.orders.push(row);
        saveDb();
        return json(res, 201, { order: orderView(row) });
    }
    const orderStatus = route.match(/^\/api\/orders\/([^/]+)\/status$/);
    if (orderStatus && method === "PUT") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const row = db.orders.find(o => o.id === orderStatus[1]);
        if (!row) return json(res, 404, { error: "Pesanan tidak ditemukan." });
        const body = await readBody(req);
        const allowed = { new: 10, waiting_payment: 25, process: 60, ready: 100, completed: 100, cancelled: 0 };
        if (!(body.status in allowed)) return json(res, 400, { error: "Status pesanan tidak valid." });
        row.status = body.status;
        row.progress = allowed[body.status];
        row.updatedAt = new Date().toISOString();
        saveDb();
        return json(res, 200, { order: orderView(row) });
    }
    if (route === "/api/payments" && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        const rows = user.role === "admin" ? db.payments : db.payments.filter(p => p.customerId === user.id);
        return json(res, 200, {
            payments: rows.map(p => ({
                id: p.id,
                orderId: p.orderId,
                customerId: p.customerId,
                method: p.method,
                amount: p.amount,
                proofName: p.proofName,
                proofAvailable: Boolean(p.storedProof),
                status: p.status,
                createdAt: p.createdAt,
                verifiedAt: p.verifiedAt,
                verifiedBy: p.verifiedBy,
                customerName: db.users.find(u => u.id === p.customerId)?.name || "-"
            })).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        });
    }
    const paymentProof = route.match(/^\/api\/payments\/([^/]+)\/proof$/);
    if (paymentProof && method === "GET") {
        const user = requireUser(req, res);
        if (!user) return;
        const payment = db.payments.find(p => p.id === paymentProof[1]);
        if (!payment) return json(res, 404, { error: "Pembayaran tidak ditemukan." });
        if (user.role !== "admin" && payment.customerId !== user.id) return json(res, 403, { error: "Anda tidak memiliki akses ke file ini." });
        if (!payment.storedProof) return json(res, 404, { error: "Bukti pembayaran tidak tersedia." });
        return sendUploadedFile(res, payment.storedProof, payment.proofName);
    }
    if (route === "/api/payments" && method === "POST") {
        const user = requireUser(req, res, "customer");
        if (!user) return;
        const body = await readBody(req);
        const order = db.orders.find(o => o.id === body.orderId && o.customerId === user.id);
        if (!order || ["cancelled", "completed"].includes(order.status)) return json(res, 404, { error: "Pesanan tidak ditemukan atau tidak dapat dibayar." });
        const methodAllowed = ["Transfer Bank", "QRIS", "Tunai di Toko"];
        if (!methodAllowed.includes(body.method)) return json(res, 400, { error: "Metode pembayaran tidak valid." });
        if (db.payments.some(p => p.orderId === order.id && p.status !== "rejected")) return json(res, 409, { error: "Pembayaran untuk pesanan ini sudah dicatat." });
        if (body.method !== "Tunai di Toko" && !body.proofData) return json(res, 400, { error: "Bukti pembayaran wajib diunggah untuk pembayaran non-tunai." });
        const id = nextId("PAY", db.payments);
        const storedProof = body.proofData ? saveBase64File(body.proofData, body.proofName || "bukti-pembayaran.pdf", id, PROOF_EXTENSIONS) : null;
        const row = { id, orderId: order.id, customerId: user.id, method: body.method, amount: order.total, proofName: cleanName(body.proofName || "Pembayaran tunai"), storedProof, status: "pending", createdAt: new Date().toISOString(), verifiedAt: null, verifiedBy: null };
        db.payments.push(row);
        order.status = "waiting_payment";
        order.progress = 25;
        order.updatedAt = new Date().toISOString();
        saveDb();
        const { storedProof: _storedProof, ...publicPayment } = row;
        return json(res, 201, { payment: publicPayment });
    }
    const paymentVerify = route.match(/^\/api\/payments\/([^/]+)\/verify$/);
    if (paymentVerify && method === "PUT") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const row = db.payments.find(p => p.id === paymentVerify[1]);
        if (!row) return json(res, 404, { error: "Pembayaran tidak ditemukan." });
        const body = await readBody(req);
        if (!["verified", "rejected"].includes(body.status)) return json(res, 400, { error: "Status verifikasi tidak valid." });
        row.status = body.status;
        row.verifiedAt = new Date().toISOString();
        row.verifiedBy = user.id;
        const order = db.orders.find(o => o.id === row.orderId);
        if (order && body.status === "verified" && ["new", "waiting_payment"].includes(order.status)) {
            order.status = "process";
            order.progress = 60;
        }
        saveDb();
        const { storedProof: _storedProof, ...publicPayment } = row;
        return json(res, 200, { payment: publicPayment });
    }
    if (route === "/api/expenses" && method === "GET") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        return json(res, 200, { expenses: [...db.expenses].sort((a, b) => b.date.localeCompare(a.date)) });
    }
    if (route === "/api/expenses" && method === "POST") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const body = await readBody(req);
        if (!body.description || !(Number(body.amount) > 0)) return json(res, 400, { error: "Keterangan dan nominal pengeluaran wajib diisi." });
        const row = { id: nextId("EXP", db.expenses), category: String(body.category || "Lainnya"), description: String(body.description), amount: Number(body.amount), date: String(body.date || new Date().toISOString().slice(0, 10)), createdBy: user.id, createdAt: new Date().toISOString() };
        db.expenses.push(row);
        saveDb();
        return json(res, 201, { expense: row });
    }
    if (route === "/api/reports" && method === "GET") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        return json(res, 200, reportData());
    }
    if (route === "/api/users" && method === "GET") {
        const user = requireUser(req, res, "admin");
        if (!user) return;
        const users = db.users.filter(u => u.role === "customer").map(customer => ({
            ...publicUser(customer),
            orderCount: db.orders.filter(order => order.customerId === customer.id).length,
            totalSpent: db.payments.filter(payment => payment.customerId === customer.id && payment.status === "verified").reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
        }));
        return json(res, 200, { users });
    }
    return json(res, 404, { error: "Endpoint tidak ditemukan." });
}

function serveStatic(req, res, url) {
    const requested = url.pathname === "/" ? "/index.html" : url.pathname;
    const full = path.resolve(DIST, `.${requested}`);
    const relative = path.relative(path.resolve(DIST), full);
    if (relative.startsWith("..") || path.isAbsolute(relative) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end("Tidak ditemukan"); }
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };
    res.writeHead(200, { "Content-Type": types[path.extname(full)] || "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async(req, res) => {
    Object.entries(SECURITY_HEADERS).forEach(([name, value]) => res.setHeader(name, value));
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    try {
        if (url.pathname.startsWith("/api/")) await api(req, res, url);
        else serveStatic(req, res, url);
    } catch (error) {
        console.error(error);
        if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : "Terjadi kesalahan pada server." });
    }
});

const HOST = process.env.HOST || "0.0.0.0";
server.listen(PORT, HOST, () => console.log(`Sistem Informasi Jasa Fotokopy berjalan di http://${HOST}:${PORT}`));