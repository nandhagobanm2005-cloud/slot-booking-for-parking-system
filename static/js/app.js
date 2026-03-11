/* ================================================================
   app.js  –  ParkKA  (Leaflet loaded before this script)
   ================================================================ */
"use strict";

// ── State ─────────────────────────────────────────────────────
const S = {
  user:         null,
  areas:        [],
  myBookings:   [],
  selectedArea: null,
  selectedSlot: null,
  pendingBook:  {},
  userLatLng:   null,   // [lat, lng] chosen by user in Track tab
  destLatLng:   null,   // [lat, lng] of destination area
  destAreaName: "",
};

let leafletMap   = null;   // Find Parking map
let trackMap     = null;   // Track map
let mapMarkers   = {};     // area.id -> L.circleMarker (find map)
let routingCtrl  = null;   // leaflet-routing-machine instance
let locDebounce  = null;

// ── DOM helpers ───────────────────────────────────────────────
const $ = id => document.getElementById(id);
function show(id)   { $(id) && $(id).classList.remove("hidden"); }
function hide(id)   { $(id) && $(id).classList.add("hidden"); }
function qs(sel)    { return document.querySelector(sel); }

function showToast(msg, isError = false) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.toggle("error", isError);
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3200);
}

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
  return r.json();
}

// ── Auth ──────────────────────────────────────────────────────
function switchTab(tab) {
  $("tabSignup").classList.toggle("active", tab === "signup");
  $("tabLogin").classList.toggle("active",  tab === "login");
  $("signupPanel").classList.toggle("active", tab === "signup");
  $("loginPanel").classList.toggle("active",  tab === "login");
}

async function signUp() {
  const name    = $("su_name").value.trim();
  const email   = $("su_email").value.trim();
  const phone   = $("su_phone").value.trim();
  const vehicle = $("su_vehicle").value.trim();
  const pass    = $("su_pass").value;
  if (!name || !email || !phone || !vehicle || !pass) {
    return setErr("signupError", "Please fill all fields.");
  }
  const btn = qs("#signupPanel .btn-primary");
  btn.disabled = true; btn.innerHTML = "<span>Creating…</span>";
  const d = await api("/api/signup", { method:"POST", body: JSON.stringify({name,email,phone,vehicle,password:pass}) });
  btn.disabled = false; btn.innerHTML = "<span>CREATE ACCOUNT →</span>";
  if (!d.ok) return setErr("signupError", d.msg);
  enterApp(d.user);
}

async function loginUser() {
  const email = $("li_email").value.trim();
  const pass  = $("li_pass").value;
  if (!email || !pass) return setErr("loginError", "Enter email and password.");
  const btn = qs("#loginPanel .btn-primary");
  btn.disabled = true; btn.innerHTML = "<span>Logging in…</span>";
  const d = await api("/api/login", { method:"POST", body: JSON.stringify({email,password:pass}) });
  btn.disabled = false; btn.innerHTML = "<span>LOGIN →</span>";
  if (!d.ok) return setErr("loginError", d.msg);
  enterApp(d.user);
}

function setErr(id, msg) {
  const el = $(id); el.textContent = msg; el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 4000);
}

async function logoutUser() {
  await api("/api/logout", { method:"POST" });
  S.user = null; S.myBookings = [];
  $("appScreen").classList.remove("active");
  $("authScreen").classList.add("active");
  if (routingCtrl) { routingCtrl.getPlan && trackMap && routingCtrl.remove && routingCtrl.remove(); routingCtrl = null; }
}

// ── App Entry ─────────────────────────────────────────────────
function enterApp(user) {
  S.user = user;
  $("authScreen").classList.remove("active");
  $("appScreen").classList.add("active");
  $("userNameDisplay").textContent = user.name;
  $("userAvatar").textContent      = user.name[0].toUpperCase();
  if (!leafletMap) initFindMap();
  loadAreas();
}

// ── App Tab Switching ─────────────────────────────────────────
function switchAppTab(tab) {
  document.querySelectorAll(".nav-tab").forEach(t => t.classList.toggle("active", t.dataset.tab === tab));
  document.querySelectorAll(".app-tab").forEach(t => t.classList.toggle("active", t.id === `tab-${tab}`));

  if (tab === "track") {
    if (!trackMap) initTrackMap();
    else trackMap.invalidateSize();
    loadTrackBookings();
  }
  if (tab === "mybookings") loadMyBookings();
  if (tab === "find" && leafletMap) leafletMap.invalidateSize();
}

