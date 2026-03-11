/* ================================================================
   animations.js  –  ParkKA 3D & Particle Animations
   ================================================================ */
"use strict";

// ── Particle Background Canvas ────────────────────────────────
(function initParticles() {
  const canvas = document.getElementById("bgCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let W, H, particles = [], animId;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  class Particle {
    constructor() { this.reset(true); }
    reset(init = false) {
      this.x   = Math.random() * W;
      this.y   = init ? Math.random() * H : H + 10;
      this.r   = Math.random() * 1.5 + 0.3;
      this.vx  = (Math.random() - 0.5) * 0.3;
      this.vy  = -(Math.random() * 0.6 + 0.2);
      this.life = Math.random() * 0.6 + 0.2;
      this.decay = Math.random() * 0.002 + 0.001;
      const hues = [210, 220, 40, 160]; // blue, navy, amber, green
      this.hue = hues[Math.floor(Math.random() * hues.length)];
      this.sat = Math.floor(Math.random() * 30 + 60);
      this.connected = [];
    }
    update() {
      this.x += this.vx;
      this.y += this.vy;
      this.life -= this.decay;
      if (this.life <= 0 || this.y < -10) this.reset();
    }
    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${this.hue},${this.sat}%,70%,${this.life})`;
      ctx.fill();
    }
  }

  function spawnParticles() {
    const count = Math.min(120, Math.floor((W * H) / 12000));
    particles = Array.from({ length: count }, () => new Particle());
  }

  function drawConnections() {
    const maxDist = 120;
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const d  = Math.sqrt(dx * dx + dy * dy);
        if (d < maxDist) {
          const alpha = (1 - d / maxDist) * 0.12;
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(59,130,246,${alpha})`;
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
      }
    }
  }

  function loop() {
    ctx.clearRect(0, 0, W, H);
    drawConnections();
    particles.forEach(p => { p.update(); p.draw(); });
    animId = requestAnimationFrame(loop);
  }

  window.addEventListener("resize", () => { resize(); spawnParticles(); });
  resize();
  spawnParticles();
  loop();
})();

// ── Auth Screen: tilt hero on mouse move ──────────────────────
document.addEventListener("mousemove", e => {
  const hero = document.getElementById("hero3d");
  if (!hero) return;
  const cx = window.innerWidth  / 2;
  const cy = window.innerHeight / 2;
  const dx = (e.clientX - cx) / cx;
  const dy = (e.clientY - cy) / cy;
  hero.style.transform = `rotateY(${dx * 8}deg) rotateX(${-dy * 6}deg)`;
});

// ── Entrance animation helper (staggered slide-up) ────────────
window.runEntranceAnimation = function () {
  const els = document.querySelectorAll(
    ".area-card, .booking-card, .slot-card, .tb-booking-card"
  );
  els.forEach((el, i) => {
    el.style.opacity = "0";
    el.style.transform = "translateY(18px)";
    el.style.transition = `opacity .35s ease ${i * 0.06}s, transform .35s ease ${i * 0.06}s`;
    requestAnimationFrame(() => {
      el.style.opacity = "1";
      el.style.transform = "translateY(0)";
    });
  });
};

// ── Ripple on btn-primary clicks ──────────────────────────────
document.addEventListener("click", e => {
  const btn = e.target.closest(".btn-primary,.btn-success,.btn-route,.btn-download");
  if (!btn) return;
  const rect  = btn.getBoundingClientRect();
  const rip   = document.createElement("span");
  const size  = Math.max(rect.width, rect.height) * 2;
  Object.assign(rip.style, {
    position:    "absolute",
    width:       size + "px",
    height:      size + "px",
    left:        e.clientX - rect.left - size / 2 + "px",
    top:         e.clientY - rect.top  - size / 2 + "px",
    borderRadius:"50%",
    background:  "rgba(255,255,255,0.18)",
    transform:   "scale(0)",
    animation:   "ripple .55s ease-out forwards",
    pointerEvents:"none",
  });
  btn.style.position = "relative";
  btn.style.overflow = "hidden";
  btn.appendChild(rip);
  setTimeout(() => rip.remove(), 600);
});

// Inject ripple keyframe once
if (!document.getElementById("rippleStyle")) {
  const s = document.createElement("style");
  s.id = "rippleStyle";
  s.textContent = "@keyframes ripple{to{transform:scale(1);opacity:0}}";
  document.head.appendChild(s);
}

// ── Floating chips parallax on scroll / tilt ─────────────────
document.addEventListener("mousemove", e => {
  const chips = document.querySelectorAll(".float-chip");
  chips.forEach((chip, i) => {
    const depth = (i + 1) * 0.012;
    const x = (e.clientX - window.innerWidth  / 2) * depth;
    const y = (e.clientY - window.innerHeight / 2) * depth;
    chip.style.transform = `translate(${x}px,${y}px)`;
  });
});

// ── Counter animation for price/stats ────────────────────────
window.animateCounter = function (el, from, to, duration = 800, prefix = "", suffix = "") {
  const start = performance.now();
  function step(now) {
    const p    = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    el.textContent = prefix + Math.round(from + (to - from) * ease) + suffix;
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
};

// ── Nav tab underline slide animation ────────────────────────
window.animateTabSwitch = function (newTab) {
  const tabs = document.querySelectorAll(".nav-tab");
  tabs.forEach(t => {
    t.classList.remove("active");
    if (t.dataset.tab === newTab) t.classList.add("active");
  });
};

// ── Map marker pulse animation (CSS injected) ─────────────────
if (!document.getElementById("markerPulseStyle")) {
  const s = document.createElement("style");
  s.id = "markerPulseStyle";
  s.textContent = `
    @keyframes markerPulse {
      0%   { box-shadow: 0 0 0 0   rgba(245,158,11,.6); }
      70%  { box-shadow: 0 0 0 14px rgba(245,158,11,0);  }
      100% { box-shadow: 0 0 0 0   rgba(245,158,11,0);   }
    }
    .leaflet-interactive { animation: markerPulse 2s infinite; }
  `;
  document.head.appendChild(s);
}

// ── Slot card hover glow particle burst ──────────────────────
document.addEventListener("mouseenter", e => {
  const card = e.target.closest(".slot-card.available,.slot-card.ev-available");
  if (!card) return;
  card.style.boxShadow = card.classList.contains("ev-available")
    ? "0 0 18px rgba(99,102,241,.4)"
    : "0 0 18px rgba(16,185,129,.4)";
}, true);
document.addEventListener("mouseleave", e => {
  const card = e.target.closest(".slot-card");
  if (!card) return;
  card.style.boxShadow = "";
}, true);

console.log("[ParkKA] Animations loaded ✓");
