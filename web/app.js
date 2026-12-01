/* OroFacial patient app. Plain JavaScript, no build step. All text in Armenian.
   One layout for computer and phone: grids widen on large screens, the booking summary sits beside the steps. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const view = $("#view");
  const MONTHS_OF = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
  const MONTHS = ["Հունվար", "Փետրվար", "Մարտ", "Ապրիլ", "Մայիս", "Հունիս", "Հուլիս", "Օգոստոս", "Սեպտեմբեր", "Հոկտեմբեր", "Նոյեմբեր", "Դեկտեմբեր"];
  const MON_SHORT = ["հուն", "փետ", "մար", "ապր", "մայ", "հուն", "հուլ", "օգս", "սեպ", "հոկ", "նոյ", "դեկ"];
  const DAYS = ["կիրակի", "երկուշաբթի", "երեքշաբթի", "չորեքշաբթի", "հինգշաբթի", "ուրբաթ", "շաբաթ"];
  const WD = ["Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ", "Կիր"];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = (n) => String(n || "").split(" ").map((w) => w[0] || "").join("").slice(0, 2);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const S = { clinic: null, token: store.get("of_token"), me: null, book: {}, nextFree: null };

  // line icons
  const I = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    user: I('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'),
    tooth: I('<path d="M7.5 3.5c-2.4 0-4 1.9-4 4.6 0 2.2.9 3.6 1.6 5.4.8 2.2.9 7 2.7 7 1.5 0 1.6-3.8 2.4-5.6.4-.9 1-1.3 1.8-1.3s1.4.4 1.8 1.3c.8 1.8.9 5.6 2.4 5.6 1.8 0 1.9-4.8 2.7-7 .7-1.8 1.6-3.2 1.6-5.4 0-2.7-1.6-4.6-4-4.6-1.8 0-2.7 1-4.5 1s-2.7-1-4.5-1z"/>'),
    cal: I('<path d="M7 3v3M17 3v3M4 9h16"/><rect x="4" y="5.5" width="16" height="15" rx="1.5"/>'),
    clock: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    phone: I('<path d="M5 3.5h3.2l1.6 4-2 1.3a10.5 10.5 0 0 0 5.4 5.4l1.3-2 4 1.6V17a2.5 2.5 0 0 1-2.5 2.5A14.5 14.5 0 0 1 2.5 6 2.5 2.5 0 0 1 5 3.5z"/>'),
    pin: I('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
    back: I('<path d="M15 6l-6 6 6 6"/>'),
    next: I('<path d="M9 6l6 6-6 6"/>'),
    sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
    sunset: I('<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v4M5 9.5l1.6 1.2M19 9.5l-1.6 1.2"/>'),
    moon: I('<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>'),
    check: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    gift: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5h16V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 7.5h18v3H3zM12 7.5V21M12 7.5c-1.5-3.5-5.5-3.5-5.5-1.2 0 1.2 2 1.2 5.5 1.2zM12 7.5c1.5-3.5 5.5-3.5 5.5-1.2 0 1.2-2 1.2-5.5 1.2z"/></svg>`,
    share: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M8 7.5l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`,
    calBtn: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v3M17 3v3M4 9h16M5 5.5h14a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1zM12 12.5v5M9.5 15h5"/></svg>`,
  };
  const SVC_IC = { consult: I('<path d="M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-7l-4.5 4v-4H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M8.5 9h7M8.5 12h4.5"/>'),
    pain: I('<path d="M13 2.5 5.5 13.5h6l-1 8 8-11.5h-6z"/>'), clean: I('<path d="M4 20c3-1 5.5-3.5 7-7"/><path d="M10 12.5l3.5 3.5"/><path d="M12.5 10 18 4.5a1.8 1.8 0 0 1 2.5 2.5L15 12.5"/>'),
    ortho: I('<path d="M3 12c2.5-2.3 5.6-3.5 9-3.5s6.5 1.2 9 3.5"/><rect x="5" y="9.6" width="3" height="3" rx=".6"/><rect x="10.5" y="8.6" width="3" height="3" rx=".6"/><rect x="16" y="9.6" width="3" height="3" rx=".6"/><path d="M3 15.5c2.5 1.6 5.6 2.5 9 2.5s6.5-.9 9-2.5"/>'),
    surgery: I('<path d="M4 20 15.5 8.5"/><path d="M14 4.5 19.5 10l-3 3L11 7.5z"/>') };
  const svcIcon = (key) => SVC_IC[key] || IC.tooth;

  // ---------------------------------------------------------------- helpers
  async function api(path, opts = {}) {
    const headers = { "Content-Type": "application/json" };
    if (S.token) headers.Authorization = "Bearer " + S.token;
    const res = await fetch(path, { method: opts.body ? "POST" : "GET", ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (res.status === 401 && S.token && !path.startsWith("/api/auth")) { setToken(null); }
    if (!res.ok) throw new Error(data.error || "Կապի խնդիր։ Փորձեք կրկին։");
    return data;
  }
  function setToken(t) { S.token = t; S.me = null; store.set("of_token", t); }
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), 3200);
  }
  const todayIso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dateObj = (d) => new Date(d + "T12:00:00");
  function niceDay(d, today) {
    const diff = Math.round((dateObj(d) - dateObj(today || todayIso())) / 864e5);
    if (diff === 0) return "այսօր";
    if (diff === 1) return "վաղը";
    const o = dateObj(d);
    return DAYS[o.getDay()] + ", " + o.getDate() + " " + MONTHS_OF[o.getMonth()];
  }
  const when = (iso) => { const t = new Date(iso); return isNaN(t) ? "" : t.toLocaleString("hy-AM", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
  const longDay = (d) => { const o = dateObj(d); return o.getDate() + " " + MONTHS_OF[o.getMonth()] + ", " + DAYS[o.getDay()]; };
  const doctor = (k) => S.clinic.doctors.find((d) => d.key === k);
  const avatar = (d, cls = "") => `<div class="ava ${cls}">${d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy">` : esc(initials(d.name))}</div>`;
  const stars = (n) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
  const rating = (d) => (d.rating ? `<span class="rt"><span class="stars">★</span> ${d.rating} · ${d.ratings} գնահատական</span>` : "");
  async function loadMe() {
    if (!S.token) { setBadge(0); return null; }
    try { S.me = await api("/api/me"); } catch { S.me = null; }
    setBadge(S.me ? S.me.unread : 0);
    return S.me;
  }
  function setBadge(n) { document.querySelectorAll("[data-badge]").forEach((b) => { b.textContent = n; b.classList.toggle("hidden", !n); }); }
  function render(html) { view.innerHTML = html; window.scrollTo(0, 0); }
  const secHead = (eyebrow, title, extra = "") => `<div class="sec-h"><div>${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : ""}<h2>${title}</h2></div>${extra}</div>`;

  function doctorCard(d) {
    return `<article class="dcard"><a href="#/doctor/${esc(d.key)}" tabindex="-1" aria-hidden="true">${avatar(d, "card")}</a>
      <div class="body"><span class="spec">${esc(d.specialty_name)}</span><a class="name" href="#/doctor/${esc(d.key)}">${esc(d.name)}</a>${rating(d)}
        <div class="acts"><a class="btn ghost" href="#/doctor/${esc(d.key)}">Պրոֆիլ</a><a class="btn" href="#/book/d/${esc(d.key)}">Ամրագրել</a></div></div></article>`;
  }
  const serviceCard = (s, href) => `<a class="scard" href="${href}"><span class="ic">${svcIcon(s.key)}</span><span class="t"><b>${esc(s.label)}</b><span>${s.min} րոպե</span></span><span class="p">${esc(s.price)}</span><span class="go">${IC.next}</span></a>`;

  // ---------------------------------------------------------------- home
  async function home() {
    const c = S.clinic;
    const first = S.me ? ", " + esc(S.me.name.split(" ")[0]) : "";
    render(`
      <div class="hero-grid">
        <div class="welcome"><div class="eyebrow">${esc(c.full_name)}</div><h1>Բարի գալուստ${first}</h1>
          <p class="muted">Ընտրեք բժշկին, ծառայությունը և ազատ ժամը։ Հայտը կհաստատի բժիշկը, և Դուք կստանաք ծանուցում։</p>
          <div class="acts"><a class="btn" href="#/book">${IC.calBtn}<span>Ամրագրել այց</span></a><a class="btn ghost" href="#/visits">Իմ այցերը</a></div></div>
        <div id="hero"><div class="skeleton" style="height:240px"></div></div>
      </div>
      <div class="info">
        <div>${IC.clock}<span><small>Աշխատանքային ժամեր</small><b>${esc(c.hours)}</b></span></div>
        <a href="tel:${esc(c.phone)}">${IC.phone}<span><small>Հեռախոս</small><b>${esc(c.phone)}</b></span></a>
        <a href="${esc(c.links.map || c.links.route || "#")}" target="_blank" rel="noopener">${IC.pin}<span><small>Հասցե</small><b>${esc(c.address)}</b></span></a>
      </div>
      <section class="sec">${secHead("Մեր թիմը", "Բժիշկներ", `<a class="link" href="#/book">Ամրագրել →</a>`)}<div class="dgrid scroll">${c.doctors.map(doctorCard).join("")}</div></section>
      <section class="sec">${secHead("Ծառայություններ", "Ծառայություններ և գներ")}<div class="sgrid">${c.services.map((s) => serviceCard(s, "#/book/s/" + esc(s.key))).join("")}</div>
        ${c.price_note ? `<p class="note-line">${esc(c.price_note)}</p>` : ""}</section>
      <section id="gallery" class="sec hidden">${secHead("Լուսանկարներ", "Մեր աշխատանքները")}<div class="gallery"></div></section>
      <section id="reviews" class="sec hidden"><div class="rh"></div><div class="rgrid"></div></section>
      <section class="sec">${secHead("Կապ", "Այցելեք մեզ")}<div class="contact-grid">
        <div class="panel"><h3>${esc(c.full_name)}</h3>${(c.address_lines && c.address_lines.length ? c.address_lines.slice(1) : [c.address]).map((x) => `<p class="muted">${esc(x)}</p>`).join("")}<p class="muted">${esc(c.hours)}</p>
          <div class="acts"><a class="btn" href="tel:${esc(c.phone)}">${IC.phone.replace('class="i"', "")}<span>Զանգահարել</span></a><a class="btn ghost" href="${esc(c.links.route || c.links.map || "#")}" target="_blank" rel="noopener">Երթուղի</a></div>
          <div class="msgr">${["whatsapp", "viber", "telegram", "instagram", "facebook"].filter((k) => c.links[k]).map((k) => `<a href="${esc(c.links[k])}" target="_blank" rel="noopener">${k[0].toUpperCase() + k.slice(1)}</a>`).join("")}</div></div>
        <a class="panel mark" href="${esc(c.website || "/")}" style="text-decoration:none"><b>Կլինիկայի կայքը</b><span>Ծառայություններ, բժիշկներ և կլինիկայի մասին →</span></a>
      </div></section>
      ${installTip()}`);
    api("/api/next-free").then((nf) => {
      S.nextFree = nf;
      const b = nf.best;
      $("#hero").innerHTML = b ? `
        <div class="slot-hero"><p class="lbl">Ամենամոտ ազատ ժամը</p>
          <div class="when"><span class="time">${esc(b.time)}</span><span class="day">${esc(niceDay(b.date, nf.today))}</span></div>
          <p class="who"><b>${esc(b.doctor_name)}</b> · ${esc(b.reason_label)}</p>
          <a class="btn gold" href="#/book/quick">Ամրագրել այս ժամը</a></div>` : `
        <div class="slot-hero empty"><p class="lbl">Ամենամոտ ազատ ժամը</p><p class="time" style="margin-top:12px">Առաջիկա օրերին ազատ ժամ չկա</p><p class="who">Զանգահարեք կլինիկա՝ ${esc(c.phone)}</p></div>`;
    }).catch(() => { $("#hero").innerHTML = ""; });
    api("/api/photos").then((ph) => {
      if (!ph.length) return;
      $("#gallery").classList.remove("hidden");
      $("#gallery .gallery").innerHTML = ph.slice(0, 12).map((p) => `<figure><img src="${esc(p.url)}" alt="${esc(p.caption)}" loading="lazy"></figure>`).join("");
    }).catch(() => {});
    api("/api/reviews").then((r) => {
      if (!r.reviews.length) return;
      $("#reviews").classList.remove("hidden");
      $("#reviews .rh").innerHTML = secHead("Կարծիքներ", "Պացիենտների կարծիքները", `<span class="muted"><span class="stars">★</span> ${r.average} · ${r.count}</span>`);
      $("#reviews .rgrid").innerHTML = r.reviews.slice(0, 6).map((x) => `<div class="review"><div class="row"><b>${esc(x.name)}</b><span class="stars">${stars(x.stars)}</span></div>
        ${x.text ? `<p>${esc(x.text)}</p>` : ""}<p class="who">${esc(x.doctor)}</p></div>`).join("");
    }).catch(() => {});
  }

  function installTip() {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (standalone || !ios || store.get("of_tip")) return "";
    return `<div class="install-tip" id="tip">Տեղադրեք հավելվածը․ սեղմեք «Կիսվել» ${IC.share}, ապա «Ավելացնել գլխավոր էկրանին»։
      <button class="btn small ghost" style="margin-top:8px" onclick="localStorage.setItem('of_tip','1');this.parentNode.remove()">Լավ</button></div>`;
  }

  // ---------------------------------------------------------------- doctor page
  async function doctorPage(key) {
    const d = doctor(key);
    if (!d) return go("#/");
    const photos = (await api("/api/photos").catch(() => [])).filter((p) => p.doctor === key);
    const others = S.clinic.doctors.filter((x) => x.key !== key).slice(0, 4);
    render(`
      <a class="back" href="#/">${IC.back}<span>Բոլոր բժիշկները</span></a>
      <div class="dp">
        <div class="dp-img">${avatar(d, "lg")}</div>
        <div>
          <div class="eyebrow">${esc(d.specialty_name)}</div>
          <h1>${esc(d.name)}</h1>
          ${d.rating ? `<p><span class="stars">${stars(d.rating)}</span> <span class="muted">${d.rating} · ${d.ratings} գնահատական</span></p>` : ""}
          ${d.bio ? `<p class="bio">${esc(d.bio)}</p>` : ""}
          ${d.hours ? `<div class="hrs">${IC.clock}<span><small>Ընդունելության ժամեր</small><b>${esc(d.hours)}</b></span></div>` : ""}
          <div class="acts"><a class="btn" href="#/book/d/${esc(d.key)}">${IC.calBtn}<span>Ամրագրել այց</span></a><a class="btn ghost" href="tel:${esc(S.clinic.phone)}">Զանգահարել</a></div>
        </div>
      </div>
      <section class="sec">${secHead("Ծառայություններ", "Ինչով կարող է օգնել")}<div class="sgrid">${d.reasons.map((r) => serviceCard(r, `#/book/d/${esc(d.key)}/${esc(r.key)}`)).join("")}</div>
        ${S.clinic.price_note ? `<p class="note-line">${esc(S.clinic.price_note)}</p>` : ""}</section>
      ${photos.length ? `<section class="sec">${secHead("Լուսանկարներ", "Աշխատանքներ")}<div class="gallery">${photos.map((p) => `<figure><img src="${esc(p.url)}" alt="${esc(p.caption)}" loading="lazy"></figure>`).join("")}</div></section>` : ""}
      ${others.length ? `<section class="sec">${secHead("Թիմը", "Այլ բժիշկներ")}<div class="dgrid scroll">${others.map(doctorCard).join("")}</div></section>` : ""}`);
  }

  // ---------------------------------------------------------------- booking
  const STEP_NAMES = ["Բժիշկ", "Ծառայություն", "Օր", "Ժամ", "Հաստատում"];
  function stepper(n) {
    return `<ol class="stepper" aria-label="Քայլ ${n}՝ 5-ից">${STEP_NAMES.map((s, i) => `<li class="${i + 1 < n ? "done" : i + 1 === n ? "on" : ""}"${i + 1 === n ? ' aria-current="step"' : ""}><span>${i + 1}. ${s}</span></li>`).join("")}</ol><p class="step-cap">Քայլ ${n}՝ 5-ից · <b>${STEP_NAMES[n - 1]}</b></p>`;
  }
  function summary() {
    const B = S.book, d = B.doctor && doctor(B.doctor), r = d && B.reason && d.reasons.find((x) => x.key === B.reason);
    const row = (icon, label, val) => `<div><dt>${icon}</dt><dd class="${val ? "" : "empty"}"><small>${label}</small><b>${val ? esc(val) : "Ընտրված չէ"}</b></dd></div>`;
    const blank = !d && !B.service;
    const svc = r ? r.name : B.service ? (S.clinic.services.find((s) => s.key === B.service) || {}).name : "";
    return `<aside class="bk-side"><div class="sum${blank ? " blank" : ""}"><h3>Ձեր այցը</h3><dl>
      ${row(IC.user, "Բժիշկ", d ? d.name : "")}
      ${row(IC.tooth, "Ծառայություն", svc)}
      ${row(IC.cal, "Օր", B.date ? longDay(B.date) : "")}
      ${row(IC.clock, "Ժամ", B.time ? B.time + (r ? " · " + r.min + " րոպե" : "") : "")}
    </dl>${r ? `<div class="total"><span>Գինը</span><b>${esc(r.price)}</b></div>` : ""}
    <p class="help">Հայտը կուղարկվի բժշկին։ Պատասխանը կտեսնեք «Իմ այցերը» բաժնում։</p></div></aside>`;
  }
  function stepView(n, title, sub, body) {
    render(`<div class="bk"><div class="bk-main">${stepper(n)}
      <div class="bk-head">${n > 1 ? `<button class="backbtn" type="button" data-back aria-label="Հետ">${IC.back}</button>` : ""}<div class="grow"><h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div></div>
      <div id="stepBody">${body}</div></div>${summary()}</div>`);
  }
  function bindBack(fn) { const b = view.querySelector("[data-back]"); if (b) b.onclick = fn; }

  function bookStart(args) {
    const B = (S.book = { doctor: null, reason: null, date: null, time: null, promo: null, service: null });
    if (args[0] === "quick" && S.nextFree && S.nextFree.best) {
      const b = S.nextFree.best;
      Object.assign(B, { doctor: b.doctor, reason: b.reason, date: b.date, time: b.time });
      return stepConfirm();
    }
    if (args[0] === "d" && doctor(args[1])) {
      B.doctor = args[1];
      if (args[2] && doctor(args[1]).reasons.some((r) => r.key === args[2])) { B.reason = args[2]; return stepDate(); }
      return stepReason();
    }
    if (args[0] === "s") { B.service = args[1]; }
    stepDoctor();
  }

  function stepDoctor() {
    const B = S.book;
    B.doctor = null; B.reason = null; B.date = null; B.time = null;
    let docs = S.clinic.doctors;
    const svc = B.service && S.clinic.services.find((s) => s.key === B.service);
    if (svc) docs = docs.filter((d) => svc.doctors.includes(d.key));
    const fav = S.me && S.me.favourite;
    docs = [...docs].sort((a, b) => (b.key === fav) - (a.key === fav));
    stepView(1, "Ընտրեք բժշկին", svc ? "Ծառայություն՝ " + esc(svc.label) : "Բոլոր բժիշկներն ընդունում են առցանց ամրագրմամբ։",
      `<div class="opts">${docs.map((d) => `<button type="button" class="opt" data-k="${esc(d.key)}">${d.key === fav ? '<span class="tag">Ձեր բժիշկը</span>' : ""}${avatar(d)}
        <span class="t"><b>${esc(d.name)}</b><span>${esc(d.specialty_name)}</span>${d.rating ? `<span><span class="stars">★</span> ${d.rating}</span>` : ""}</span>${IC.next}</button>`).join("")}</div>`);
    view.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => {
      B.doctor = b.dataset.k;
      if (svc && doctor(B.doctor).reasons.some((r) => r.key === svc.key)) { B.reason = svc.key; return stepDate(); }
      stepReason();
    });
  }

  function stepReason() {
    const B = S.book, d = doctor(B.doctor);
    B.reason = null; B.date = null; B.time = null;
    stepView(2, "Ընտրեք ծառայությունը", "Ծառայությունից է կախված այցի տևողությունը։",
      `<div class="opts">${d.reasons.map((r) => `<button type="button" class="opt" data-k="${esc(r.key)}"><span class="ic">${svcIcon(r.key)}</span>
        <span class="t"><b>${esc(r.label)}</b><span>${r.min} րոպե</span></span><span class="p">${esc(r.price)}</span></button>`).join("")}</div>`);
    bindBack(stepDoctor);
    view.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => { B.reason = b.dataset.k; stepDate(); });
  }

  // A month calendar: free days are highlighted and clickable.
  function calendar(month, idx, count) {
    const first = month.days.length ? dateObj(month.days[0].date) : (() => { const t = dateObj(todayIso()); t.setDate(1); t.setMonth(t.getMonth() + idx); return t; })();
    const y = first.getFullYear(), m = first.getMonth();
    const free = new Set(month.days.map((x) => x.date));
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();
    const today = todayIso();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push("<span></span>");
    for (let dd = 1; dd <= n; dd++) {
      const iso = y + "-" + String(m + 1).padStart(2, "0") + "-" + String(dd).padStart(2, "0");
      const cls = ["cd", free.has(iso) ? "av" : "", iso === today ? "today" : "", iso === S.book.date ? "sel" : ""].join(" ");
      cells.push(free.has(iso) ? `<button type="button" class="${cls}" data-d="${iso}" aria-label="${esc(longDay(iso))}">${dd}</button>` : `<span class="${cls}">${dd}</span>`);
    }
    return `<div class="cal"><div class="cal-h"><b>${MONTHS[m]} ${y}</b><div class="cal-nav">
        <button type="button" data-m="${idx - 1}" aria-label="Նախորդ ամիս" ${idx === 0 ? "disabled" : ""}>${IC.back}</button>
        <button type="button" data-m="${idx + 1}" aria-label="Հաջորդ ամիս" ${idx >= count - 1 ? "disabled" : ""}>${IC.next}</button></div></div>
      <div class="cal-grid">${WD.map((w) => `<span class="wd">${w}</span>`).join("")}${cells.join("")}</div>
      <div class="cal-legend"><span><i></i>Ազատ օր</span><span>${month.days.length} ազատ օր այս ամսին</span></div></div>`;
  }

  async function stepDate(monthIdx = 0) {
    const B = S.book, d = doctor(B.doctor), r = d.reasons.find((x) => x.key === B.reason);
    B.time = null;
    stepView(3, "Ընտրեք օրը", esc(d.name) + " · " + esc(r.label) + " · " + r.min + " րոպե", `<div class="skeleton" style="height:360px"></div>`);
    bindBack(stepReason);
    let data;
    try { data = S.book._dates && S.book._dates.key === B.doctor + B.reason ? S.book._dates.data : await api(`/api/dates?doctor=${encodeURIComponent(B.doctor)}&reason=${encodeURIComponent(B.reason)}`); }
    catch (e) { $("#stepBody").innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
    S.book._dates = { key: B.doctor + B.reason, data };
    if (monthIdx === 0 && !data.months[0].days.length && data.months[1] && data.months[1].days.length) monthIdx = 1;
    const m = data.months[monthIdx];
    $("#stepBody").innerHTML = calendar(m, monthIdx, data.months.length) + (data.months.every((x) => !x.days.length)
      ? `<div class="panel empty-state" style="margin-top:14px"><p>Մոտակա ամիսներին ազատ օր չկա։</p><a class="btn ghost" href="tel:${esc(S.clinic.phone)}">Զանգահարել կլինիկա</a></div>` : "");
    view.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => stepDate(Number(b.dataset.m)));
    view.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { B.date = b.dataset.d; B._month = monthIdx; stepTime(); });
  }

  async function stepTime() {
    const B = S.book;
    stepView(4, "Ընտրեք ժամը", esc(longDay(B.date)), `<div class="skeleton" style="height:220px"></div>`);
    bindBack(() => stepDate(B._month || 0));
    let data;
    try { data = await api(`/api/slots?doctor=${encodeURIComponent(B.doctor)}&reason=${encodeURIComponent(B.reason)}&date=${B.date}`); }
    catch (e) { $("#stepBody").innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
    if (!data.times.length) {
      $("#stepBody").innerHTML = `<div class="panel empty-state"><p>Այս օրը ազատ ժամ այլևս չկա։</p><button class="btn ghost" type="button" data-back2>Ընտրել այլ օր</button></div>`;
      view.querySelector("[data-back2]").onclick = () => stepDate(B._month || 0);
      return;
    }
    const groups = [["Առավոտ", IC.sun, (h) => h < 12], ["Ցերեկ", IC.sunset, (h) => h >= 12 && h < 16], ["Երեկո", IC.moon, (h) => h >= 16]];
    $("#stepBody").innerHTML = groups.map(([name, icon, test]) => {
      const list = data.times.filter((t) => test(Number(t.slice(0, 2))));
      return list.length ? `<div class="tgroup"><h3>${icon}${name}</h3><div class="times">${list.map((t) => `<button type="button" class="tm" data-t="${t}">${t}</button>`).join("")}</div></div>` : "";
    }).join("");
    view.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => { B.time = b.dataset.t; stepConfirm(); });
  }

  async function stepConfirm() {
    const B = S.book, d = doctor(B.doctor), r = d.reasons.find((x) => x.key === B.reason);
    await loadMe();
    const reward = S.me && S.me.loyalty.next_is_reward;
    stepView(5, "Ստուգեք և ուղարկեք", "Մնաց մեկ քայլ։", `<div class="confirm">
      ${reward ? `<div class="reward">${IC.gift}<span>Սա Ձեր ${S.me.loyalty.every}-րդ այցն է՝ <b>−${S.me.loyalty.percent}%</b> զեղչ։</span></div>` : ""}
      <div id="who"></div>
      <div class="panel"><label class="field" style="margin:0"><span>Պրոմոկոդ (եթե ունեք)</span><div class="promo"><input class="text" id="promo" autocomplete="off" maxlength="20" value="${esc(B.promo || "")}">
        <button class="btn ghost" type="button" id="promoBtn">Ստուգել</button></div></label><p id="promoMsg" class="small" style="margin-top:6px"></p></div>
      <div class="send-bar"><button class="btn block" type="button" id="send">Ուղարկել հայտը</button><p id="sendErr" class="error"></p>
        <p class="small muted">Հայտը կուղարկվի բժշկին։ Պատասխանը կտեսնեք «Իմ այցերը» բաժնում։</p></div></div>`);
    bindBack(() => (S.nextFree && S.nextFree.best && B.time === S.nextFree.best.time && B.date === S.nextFree.best.date ? go("#/") : stepTime()));
    $("#who").innerHTML = S.me ? `<div class="panel who-card"><div class="ava">${esc(initials(S.me.name))}</div><div><small class="muted">Այցելու</small><br><b>${esc(S.me.name)}</b> · <span class="muted">${esc(S.me.phone)}</span></div></div>` : authForm(true);
    if (!S.me) bindAuth(() => stepConfirm());
    $("#promoBtn").onclick = async () => {
      const code = $("#promo").value.trim();
      if (!code) return;
      try { const p = await api("/api/promo/check", { body: { code } }); B.promo = p.code; $("#promoMsg").textContent = "Զեղչ −" + p.percent + "%" + (p.note ? " · " + p.note : ""); $("#promoMsg").className = "small"; }
      catch (e) { B.promo = null; $("#promoMsg").textContent = e.message; $("#promoMsg").className = "small error"; }
    };
    $("#send").onclick = async () => {
      if (!S.me) { $("#sendErr").textContent = "Նախ մուտք գործեք կամ գրանցվեք վերևում։"; return; }
      const code = $("#promo").value.trim();
      $("#send").disabled = true;
      try {
        const res = await api("/api/book", { body: { doctor: B.doctor, reason: B.reason, date: B.date, time: B.time, promo: code || undefined } });
        render(`<div class="done-page"><div class="done-mark" aria-hidden="true">${IC.check}</div><h1>Հայտն ուղարկված է</h1>
          <p class="muted" style="margin-top:10px">${esc(d.name)} · ${esc(r.name)}<br>${esc(longDay(B.date))}, ${esc(B.time)}${res.discount ? `<br>${IC.gift} Զեղչ՝ −${res.discount}%` : ""}</p>
          <p style="margin-top:14px">Բժիշկը կհաստատի հայտը, և Դուք կտեսնեք պատասխանը «Իմ այցերը» բաժնում։</p>
          <div class="acts"><a class="btn" href="#/visits">Իմ այցերը</a><a class="btn ghost" href="#/">Գլխավոր</a></div></div>`);
        S.nextFree = null; loadMe();
      } catch (e) {
        $("#send").disabled = false; $("#sendErr").textContent = e.message;
        if (/ազատ չէ|ամրագրվեց/.test(e.message)) setTimeout(stepTime, 1600);
      }
    };
  }

  // ---------------------------------------------------------------- sign in
  function authForm(compact) {
    return `<div class="panel auth${compact ? " inline" : ""}"><h2>${compact ? "Ով է գալու" : "Մուտք"}</h2>
      <p class="small muted">Մուտք գործեք հեռախոսահամարով և PIN-ով։ Առաջին անգամ՝ ընտրեք նոր PIN և գրեք Ձեր անունը։</p>
      <label class="field"><span>Հեռախոս</span><input class="text" id="aPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="091 123456"></label>
      <label class="field"><span>PIN (4–6 թիվ)</span><input class="text" id="aPin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6"></label>
      <label class="field"><span>Անուն և ազգանուն (միայն առաջին անգամ)</span><input class="text" id="aName" autocomplete="name" placeholder="Անի Պետրոսյան"></label>
      <button class="btn block" type="button" id="aGo">Շարունակել</button><p class="error" id="aErr"></p></div>`;
  }
  function bindAuth(after) {
    $("#aGo").onclick = async () => {
      $("#aGo").disabled = true; $("#aErr").textContent = "";
      try {
        const res = await api("/api/auth", { body: { phone: $("#aPhone").value, pin: $("#aPin").value, name: $("#aName").value } });
        setToken(res.token); await loadMe();
        toast(res.created ? "Բարի գալուստ, " + res.account.name.split(" ")[0] + "։" : "Բարի վերադարձ։");
        after();
      } catch (e) { $("#aGo").disabled = false; $("#aErr").textContent = e.message; }
    };
  }

  // ---------------------------------------------------------------- my visits
  function visitCard(v, past) {
    const acts = [];
    if (v.can_confirm) acts.push(`<button class="btn small" data-a="confirm" data-id="${esc(v.id)}">Կգամ</button>`);
    if (v.can_cancel) acts.push(`<button class="btn small danger" data-a="cancel" data-id="${esc(v.id)}">Չեղարկել</button>`);
    const o = dateObj(v.date);
    return `<div class="visit${past ? " past" : ""}"><div class="date"><b>${o.getDate()}</b><span>${MON_SHORT[o.getMonth()]}<br>${v.date === todayIso() ? "այսօր" : WD[(o.getDay() + 6) % 7]}</span></div>
      <div class="t"><div class="row"><b class="tm2">${esc(v.time)}–${esc(v.end)}</b><span class="pill ${esc(v.status)}">${esc(v.status_text)}</span></div>
      <p style="margin-top:4px">${esc(v.doctor)}</p><p class="muted small">${esc(v.service)}</p>
      ${v.discount ? `<p class="small" style="margin-top:4px">${IC.gift} ${esc(v.discount)}</p>` : ""}${v.confirmed ? `<p class="small" style="margin-top:4px">${IC.check} Դուք հաստատել եք, որ կգաք</p>` : ""}
      ${v.can_rate ? `<div style="margin-top:10px"><p class="small">Ինչպե՞ս անցավ այցը</p><div class="rate" data-id="${esc(v.id)}">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-s="${i}" aria-label="${i} աստղ">★</button>`).join("")}</div>
        <textarea class="text hidden" placeholder="Մի քանի խոսք բժշկի մասին (ոչ պարտադիր)" maxlength="600"></textarea><button class="btn small hidden" data-a="rate" data-id="${esc(v.id)}" style="margin-top:8px">Ուղարկել գնահատականը</button></div>` : ""}
      ${v.rating ? `<p class="small" style="margin-top:6px"><span class="stars">${stars(v.rating)}</span>${v.review ? " · " + esc(v.review) : ""}</p>` : ""}
      ${acts.length ? `<div class="acts">${acts.join("")}</div>` : ""}</div></div>`;
  }
  async function visits() {
    if (!S.token) return render(`<div class="page-h"><h1>Իմ այցերը</h1><p class="muted">Մուտք գործեք՝ Ձեր այցերը տեսնելու համար։</p></div>${authForm()}`), bindAuth(visits);
    await loadMe();
    if (!S.me) return visits();
    const me = S.me;
    render(`<div class="page-h row"><div><h1>Իմ այցերը</h1><p class="muted">${esc(me.name)}</p></div><a class="btn" href="#/book">${IC.calBtn}<span>Նոր այց</span></a></div>
      <section class="sec" style="margin-top:24px">${secHead("", "Առաջիկա")}${me.upcoming.length ? `<div class="vgrid">${me.upcoming.map((v) => visitCard(v)).join("")}</div>` :
        `<div class="panel empty-state"><p>Առաջիկա այցեր չունեք։</p><a class="btn" href="#/book">Ամրագրել այց</a></div>`}</section>
      ${me.past.length ? `<section class="sec">${secHead("", "Նախկին այցեր")}<div class="vgrid">${me.past.map((v) => visitCard(v, true)).join("")}</div></section>` : ""}`);
    view.querySelectorAll(".rate").forEach((box) => {
      box.querySelectorAll("button").forEach((b) => b.onclick = () => {
        box.dataset.stars = b.dataset.s;
        box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", Number(x.dataset.s) <= Number(b.dataset.s)));
        box.parentNode.querySelector("textarea").classList.remove("hidden");
        box.parentNode.querySelector("[data-a=rate]").classList.remove("hidden");
      });
    });
    view.querySelectorAll("[data-a]").forEach((b) => b.onclick = async () => {
      const id = b.dataset.id, a = b.dataset.a;
      if (a === "cancel" && !confirm("Չեղարկե՞լ այս այցը։")) return;
      b.disabled = true;
      try {
        if (a === "rate") {
          const box = b.parentNode.querySelector(".rate");
          await api(`/api/bookings/${encodeURIComponent(id)}/rate`, { body: { stars: Number(box.dataset.stars), review: b.parentNode.querySelector("textarea").value } });
          toast("Շնորհակալություն գնահատականի համար։");
        } else {
          await api(`/api/bookings/${encodeURIComponent(id)}/${a}`, { body: {} });
          toast(a === "cancel" ? "Այցը չեղարկված է։ Բժիշկը տեղեկացվել է։" : "Շնորհակալություն, սպասում ենք Ձեզ։");
        }
        visits();
      } catch (e) { b.disabled = false; toast(e.message); }
    });
  }

  // ---------------------------------------------------------------- profile
  async function profile() {
    if (!S.token) return render(`<div class="page-h"><h1>Պրոֆիլ</h1></div>${authForm()}${staffLink()}`), bindAuth(profile);
    await loadMe();
    if (!S.me) return profile();
    const me = S.me, L = me.loyalty;
    const notes = await api("/api/notifications").catch(() => []);
    const cells = Array.from({ length: L.every }, (_, i) => i < L.in_cycle ? `<span class="on">${IC.check}</span>` : i === L.every - 1 ? `<span class="gift">${IC.gift}</span>` : `<span>${i + 1}</span>`);
    render(`<div class="me-head"><div class="ava">${esc(initials(me.name))}</div><div><h1>${esc(me.name)}</h1><p class="muted">${esc(me.phone)}</p></div></div>
      <div class="pgrid">
        <div class="stack">
          <div class="loyal"><h2>Հավատարմության քարտ</h2><p>Յուրաքանչյուր ${L.every}-րդ այցը՝ <b>−${L.percent}%</b> զեղչով։</p>
            <div class="stamps">${cells.join("")}</div>
            <p class="small">${L.next_is_reward ? "Ձեր հաջորդ այցը զեղչով է։" : "Մինչև զեղչ՝ " + (L.every - 1 - L.in_cycle) + " այց։"} Ընդամենը՝ ${L.visits} այց։</p></div>
          <div class="panel"><h2 style="font-family:var(--serif);font-size:1.2rem">Կարգավորումներ</h2>
            <label class="field"><span>Իմ բժիշկը</span><select class="text" id="fav"><option value="">—</option>${S.clinic.doctors.map((d) => `<option value="${esc(d.key)}" ${d.key === me.favourite ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select></label>
            <label class="field"><span>Անուն և ազգանուն</span><input class="text" id="nm" value="${esc(me.name)}"></label>
            <label class="field"><span>Նոր PIN (եթե ուզում եք փոխել)</span><input class="text" id="np" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label>
            <div class="row" style="margin-top:6px"><button class="btn" id="save">Պահպանել</button><button class="btn ghost" id="out">Դուրս գալ</button></div><p class="error" id="sErr"></p></div>
        </div>
        <div><div class="row" style="margin-bottom:12px"><h2>Ծանուցումներ</h2>${notes.some((n) => !n.read) ? `<button class="btn small ghost" id="readAll">Նշել կարդացված</button>` : ""}</div>
          ${notes.length ? `<div class="notes">${notes.slice(0, 20).map((n) => `<div class="note ${n.read ? "" : "unread"}"><pre>${esc(n.text)}</pre><p class="small muted">${esc(when(n.at))}</p></div>`).join("")}</div>`
            : `<div class="panel empty-state"><p class="muted">Ծանուցումներ դեռ չկան։</p></div>`}</div>
      </div>${staffLink()}`);
    const ra = $("#readAll"); if (ra) ra.onclick = async () => { await api("/api/notifications/read", { body: {} }); profile(); };
    if (notes.some((n) => !n.read)) setTimeout(() => api("/api/notifications/read", { body: {} }).then(loadMe), 4000);
    $("#save").onclick = async () => {
      const body = { favourite: $("#fav").value, name: $("#nm").value };
      if ($("#np").value) body.pin = $("#np").value;
      try { await api("/api/me", { body }); toast("Պահպանված է։"); profile(); } catch (e) { $("#sErr").textContent = e.message; }
    };
    $("#out").onclick = async () => { await api("/api/logout", { body: {} }).catch(() => {}); setToken(null); go("#/"); };
  }
  const staffLink = () => `<p class="staff"><a href="/admin">Աշխատակազմի մուտք</a></p>`;

  // ---------------------------------------------------------------- router
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  async function route() {
    const parts = (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
    const tab = { book: "book", visits: "visits", me: "me" }[parts[0]] || "home";
    document.querySelectorAll(".tabs a, .topnav a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
    try {
      if (parts[0] === "book") bookStart(parts.slice(1));
      else if (parts[0] === "doctor") await doctorPage(parts[1]);
      else if (parts[0] === "visits") await visits();
      else if (parts[0] === "me") await profile();
      else await home();
    } catch (e) { render(`<div class="panel empty-state" style="margin-top:24px"><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Կրկին փորձել</button></div>`); }
    view.focus({ preventScroll: true });
  }

  // install button (Android / desktop Chrome)
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("#installBtn").classList.remove("hidden"); });
  $("#installBtn").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("#installBtn").classList.add("hidden"); };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

  (async () => {
    try { S.clinic = await api("/api/clinic"); }
    catch (e) { render(`<div class="panel empty-state" style="margin-top:24px"><p>Չհաջողվեց բեռնել։ Ստուգեք ինտերնետը։</p><button class="btn" onclick="location.reload()">Կրկին փորձել</button></div>`); return; }
    document.title = S.clinic.name + " · Ամրագրում";
    if (S.clinic.website) $("#siteLink").href = S.clinic.website;
    await loadMe();
    window.addEventListener("hashchange", route);
    route();
    setInterval(loadMe, 60000);
  })();
})();