// ══════════════════════════════════════════════════════════════
//  FIND PARKING TAB
// ══════════════════════════════════════════════════════════════

function initFindMap() {
  leafletMap = L.map("map", { zoomControl: true }).setView([14.5, 75.5], 7);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    { attribution:"© OpenStreetMap © CARTO", maxZoom:19 }).addTo(leafletMap);
}

async function loadAreas() {
  const areas = await api("/api/areas");
  S.areas = areas;
  areas.forEach(a => addMarker(a));
  renderAreaList(areas);
}

function addMarker(area) {
  if (mapMarkers[area.id]) return;
  const m = L.circleMarker([area.lat, area.lng], {
    radius:10, fillColor:"#f59e0b", color:"#d97706", weight:2, fillOpacity:.9,
  }).addTo(leafletMap);
  m.bindTooltip(`<b>${area.name}</b><br>${area.city}`, { className:"ltt" });
  m.on("click", () => openArea(area));
  mapMarkers[area.id] = m;
}

function renderAreaList(areas) {
  const list = $("areaList");
  if (!areas.length) { list.innerHTML = '<div class="loading">No areas found.</div>'; return; }
  list.innerHTML = areas.map(a => {
    const bc = a.available > 10 ? "green" : a.available > 4 ? "yellow" : "red";
    return `<div class="area-card" id="ac-${a.id}" onclick='openAreaById("${a.id}")'>
      <div class="area-name">${a.name}</div>
      <div class="area-meta">
        <span>${a.city}</span>
        <span class="badge ${bc}">● ${a.available} free</span>
        <span class="badge purple">⚡ EV</span>
      </div>
    </div>`;
  }).join("");
  setTimeout(() => window.runEntranceAnimation && window.runEntranceAnimation(), 50);
}

function openAreaById(id) { openArea(S.areas.find(a => a.id === id)); }

function openArea(area) {
  if (!area) return;
  S.selectedArea = area;
  leafletMap.flyTo([area.lat, area.lng], 14, { duration:1.2 });
  Object.entries(mapMarkers).forEach(([id, m]) =>
    m.setStyle({ fillColor: id === area.id ? "#10b981" : "#f59e0b", radius: id === area.id ? 14 : 10 })
  );
  document.querySelectorAll(".area-card").forEach(c => c.classList.remove("selected"));
  const card = $(`ac-${area.id}`); if (card) card.classList.add("selected");
  $("slotsPanelTitle").textContent = area.name;
  $("slotsPanelMeta").textContent  = `${area.city} • loading…`;
  $("slotsGrid").innerHTML = '<div class="loading">Loading slots…</div>';
  $("slotsPanel").classList.add("open");
  loadSlots(area.id);
}

function closeSlotsPanel() {
  $("slotsPanel").classList.remove("open");
  Object.values(mapMarkers).forEach(m => m.setStyle({ fillColor:"#f59e0b", radius:10 }));
}

async function loadSlots(areaId) {
  const data = await api(`/api/slots/${areaId}`);
  const { area, slots } = data;
  const avail = slots.filter(s => !s.booked).length;
  $("slotsPanelMeta").textContent = `${area.city} • ${avail}/20 free`;
  $("slotsGrid").innerHTML = slots.map(s => {
    const ev = s.is_ev ? "ev-" : "";
    const st = s.booked ? "booked" : "available";
    const onclick = !s.booked
      ? `onclick='startBooking(${JSON.stringify(s).replace(/'/g, "&#39;")})'`
      : "";
    return `<div class="slot-card ${ev}${st}" ${onclick}>
      ${s.is_ev ? '<span class="ev-badge">⚡</span>' : ""}
      <div class="slot-num">${s.label}</div>
      <div class="slot-type">${s.is_ev ? "EV Charging" : "Standard"}</div>
      <div class="slot-price">₹${s.price}/hr</div>
      ${s.booked ? '<div class="slot-booked-label">● BOOKED</div>' : ""}
    </div>`;
  }).join("");
  setTimeout(() => window.runEntranceAnimation && window.runEntranceAnimation(), 50);
}

