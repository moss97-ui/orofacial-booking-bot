/* OroFacial staff dashboard. */
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const main = $("#main");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DAYS = ["Կիրակի", "Երկուշաբթի", "Երեքշաբթի", "Չորեքշաբթի", "Հինգշաբթի", "Ուրբաթ", "Շաբաթ"];
  const DSHORT = ["Կիր", "Երկ", "Երք", "Չրք", "Հնգ", "Ուրբ", "Շբթ"];
  const MONTHS_OF = ["հունվարի", "փետրվարի", "մարտի", "ապրիլի", "մայիսի", "հունիսի", "հուլիսի", "օգոստոսի", "սեպտեմբերի", "հոկտեմբերի", "նոյեմբերի", "դեկտեմբերի"];
  const dObj = (d) => new Date(d + "T12:00:00");
  const longDay = (d) => { const o = dObj(d); return DAYS[o.getDay()] + ", " + o.getDate() + " " + MONTHS_OF[o.getMonth()]; };
  const shortDay = (d) => { const o = dObj(d); return o.getDate() + " " + MONTHS_OF[o.getMonth()]; };
  const today = () => { const n = new Date(); return new Date(n.getTime() - n.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const addDays = (d, n) => { const o = dObj(d); o.setDate(o.getDate() + n); return o.toISOString().slice(0, 10); };
  const monday = (d) => { const w = dObj(d).getDay(); return addDays(d, w === 0 ? -6 : 1 - w); };
  const initials = (n) => String(n || "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "—";
  let token = null, staffName = "", role = "";
  try { token = sessionStorage.getItem("of_admin"); staffName = sessionStorage.getItem("of_admin_name") || ""; } catch { /* blocked */ }
  let clinic = null;
  const state = { day: null, page: 1, scheduleFrom: null };

  async function api(path, opts = {}) {
    const headers = {};
    if (!(opts.body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    if (staffName) headers["X-Staff-Name"] = encodeURIComponent(staffName);
    const res = await fetch(path, { method: opts.method || (opts.body ? "POST" : "GET"), headers,
      body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (res.status === 401 && !path.endsWith("/login")) { setToken(null); showLogin(); }
    if (!res.ok) throw new Error(data.error || "Կապի խնդիր։ Փորձեք կրկին։");
    return data;
  }
  function setToken(t) { token = t; try { t ? sessionStorage.setItem("of_admin", t) : sessionStorage.removeItem("of_admin"); } catch { /* blocked */ } }
  function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.remove("hidden"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), 3000); }
  function showLogin() { $("#shell").classList.add("hidden"); $("#login").classList.remove("hidden"); $("#pw").focus(); }

  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    staffName = $("#who").value.trim();
    try { sessionStorage.setItem("of_admin_name", staffName); } catch { /* blocked */ }
    try { const r = await api("/api/admin/login", { body: { password: $("#pw").value, name: staffName } }); setToken(r.token); $("#pw").value = ""; start(); }
    catch (err) { $("#loginErr").textContent = err.message; }
  };
  $("#logout").onclick = () => { setToken(null); role = ""; showLogin(); };

  const docName = (k) => (clinic.doctors.find((d) => d.key === k) || {}).name || k;
  const docOptions = (sel = "", any = false) => (any ? `<option value="">Բոլոր բժիշկները</option>` : "") +
    clinic.doctors.map((d) => `<option value="${esc(d.key)}" ${d.key === sel ? "selected" : ""}>${esc(d.name)}</option>`).join("");
  const srcTag = (b) => `<span class="tag">${b.source === "app" ? "Հավելված" : "Telegram"}</span>`;

  function bookingRows(list, { day = true, decide = false } = {}) {
    if (!list.length) return `<p class="empty">Այստեղ դեռ ոչինչ չկա։</p>`;
    return `<table class="t"><thead><tr>${day ? "<th>Օր</th>" : ""}<th>Ժամ</th><th>Պացիենտ</th><th>Բժիշկ / ծառայություն</th><th>Կարգավիճակ</th>${decide ? "<th></th>" : ""}</tr></thead><tbody>
      ${list.map((b) => `<tr>${day ? `<td class="n">${esc(b.date)}</td>` : ""}<td class="n">${esc(b.time)}–${esc(b.end)}</td>
        <td><b>${esc(b.patient)}</b>${srcTag(b)}<br><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a>${b.discount ? `<div class="src">Զեղչ՝ ${esc(b.discount)}</div>` : ""}</td>
        <td>${esc(b.doctor)}<br><span class="muted small">${esc(b.service)}</span></td>
        <td><span class="pill ${esc(b.status)}">${esc(b.status_text)}</span>${b.confirmed ? `<div class="src">Հաստատել է, որ կգա</div>` : ""}</td>
        ${decide ? `<td><div class="acts">${b.status === "pending" ? `<button class="btn small" data-ok="${esc(b.id)}">Հաստատել</button><button class="btn small danger" data-no="${esc(b.id)}">Մերժել</button>` : ""}</div></td>` : ""}</tr>`).join("")}
      </tbody></table>`;
  }
  function bindDecide(after) {
    main.querySelectorAll("[data-ok],[data-no]").forEach((b) => b.onclick = async () => {
      const id = b.dataset.ok || b.dataset.no, ok = !!b.dataset.ok;
      if (!ok && !confirm("Մերժե՞լ հայտը։ Պացիենտը կտեղեկացվի։")) return;
      b.disabled = true;
      try { await api(`/api/admin/bookings/${encodeURIComponent(id)}/${ok ? "approve" : "reject"}`, { body: {} }); toast(ok ? "Հաստատված է․ պացիենտը տեղեկացվել է։" : "Մերժված է։"); refreshBadges(); after(); }
      catch (e) { b.disabled = false; toast(e.message); }
    });
  }

  // ---------------------------------------------------------------- small charts (drawn as SVG, gold)
  function spark(values, id) {
    const w = 220, h = 48, n = values.length, max = Math.max(1, ...values);
    const pts = values.map((v, i) => [Math.round((i / Math.max(1, n - 1)) * w * 10) / 10, Math.round((h - 4 - (v / max) * (h - 10)) * 10) / 10]);
    // smooth line through the points
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2;
      d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
    }
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D4B068" stop-opacity=".32"/><stop offset="1" stop-color="#D4B068" stop-opacity="0"/></linearGradient></defs>
      <path d="${d} L${w},${h} L0,${h} Z" fill="url(#g${id})"/><path d="${d}" fill="none" stroke="#D4B068" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function trend(now, before, what) {
    if (!before && !now) return `<span class="trend flat">—</span>`;
    if (!before) return `<span class="trend up" title="${esc(what)}">նոր</span>`;
    const p = Math.round(((now - before) / before) * 100);
    if (p === 0) return `<span class="trend flat" title="${esc(what)}">0%</span>`;
    return `<span class="trend ${p > 0 ? "up" : "down"}" title="${esc(what)}">${p > 0 ? "↑" : "↓"} ${Math.abs(p)}%</span>`;
  }
  const ICON = {
    cal: `<svg viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8.5 14l2.3 2.3 4.7-4.6"/></svg>`,
    clock: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`,
    tooth: `<svg viewBox="0 0 24 24"><path d="M7.2 4c-2 0-3.7 1.6-3.7 4.1 0 2.4 1.4 3.7 1.9 6 .5 2.6.9 6 2.4 6 1.4 0 1.5-3.9 2.3-5.5.5-1 2.7-1 3.2 0 .8 1.6.9 5.5 2.3 5.5 1.5 0 1.9-3.4 2.4-6 .5-2.3 1.9-3.6 1.9-6C20.5 5.6 18.8 4 16.8 4c-1.9 0-2.9 1-4.8 1S9.1 4 7.2 4z"/></svg>`,
    star: `<svg viewBox="0 0 24 24"><path d="m12 3.8 2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6l-5 2.65.95-5.6L3.9 9.7l5.6-.8z"/></svg>`,
    bolt: `<svg viewBox="0 0 24 24"><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/></svg>`,
    block: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>`,
    ticket: `<svg viewBox="0 0 24 24"><path d="M4 8.5V6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2.5a2.5 2.5 0 0 0 0 5V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4.5a2.5 2.5 0 0 0 0-5zM9.5 14.5l5-5"/></svg>`,
    photo: `<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17 5-4.5 4 3.5 2.5-2 4.5 3.5"/></svg>`,
    price: `<svg viewBox="0 0 24 24"><path d="M3.5 12.5 11.5 4.5h7a1 1 0 0 1 1 1v7l-8 8a1.4 1.4 0 0 1-2 0l-6-6a1.4 1.4 0 0 1 0-2z"/><circle cx="15.5" cy="8.5" r="1.4"/></svg>`,
  };

  // ---------------------------------------------------------------- overview
  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? "Բարի լույս" : h < 18 ? "Բարի օր" : "Բարի երեկո";
  }
  async function overview() {
    const o = await api("/api/admin/overview"), s = o.stats;
    if (!state.day) state.day = today();
    const n = o.next;
    const dist = o.rating_dist || [0, 0, 0, 0, 0], dmax = Math.max(1, ...dist);
    main.innerHTML = `
      <div class="hello"><div><h1>${greeting()}</h1><p>Ահա թե ինչ է կատարվում կլինիկայում այսօր։</p></div>
        <span class="datechip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"/></svg>${esc(longDay(today()))}</span></div>
      <div class="cards4">
        <div class="stat"><div class="stat-h"><span class="ico">${ICON.cal}</span><span>Այսօրվա այցեր</span></div>
          <div class="stat-v"><b>${s.today}</b>${trend(s.week, s.week_prev, "Առաջիկա 7 օրվա այցերը՝ նախորդ 7 օրվա համեմատ")}</div>
          <small>${s.week} այց առաջիկա 7 օրում</small>${spark(o.daily.map((x) => x.count), 1)}</div>
        <div class="stat"><div class="stat-h"><span class="ico">${ICON.clock}</span><span>Սպասող հայտեր</span></div>
          <div class="stat-v"><b>${s.pending}</b></div>
          <small>${s.pending ? "սպասում են Ձեր պատասխանին" : "բոլոր հայտերին պատասխանված է"}</small>
          ${s.pending ? `<a class="more" href="#" id="toPending">Պատասխանել</a>` : ""}</div>
        <div class="stat"><div class="stat-h"><span class="ico">${ICON.tooth}</span><span>Կայացած այցեր</span></div>
          <div class="stat-v"><b>${s.done_month}</b>${trend(s.done_month, s.done_prev_month, "Այս ամիս՝ նախորդ ամսվա համեմատ")}</div>
          <small>այս ամիս</small>${spark(o.done_daily.map((x) => x.count), 2)}</div>
        <div class="stat"><div class="stat-h"><span class="ico">${ICON.star}</span><span>Միջին գնահատական</span></div>
          <div class="stat-v"><b>${s.rating ?? "—"}</b>${s.ratings ? `<span class="trend flat">${s.ratings} գնահատական</span>` : ""}</div>
          <small>${s.accounts} պացիենտ հավելվածում</small>
          <div class="bars" title="Գնահատականներ՝ 1-ից 5 աստղ" aria-label="Գնահատականների բաշխում">${dist.map((c, i) => `<i class="${c ? "" : "lo"}" style="height:${Math.max(8, Math.round((c / dmax) * 100))}%" title="${i + 1} աստղ՝ ${c}"></i>`).join("")}</div></div>
      </div>
      <div class="grid2c">
        <section class="panel" id="apptPanel">
          <div class="sec-h">${ICON.cal}<h2>Այցերի ակնարկ</h2><a class="all" href="#schedule">Ամբողջ գրաֆիկը</a></div>
          <div id="days"></div><div id="appts"></div>
        </section>
        <aside>
          <section class="nextc" aria-label="Հաջորդ այցը">
            
            <p class="lbl">Հաջորդ այցը</p>
            ${n ? `<p class="t">${esc(n.time)}</p><p>${esc(n.date === today() ? "Այսօր" : longDay(n.date))} · <b>${esc(n.doctor)}</b></p>
              <p><b>${esc(n.patient)}</b> · ${esc(n.service)}</p>
              <a class="btn small" href="#" id="nextGo">Մանրամասներ</a>`
              : `<p class="t" style="font-size:1.6rem">Առաջիկա այցեր չկան</p><p>Նոր հայտերը կհայտնվեն այստեղ։</p>`}
          </section>
          <section class="panel quick"><div class="sec-h">${ICON.bolt}<h2>Արագ գործողություններ</h2></div>
            <div class="qa-grid">
              <a class="qa" href="#blocks">${ICON.block}Փակել ժամ</a>
              <a class="qa" href="#payments">${ICON.price}Ընդունել վճարում</a>
              <a class="qa" href="#cleaning">${ICON.bolt}Մաքրման ցուցակ</a>
              ${role === "director" ? `<a class="qa" href="#finance">${ICON.star}Ֆինանսներ</a>` : `<a class="qa" href="#tasks">${ICON.star}Առաջադրանքներ</a>`}
            </div></section>
        </aside>
      </div>`;
    const tp = $("#toPending");
    if (tp) tp.onclick = (e) => { e.preventDefault(); const p = o.pending[0]; state.day = p.date; state.page = 1; drawDays(); loadDay(); $("#apptPanel").scrollIntoView({ behavior: "smooth" }); };
    const ng = $("#nextGo");
    if (ng) ng.onclick = (e) => { e.preventDefault(); state.day = n.date; state.page = 1; drawDays(); loadDay(); $("#apptPanel").scrollIntoView({ behavior: "smooth" }); };
    drawDays(); loadDay();
  }

  function drawDays() {
    const start = monday(state.day), t = today();
    $("#days").innerHTML = `<div class="days"><button class="arrow" type="button" id="wPrev" aria-label="Նախորդ շաբաթ">‹</button>
      ${Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => `<button type="button" class="day ${d === state.day ? "on" : ""} ${d === t ? "today" : ""}" data-d="${d}" aria-pressed="${d === state.day}">
        <small>${DSHORT[dObj(d).getDay()]}</small><b>${Number(d.slice(8))}</b></button>`).join("")}
      <button class="arrow" type="button" id="wNext" aria-label="Հաջորդ շաբաթ">›</button></div>`;
    $("#wPrev").onclick = () => { state.day = addDays(state.day, -7); state.page = 1; drawDays(); loadDay(); };
    $("#wNext").onclick = () => { state.day = addDays(state.day, 7); state.page = 1; drawDays(); loadDay(); };
    $("#days").querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { state.day = b.dataset.d; state.page = 1; drawDays(); loadDay(); });
  }

  const PER = 5;
  async function loadDay() {
    const box = $("#appts");
    if (!box) return;
    let r;
    try { r = await api(`/api/admin/bookings?from=${state.day}&days=1`); } catch (e) { box.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
    const all = r.bookings.filter((b) => b.status !== "rejected");
    const pages = Math.max(1, Math.ceil(all.length / PER));
    state.page = Math.min(state.page, pages);
    const list = all.slice((state.page - 1) * PER, state.page * PER);
    if (!all.length) { box.innerHTML = `<p class="none">${esc(longDay(state.day))}՝ այցեր չկան։</p>`; return; }
    box.innerHTML = `<table class="appt"><thead><tr><th>Պացիենտ</th><th>Բժիշկ և ծառայություն</th><th>Ժամ</th><th>Կարգավիճակ</th><th><span class="sr">Գործողություն</span></th></tr></thead><tbody>
      ${list.map((b) => `<tr>
        <td><div class="who"><span class="pav" aria-hidden="true">${esc(initials(b.patient))}</span><span><b>${esc(b.patient)}</b><small>${esc(b.phone)} ${srcTag(b)}</small></span></div></td>
        <td class="ds"><b>${esc(b.doctor)}</b><small>${esc(b.service)}</small></td><td class="n">${esc(b.time)}</td>
        <td class="st"><span class="pill ${esc(b.status)}">${esc(b.status_text)}</span></td>
        <td class="act"><div class="menu-wrap"><button class="kebab" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Գործողություններ՝ ${esc(b.patient)}" data-m="${esc(b.id)}">⋮</button>
          <div class="menu hidden" role="menu">
            ${b.status === "pending" ? `<button role="menuitem" data-ok="${esc(b.id)}">Հաստատել</button><button role="menuitem" class="danger" data-no="${esc(b.id)}">Մերժել</button>` : ""}
            <a role="menuitem" href="tel:${esc(b.phone)}">Զանգահարել</a>
          </div></div></td></tr>`).join("")}</tbody></table>
      <div class="foot"><span>Ցուցադրված է ${list.length}-ը ${all.length}-ից</span>
        ${pages > 1 ? `<div class="pager"><button type="button" data-p="${state.page - 1}" ${state.page === 1 ? "disabled" : ""} aria-label="Նախորդ էջ">‹</button>
          ${Array.from({ length: pages }, (_, i) => `<button type="button" class="${i + 1 === state.page ? "on" : ""}" data-p="${i + 1}">${i + 1}</button>`).join("")}
          <button type="button" data-p="${state.page + 1}" ${state.page === pages ? "disabled" : ""} aria-label="Հաջորդ էջ">›</button></div>` : ""}</div>`;
    box.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { state.page = Number(b.dataset.p); loadDay(); });
    box.querySelectorAll("[data-m]").forEach((k) => k.onclick = (e) => {
      e.stopPropagation();
      const m = k.nextElementSibling, open = m.classList.contains("hidden");
      closeMenus();
      if (open) { m.classList.remove("hidden"); k.setAttribute("aria-expanded", "true"); m.querySelector("button, a").focus(); }
    });
    bindDecide(loadDay);
  }
  function closeMenus() {
    document.querySelectorAll(".menu").forEach((m) => m.classList.add("hidden"));
    document.querySelectorAll(".kebab").forEach((k) => k.setAttribute("aria-expanded", "false"));
  }
  document.addEventListener("click", closeMenus);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); $("#results").classList.add("hidden"); } });

  // ---------------------------------------------------------------- top bar: search and pending badges
  let qTimer = null;
  $("#q").addEventListener("input", () => {
    clearTimeout(qTimer);
    const q = $("#q").value.trim(), box = $("#results");
    if (q.length < 2) { box.classList.add("hidden"); return; }
    qTimer = setTimeout(async () => {
      let hits = [];
      try { hits = await api("/api/admin/search?q=" + encodeURIComponent(q)); } catch { /* shown as empty */ }
      box.innerHTML = hits.length ? hits.map((b) => `<a href="#" data-d="${esc(b.date)}"><span class="pav" aria-hidden="true">${esc(initials(b.patient))}</span>
        <span class="grow"><b>${esc(b.patient)}</b> <span class="muted small">${esc(b.phone)}</span><br><span class="small">${esc(shortDay(b.date))}, ${esc(b.time)} · ${esc(b.doctor)}</span></span>
        <span class="pill ${esc(b.status)}">${esc(b.status_text)}</span></a>`).join("") : `<p>Ոչինչ չի գտնվել «${esc(q)}» հարցմամբ։</p>`;
      box.classList.remove("hidden");
      box.querySelectorAll("[data-d]").forEach((a) => a.onclick = (e) => {
        e.preventDefault(); box.classList.add("hidden"); $("#q").value = "";
        state.day = a.dataset.d; state.page = 1;
        if (location.hash === "#overview" || !location.hash) { drawDays(); loadDay(); $("#apptPanel").scrollIntoView({ behavior: "smooth" }); }
        else location.hash = "#overview";
      });
    }, 220);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) $("#results").classList.add("hidden"); });

  async function refreshBadges() {
    try {
      const o = await api("/api/admin/overview");
      const n = o.stats.pending;
      for (const id of ["pendBadge", "bellCount"]) { const b = $("#" + id); b.textContent = n; b.classList.toggle("hidden", !n); }
      $("#bell").setAttribute("aria-label", n ? `Սպասող հայտեր՝ ${n}` : "Սպասող հայտեր չկան");
      const d = await api("/api/erp/dashboard");
      const set = (id, v) => { const b = $("#" + id); b.textContent = v; b.classList.toggle("hidden", !v); };
      set("alertBadge", d.alerts.length); set("cleanBadge", d.cleaning.left);
    } catch { /* not signed in */ }
  }
  $("#bell").onclick = (e) => {
    e.preventDefault();
    location.hash = "#overview";
    setTimeout(() => { const t = $("#toPending"); if (t) t.click(); }, 400);
  };

  async function schedule(from = today(), doctor = "") {
    const r = await api(`/api/admin/bookings?from=${from}&days=7${doctor ? "&doctor=" + encodeURIComponent(doctor) : ""}`);
    const byDay = {};
    r.bookings.forEach((b) => (byDay[b.date] = byDay[b.date] || []).push(b));
    main.innerHTML = `<h1>Գրաֆիկ</h1>
      <div class="toolbar"><button class="btn small ghost" id="prev">‹ Նախորդ շաբաթ</button><button class="btn small ghost" id="now">Այս շաբաթ</button><button class="btn small ghost" id="next">Հաջորդ շաբաթ ›</button>
        <select class="text" id="doc" style="width:auto">${docOptions(doctor, true)}</select></div>
      <p class="muted">${esc(longDay(r.from))} — ${esc(longDay(r.to))}</p>
      ${Array.from({ length: 7 }, (_, i) => addDays(r.from, i)).map((d) => `<div class="day-h">${esc(longDay(d))}</div>${bookingRows((byDay[d] || []), { day: false, decide: true })}`).join("")}`;
    $("#prev").onclick = () => schedule(addDays(from, -7), doctor);
    $("#next").onclick = () => schedule(addDays(from, 7), doctor);
    $("#now").onclick = () => schedule(today(), doctor);
    $("#doc").onchange = (e) => schedule(from, e.target.value);
    bindDecide(() => schedule(from, doctor));
  }

  async function blocks() {
    const list = await api("/api/admin/blocks");
    main.innerHTML = `<h1>Փակ ժամեր</h1><p class="muted">Արձակուրդ, ընդմիջում կամ զբաղված ժամ․ այս ժամերը պացիենտներին չեն առաջարկվի ոչ հավելվածում, ոչ Telegram-ում։</p>
      <form class="card toolbar" id="bf" style="margin-top:14px">
        <label class="field"><span>Բժիշկ</span><select class="text" name="doctor">${docOptions()}</select></label>
        <label class="field"><span>Օր</span><input class="text" type="date" name="date" min="${today()}" required></label>
        <label class="field"><span>Սկսած</span><input class="text" type="time" name="from" value="09:00" step="900"></label>
        <label class="field"><span>Մինչև</span><input class="text" type="time" name="to" value="18:00" step="900"></label>
        <button class="btn" type="submit">Փակել</button></form>
      <div class="sec"><h2>Փակված</h2>${list.length ? `<table class="t"><thead><tr><th>Բժիշկ</th><th>Սկիզբ</th><th>Ավարտ</th><th></th></tr></thead><tbody>
        ${list.map((b) => `<tr><td>${esc(b.doctor_name)}</td><td class="n">${esc(String(b.start).slice(0, 16).replace("T", " "))}</td><td class="n">${esc(String(b.end).slice(0, 16).replace("T", " "))}</td>
          <td><button class="btn small ghost" data-un="${esc(b.doctor)}|${esc(b.id)}">Բացել</button></td></tr>`).join("")}</tbody></table>` : `<p class="empty">Փակ ժամեր չկան։</p>`}</div>`;
    $("#bf").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try { await api("/api/admin/blocks", { body: Object.fromEntries(f) }); toast("Փակված է։"); blocks(); } catch (err) { toast(err.message); }
    };
    main.querySelectorAll("[data-un]").forEach((b) => b.onclick = async () => {
      const [d, id] = b.dataset.un.split("|");
      try { await api(`/api/admin/blocks/${encodeURIComponent(d)}/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Բացված է։"); blocks(); } catch (err) { toast(err.message); }
    });
  }

  async function catalog() {
    const c = await api("/api/admin/catalog");
    main.innerHTML = `<h1>Գներ և բժիշկներ</h1><p class="muted">Փոփոխությունները միանգամից երևում են հավելվածում և Telegram բոտում։</p>
      <div class="sec"><h2>Ծառայություններ</h2><table class="t"><thead><tr><th>Ծառայություն</th><th>Տևողություն, րոպե</th><th>Գին</th></tr></thead><tbody>
        ${c.reasons.map((r) => `<tr><td>${esc(r.label)}<br><span class="small muted">${esc(r.name)}</span></td>
          <td><input class="text" type="number" min="15" max="240" step="15" data-min="${esc(r.key)}" value="${r.min}" style="max-width:110px"></td>
          <td><input class="text" data-price="${esc(r.key)}" value="${esc(r.price)}" maxlength="40"></td></tr>`).join("")}</tbody></table></div>
      <div class="sec"><h2>Բժիշկներ</h2><div class="grid2">${c.doctors.map((d) => `<div class="card"><h3>${esc(d.name)}</h3>
        <label class="field"><span>Ընդունելության ժամեր (տեքստ)</span><input class="text" data-hours="${esc(d.key)}" value="${esc(d.hours)}" maxlength="80"></label>
        <label class="field"><span>Կենսագրություն</span><textarea class="text" data-bio="${esc(d.key)}" maxlength="800">${esc(d.bio)}</textarea></label></div>`).join("")}</div>
        <p class="small muted" style="margin-top:8px">Բժշկի լուսանկարը ավելացրեք «Լուսանկարներ» բաժնում՝ որպես «Դիմանկար»։ Աշխատանքային գրաֆիկը (ժամերը, որոնք առաջարկվում են պացիենտներին) փոխվում է կարգավորումներում։</p></div>
      <div class="sec"><h2>Հավատարմության ծրագիր</h2><div class="card toolbar">
        <label class="field"><span>Յուրաքանչյուր N-րդ այցը</span><input class="text" type="number" id="lEvery" min="2" max="50" value="${c.loyalty.every}" style="max-width:110px"></label>
        <label class="field"><span>Զեղչ, %</span><input class="text" type="number" id="lPct" min="1" max="100" value="${c.loyalty.percent}" style="max-width:110px"></label></div></div>
      <div style="margin-top:20px"><button class="btn" id="saveCat">Պահպանել փոփոխությունները</button></div>`;
    $("#saveCat").onclick = async () => {
      const body = { reasons: {}, doctors: {}, loyalty: { every: Number($("#lEvery").value), percent: Number($("#lPct").value) } };
      main.querySelectorAll("[data-min]").forEach((i) => (body.reasons[i.dataset.min] = { ...(body.reasons[i.dataset.min] || {}), min: Number(i.value) }));
      main.querySelectorAll("[data-price]").forEach((i) => (body.reasons[i.dataset.price] = { ...(body.reasons[i.dataset.price] || {}), price: i.value }));
      main.querySelectorAll("[data-bio]").forEach((i) => (body.doctors[i.dataset.bio] = { ...(body.doctors[i.dataset.bio] || {}), bio: i.value }));
      main.querySelectorAll("[data-hours]").forEach((i) => (body.doctors[i.dataset.hours] = { ...(body.doctors[i.dataset.hours] || {}), hours: i.value }));
      try { await api("/api/admin/catalog", { body }); toast("Պահպանված է։"); clinic = await api("/api/clinic"); } catch (e) { toast(e.message); }
    };
  }

  async function promos() {
    const list = await api("/api/admin/promos");
    main.innerHTML = `<h1>Պրոմոկոդեր</h1><p class="muted">Պացիենտը կոդը գրում է հավելվածում ամրագրելիս։ Զեղչը նշվում է բժշկին ուղարկվող հայտում։</p>
      <form class="card toolbar" id="pf" style="margin-top:14px">
        <label class="field"><span>Կոդ</span><input class="text" name="code" required maxlength="20" placeholder="SMILE10" style="text-transform:uppercase"></label>
        <label class="field"><span>Զեղչ, %</span><input class="text" name="percent" type="number" min="1" max="100" value="10" required style="max-width:100px"></label>
        <label class="field"><span>Քանի անգամ (0 = անսահմանափակ)</span><input class="text" name="max_uses" type="number" min="0" value="0" style="max-width:120px"></label>
        <label class="field" style="flex:1;min-width:180px"><span>Նշում</span><input class="text" name="note" maxlength="120" placeholder="Օր․՝ Նոր տարվա ակցիա"></label>
        <button class="btn" type="submit">Ավելացնել</button></form>
      <div class="sec">${list.length ? `<table class="t"><thead><tr><th>Կոդ</th><th>Զեղչ</th><th>Օգտագործվել է</th><th>Նշում</th><th></th></tr></thead><tbody>
        ${list.map((p) => `<tr><td><b>${esc(p.code)}</b>${p.active ? "" : ` <span class="pill cancelled">անջատված</span>`}</td><td>−${p.percent}%</td><td>${p.uses}${p.max_uses ? " / " + p.max_uses : ""}</td><td>${esc(p.note)}</td>
          <td><div class="acts"><button class="btn small ghost" data-tg="${esc(p.code)}" data-on="${p.active ? 0 : 1}" data-pct="${p.percent}" data-max="${p.max_uses}" data-note="${esc(p.note)}">${p.active ? "Անջատել" : "Միացնել"}</button>
          <button class="btn small danger" data-del="${esc(p.code)}">Ջնջել</button></div></td></tr>`).join("")}</tbody></table>` : `<p class="empty">Պրոմոկոդեր դեռ չկան։</p>`}</div>`;
    $("#pf").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try { await api("/api/admin/promos", { body: { ...f, percent: Number(f.percent), max_uses: Number(f.max_uses), active: true } }); toast("Ավելացված է։"); promos(); } catch (err) { toast(err.message); }
    };
    main.querySelectorAll("[data-tg]").forEach((b) => b.onclick = async () => {
      try { await api("/api/admin/promos", { body: { code: b.dataset.tg, percent: Number(b.dataset.pct), max_uses: Number(b.dataset.max), note: b.dataset.note, active: b.dataset.on === "1" } }); promos(); } catch (e) { toast(e.message); }
    });
    main.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      if (!confirm("Ջնջե՞լ " + b.dataset.del + " կոդը։")) return;
      try { await api("/api/admin/promos/" + encodeURIComponent(b.dataset.del), { method: "DELETE" }); promos(); } catch (e) { toast(e.message); }
    });
  }

  async function photos() {
    const list = await api("/api/admin/photos");
    const kinds = { portrait: "Դիմանկար", work: "Աշխատանք", clinic: "Կլինիկա" };
    main.innerHTML = `<h1>Լուսանկարներ</h1><p class="muted">Դիմանկարը դառնում է բժշկի նկարը հավելվածում։ «Աշխատանք» և «Կլինիկա» լուսանկարները երևում են պատկերասրահում։ Պացիենտի լուսանկար տեղադրեք միայն նրա համաձայնությամբ։</p>
      <form class="card toolbar" id="uf" style="margin-top:14px">
        <label class="field"><span>Լուսանկար</span><input class="text" type="file" name="file" accept="image/jpeg,image/png,image/webp" required></label>
        <label class="field"><span>Տեսակ</span><select class="text" name="kind">${Object.entries(kinds).map(([k, v]) => `<option value="${k}" ${k === "work" ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="field"><span>Բժիշկ</span><select class="text" name="doctor"><option value="">—</option>${docOptions()}</select></label>
        <label class="field" style="flex:1;min-width:160px"><span>Մակագրություն</span><input class="text" name="caption" maxlength="140"></label>
        <button class="btn" type="submit">Վերբեռնել</button></form>
      <div class="sec">${list.length ? `<div class="photos">${list.map((p) => `<figure><img src="${esc(p.url)}" alt="" loading="lazy">
        <figcaption><b>${kinds[p.kind] || ""}</b>${p.doctor ? " · " + esc(docName(p.doctor)) : ""}${p.caption ? "<br>" + esc(p.caption) : ""}
        <br><button class="linkbtn" style="color:var(--bad)" data-del="${p.id}">Ջնջել</button></figcaption></figure>`).join("")}</div>` : `<p class="empty">Լուսանկարներ դեռ չկան։</p>`}</div>`;
    $("#uf").onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button"); btn.disabled = true;
      try { await api("/api/admin/photos", { body: new FormData(e.target) }); toast("Վերբեռնված է։"); photos(); } catch (err) { btn.disabled = false; toast(err.message); }
    };
    main.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      if (!confirm("Ջնջե՞լ լուսանկարը։")) return;
      try { await api("/api/admin/photos/" + b.dataset.del, { method: "DELETE" }); photos(); } catch (e) { toast(e.message); }
    });
  }

  async function reviews() {
    const r = await api("/api/admin/reviews");
    main.innerHTML = `<h1>Կարծիքներ</h1>
      <div class="stats">${r.doctors.map((d) => `<div class="stat"><b>★ ${d.average}</b><span>${esc(d.name)} · ${d.count} գնահատական</span></div>`).join("") || `<p class="empty">Գնահատականներ դեռ չկան։</p>`}</div>
      <div class="sec">${r.reviews.length ? `<table class="t"><thead><tr><th>Օր</th><th>Պացիենտ</th><th>Բժիշկ</th><th>Գնահատական</th><th>Կարծիք</th></tr></thead><tbody>
        ${r.reviews.map((x) => `<tr><td class="n">${esc(x.date)}</td><td>${esc(x.name)}<br><a class="small" href="tel:${esc(x.phone)}">${esc(x.phone)}</a></td><td>${esc(x.doctor)}</td>
          <td class="n"><span class="stars">${"★".repeat(x.stars)}${"☆".repeat(5 - x.stars)}</span></td><td>${esc(x.text) || '<span class="muted">—</span>'}</td></tr>`).join("")}</tbody></table>` : ""}</div>
      <p class="small muted" style="margin-top:10px">4–5 աստղ ստացած կարծիքները ցուցադրվում են հավելվածում։ Ցածր գնահատականների մասին բոտը միանգամից տեղեկացնում է Telegram-ով։</p>`;
  }

  const SECTIONS = { overview, schedule, blocks, catalog, promos, photos, reviews };
  const DIRECTOR_ONLY = new Set(["catalog", "promos", "photos", "finance", "audit"]);
  if (window.OF_ERP) Object.assign(SECTIONS, window.OF_ERP({ api, esc, toast, main, today, longDay, shortDay, addDays, dObj, initials,
    role: () => role, name: () => staffName, clinic: () => clinic, docName, docOptions, bookingRows, bindDecide }));
  function drawer(open) {
    document.body.classList.toggle("nav-open", open);
    $("#scrim").hidden = !open;
    $("#menuBtn").setAttribute("aria-expanded", String(open));
  }
  $("#menuBtn").onclick = () => drawer(!document.body.classList.contains("nav-open"));
  $("#scrim").onclick = () => drawer(false);
  async function route() {
    drawer(false);
    let k = (location.hash || "#overview").slice(1);
    if (DIRECTOR_ONLY.has(k) && role !== "director") k = "overview";
    const fn = SECTIONS[k] || overview;
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + (SECTIONS[k] ? k : "overview")));
    main.innerHTML = `<p class="muted" style="padding:24px 4px">Բեռնվում է…</p>`;
    try { await fn(); } catch (e) { if (token) main.innerHTML = `<p class="error">${esc(e.message)}</p>`; }
    refreshBadges();
  }
  async function start() {
    $("#login").classList.add("hidden"); $("#shell").classList.remove("hidden");
    clinic = await api("/api/clinic");
    const me = await api("/api/admin/me");
    role = me.role;
    document.body.classList.toggle("is-reception", role !== "director");
    $("#meName").textContent = staffName || me.label;
    $("#meRole").textContent = me.label;
    route();
  }
  window.addEventListener("hashchange", () => token && route());
  if (token) start().catch(showLogin); else showLogin();
})();
