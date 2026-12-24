"use strict";

const $ = selector => document.querySelector(selector);
const state = { role: "customer", token: (localStorage.getItem("fotokopi_token") || sessionStorage.getItem("fotokopi_token") || ""), user: null, page: "dashboard", tariffs: [], orders: [], payments: [], expenses: [], users: [], report: null, selectedFile: null };
const rupiah = value => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value || 0));
const dateTime = value => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const esc = value => String(value ?? "").replace(/[&<>'"]/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
})[c]);
const statusText = { new: "Pesanan baru", waiting_payment: "Menunggu pembayaran", process: "Sedang diproses", ready: "Siap diambil", completed: "Selesai", cancelled: "Dibatalkan", pending: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak", unpaid: "Belum dibayar" };
const statusClass = value => ({ ready: "ready", completed: "paid", verified: "paid", process: "process", waiting_payment: "wait", pending: "wait", new: "wait", rejected: "cancel", cancelled: "cancel" })[value] || "wait";

async function api(path, options = {}) {
    const response = await fetch(path, {...options, headers: { "Content-Type": "application/json", ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 401 && state.user) logout(false);
        throw new Error(data.error || "Permintaan gagal diproses.");
    }
    return data;
}

function toast(message, error = false) {
    const el = $("#toast");
    el.textContent = message;
    el.style.background = error ? "#9f3434" : "";
    el.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("show"), 2800);
}

function modal(html) {
    $("#modalBody").innerHTML = html;
    $("#modal").classList.remove("hidden");
}

function closeModal() { $("#modal").classList.add("hidden"); }

function heading(title, subtitle, action = "") { return `<div class="page-head"><div><span class="eyebrow">SISTEM INFORMASI JASA FOTOKOPY</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="head-actions">${action}</div></div>`; }

function stat(label, value, icon, note = "Data terbaru") { return `<article class="stat-card"><div class="stat-top"><span>${esc(label)}</span><span class="stat-icon">${icon}</span></div><h2>${esc(value)}</h2><span class="trend neutral">${esc(note)}</span></article>`; }

function badge(status) { return `<span class="status ${statusClass(status)}">${esc(statusText[status] || status)}</span>`; }

function empty(text) { return `<div class="empty-state"><span>⌕</span><b>${esc(text)}</b></div>`; }

const customerNav = [
    ["dashboard", "⌂", "Dashboard"],
    ["new-order", "+", "Buat Pesanan"],
    ["orders", "▤", "Status Pesanan"],
    ["payments", "◫", "Pembayaran"],
    ["profile", "○", "Profil Saya"]
];
const adminNav = [
    ["dashboard", "⌂", "Dashboard"],
    ["manage-orders", "▤", "Kelola Pesanan"],
    ["tariffs", "Rp", "Kelola Tarif"],
    ["verify-payments", "✓", "Verifikasi Pembayaran"],
    ["expenses", "−", "Pengeluaran"],
    ["reports", "▥", "Laporan"],
    ["users", "○", "Data Pelanggan"]
];

function renderNav() {
    const list = state.user.role === "admin" ? adminNav : customerNav;
    $("#sideNav").innerHTML = `<p class="nav-label">MENU UTAMA</p>${list.map(([page, icon, label]) => `<button class="nav-item ${state.page === page ? "active" : ""}" data-page="${page}"><span>${icon}</span>${label}${page === "verify-payments" && state.payments.filter(p => p.status === "pending").length ? `<i class="nav-badge">${state.payments.filter(p => p.status === "pending").length}</i>` : ""}</button>`).join("")}`;
}

async function loadData() {
  const tasks = [api("/api/tariffs"), api("/api/orders"), api("/api/payments")];
  if (state.user.role === "admin") tasks.push(api("/api/expenses"), api("/api/reports"), api("/api/users"));
  const results = await Promise.all(tasks);
  state.tariffs = results[0].tariffs; state.orders = results[1].orders; state.payments = results[2].payments;
  if (state.user.role === "admin") { state.expenses = results[3].expenses; state.report = results[4]; state.users = results[5].users; }
}

async function showApp() {
  $("#loginView").classList.add("hidden"); $("#appView").classList.remove("hidden");
  $("#profileName").textContent = state.user.name; $("#profileRole").textContent = state.user.role === "admin" ? "Administrator" : "Pelanggan";
  $("#avatar").textContent = state.user.name.split(" ").map(x => x[0]).slice(0, 2).join("").toUpperCase();
  await loadData(); renderNav(); renderPage();
}

function renderPage() {
  renderNav();
  const renderers = state.user.role === "admin" ? adminPages : customerPages;
  $("#pageContent").innerHTML = (renderers[state.page] || renderers.dashboard)();
  // Perbaikan 20 Des 2026: fokus tanpa menggulir halaman agar judul tidak tertutup bilah atas
  $("#pageContent").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function customerDashboard() {
  const active = state.orders.filter(o => !["completed", "cancelled"].includes(o.status));
  return heading(`Selamat datang, ${state.user.name.split(" ")[0]}!`, "Kelola dokumen dan pantau pesanan Anda dari satu tempat.", `<button class="primary-btn" data-page="new-order">+ Buat pesanan</button>`) +
    `<div class="stats-grid">${stat("Total pesanan", state.orders.length, "▤")}${stat("Sedang diproses", state.orders.filter(o => o.status === "process").length, "↻")}${stat("Siap diambil", state.orders.filter(o => o.status === "ready").length, "✓")}${stat("Belum dibayar", state.orders.filter(o => o.paymentStatus === "unpaid").length, "Rp")}</div>
    <div class="content-grid"><div><section class="card"><div class="card-head"><h3>Pesanan aktif</h3><button data-page="orders">Lihat semua</button></div>${active.length ? `<div class="order-list">${active.slice(0, 5).map(orderRow).join("")}</div>` : empty("Belum ada pesanan aktif")}</section>
    <section class="card"><div class="card-head"><h3>Layanan tersedia</h3></div><div class="service-grid">${state.tariffs.filter(t => t.active).slice(0, 6).map(t => `<button class="service-card" data-service="${t.id}"><span class="service-icon">${t.name.slice(0, 2).toUpperCase()}</span><b>${esc(t.name)}</b><small>Mulai ${rupiah(t.price)} / ${esc(t.unit)}</small></button>`).join("")}</div></section></div>
    <aside><div class="promo-card"><span class="eyebrow">MUDAH & TERCATAT</span><h3>Kirim dokumen tanpa antre</h3><p>Unggah file, tentukan spesifikasi, dan sistem akan menghitung estimasi secara otomatis.</p><button data-page="new-order">Pesan sekarang</button></div><section class="card"><div class="card-head"><h3>Aktivitas terbaru</h3></div>${state.orders.slice(0, 4).map(o => `<div class="activity"><span>${o.progress}%</span><div><b>${esc(o.id)} · ${esc(statusText[o.status])}</b><small>${dateTime(o.updatedAt)}</small></div></div>`).join("") || empty("Belum ada aktivitas")}</section></aside></div>`;
}

function orderRow(o) {
  return `<div class="order-row"><div class="order-title"><span class="file-icon">${esc(o.fileName.split(".").pop().toUpperCase().slice(0, 3))}</span><div><b title="${esc(o.fileName)}">${esc(o.fileName)}</b><small>${esc(o.id)} · ${esc(o.serviceName)}</small><div class="progress-wrap"><i style="width:${o.progress}%"></i></div></div></div><div class="order-meta"><b>${rupiah(o.total)}</b><small>${o.pages} halaman × ${o.copies}</small></div>${badge(o.status)}<button class="mini-btn" data-detail-order="${o.id}">Detail</button></div>`;
}

function newOrderPage() {
  const first = state.tariffs.find(t => t.active);
  return heading("Buat Pesanan Fotokopi", "Unggah file dan tentukan detail kebutuhan cetak Anda.") + `<form id="orderForm" class="order-form"><div class="form-card">
    <section class="form-section"><h3>1. File pesanan</h3><label class="upload-zone" id="orderDrop"><input id="orderFile" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png" required><span>⇧</span><b id="fileLabel">Pilih atau jatuhkan file di sini</b><small>PDF, dokumen, presentasi, atau gambar · maksimal 7 MB</small><button type="button" class="secondary-btn">Pilih file</button></label></section>
    <section class="form-section"><h3>2. Detail pesanan</h3><div class="field-grid"><label>Jenis layanan<select id="serviceId" required>${state.tariffs.filter(t => t.active).map(t => `<option value="${t.id}">${esc(t.name)} — ${rupiah(t.price)}/${esc(t.unit)}</option>`).join("")}</select></label><label>Ukuran kertas<select id="paper"><option>A4</option><option>F4</option><option>A3</option><option>Letter</option></select></label><label>Gramasi kertas<select id="paperWeight"><option>70 gsm</option><option selected>80 gsm</option><option>100 gsm</option></select></label><label>Warna<select id="color"><option>Hitam Putih</option><option>Warna</option></select></label><label>Sisi cetak<select id="sides"><option>Satu sisi</option><option>Bolak-balik</option></select></label><label>Jumlah halaman<input id="pages" type="number" min="1" max="10000" step="1" value="1" required></label><label>Jumlah salinan<input id="copies" type="number" min="1" max="1000" step="1" value="1" required></label></div><label>Catatan<textarea id="notes" rows="3" placeholder="Contoh: jilid spiral warna hitam"></textarea></label></section></div>
    <aside class="form-card estimate"><h3>Estimasi biaya</h3><div class="estimate-line"><span>Layanan</span><b id="estimateService">${esc(first?.name || "-")}</b></div><div class="estimate-line"><span>Harga satuan</span><b id="estimateUnit">${rupiah(first?.price || 0)}</b></div><div class="estimate-line"><span>Halaman × salinan</span><b id="estimateQty">1 × 1</b></div><div class="estimate-line total"><span>Total estimasi</span><b id="estimateTotal">${rupiah(first?.price || 0)}</b></div><p class="muted" style="font-size:.72rem">Harga akhir mengikuti data tarif aktif pada saat pesanan dibuat.</p><button class="primary-btn wide" type="submit">Kirim pesanan</button></aside></form>`;
}

function ordersPage() {
  return heading("Status Pesanan", "Lihat riwayat, detail file, estimasi, dan perkembangan pesanan.", `<button class="primary-btn" data-page="new-order">+ Pesanan baru</button>`) + `<section class="card table-card"><div class="table-tools"><div class="filter-group"><button class="filter-btn active">Semua (${state.orders.length})</button></div></div>${state.orders.length ? `<table class="data-table"><thead><tr><th>ID & FILE</th><th>LAYANAN</th><th>TANGGAL</th><th>TOTAL</th><th>PEMBAYARAN</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>${state.orders.map(o => `<tr><td><b>${esc(o.id)}</b><br><small class="file-name" title="${esc(o.fileName)}">${esc(o.fileName)}</small></td><td>${esc(o.serviceName)}<br><small>${o.pages} × ${o.copies}</small></td><td>${dateTime(o.createdAt)}</td><td><b>${rupiah(o.total)}</b></td><td>${badge(o.paymentStatus)}</td><td>${badge(o.status)}</td><td><button class="mini-btn" data-detail-order="${o.id}">Detail</button></td></tr>`).join("")}</tbody></table>` : empty("Belum ada pesanan")}</section>`;
}

function paymentsPage() {
  const unpaid = state.orders.filter(o => ["unpaid", "rejected"].includes(o.paymentStatus) && o.status !== "cancelled");
  return heading("Pembayaran", "Pilih pesanan, metode pembayaran, dan unggah bukti transaksi.") + `<div class="content-grid"><section class="card"><div class="card-head"><h3>Pesanan belum dibayar</h3></div>${unpaid.length ? `<div class="order-list">${unpaid.map(o => `<div class="order-row"><div class="order-title"><span class="file-icon">PDF</span><div><b>${esc(o.id)}</b><small class="file-name" title="${esc(o.fileName)}">${esc(o.fileName)}</small></div></div><div class="order-meta"><b>${rupiah(o.total)}</b><small>${esc(o.serviceName)}</small></div>${badge(o.status)}<button class="primary-btn" data-pay-order="${o.id}">Bayar</button></div>`).join("")}</div>` : empty("Semua pesanan sudah memiliki transaksi pembayaran")}</section><section class="card"><div class="card-head"><h3>Riwayat pembayaran</h3></div>${state.payments.length ? state.payments.map(p => `<div class="activity"><span>Rp</span><div><b>${esc(p.id)} · ${rupiah(p.amount)}</b><small>${esc(p.orderId)} · ${esc(p.method)} · ${esc(statusText[p.status])}</small></div><button class="mini-btn" data-receipt="${p.id}">Nota</button></div>`).join("") : empty("Belum ada pembayaran")}</section></div>`;
}

function profilePage() {
  return heading("Profil Saya", "Informasi akun pengguna yang sedang masuk.") + `<section class="card" style="max-width:700px"><div class="card-head"><h3>Data akun</h3>${badge("verified")}</div><div class="field-grid"><label>Nama<input readonly value="${esc(state.user.name)}"></label><label>Peran<input readonly value="Pelanggan"></label><label>Email<input readonly value="${esc(state.user.email)}"></label><label>Nomor telepon<input readonly value="${esc(state.user.phone || "-")}"></label></div><p class="muted">Akun ini memiliki ${state.orders.length} pesanan dan ${state.payments.length} transaksi pembayaran.</p></section>`;
}

function adminDashboard() {
  const r = state.report;
  return heading("Dashboard Admin", "Ringkasan operasional jasa fotokopi hari ini.") + `<div class="stats-grid">${stat("Total pesanan", r.orderCount, "▤")}${stat("Pembayaran pending", r.pendingPayments, "Rp")}${stat("Pendapatan terverifikasi", rupiah(r.revenue), "+")}${stat("Laba bersih", rupiah(r.profit), "↗")}</div><div class="content-grid"><section class="card"><div class="card-head"><h3>Pesanan terbaru</h3><button data-page="manage-orders">Kelola semua</button></div><div class="order-list">${state.orders.slice(0, 6).map(orderRow).join("") || empty("Belum ada pesanan")}</div></section><aside><section class="card"><div class="card-head"><h3>Ringkasan keuangan</h3></div><div class="estimate-line"><span>Pendapatan</span><b>${rupiah(r.revenue)}</b></div><div class="estimate-line"><span>Pengeluaran</span><b>${rupiah(r.expenses)}</b></div><div class="estimate-line total"><span>Laba bersih</span><b>${rupiah(r.profit)}</b></div></section><section class="card"><div class="card-head"><h3>Tindakan cepat</h3></div><button class="secondary-btn wide" data-page="verify-payments">Periksa pembayaran</button><br><br><button class="ghost-btn wide" data-page="expenses">Catat pengeluaran</button></section></aside></div>`;
}

function manageOrdersPage() {
  const options = ["new", "waiting_payment", "process", "ready", "completed", "cancelled"];
  return heading("Kelola Pesanan", "Lihat seluruh pesanan, detail file, dan perbarui status pengerjaan.") + `<section class="card table-card">${state.orders.length ? `<table class="data-table"><thead><tr><th>PESANAN</th><th>PELANGGAN</th><th>LAYANAN</th><th>TOTAL</th><th>PEMBAYARAN</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>${state.orders.map(o => `<tr><td><b>${esc(o.id)}</b><br><small class="file-name" title="${esc(o.fileName)}">${esc(o.fileName)}</small></td><td>${esc(o.customerName)}<br><small>${esc(o.customerEmail)}</small></td><td>${esc(o.serviceName)}<br><small>${o.paper} · ${o.paperWeight}</small></td><td>${rupiah(o.total)}</td><td>${badge(o.paymentStatus)}</td><td><select class="status-select" data-order-status="${o.id}">${options.map(x => `<option value="${x}" ${x === o.status ? "selected" : ""}>${statusText[x]}</option>`).join("")}</select></td><td><button class="mini-btn" data-detail-order="${o.id}">Detail</button></td></tr>`).join("")}</tbody></table>` : empty("Belum ada pesanan")}</section>`;
}

function tariffsPage() {
  return heading("Kelola Tarif", "Tambah, ubah, hapus, dan aktifkan tarif layanan.", `<button class="primary-btn" data-add-tariff>+ Tambah tarif</button>`) + `<section class="card table-card"><table class="data-table"><thead><tr><th>ID</th><th>LAYANAN</th><th>SATUAN</th><th>HARGA</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>${state.tariffs.map(t => `<tr><td>${esc(t.id)}</td><td><b>${esc(t.name)}</b></td><td>${esc(t.unit)}</td><td><b>${rupiah(t.price)}</b></td><td>${badge(t.active ? "verified" : "cancelled")}</td><td class="actions"><button class="mini-btn" data-edit-tariff="${t.id}">Ubah</button> <button class="mini-btn" data-delete-tariff="${t.id}">Hapus</button></td></tr>`).join("")}</tbody></table></section>`;
}

function verifyPaymentsPage() {
  return heading("Periksa Pembayaran", "Verifikasi bukti dan status pembayaran pelanggan.") + `<section class="card table-card">${state.payments.length ? `<table class="data-table"><thead><tr><th>TRANSAKSI</th><th>PELANGGAN</th><th>PESANAN</th><th>METODE</th><th>NOMINAL</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>${state.payments.map(p => `<tr><td><b>${esc(p.id)}</b><br><small>${dateTime(p.createdAt)}</small></td><td>${esc(p.customerName)}</td><td>${esc(p.orderId)}<br><small class="file-name" title="${esc(p.proofName)}">${esc(p.proofName)}</small></td><td>${esc(p.method)}</td><td><b>${rupiah(p.amount)}</b></td><td>${badge(p.status)}</td><td class="actions">${p.proofAvailable ? `<button class="mini-btn" data-payment-proof="${p.id}">Lihat bukti</button> ` : ""}${p.status === "pending" ? `<button class="mini-btn" data-verify-payment="${p.id}" data-result="verified">Terima</button> <button class="mini-btn" data-verify-payment="${p.id}" data-result="rejected">Tolak</button>` : `<button class="mini-btn" data-receipt="${p.id}">Nota</button>`}</td></tr>`).join("")}</tbody></table>` : empty("Belum ada data pembayaran")}</section>`;
}

function expensesPage() {
  const total = state.expenses.reduce((s, x) => s + x.amount, 0);
  return heading("Catat Pengeluaran", "Rekam biaya operasional untuk kebutuhan laporan.", `<button class="primary-btn" data-add-expense>+ Catat pengeluaran</button>`) + `<div class="stats-grid">${stat("Total pengeluaran", rupiah(total), "−")}${stat("Jumlah transaksi", state.expenses.length, "▤")}${stat("Bahan baku", rupiah(state.expenses.filter(x => x.category === "Bahan Baku").reduce((s, x) => s + x.amount, 0)), "□")}${stat("Hari ini", rupiah(state.expenses.filter(x => x.date === new Date().toISOString().slice(0, 10)).reduce((s, x) => s + x.amount, 0)), "○")}</div><section class="card table-card">${state.expenses.length ? `<table class="data-table"><thead><tr><th>ID</th><th>TANGGAL</th><th>KATEGORI</th><th>KETERANGAN</th><th>NOMINAL</th></tr></thead><tbody>${state.expenses.map(x => `<tr><td>${esc(x.id)}</td><td>${esc(x.date)}</td><td>${esc(x.category)}</td><td>${esc(x.description)}</td><td><b>${rupiah(x.amount)}</b></td></tr>`).join("")}</tbody></table>` : empty("Belum ada pengeluaran")}</section>`;
}

function reportsPage() {
  const r = state.report; const max = Math.max(1, ...r.recent.map(x => x.orders));
  return heading("Laporan", "Rekap transaksi, pendapatan, pengeluaran, dan layanan.", `<button class="ghost-btn" data-print>⤓ Cetak laporan</button>`) + `<div class="stats-grid">${stat("Pendapatan", rupiah(r.revenue), "+")}${stat("Pengeluaran", rupiah(r.expenses), "−")}${stat("Laba bersih", rupiah(r.profit), "↗")}${stat("Pesanan selesai", r.completedCount, "✓")}</div><div class="content-grid"><section class="card"><div class="card-head"><h3>Pesanan 7 hari terakhir</h3><span class="date-chip">Periode berjalan</span></div><div class="chart">${r.recent.map(x => `<div class="bar" style="height:${Math.max(8, x.orders / max * 100)}%" title="${x.orders} pesanan"><span>${new Date(x.date).toLocaleDateString("id-ID", { weekday: "short" })}</span></div>`).join("")}</div><div class="chart-legend"><span>Total ${r.orderCount} pesanan</span><span>${r.pendingPayments} pembayaran menunggu</span></div></section><section class="card"><div class="card-head"><h3>Pesanan per layanan</h3></div>${Object.entries(r.byService).map(([name, count]) => `<div class="estimate-line"><span>${esc(name)}</span><b>${count}</b></div>`).join("") || empty("Belum ada data")}</section></div>`;
}

function usersPage() {
  return heading("Data Pelanggan", "Daftar akun pelanggan yang terdaftar dan aktivitas transaksinya.", `<button class="primary-btn" data-add-customer>+ Tambah pelanggan</button>`) +
    `<div class="stats-grid">${stat("Total pelanggan", state.users.length, "○")}${stat("Total pesanan", state.users.reduce((sum, user) => sum + Number(user.orderCount || 0), 0), "▤")}${stat("Pelanggan bertransaksi", state.users.filter(user => user.orderCount > 0).length, "✓")}${stat("Pendapatan terverifikasi", rupiah(state.users.reduce((sum, user) => sum + Number(user.totalSpent || 0), 0)), "Rp")}</div>` +
    `<section class="card table-card">${state.users.length ? `<table class="data-table"><thead><tr><th>PELANGGAN</th><th>EMAIL</th><th>TELEPON</th><th>TANGGAL DAFTAR</th><th>PESANAN</th><th>TOTAL TRANSAKSI</th></tr></thead><tbody>${state.users.map(user => `<tr><td><b>${esc(user.name)}</b></td><td>${esc(user.email)}</td><td>${esc(user.phone || "-")}</td><td>${dateTime(user.createdAt)}</td><td>${Number(user.orderCount || 0)}</td><td><b>${rupiah(user.totalSpent || 0)}</b></td></tr>`).join("")}</tbody></table>` : empty("Belum ada akun pelanggan")}</section>`;
}

const customerPages = { dashboard: customerDashboard, "new-order": newOrderPage, orders: ordersPage, payments: paymentsPage, profile: profilePage };
const adminPages = { dashboard: adminDashboard, "manage-orders": manageOrdersPage, tariffs: tariffsPage, "verify-payments": verifyPaymentsPage, expenses: expensesPage, reports: reportsPage, users: usersPage };

function orderDetail(id) {
  const o = state.orders.find(x => x.id === id); if (!o) return;
  modal(`<h2>Detail Pesanan ${esc(o.id)}</h2><p class="muted">Dibuat ${dateTime(o.createdAt)}</p><div class="stepper"><div class="step done"><i>1</i>Diterima</div><div class="step ${o.progress >= 25 ? "done" : ""}"><i>2</i>Dibayar</div><div class="step ${o.progress >= 60 ? "done" : ""}"><i>3</i>Diproses</div><div class="step ${o.progress >= 100 ? "done" : ""}"><i>4</i>Selesai</div></div><div class="receipt"><div class="receipt-line"><span>File</span><b>${esc(o.fileName)}</b></div><div class="receipt-line"><span>Layanan</span><b>${esc(o.serviceName)}</b></div><div class="receipt-line"><span>Kertas</span><b>${esc(o.paper)} · ${esc(o.paperWeight)}</b></div><div class="receipt-line"><span>Warna / sisi</span><b>${esc(o.color)} · ${esc(o.sides)}</b></div><div class="receipt-line"><span>Jumlah</span><b>${o.pages} halaman × ${o.copies}</b></div><div class="receipt-line"><span>Catatan</span><b>${esc(o.notes || "-")}</b></div><div class="receipt-line"><span>Total</span><b>${rupiah(o.total)}</b></div></div>${badge(o.status)}${o.fileAvailable ? `<p style="margin-top:16px"><button class="secondary-btn" data-order-file="${esc(o.id)}">Lihat / unduh file pesanan</button></p>` : ""}`);
}

function paymentModal(id) {
  const o = state.orders.find(x => x.id === id); if (!o) return;
  modal(`<h2>Pembayaran ${esc(o.id)}</h2><p class="muted">Total yang harus dibayar: <b>${rupiah(o.total)}</b></p><form id="paymentForm"><input type="hidden" id="payOrderId" value="${esc(o.id)}"><label>Metode pembayaran<select id="payMethod"><option>Transfer Bank</option><option>QRIS</option><option>Tunai di Toko</option></select></label><label>Bukti pembayaran<input id="proofFile" type="file" accept=".jpg,.jpeg,.png,.pdf"><small class="muted">Wajib untuk transfer dan QRIS, maksimal 7 MB.</small></label><button class="primary-btn wide" type="submit">Kirim pembayaran</button></form>`);
}

function receiptModal(id) {
  const p = state.payments.find(x => x.id === id); if (!p) return;
  modal(`<h2>Nota Transaksi</h2><div class="receipt"><div class="receipt-head"><div class="brand"><span class="brand-mark">S</span><span>Sistem Informasi Jasa Fotokopy</span></div><p>${esc(p.id)}</p></div><div class="receipt-line"><span>Pesanan</span><b>${esc(p.orderId)}</b></div><div class="receipt-line"><span>Metode</span><b>${esc(p.method)}</b></div><div class="receipt-line"><span>Tanggal</span><b>${dateTime(p.createdAt)}</b></div><div class="receipt-line"><span>Status</span><b>${esc(statusText[p.status])}</b></div><div class="receipt-line"><span>Total</span><b>${rupiah(p.amount)}</b></div></div><button class="primary-btn wide" data-print>Cetak nota</button>`);
}

function tariffModal(row = {}) {
  modal(`<h2>${row.id ? "Ubah" : "Tambah"} Tarif</h2><form id="tariffForm"><input type="hidden" id="tariffId" value="${esc(row.id || "")}"><label>Nama layanan<input id="tariffName" required value="${esc(row.name || "")}"></label><div class="field-grid"><label>Satuan<select id="tariffUnit"><option ${row.unit === "lembar" ? "selected" : ""}>lembar</option><option ${row.unit === "buku" ? "selected" : ""}>buku</option><option ${row.unit === "dokumen" ? "selected" : ""}>dokumen</option></select></label><label>Harga<input id="tariffPrice" type="number" min="0" required value="${esc(row.price ?? "")}"></label></div><label class="check"><input id="tariffActive" type="checkbox" ${row.active !== false ? "checked" : ""}> Tarif aktif</label><button class="primary-btn wide" type="submit">Simpan tarif</button></form>`);
}

function expenseModal() {
  modal(`<h2>Catat Pengeluaran</h2><form id="expenseForm"><div class="field-grid"><label>Tanggal<input id="expenseDate" type="date" value="${new Date().toISOString().slice(0, 10)}" required></label><label>Kategori<select id="expenseCategory"><option>Bahan Baku</option><option>Operasional</option><option>Perawatan Mesin</option><option>Lainnya</option></select></label></div><label>Keterangan<input id="expenseDescription" required placeholder="Contoh: Pembelian tinta printer"></label><label>Nominal<input id="expenseAmount" type="number" min="1" required></label><button class="primary-btn wide" type="submit">Simpan pengeluaran</button></form>`);
}

async function openProtectedFile(url) {
  const tab = window.open("about:blank", "_blank");
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${state.token}` } });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || "File tidak dapat dibuka.");
    }
    const blobUrl = URL.createObjectURL(await response.blob());
    if (tab) {
      tab.location.href = blobUrl;
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } else {
      const link = document.createElement("a");
      link.href = blobUrl; link.download = "file-fotokopi"; document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }
  } catch (error) {
    if (tab) tab.close();
    toast(error.message, true);
  }
}

function setOrderFile(file) {
  if (!file) return;
  const allowed = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".jpg", ".jpeg", ".png"];
  const extension = `.${file.name.split(".").pop().toLowerCase()}`;
  if (!allowed.includes(extension)) { toast("Format file pesanan tidak didukung.", true); return; }
  if (file.size > 7 * 1024 * 1024) { toast("File maksimal 7 MB.", true); return; }
  state.selectedFile = file;
  const label = $("#fileLabel");
  if (label) label.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
}

function fileToData(file) {
  return new Promise((resolve, reject) => { if (!file) return resolve(null); const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
}

function updateEstimate() {
  const service = state.tariffs.find(t => t.id === $("#serviceId")?.value); if (!service) return;
  const pages = Math.max(1, Number($("#pages").value)); const copies = Math.max(1, Number($("#copies").value));
  $("#estimateService").textContent = service.name; $("#estimateUnit").textContent = rupiah(service.price); $("#estimateQty").textContent = `${pages} × ${copies}`; $("#estimateTotal").textContent = rupiah(service.price * pages * copies);
}

async function refresh(message) { await loadData(); renderPage(); if (message) toast(message); }

function customerForm(formId, title, button) {
  modal(`<h2>${title}</h2><form id="${formId}">
    <label>Nama<input id="newName" maxlength="100" required></label>
    <label>Email<input id="newEmail" type="email" maxlength="100" required></label>
    <label>Nomor telepon<input id="newPhone" maxlength="20"></label>
    <label>Kata sandi (minimal 8 karakter)<input id="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
    <button class="primary-btn wide" type="submit">${button}</button></form>`);
}

function passwordForm() {
  modal(`<h2>Ganti kata sandi</h2><form id="changePasswordForm">
    <label>Kata sandi lama<input id="oldPassword" type="password" autocomplete="current-password" required></label>
    <label>Kata sandi baru (minimal 8 karakter)<input id="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
    <label>Ulangi kata sandi baru<input id="repeatPassword" type="password" minlength="8" autocomplete="new-password" required></label>
    <button class="primary-btn wide" type="submit">Simpan</button></form>`);
}

function customerBody() {
  return JSON.stringify({ name: $("#newName").value, email: $("#newEmail").value, phone: $("#newPhone").value, password: $("#newPassword").value });
}

async function logout(show = true) {
  if (state.token) api("/api/logout", { method: "POST", body: "{}" }).catch(() => {});
  state.token = ""; state.user = null; localStorage.removeItem("fotokopi_token"); sessionStorage.removeItem("fotokopi_token");
  $("#password").value = ""; $("#appView").classList.add("hidden"); $("#loginView").classList.remove("hidden"); if (show) toast("Anda telah keluar dari sistem.");
}

document.addEventListener("click", async event => {
  const page = event.target.closest("[data-page]")?.dataset.page;
  if (page) { state.page = page; $(".sidebar").classList.remove("open"); renderPage(); return; }
    // Tombol bantuan pelanggan dan admin
  if (event.target.closest('[data-action="help"]')) {
    modal(`
      <h2>Bantuan Sistem</h2>
      <p class="muted">Panduan penggunaan Sistem Informasi Jasa Fotokopy.</p>

      <div class="receipt">
        <div class="receipt-line">
          <span>Kelola Pesanan</span>
          <b>Lihat dan perbarui status pesanan pelanggan.</b>
        </div>
        <div class="receipt-line">
          <span>Kelola Tarif</span>
          <b>Atur harga dan jenis layanan fotokopi.</b>
        </div>
        <div class="receipt-line">
          <span>Verifikasi Pembayaran</span>
          <b>Periksa bukti pembayaran pelanggan.</b>
        </div>
        <div class="receipt-line">
          <span>Pengeluaran dan Laporan</span>
          <b>Catat biaya operasional dan lihat laporan.</b>
        </div>
      </div>

      <button class="secondary-btn wide" type="button" data-close="modal">
        Tutup
      </button>
    `);
    return;
  }
  const detail = event.target.closest("[data-detail-order]")?.dataset.detailOrder; if (detail) return orderDetail(detail);
  const pay = event.target.closest("[data-pay-order]")?.dataset.payOrder; if (pay) return paymentModal(pay);
  const receipt = event.target.closest("[data-receipt]")?.dataset.receipt; if (receipt) return receiptModal(receipt);
  const proof = event.target.closest("[data-payment-proof]")?.dataset.paymentProof; if (proof) return openProtectedFile(`/api/payments/${proof}/proof`);
  const orderFile = event.target.closest("[data-order-file]")?.dataset.orderFile; if (orderFile) return openProtectedFile(`/api/orders/${orderFile}/file`);
  if (event.target.closest("[data-close='modal']")) return closeModal();
  if (event.target.closest("[data-add-tariff]")) return tariffModal();
  const editTariff = event.target.closest("[data-edit-tariff]")?.dataset.editTariff; if (editTariff) return tariffModal(state.tariffs.find(t => t.id === editTariff));
  const deleteTariff = event.target.closest("[data-delete-tariff]")?.dataset.deleteTariff;
  if (deleteTariff && confirm("Hapus tarif ini?")) { try { await api(`/api/tariffs/${deleteTariff}`, { method: "DELETE" }); await refresh("Tarif berhasil dihapus."); } catch (e) { toast(e.message, true); } return; }
  const verify = event.target.closest("[data-verify-payment]");
  if (verify) { try { await api(`/api/payments/${verify.dataset.verifyPayment}/verify`, { method: "PUT", body: JSON.stringify({ status: verify.dataset.result }) }); await refresh(`Pembayaran berhasil ${verify.dataset.result === "verified" ? "diterima" : "ditolak"}.`); } catch (e) { toast(e.message, true); } return; }
  if (event.target.closest("[data-add-expense]")) return expenseModal();
  if (event.target.closest("[data-register]")) return customerForm("registerForm", "Daftar akun pelanggan", "Daftar");
  if (event.target.closest("[data-add-customer]")) return customerForm("addCustomerForm", "Tambah pelanggan", "Simpan");
  if (event.target.closest("[data-change-password]")) return passwordForm();
  if (event.target.closest("[data-print]")) return window.print();
  if (event.target.closest("[data-forgot]")) return toast("Untuk mengatur ulang kata sandi, silakan hubungi admin/operator toko.");
  if (event.target.closest("[data-service]")) { const id = event.target.closest("[data-service]").dataset.service; state.page = "new-order"; renderPage(); $("#serviceId").value = id; updateEstimate(); }
});

document.addEventListener("change", async event => {
  if (["serviceId", "pages", "copies"].includes(event.target.id)) updateEstimate();
  if (event.target.id === "orderFile") setOrderFile(event.target.files[0] || null);
  if (event.target.matches("[data-order-status]")) { try { await api(`/api/orders/${event.target.dataset.orderStatus}/status`, { method: "PUT", body: JSON.stringify({ status: event.target.value }) }); await refresh("Status pesanan berhasil diperbarui."); } catch (e) { toast(e.message, true); } }
});

document.addEventListener("input", event => { if (["pages", "copies"].includes(event.target.id)) updateEstimate(); });
document.addEventListener("dragover", event => {
  const zone = event.target.closest("#orderDrop");
  if (!zone) return;
  event.preventDefault(); zone.classList.add("drag");
});
document.addEventListener("dragleave", event => {
  const zone = event.target.closest("#orderDrop");
  if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("drag");
});
document.addEventListener("drop", event => {
  const zone = event.target.closest("#orderDrop");
  if (!zone) return;
  event.preventDefault(); zone.classList.remove("drag");
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  const input = $("#orderFile");
  try {
    const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
    setOrderFile(file);
  } catch { toast("Browser tidak mendukung unggah file dengan cara seret dan lepas.", true); }
});

document.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    if (event.target.id === "loginForm") {
      const data = await api("/api/login", { method: "POST", body: JSON.stringify({ email: $("#email").value.trim(), password: $("#password").value, role: state.role }) });
      state.token = data.token; state.user = data.user; state.page = "dashboard"; if ($("#rememberMe")?.checked === false) { sessionStorage.setItem("fotokopi_token", state.token); localStorage.removeItem("fotokopi_token"); } else { localStorage.setItem("fotokopi_token", state.token); sessionStorage.removeItem("fotokopi_token"); } await showApp(); toast("Login berhasil. Selamat datang!");
    }
    if (event.target.id === "registerForm") {
      const email = $("#newEmail").value.trim();
      await api("/api/register", { method: "POST", body: customerBody() }); closeModal(); $("#email").value = email; $("#password").value = ""; toast("Pendaftaran berhasil. Silakan masuk.");
    }
    if (event.target.id === "addCustomerForm") {
      await api("/api/users", { method: "POST", body: customerBody() }); closeModal(); await refresh("Pelanggan berhasil ditambahkan.");
    }
    if (event.target.id === "changePasswordForm") {
      if ($("#newPassword").value !== $("#repeatPassword").value) throw new Error("Ulangan kata sandi baru tidak sama.");
      await api("/api/password", { method: "PUT", body: JSON.stringify({ oldPassword: $("#oldPassword").value, newPassword: $("#newPassword").value }) }); closeModal(); toast("Kata sandi berhasil diganti.");
    }
    if (event.target.id === "orderForm") {
      const file = $("#orderFile").files[0]; if (!file) throw new Error("Silakan pilih file pesanan."); if (file.size > 7 * 1024 * 1024) throw new Error("File maksimal 7 MB.");
      const body = { fileName: file.name, fileData: await fileToData(file), serviceId: $("#serviceId").value, paper: $("#paper").value, paperWeight: $("#paperWeight").value, color: $("#color").value, sides: $("#sides").value, pages: Number($("#pages").value), copies: Number($("#copies").value), notes: $("#notes").value };
      await api("/api/orders", { method: "POST", body: JSON.stringify(body) }); state.page = "orders"; await refresh("Pesanan berhasil dibuat dan tersimpan.");
    }
    if (event.target.id === "paymentForm") {
      const file = $("#proofFile").files[0]; const method = $("#payMethod").value; if (method !== "Tunai di Toko" && !file) throw new Error("Unggah bukti untuk pembayaran non-tunai.");
      if (file && file.size > 7 * 1024 * 1024) throw new Error("Bukti pembayaran maksimal 7 MB.");
      await api("/api/payments", { method: "POST", body: JSON.stringify({ orderId: $("#payOrderId").value, method, proofName: file?.name || "Pembayaran tunai", proofData: await fileToData(file) }) }); closeModal(); await refresh("Pembayaran dicatat dan menunggu verifikasi admin.");
    }
    if (event.target.id === "tariffForm") {
      const id = $("#tariffId").value; const body = { name: $("#tariffName").value, unit: $("#tariffUnit").value, price: Number($("#tariffPrice").value), active: $("#tariffActive").checked };
      await api(id ? `/api/tariffs/${id}` : "/api/tariffs", { method: id ? "PUT" : "POST", body: JSON.stringify(body) }); closeModal(); await refresh("Tarif berhasil disimpan.");
    }
    if (event.target.id === "expenseForm") {
      await api("/api/expenses", { method: "POST", body: JSON.stringify({ date: $("#expenseDate").value, category: $("#expenseCategory").value, description: $("#expenseDescription").value, amount: Number($("#expenseAmount").value) }) }); closeModal(); await refresh("Pengeluaran berhasil dicatat.");
    }
  } catch (error) { toast(error.message, true); }
});

document.querySelectorAll(".role-btn").forEach(button => button.addEventListener("click", () => {
  state.role = button.dataset.role; document.querySelectorAll(".role-btn").forEach(x => x.classList.toggle("active", x === button));
  // Keamanan: kolom login tidak lagi diisi otomatis dengan akun bawaan
  $("#password").value = "";
  $("#registerBtn").classList.toggle("hidden", state.role === "admin");
}));

$("#togglePassword").addEventListener("click", () => { const input = $("#password"); input.type = input.type === "password" ? "text" : "password"; $("#togglePassword").textContent = input.type === "password" ? "Lihat" : "Sembunyikan"; });
$("#logoutBtn").addEventListener("click", () => logout());
$("#menuBtn").addEventListener("click", () => $(".sidebar").classList.toggle("open"));
$("#notifBtn").addEventListener("click", () => toast(state.user?.role === "admin" ? `${state.payments.filter(p => p.status === "pending").length} pembayaran menunggu verifikasi.` : `${state.orders.filter(o => o.status === "ready").length} pesanan siap diambil.`));
$("#globalSearch").addEventListener("input", event => { const q = event.target.value.toLowerCase(); document.querySelectorAll(".data-table tbody tr,.order-row").forEach(row => row.style.display = row.textContent.toLowerCase().includes(q) ? "" : "none"); });
document.addEventListener("keydown", event => { if (event.ctrlKey && event.key.toLowerCase() === "k") { event.preventDefault(); $("#globalSearch").focus(); } if (event.key === "Escape") closeModal(); });

(async function restoreSession() {
  if (!state.token) return;
  try { const data = await api("/api/me"); state.user = data.user; state.role = data.user.role; await showApp(); } catch { localStorage.removeItem("fotokopi_token"); sessionStorage.removeItem("fotokopi_token"); state.token = ""; }
})();