// Search
function handleSearch(val) {
  const q = val.toLowerCase().trim();
  const res = $("searchResults");
  if (!q) { res.classList.add("hidden"); renderAreaList(S.areas); return; }
  const m = S.areas.filter(a => a.name.toLowerCase().includes(q) || a.city.toLowerCase().includes(q));
  renderAreaList(m);
  res.classList.remove("hidden");
  res.innerHTML = m.length
    ? m.map(a => `<div class="search-result-item" onclick="selectSearch('${a.id}')">
        ${a.name} <span style="color:var(--muted);float:right">${a.city}</span></div>`).join("")
    : '<div class="search-result-item" style="color:var(--muted)">No results</div>';
}
function selectSearch(id) {
  $("searchResults").classList.add("hidden");
  $("searchInput").value = "";
  openAreaById(id);
}

// ══════════════════════════════════════════════════════════════
//  BOOKING FLOW
// ══════════════════════════════════════════════════════════════

function startBooking(slot) {
  S.selectedSlot = slot; S.pendingBook = {};
  const today = new Date().toISOString().split("T")[0];
  const now   = new Date().toTimeString().slice(0, 5);
  $("modalTitle").textContent = `Book ${slot.label}`;
  $("modalBody").innerHTML = `
    <div class="slot-info-bar">
      <div>
        <div class="slot-id">${slot.label} ${slot.is_ev ? "⚡" : ""}</div>
        <div style="font-size:.75rem;color:var(--muted)">${S.selectedArea.name}, ${S.selectedArea.city}</div>
      </div>
      <div class="price-display">
        <div class="price-label">Base Rate</div>
        <div class="price-total" id="totalDisplay">₹${slot.price}/hr</div>
      </div>
    </div>
    <div class="form-group"><label>Mobile Number</label>
      <input type="tel" id="bk_phone" value="${S.user.phone}" placeholder="+91 XXXXX XXXXX"></div>
    <div class="form-group"><label>Vehicle Number</label>
      <input type="text" id="bk_vehicle" value="${S.user.vehicle}" placeholder="KA 01 AB 1234"></div>
    <div class="time-row">
      <div class="form-group"><label>Date</label>
        <input type="date" id="bk_date" value="${today}" min="${today}" onchange="calcPrice()"></div>
      <div class="form-group"><label>From Time</label>
        <input type="time" id="bk_from" value="${now}" onchange="calcPrice()"></div>
    </div>
    <div class="form-group"><label>Duration</label>
      <select id="bk_dur" onchange="calcPrice()">
        ${[1,2,3,4,6,8,12,24].map(h => `<option value="${h}">${h} Hour${h>1?"s":""}</option>`).join("")}
      </select></div>
    <div class="duration-info" id="durationInfo">⏱️ 1 hr × ₹${slot.price} = <strong>₹${slot.price}</strong></div>
    <button class="btn-success" onclick="goToPayment()">PROCEED TO PAYMENT →</button>`;
  openModal();
}

async function calcPrice() {
  const slot = S.selectedSlot;
  const hrs  = parseInt($("bk_dur")?.value || 1);
  const d = await api("/api/booking/preview", {
    method: "POST",
    body: JSON.stringify({ slot_idx: slot.idx, area_id: S.selectedArea.id, hours: hrs }),
  });
  const disc = hrs >= 8 ? " (20% off)" : hrs >= 4 ? " (10% off)" : "";
  const info = $("durationInfo"), disp = $("totalDisplay");
  if (info) info.innerHTML = `⏱️ ${hrs} hr${hrs>1?"s":""} × ₹${d.rate}/hr${disc} = <strong>₹${d.parking}</strong>`;
  if (disp) {
    disp.textContent = `₹${d.total}`;
    window.animateCounter && window.animateCounter(disp, parseInt(disp.textContent.replace(/\D/g,"")), d.total, 400, "₹");
  }
  S.pendingBook = d;
}

async function goToPayment() {
  const phone   = $("bk_phone").value.trim();
  const vehicle = $("bk_vehicle").value.trim();
  const date    = $("bk_date").value;
  const from    = $("bk_from").value;
  const hrs     = parseInt($("bk_dur").value);
  if (!phone || !vehicle || !date || !from) { showToast("⚠️ Fill all details.", true); return; }
  const [hh, mm] = from.split(":").map(Number);
  const to = `${String((hh + hrs) % 24).padStart(2,"0")}:${String(mm).padStart(2,"0")}`;
  if (!S.pendingBook.total) {
    const d = await api("/api/booking/preview", {
      method:"POST", body:JSON.stringify({slot_idx:S.selectedSlot.idx,area_id:S.selectedArea.id,hours:hrs})
    });
    S.pendingBook = d;
  }
  S.pendingBook = { ...S.pendingBook, phone, vehicle, date, from, to, hours: hrs };
  renderPayment();
}

function renderPayment() {
  const b = S.pendingBook, slot = S.selectedSlot;
  $("modalTitle").textContent = "💳 Payment";
  $("modalBody").innerHTML = `
    <div class="payment-methods" id="payMethods">
      <div class="pay-opt selected" onclick="selPay(this)"><span class="pay-icon">📱</span>UPI</div>
      <div class="pay-opt" onclick="selPay(this)"><span class="pay-icon">💳</span>Card</div>
      <div class="pay-opt" onclick="selPay(this)"><span class="pay-icon">🏦</span>Net Banking</div>
    </div>
    <div class="form-group" id="upiField">
      <label>UPI ID</label><input type="text" placeholder="yourname@upi"></div>
    <div class="summary-box">
      <div class="summary-line"><span>Slot</span><span>${slot.label} ${slot.is_ev?"⚡":""} – ${S.selectedArea.name}</span></div>
      <div class="summary-line"><span>Date & Time</span><span>${b.date} • ${b.from}–${b.to}</span></div>
      <div class="summary-line"><span>Duration</span><span>${b.hours} hr${b.hours>1?"s":""}</span></div>
      <div class="summary-line"><span>Parking Fee</span><span>₹${b.parking}</span></div>
      <div class="summary-line"><span>GST (18%)</span><span>₹${b.gst}</span></div>
      <div class="summary-line"><span>Booking Fee</span><span>₹${b.booking_fee}</span></div>
      <div class="summary-line"><span>Total Payable</span><span>₹${b.total}</span></div>
    </div>
    <button class="btn-success" onclick="initiateOTP()">PAY ₹${b.total} →</button>`;
}

function selPay(el) {
  document.querySelectorAll(".pay-opt").forEach(p => p.classList.remove("selected"));
  el.classList.add("selected");
  const f = $("upiField"); if (f) f.style.display = el.textContent.includes("UPI") ? "block" : "none";
}

async function initiateOTP() {
  const b = S.pendingBook, slot = S.selectedSlot;
  const btn = qs("#modalBody .btn-success");
  if (btn) { btn.disabled = true; btn.textContent = "Processing…"; }
  const d = await api("/api/booking/initiate", {
    method:"POST",
    body: JSON.stringify({
      area_id: S.selectedArea.id, slot_idx: slot.idx,
      phone: b.phone, vehicle: b.vehicle, date: b.date, from: b.from, to: b.to,
      hours: b.hours, rate: b.rate, parking: b.parking, gst: b.gst,
      booking_fee: b.booking_fee, total: b.total,
    })
  });
  if (!d.ok) { showToast("❌ " + d.msg, true); if (btn) { btn.disabled = false; btn.textContent = `PAY ₹${b.total} →`; } return; }
  S.pendingBook.otpHint = d.otp_hint;
  renderOTP();
}

function renderOTP() {
  $("modalTitle").textContent = "🔐 Verify OTP";
  $("modalBody").innerHTML = `
    <div class="otp-hint">OTP sent to <strong>${S.pendingBook.phone}</strong></div>
    <div class="otp-demo">Demo OTP: <strong>${S.pendingBook.otpHint}</strong></div>
    <div class="otp-wrap">
      ${[0,1,2,3].map(i =>
        `<input class="otp-input" id="o${i}" maxlength="1"
           oninput="otpNext(this,${i})" onkeydown="otpBack(event,${i})">`
      ).join("")}
    </div>
    <button class="btn-success" onclick="verifyOTP()">VERIFY & CONFIRM</button>
    <p style="text-align:center;margin-top:10px;font-size:.75rem;color:var(--muted);cursor:pointer" onclick="initiateOTP()">Resend OTP</p>`;
  $("o0").focus();
}

function otpNext(el, i) { el.value = el.value.replace(/\D/g,""); if (el.value && i < 3) $(`o${i+1}`).focus(); }
function otpBack(e, i)  { if (e.key === "Backspace" && !e.target.value && i > 0) $(`o${i-1}`).focus(); }

async function verifyOTP() {
  const entered = [0,1,2,3].map(i => ($(`o${i}`)?.value || "")).join("");
  if (entered.length < 4) { showToast("⚠️ Enter 4-digit OTP", true); return; }
  const btn = qs("#modalBody .btn-success");
  if (btn) { btn.disabled = true; btn.textContent = "Verifying…"; }
  const d = await api("/api/booking/confirm", { method:"POST", body: JSON.stringify({ otp: entered }) });
  if (!d.ok) {
    if (btn) { btn.disabled = false; btn.textContent = "VERIFY & CONFIRM"; }
    showToast("❌ " + d.msg, true); return;
  }
  renderConfirmation(d.booking);
  loadAreas();         // refresh availability
  if (S.selectedArea) loadSlots(S.selectedArea.id);
}

function renderConfirmation(bk) {
  $("modalTitle").textContent = "Confirmed! 🎉";
  $("modalBody").innerHTML = `
    <div class="confirm-icon">🎉</div>
    <div class="confirm-title">
      <h3>Slot Reserved!</h3>
      <p>ID: <strong style="color:var(--accent)">${bk.booking_id}</strong></p>
    </div>
    <div class="summary-box">
      <div class="confirm-row"><span>Slot</span>      <span>${bk.slot_label} ${bk.is_ev?"⚡ EV":""}</span></div>
      <div class="confirm-row"><span>Location</span>  <span>${bk.area_name}, ${bk.city}</span></div>
      <div class="confirm-row"><span>Vehicle</span>   <span>${bk.vehicle}</span></div>
      <div class="confirm-row"><span>Date</span>      <span>${bk.date}</span></div>
      <div class="confirm-row"><span>Time</span>      <span>${bk.from}–${bk.to} (${bk.hours} hr${bk.hours>1?"s":""})</span></div>
      <div class="confirm-row"><span>Paid</span>      <span style="color:var(--accent2)">₹${bk.total}</span></div>
    </div>
    <button class="btn-download" onclick='downloadInvoice(${JSON.stringify(bk).replace(/"/g,"&quot;")})'>⬇️ DOWNLOAD INVOICE</button>
    <button class="btn-success"  onclick="closeModal()">DONE ✓</button>`;
  showToast("✅ Booking confirmed! Check 'My Bookings'.");
}

// ══════════════════════════════════════════════════════════════
//  TRACK & NAVIGATE TAB
// ══════════════════════════════════════════════════════════════

function initTrackMap() {
  trackMap = L.map("trackMap", { zoomControl: true }).setView([14.5, 75.5], 7);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    { attribution:"© OpenStreetMap © CARTO", maxZoom:19 }).addTo(trackMap);
}

// Load user's bookings into the Track sidebar
async function loadTrackBookings() {
  const d = await api("/api/my-bookings");
  if (!d.ok || !d.bookings.length) {
    $("trackBookingsList").innerHTML = '<div class="loading">No bookings yet. Book a slot first!</div>';
    $("destSelect").innerHTML = '<option value="">— No bookings yet —</option>';
    return;
  }
  S.myBookings = d.bookings;

  // Populate destination select
  $("destSelect").innerHTML =
    '<option value="">— Select booked area —</option>' +
    d.bookings.map(b =>
      `<option value="${b.area_id}" data-lat="${b.area_lat}" data-lng="${b.area_lng}" data-name="${b.area_name}">
        ${b.slot_label} – ${b.area_name} (${b.date})
      </option>`
    ).join("");

  // Quick-nav cards
  $("trackBookingsList").innerHTML = d.bookings.map(b => `
    <div class="tb-booking-card" onclick="quickNav('${b.area_id}',${b.area_lat},${b.area_lng},'${b.area_name}',${b.slot_label ? `'${b.slot_label}'` : "null"})">
      <div class="tb-bc-top">
        <span class="tb-bc-slot">${b.slot_label} ${b.is_ev ? "⚡" : ""}</span>
        <span class="badge green">Confirmed</span>
      </div>
      <div class="tb-bc-area">${b.area_name}, ${b.city}</div>
      <div class="tb-bc-date">${b.date} • ${b.from}–${b.to}</div>
      <div class="nav-to-btn">🧭 Navigate here</div>
    </div>`).join("");
}

function onDestChange() {
  const sel = $("destSelect");
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) { S.destLatLng = null; return; }
  S.destLatLng  = [parseFloat(opt.dataset.lat), parseFloat(opt.dataset.lng)];
  S.destAreaName = opt.dataset.name;
  // Pan track map to destination
  if (trackMap) trackMap.setView(S.destLatLng, 13, { animate: true });
}

// Quick navigate: pre-fill destination from My Bookings card
function quickNav(areaId, lat, lng, name, slotLabel) {
  switchAppTab("track");
  S.destLatLng   = [lat, lng];
  S.destAreaName = name;
  // Select matching option in dropdown
  const sel = $("destSelect");
  for (const opt of sel.options) {
    if (opt.value === areaId) { sel.value = areaId; break; }
  }
  if (trackMap) trackMap.setView([lat, lng], 13, { animate: true });
  showToast(`📍 Destination set: ${name}${slotLabel ? " – " + slotLabel : ""}`);
}

// Debounced location search using Nominatim
function debounceLocSearch(val) {
  clearTimeout(locDebounce);
  if (!val.trim() || val.length < 3) { hide("locSuggestions"); return; }
  locDebounce = setTimeout(() => searchUserLocation(val), 500);
}

async function searchUserLocation(query) {
  if (!query.trim()) return;
  try {
    const q   = encodeURIComponent(query + ", Karnataka, India");
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${q}&limit=5`,
      { headers: { "Accept-Language": "en" } }
    );
    const results = await res.json();
    const sugg = $("locSuggestions");
    if (!results.length) { hide("locSuggestions"); return; }
    sugg.innerHTML = results.map(r =>
      `<div class="loc-sug-item" onclick="selectLocation(${r.lat},${r.lon},'${r.display_name.replace(/'/g,"&#39;")}')">
        📍 ${r.display_name}
      </div>`
    ).join("");
    show("locSuggestions");
  } catch (e) {
    console.warn("Geocode failed", e);
  }
}

function selectLocation(lat, lon, name) {
  S.userLatLng = [parseFloat(lat), parseFloat(lon)];
  $("userLocInput").value = name.split(",").slice(0, 2).join(", ");
  hide("locSuggestions");
  if (trackMap) trackMap.setView(S.userLatLng, 12, { animate: true });
  showToast("📍 Location set: " + $("userLocInput").value);
}

// GPS
function getGPSLocation() {
  if (!navigator.geolocation) { showToast("❌ GPS not available", true); return; }
  showToast("📡 Getting GPS location…");
  navigator.geolocation.getCurrentPosition(
    pos => {
      S.userLatLng = [pos.coords.latitude, pos.coords.longitude];
      $("userLocInput").value = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
      if (trackMap) trackMap.setView(S.userLatLng, 13, { animate: true });
      showToast("✅ GPS location acquired");
    },
    err => showToast("❌ GPS error: " + err.message, true),
    { timeout: 10000 }
  );
}

// Draw Route using Leaflet Routing Machine (OSRM)
async function drawRoute() {
  if (!S.userLatLng)   { showToast("⚠️ Enter your location first", true); return; }
  if (!S.destLatLng)   { showToast("⚠️ Select a destination", true); return; }

  show("routeLoading");
  hide("routeInfo");

  // Remove old routing control
  if (routingCtrl) {
    try { trackMap.removeControl(routingCtrl); } catch (e) {}
    routingCtrl = null;
  }

  // Add source/dest markers
  L.marker(S.userLatLng, {
    icon: L.divIcon({ html:"<div style='background:#3b82f6;width:14px;height:14px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 8px #3b82f6'></div>", iconSize:[14,14], iconAnchor:[7,7] })
  }).addTo(trackMap).bindPopup("📍 Your Location");

  L.marker(S.destLatLng, {
    icon: L.divIcon({ html:"<div style='background:#f59e0b;width:16px;height:16px;border-radius:4px;border:2px solid #fff;box-shadow:0 0 8px #f59e0b;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#000'>P</div>", iconSize:[16,16], iconAnchor:[8,8] })
  }).addTo(trackMap).bindPopup(`🅿 ${S.destAreaName}`).openPopup();

  routingCtrl = L.Routing.control({
    waypoints: [
      L.latLng(S.userLatLng[0], S.userLatLng[1]),
      L.latLng(S.destLatLng[0], S.destLatLng[1]),
    ],
    routeWhileDragging: false,
    addWaypoints: false,
    fitSelectedRoutes: true,
    showAlternatives: false,
    lineOptions: {
      styles: [{ color: "#3b82f6", weight: 5, opacity: 0.85 }],
      extendToWaypoints: true,
      missingRouteTolerance: 0,
    },
    createMarker: () => null, // we added our own markers above
    show: false,              // hide default panel
  }).addTo(trackMap);

  routingCtrl.on("routesfound", e => {
    hide("routeLoading");
    const route = e.routes[0];
    const distKm = (route.summary.totalDistance / 1000).toFixed(1);
    const timeMins = Math.round(route.summary.totalTime / 60);
    $("routeDist").textContent = distKm + " km";
    $("routeTime").textContent = timeMins < 60 ? `${timeMins} min` : `${Math.floor(timeMins/60)}h ${timeMins%60}m`;
    $("routeDest").textContent = S.destAreaName.split(",")[0];
    show("routeInfo");

    // Animate stat counters
    window.animateCounter && window.animateCounter($("routeDist"), 0, parseFloat(distKm), 600, "", " km");
    window.animateCounter && window.animateCounter($("routeTime"), 0, timeMins, 600, "", " min");

    // Turn-by-turn
    const turns = route.instructions || [];
    $("turnList").innerHTML = turns.slice(0, 10).map(t => {
      const icon = turnIcon(t.type);
      return `<div class="turn-item"><span class="turn-icon">${icon}</span><span>${t.text}</span></div>`;
    }).join("") + (turns.length > 10 ? `<div class="turn-item"><span class="turn-icon">…</span><span>${turns.length - 10} more steps</span></div>` : "");
  });

  routingCtrl.on("routingerror", () => {
    hide("routeLoading");
    showToast("❌ Could not calculate route. Check internet connection.", true);
  });
}

function turnIcon(type) {
  const icons = {
    "Straight": "⬆️", "SlightRight": "↗️", "SlightLeft": "↖️",
    "Right": "➡️", "Left": "⬅️", "SharpRight": "↪️", "SharpLeft": "↩️",
    "TurnAround": "🔄", "Roundabout": "🔃", "DestinationReached": "🏁",
    "WaypointReached": "📍", "Depart": "🚀",
  };
  return icons[type] || "•";
}

function clearRoute() {
  if (routingCtrl) { try { trackMap.removeControl(routingCtrl); } catch (e) {} routingCtrl = null; }
  hide("routeInfo");
  S.userLatLng = null; S.destLatLng = null;
  $("userLocInput").value = ""; $("destSelect").value = "";
  if (trackMap) { trackMap.eachLayer(l => { if (l instanceof L.Marker) trackMap.removeLayer(l); }); }
  showToast("Route cleared.");
}

// ══════════════════════════════════════════════════════════════
//  MY BOOKINGS TAB
// ══════════════════════════════════════════════════════════════

async function loadMyBookings() {
  $("myBookingsList").innerHTML = '<div class="loading">Loading…</div>';
  const d = await api("/api/my-bookings");
  if (!d.ok || !d.bookings.length) {
    $("myBookingsList").innerHTML = '<div class="loading" style="padding:30px">No bookings yet. Book a parking slot to see them here!</div>';
    return;
  }
  S.myBookings = d.bookings;
  $("myBookingsList").innerHTML = d.bookings.map(b => `
    <div class="booking-card">
      <div class="bc-header">
        <div>
          <div class="bc-slot">${b.slot_label} ${b.is_ev ? "⚡" : ""}</div>
          <div class="bc-area">${b.area_name}, ${b.city}</div>
        </div>
        <span class="bc-status confirmed">✓ Confirmed</span>
      </div>
      <div class="bc-rows">
        <div class="bc-row"><span>Vehicle</span>  <span>${b.vehicle}</span></div>
        <div class="bc-row"><span>Date</span>     <span>${b.date}</span></div>
        <div class="bc-row"><span>Time</span>     <span>${b.from}–${b.to} (${b.hours} hr${b.hours>1?"s":""})</span></div>
        <div class="bc-row"><span>Amount</span>   <span style="color:var(--accent2)">₹${b.total}</span></div>
        <div class="bc-row"><span>Booking ID</span><span style="font-size:.72rem;color:var(--muted)">${b.booking_id}</span></div>
      </div>
      <div class="bc-actions">
        <div class="btn-invoice" onclick='downloadInvoice(${JSON.stringify(b).replace(/"/g,"&quot;")})'>⬇️ Invoice</div>
        <div class="btn-navigate" onclick="quickNav('${b.area_id}',${b.area_lat},${b.area_lng},'${b.area_name}','${b.slot_label}')">🧭 Navigate</div>
      </div>
    </div>`).join("");
  setTimeout(() => window.runEntranceAnimation && window.runEntranceAnimation(), 50);
}

// ══════════════════════════════════════════════════════════════
//  INVOICE
// ══════════════════════════════════════════════════════════════

function downloadInvoice(bk) {
  if (typeof bk === "string") bk = JSON.parse(bk);
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>ParkKA Invoice ${bk.booking_id}</title>
<style>
  body{font-family:'Segoe UI',sans-serif;background:#fff;color:#111;max-width:640px;margin:40px auto;padding:30px;}
  .hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #f59e0b;}
  .logo{font-size:2rem;font-weight:900;color:#f59e0b;letter-spacing:2px;}
  .meta{text-align:right;font-size:.8rem;color:#555;}
  h4{color:#f59e0b;font-size:.7rem;text-transform:uppercase;letter-spacing:1px;margin:16px 0 6px;}
  table{width:100%;border-collapse:collapse;margin-bottom:10px;}
  td{padding:9px 12px;border-bottom:1px solid #eee;font-size:.85rem;}
  td:last-child{text-align:right;font-weight:600;}
  .total td{background:#f59e0b;color:#000;font-weight:900;font-size:.95rem;border-radius:4px;}
  .stamp{display:inline-block;border:3px solid #10b981;color:#10b981;padding:6px 16px;border-radius:8px;font-weight:800;font-size:.88rem;letter-spacing:2px;transform:rotate(-4deg);margin:12px 0;}
  .footer{margin-top:24px;text-align:center;font-size:.74rem;color:#aaa;border-top:1px solid #eee;padding-top:12px;}
</style></head><body>
<div class="hdr">
  <div><div class="logo">🅿 ParkKA</div><div style="font-size:.76rem;color:#666;margin-top:3px">Karnataka Smart Parking</div></div>
  <div class="meta"><strong>TAX INVOICE</strong><br>${bk.booking_id}<br>${bk.date}</div>
</div>
<h4>Booking Details</h4>
<table>
  <tr><td>Location</td>    <td>${bk.area_name}, ${bk.city}</td></tr>
  <tr><td>Slot</td>        <td>${bk.slot_label} ${bk.is_ev?"(EV Charging)":"(Standard)"}</td></tr>
  <tr><td>Vehicle</td>     <td>${bk.vehicle}</td></tr>
  <tr><td>Mobile</td>      <td>${bk.phone}</td></tr>
  <tr><td>Date</td>        <td>${bk.date}</td></tr>
  <tr><td>Time</td>        <td>${bk.from}–${bk.to} (${bk.hours} hr${bk.hours>1?"s":""})</td></tr>
</table>
<h4>Payment Summary</h4>
<table>
  <tr><td>Parking (${bk.hours}hr × ₹${bk.rate})</td><td>₹${bk.parking}</td></tr>
  <tr><td>GST 18%</td>     <td>₹${bk.gst}</td></tr>
  <tr><td>Booking Fee</td> <td>₹${bk.booking_fee}</td></tr>
  <tr class="total"><td>Total Paid</td><td>₹${bk.total}</td></tr>
</table>
<div style="text-align:center"><div class="stamp">PAID ✓</div></div>
<div class="footer">ParkKA – Karnataka Smart Parking • support@parkka.in<br>Computer-generated invoice, no signature required.</div>
</body></html>`;
  const a = Object.assign(document.createElement("a"), {
    href:     URL.createObjectURL(new Blob([html], { type:"text/html" })),
    download: `ParkKA_Invoice_${bk.booking_id}.html`,
  });
  a.click();
  showToast("📄 Invoice downloaded!");
}

// ── Modal ─────────────────────────────────────────────────────
function openModal()  { $("modalOverlay").classList.remove("hidden"); }
function closeModal() { $("modalOverlay").classList.add("hidden"); }

document.addEventListener("DOMContentLoaded", () => {
  $("modalOverlay").addEventListener("click", e => {
    if (e.target === $("modalOverlay")) closeModal();
  });
});
