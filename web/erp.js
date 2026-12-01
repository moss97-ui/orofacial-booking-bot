/* OroFacial clinic management (ERP/CRM) sections of the staff dashboard.
   Lists and forms are drawn from the field definitions the server sends (/api/erp/schema), so the director and the
   reception see only what their role allows. Works the same on computer and phone (tables turn into cards). */
window.OF_ERP = (X) => {
  "use strict";
  const { api, esc, toast, main } = X;
  const $ = (s, el = document) => el.querySelector(s);
  const dlg = document.getElementById("dlg");
  let SCHEMA = null, LOOK = {};
  const tabState = {};
  const MON = ["հուն", "փետ", "մար", "ապր", "մայ", "հուն", "հուլ", "օգս", "սեպ", "հոկ", "նոյ", "դեկ"];
  const fmtDate = (d) => (d && /^\d{4}-\d\d-\d\d/.test(d) ? Number(d.slice(8, 10)) + " " + MON[Number(d.slice(5, 7)) - 1] + " " + d.slice(0, 4) : d || "");
  const money = (n) => (n === "" || n == null ? "" : Math.round(Number(n)).toLocaleString("en-US").replace(/,/g, " ") + " ֏");
  const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    plus: I('<path d="M12 5v14M5 12h14"/>'), check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), close: I('<path d="M6 6l12 12M18 6 6 18"/>'),
    wrench: I('<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3.5 17.5l3 3 5.7-5.7a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/>'),
    in: I('<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>'), out: I('<path d="M12 20V8M7 13l5-5 5 5M5 4h14"/>'),
    warn: I('<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5M12 17.2v.3"/>'), cash: I('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>'),
  };

  async function schema(force) {
    if (!SCHEMA || force) SCHEMA = (await api("/api/erp/schema")).kinds;
    return SCHEMA;
  }
  async function lookups() { LOOK = await api("/api/erp/lookups"); return LOOK; }
  const refLabel = (kind, id) => { const r = (LOOK[kind] || []).find((x) => String(x.id) === String(id)); return r ? r.label : id ? "#" + id : ""; };
  const optOf = (f, v) => (f.opts || []).find((o) => o[0] === v);

  function show(f, v) {
    if (v === "" || v == null) return `<span class="muted">—</span>`;
    switch (f.t) {
      case "sel": { const o = optOf(f, v); return o ? (o[2] ? `<span class="pill t-${o[2]}">${esc(o[1])}</span>` : esc(o[1])) : esc(v); }
      case "ref": return esc(refLabel(f.ref, v));
      case "doctor": return esc(X.docName(v));
      case "money": return `<span class="num">${money(v)}</span>`;
      case "date": return `<span class="num">${esc(fmtDate(v))}</span>`;
      case "booking": return `<span class="muted small">Ամրագրում</span>`;
      default: return esc(v);
    }
  }

  // ---------------------------------------------------------------- generic list
  async function list(kind, box, opts = {}) {
    const S = (await schema())[kind];
    if (!S) { box.innerHTML = `<p class="empty">Այս բաժինը հասանելի չէ Ձեր դերի համար։</p>`; return; }
    const rows = await api("/api/erp/r/" + kind);
    const cols = S.fields.filter((f) => f.list).slice(0, opts.cols || 6);
    const selF = S.fields.find((f) => f.k === (opts.filter || "status")) || null;
    const st = (tabState["f_" + kind] = tabState["f_" + kind] || { q: "", f: "" });
    box.innerHTML = `<div class="ltools">
        <div class="lsearch">${I('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>')}<input type="search" placeholder="Որոնել" value="${esc(st.q)}" aria-label="Որոնել ${esc(S.label)}"></div>
        ${selF && selF.opts ? `<select class="text lfilter" aria-label="${esc(selF.l)}"><option value="">${esc(selF.l)}՝ բոլորը</option>${selF.opts.filter((o) => o[0]).map((o) => `<option value="${o[0]}" ${st.f === o[0] ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>` : ""}
        ${S.write ? `<button class="btn small" type="button" data-add>${IC.plus}<span>${esc(opts.addLabel || "Ավելացնել")}</span></button>` : ""}
      </div><div class="lbody"></div>`;
    const draw = () => {
      const q = st.q.toLowerCase();
      const vis = rows.filter((r) => (!st.f || r[selF.k] === st.f) && (!q || S.fields.some((f) => String(f.t === "ref" ? refLabel(f.ref, r[f.k]) : f.t === "sel" ? (optOf(f, r[f.k]) || [])[1] || "" : r[f.k] ?? "").toLowerCase().includes(q))));
      const lb = box.querySelector(".lbody");
      if (!rows.length) { lb.innerHTML = `<div class="nodata">${esc(opts.empty || "Գրառումներ դեռ չկան։")}${S.write ? ` <button class="linkbtn" type="button" data-add2>Ավելացնել առաջինը</button>` : ""}</div>`; const a = lb.querySelector("[data-add2]"); if (a) a.onclick = () => form(kind, null, opts); return; }
      if (!vis.length) { lb.innerHTML = `<div class="nodata">Ոչինչ չի գտնվել։</div>`; return; }
      lb.innerHTML = `<table class="rt"><thead><tr>${cols.map((f) => `<th>${esc(f.l)}</th>`).join("")}${opts.actions ? "<th></th>" : ""}</tr></thead><tbody>
        ${vis.map((r) => `<tr data-id="${r.id}" tabindex="0" class="${opts.rowClass ? opts.rowClass(r) : ""}">${cols.map((f, i) => `<td data-l="${esc(f.l)}"${i === 0 ? ' class="lead"' : ""}>${show(f, r[f.k])}</td>`).join("")}
          ${opts.actions ? `<td class="ra">${opts.actions(r)}</td>` : ""}</tr>`).join("")}</tbody></table>
        <p class="lcount">${vis.length} գրառում${vis.length !== rows.length ? ` (${rows.length}-ից)` : ""}</p>`;
      lb.querySelectorAll("tr[data-id]").forEach((tr) => {
        const open = (e) => { if (e.target.closest("button, a")) return; form(kind, rows.find((x) => String(x.id) === tr.dataset.id), opts); };
        tr.onclick = open; tr.onkeydown = (e) => { if (e.key === "Enter") open(e); };
      });
      if (opts.bind) opts.bind(lb, rows);
    };
    box.querySelector("input[type=search]").oninput = (e) => { st.q = e.target.value; draw(); };
    const fl = box.querySelector(".lfilter"); if (fl) fl.onchange = (e) => { st.f = e.target.value; draw(); };
    const ad = box.querySelector("[data-add]"); if (ad) ad.onclick = () => form(kind, null, opts);
    draw();
  }

  // ---------------------------------------------------------------- form in a dialog
  async function form(kind, rec, opts = {}, preset = {}) {
    const S = (await schema())[kind];
    const isNew = !rec;
    const ro = !S.write || (!isNew && S.create_only);
    const now = new Date(), tdy = X.today(), hm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    const v = (f) => (rec ? rec[f.k] ?? "" : preset[f.k] ?? (f.today ? tdy : f.now ? hm : f.default ?? (f.t === "sel" && f.req && f.opts ? f.opts[0][0] : "")));
    let unpaid = [];
    if (S.fields.some((f) => f.t === "booking") && isNew) unpaid = await api("/api/erp/unpaid").catch(() => []);
    const staffNames = (LOOK.staff || []).filter((x) => x.active !== false).map((x) => x.label);
    const input = (f) => {
      const id = "f_" + f.k, val = v(f), dis = ro || f.ro ? "disabled" : "", req = f.req ? "required" : "";
      switch (f.t) {
        case "long": return `<textarea class="text" id="${id}" name="${f.k}" ${dis} ${req} maxlength="2000">${esc(val)}</textarea>`;
        case "num": case "money": return `<input class="text" id="${id}" name="${f.k}" type="number" inputmode="decimal" step="any" min="0" value="${esc(val)}" ${dis} ${req}>`;
        case "date": return `<input class="text" id="${id}" name="${f.k}" type="date" value="${esc(val)}" ${dis} ${req}>`;
        case "time": return `<input class="text" id="${id}" name="${f.k}" type="time" value="${esc(val)}" ${dis} ${req}>`;
        case "sel": return `<select class="text" id="${id}" name="${f.k}" ${dis} ${req}>${f.req ? "" : `<option value="">—</option>`}${f.opts.filter((o) => o[0]).map((o) => `<option value="${o[0]}" ${o[0] === val ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`;
        case "ref": return `<select class="text" id="${id}" name="${f.k}" ${dis} ${req}><option value="">—</option>${(LOOK[f.ref] || []).map((o) => `<option value="${o.id}" ${String(o.id) === String(val) ? "selected" : ""}>${esc(o.label)}${o.unit ? " (" + esc(o.qty) + " " + esc(o.unit) + ")" : ""}</option>`).join("")}</select>`;
        case "doctor": return `<select class="text" id="${id}" name="${f.k}" ${dis} ${req}><option value="">—</option>${(LOOK.doctors || []).map((o) => `<option value="${o.id}" ${o.id === val ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`;
        case "staff": return `<input class="text" id="${id}" name="${f.k}" list="staffList" value="${esc(val)}" ${dis} ${req} maxlength="200">`;
        case "booking": return isNew ? `<select class="text" id="${id}" name="${f.k}" ${dis}><option value="">— առանց ամրագրման —</option>${unpaid.map((b) => `<option value="${esc(b.id)}" ${b.id === val ? "selected" : ""}>${esc(fmtDate(b.date))} ${esc(b.time)} · ${esc(b.patient)} · ${esc(b.doctor)}</option>`).join("")}</select>`
          : `<input class="text" value="${val ? "Կապված է ամրագրման հետ" : "—"}" disabled>`;
        default: return `<input class="text" id="${id}" name="${f.k}" value="${esc(val)}" ${dis} ${req} maxlength="200">`;
      }
    };
    dlg.innerHTML = `<form method="dialog" class="dform" novalidate>
      <div class="dhead"><h2 id="dlgTitle">${esc(isNew ? (opts.addTitle || "Նոր՝ " + S.label.toLowerCase()) : S.label)}</h2><button class="iconbtn" type="button" data-x aria-label="Փակել">${IC.close}</button></div>
      <div class="dbody">${S.fields.map((f) => `<label class="field ${f.t === "long" ? "wide" : ""}" for="f_${f.k}"><span>${esc(f.l)}${f.req ? " *" : ""}</span>${input(f)}</label>`).join("")}
        <datalist id="staffList">${staffNames.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
        ${rec ? `<p class="dmeta">Վերջին փոփոխություն՝ ${esc((rec.updated || "").slice(0, 16).replace("T", " "))}${rec.by ? " · " + esc(rec.by) : ""}</p>` : ""}
        <p class="error" id="dErr"></p></div>
      <div class="dfoot">${!isNew && S.delete ? `<button class="btn ghost danger" type="button" data-del>Ջնջել</button>` : ""}<span class="grow"></span>
        <button class="btn ghost" type="button" data-x>Փակել</button>${ro ? "" : `<button class="btn" type="submit">Պահպանել</button>`}</div></form>`;
    dlg.showModal();
    const fm = dlg.querySelector("form");
    // a visit chosen from the bookings fills the payment
    const bk = fm.querySelector("[name=booking]");
    if (bk) bk.onchange = () => { const b = unpaid.find((x) => x.id === bk.value); if (!b) return;
      const set = (k, val) => { const el = fm.querySelector(`[name=${k}]`); if (el && !el.value) el.value = val; };
      set("patient", b.patient); set("phone", b.phone); set("service", b.service); if (b.price) set("amount", b.price);
      const dk = (LOOK.doctors || []).find((d) => d.label === b.doctor); if (dk) set("doctor", dk.id); };
    dlg.querySelectorAll("[data-x]").forEach((b) => b.onclick = () => dlg.close());
    const del = dlg.querySelector("[data-del]");
    if (del) del.onclick = async () => {
      if (!confirm("Ջնջե՞լ այս գրառումը։")) return;
      try { await api(`/api/erp/r/${kind}/${rec.id}`, { method: "DELETE" }); dlg.close(); toast("Ջնջված է։"); (opts.after || reload)(); } catch (e) { $("#dErr").textContent = e.message; }
    };
    fm.onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(fm));
      if (rec) body.id = rec.id;
      const btn = fm.querySelector("[type=submit]"); btn.disabled = true;
      try { const r = await api("/api/erp/r/" + kind, { body }); dlg.close(); toast(r.note || "Պահպանված է։"); await lookups(); (opts.after || reload)(); }
      catch (err) { btn.disabled = false; $("#dErr").textContent = err.message; }
    };
    const first = fm.querySelector(".dbody input:not([disabled]), .dbody select:not([disabled]), .dbody textarea:not([disabled])");
    if (first && window.matchMedia("(min-width: 900px)").matches) first.focus();
  }
  let reload = () => {};

  // ---------------------------------------------------------------- page with tabs
  async function page(key, title, lead, tabs, top = "") {
    await Promise.all([schema(), lookups()]);
    const vis = tabs.filter((t) => !t.kind || SCHEMA[t.kind]);
    if (!vis.find((t) => t.id === tabState[key])) tabState[key] = vis[0].id;
    const draw = async () => {
      const cur = vis.find((t) => t.id === tabState[key]);
      main.innerHTML = `<div class="ph"><div><h1>${esc(title)}</h1>${lead ? `<p class="muted">${lead}</p>` : ""}</div></div>
        <div id="ptop">${typeof top === "function" ? "" : top}</div>
        ${vis.length > 1 ? `<div class="tabs2" role="tablist">${vis.map((t) => `<button type="button" role="tab" aria-selected="${t.id === cur.id}" data-tab="${t.id}">${esc(t.label)}</button>`).join("")}</div>` : ""}
        <section class="panel lpanel" id="tabBody"></section>`;
      main.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tabState[key] = b.dataset.tab; draw(); });
      reload = draw;
      if (typeof top === "function") await top($("#ptop"));
      if (cur.render) await cur.render($("#tabBody")); else await list(cur.kind, $("#tabBody"), cur.opts || {});
    };
    await draw();
  }

  // ---------------------------------------------------------------- control: what needs attention
  async function control() {
    const d = await api("/api/erp/dashboard");
    await lookups();
    const goto = { equipment: "#equipment", stock_item: "#stock", staff: "#staff", staff_doc: "#staff", sterilization: "#sterilization" };
    const f = d.finance;
    main.innerHTML = `<div class="ph"><div><h1>Հսկողություն</h1><p class="muted">Այն, ինչին այսօր պետք է ուշադրություն դարձնել։</p></div></div>
      <div class="kpis">
        <a class="kpi" href="#cleaning"><small>Մաքրում այսօր</small><b>${d.cleaning.total - d.cleaning.left}/${d.cleaning.total}</b><span>${d.cleaning.left ? d.cleaning.left + " մնացել է" : "ամեն ինչ արված է"}</span></a>
        <a class="kpi" href="#sterilization"><small>Ստերիլիզացիա այսօր</small><b>${d.sterilization_today}</b><span>ցիկլ</span></a>
        <a class="kpi" href="#payments"><small>Վճարումներ այսօր</small><b>${money(d.paid_today) || "0 ֏"}</b><span>${d.payments_today} վճարում</span></a>
        <a class="kpi" href="#tasks"><small>Բաց առաջադրանքներ</small><b>${d.tasks_open}</b><span>${d.tasks_overdue ? d.tasks_overdue + " ուշացած" : "ուշացածներ չկան"}</span></a>
        ${f ? `<a class="kpi dark" href="#finance"><small>Այս ամսվա շահույթ</small><b>${money(f.month.profit)}</b><span>Եկամուտ ${money(f.month.income)} · Ծախս ${money(f.month.expense)}</span></a>` : ""}
      </div>
      <div class="cgrid">
        <section class="panel"><div class="sec-h"><h2>Ուշադրություն</h2></div>
          ${d.alerts.length ? `<ul class="alerts">${d.alerts.map((a) => `<li class="a-${a.tone}"><span class="ai">${IC.warn}</span><a href="${goto[a.kind] || "#control"}">${esc(a.text)}</a></li>`).join("")}</ul>` : `<p class="okline">${IC.check} Ամեն ինչ կարգին է․ ուշացած սպասարկում, պակասող նյութեր կամ ժամկետանց փաստաթղթեր չկան։</p>`}
        </section>
        <aside class="stack2">
          <section class="panel"><div class="sec-h"><h2>Մաքրման ցուցակ</h2><a class="all" href="#cleaning">Բացել</a></div>
            ${d.cleaning.list.length ? `<ul class="mini">${d.cleaning.list.map((c) => `<li><span>${esc(c.title)}</span><button class="btn small" data-done="${c.id}">Կատարված</button></li>`).join("")}</ul>` : `<p class="okline">${IC.check} Այսօրվա մաքրումն ավարտված է։</p>`}</section>
          <section class="panel"><div class="sec-h"><h2>Սպասում են որոշման</h2></div>
            <ul class="mini">
              <li><a href="#stock">Գնման հայտեր</a><b>${d.purchases_waiting}</b></li>
              <li><a href="#staff">Արձակուրդի հայտեր</a><b>${d.leave_waiting}</b></li>
              <li><a href="#incidents">Բաց միջադեպեր և բողոքներ</a><b>${d.incidents_open}</b></li>
            </ul></section>
        </aside>
      </div>`;
    bindDone(main, control);
  }
  function bindDone(root, after) {
    root.querySelectorAll("[data-done]").forEach((b) => b.onclick = async (e) => {
      e.stopPropagation(); b.disabled = true;
      try { await api(`/api/erp/cleaning/${b.dataset.done}/done`, { body: {} }); toast("Նշված է որպես կատարված։"); after(); } catch (err) { b.disabled = false; toast(err.message); }
    });
  }

  // ---------------------------------------------------------------- cleaning
  const FREQ = { daily: "Ամեն օր", after: "Յուրաքանչյուր պացիենտից հետո", weekly: "Շաբաթական", monthly: "Ամսական" };
  async function cleaning() {
    await page("cleaning", "Մաքրում և ախտահանում", "Օրվա ստուգացուցակ, մաքրման գրաֆիկ և կատարման մատյան։", [
      { id: "today", label: "Այսօրվա ցուցակ", render: async (box) => {
        const list = await api("/api/erp/cleaning/today");
        const S = SCHEMA.cleaning_task, area = (k) => ((S.fields.find((f) => f.k === "area").opts.find((o) => o[0] === k)) || [, k])[1];
        box.innerHTML = list.length ? `<div class="checks">${["daily", "after", "weekly", "monthly"].map((fq) => {
          const g = list.filter((c) => c.freq === fq); if (!g.length) return "";
          return `<div class="cgroup"><h3>${FREQ[fq]} <span class="muted">${g.filter((c) => c.done).length}/${g.length}</span></h3><ul>${g.map((c) => `<li class="${c.done ? "done" : ""}">
            <span class="cb">${c.done ? IC.check : ""}</span><span class="ct"><b>${esc(c.title)}</b><small>${esc(area(c.area))}${c.assigned ? " · " + esc(c.assigned) : ""}${c.last ? " · վերջինը՝ " + esc(fmtDate(c.last)) : ""}</small></span>
            ${c.done && fq !== "after" ? `<span class="pill t-ok">Արված է</span>` : `<button class="btn small" data-done="${c.id}">Կատարված</button>`}</li>`).join("")}</ul></div>`; }).join("")}</div>`
          : `<div class="nodata">Մաքրման առաջադրանքներ դեռ չկան։ Ավելացրեք դրանք «Գրաֆիկ» ներդիրում (օր․՝ «Աշխատանքային մակերեսների ախտահանում», Կաբինետ 1, Յուրաքանչյուր պացիենտից հետո)։</div>`;
        bindDone(box, () => reload());
      } },
      { id: "tasks", label: "Գրաֆիկ", kind: "cleaning_task", opts: { filter: "freq", addLabel: "Նոր առաջադրանք" } },
      { id: "log", label: "Մատյան", kind: "cleaning_log", opts: { filter: "result", addLabel: "Նոր գրառում" } },
    ]);
  }

  async function sterilization() {
    await page("steril", "Ստերիլիզացիա և թափոններ", "Ավտոկլավի ցիկլերի և բժշկական թափոնների հանձնման մատյաններ։", [
      { id: "cycles", label: "Ստերիլիզացիայի մատյան", kind: "sterilization", opts: { filter: "indicator", addLabel: "Նոր ցիկլ", rowClass: (r) => (r.indicator === "fail" ? "bad" : "") } },
      { id: "waste", label: "Բժշկական թափոններ", kind: "waste", opts: { filter: "category", addLabel: "Նոր գրառում" } },
    ]);
  }

  async function equipment() {
    await page("equip", "Սարքավորումներ", "Ինվենտար, սպասարկման գրաֆիկ և նորոգումներ։ Սպասարկման ժամկետները հայտնվում են «Հսկողություն» բաժնում։", [
      { id: "list", label: "Սարքավորումներ", kind: "equipment", opts: { addLabel: "Նոր սարքավորում", cols: 6,
        rowClass: (r) => (r.status === "broken" ? "bad" : r.next_service && r.next_service < X.today() ? "warn" : ""),
        actions: (r) => SCHEMA.maintenance && SCHEMA.maintenance.write ? `<button class="btn small ghost" data-mt="${r.id}">${IC.wrench}<span>Սպասարկում</span></button>` : "",
        bind: (lb) => lb.querySelectorAll("[data-mt]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); form("maintenance", null, {}, { equipment: b.dataset.mt, status: "done", type: "preventive" }); }) } },
      { id: "maint", label: "Սպասարկում և նորոգում", kind: "maintenance", opts: { filter: "status", addLabel: "Նոր գրառում" } },
    ]);
  }

  async function stock() {
    await page("stock", "Պահեստ և գնումներ", "Նյութերի մնացորդ, մուտք և ելք, գնման հայտեր և մատակարարներ։", [
      { id: "items", label: "Նյութեր", kind: "stock_item", opts: { filter: "category", addLabel: "Նոր նյութ",
        rowClass: (r) => (r.min_qty !== "" && r.min_qty != null && Number(r.qty || 0) <= Number(r.min_qty) ? "warn" : ""),
        actions: (r) => `<span class="acts"><button class="btn small ghost" data-in="${r.id}" title="Մուտք">${IC.in}<span>Մուտք</span></button><button class="btn small ghost" data-out="${r.id}" title="Ելք">${IC.out}<span>Ելք</span></button></span>`,
        bind: (lb) => lb.querySelectorAll("[data-in],[data-out]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); form("stock_move", null, { addTitle: b.dataset.in ? "Մուտք պահեստ" : "Ելք պահեստից" }, { item: b.dataset.in || b.dataset.out, type: b.dataset.in ? "in" : "out" }); }) } },
      { id: "moves", label: "Մուտք / ելք", kind: "stock_move", opts: { filter: "type", addLabel: "Նոր շարժ" } },
      { id: "purchase", label: "Գնման հայտեր", kind: "purchase", opts: { addLabel: "Նոր հայտ" } },
      { id: "suppliers", label: "Մատակարարներ", kind: "supplier", opts: { filter: "rating", addLabel: "Նոր մատակարար" } },
    ]);
  }

  async function tasks() {
    await page("tasks", "Առաջադրանքներ", "Կլինիկայի ներքին գործեր՝ պատասխանատուով և ժամկետով։", [
      { id: "t", label: "Առաջադրանքներ", kind: "task", opts: { addLabel: "Նոր առաջադրանք", rowClass: (r) => (r.status !== "done" && r.due && r.due < X.today() ? "bad" : r.status === "done" ? "dim" : "") } },
    ]);
  }

  async function incidents() {
    await page("inc", "Միջադեպեր և բողոքներ", "Պացիենտների բողոքներ, միջադեպեր, վտանգավոր իրավիճակներ և առաջարկներ՝ ձեռնարկված գործողություններով։", [
      { id: "i", label: "Մատյան", kind: "incident", opts: { addLabel: "Նոր գրառում", filter: "status" } },
    ]);
  }

  // ---------------------------------------------------------------- payments (both roles) and finance (director)
  async function payments() {
    await page("pay", "Վճարումներ", "Այցերի վճարումներ։ Ընտրեք ամրագրումը, և պացիենտը, բժիշկն ու գինը կլրացվեն ինքնաշխատ։", [
      { id: "unpaid", label: "Չվճարված այցեր", render: async (box) => {
        const list = await api("/api/erp/unpaid");
        box.innerHTML = list.length ? `<table class="rt"><thead><tr><th>Պացիենտ</th><th>Օր</th><th>Բժիշկ</th><th>Ծառայություն</th><th>Գին</th><th></th></tr></thead><tbody>
          ${list.map((b) => `<tr><td class="lead" data-l="Պացիենտ"><b>${esc(b.patient)}</b><br><a class="small" href="tel:${esc(b.phone)}">${esc(b.phone)}</a></td><td data-l="Օր"><span class="num">${esc(fmtDate(b.date))}, ${esc(b.time)}</span></td>
            <td data-l="Բժիշկ">${esc(b.doctor)}</td><td data-l="Ծառայություն">${esc(b.service)}</td><td data-l="Գին"><span class="num">${b.price ? money(b.price) : "—"}</span></td>
            <td class="ra"><button class="btn small" data-pay="${esc(b.id)}">${IC.cash}<span>Ընդունել վճարում</span></button></td></tr>`).join("")}</tbody></table>
          <p class="lcount">Վերջին 30 օրվա հաստատված այցեր, որոնց համար վճարում դեռ գրանցված չէ։</p>` : `<p class="okline">${IC.check} Բոլոր այցերի վճարումները գրանցված են։</p>`;
        box.querySelectorAll("[data-pay]").forEach((b) => b.onclick = () => {
          const v = list.find((x) => x.id === b.dataset.pay), dk = (LOOK.doctors || []).find((d) => d.label === v.doctor);
          form("payment", null, { addTitle: "Վճարում" }, { booking: v.id, patient: v.patient, phone: v.phone, service: v.service, amount: v.price || "", doctor: dk ? dk.id : "", method: "cash" });
        });
      } },
      { id: "all", label: "Բոլոր վճարումները", kind: "payment", opts: { filter: "method", addLabel: "Նոր վճարում" } },
    ]);
  }

  function bars(series) {
    const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expense]));
    return `<div class="fbars">${series.map((s) => `<div class="fb"><div class="fcols"><i class="inc" style="height:${Math.round((s.income / max) * 100)}%" title="Եկամուտ ${money(s.income)}"></i><i class="exp" style="height:${Math.round((s.expense / max) * 100)}%" title="Ծախս ${money(s.expense)}"></i></div><small>${esc(s.label)}</small></div>`).join("")}</div>
      <div class="flegend"><span><i class="inc"></i>Եկամուտ</span><span><i class="exp"></i>Ծախս</span></div>`;
  }
  const breakdown = (rows) => (rows.length ? `<ul class="bk">${rows.map(([k, v]) => { const max = Math.max(...rows.map((r) => r[1])); return `<li><span>${esc(k)}</span><b class="num">${money(v)}</b><i style="width:${Math.round((v / max) * 100)}%"></i></li>`; }).join("")}</ul>` : `<p class="empty">Այս ամիս տվյալներ չկան։</p>`);

  async function finance() {
    await page("fin", "Ֆինանսներ և ծախսեր", "Եկամուտներ (վճարումներից), ծախսեր և շահույթ։ Հասանելի է միայն տնօրենին։", [
      { id: "sum", label: "Ամփոփում", render: async (box) => {
        const f = await api("/api/erp/finance?months=6"), m = f.month;
        box.innerHTML = `<div class="kpis in">
            <div class="kpi"><small>Եկամուտ (${esc(m.label)})</small><b>${money(m.income) || "0 ֏"}</b></div>
            <div class="kpi"><small>Ծախս</small><b>${money(m.expense) || "0 ֏"}</b></div>
            <div class="kpi dark"><small>Շահույթ</small><b>${money(m.profit) || "0 ֏"}</b></div>
            <div class="kpi"><small>Պահեստի արժեք</small><b>${money(f.stock_value) || "0 ֏"}</b><span>Աշխատավարձեր՝ ${money(f.salaries) || "0 ֏"}/ամիս</span></div></div>
          <div class="fgrid"><div><h3>Վերջին 6 ամիսը</h3>${bars(f.series)}</div>
            <div><h3>Ծախսեր ըստ հոդվածի</h3>${breakdown(f.expense_by_category)}</div>
            <div><h3>Եկամուտ ըստ բժշկի</h3>${breakdown(f.income_by_doctor)}</div>
            <div><h3>Եկամուտ ըստ վճարման եղանակի</h3>${breakdown(f.income_by_method)}</div></div>`;
      } },
      { id: "exp", label: "Ծախսեր", kind: "expense", opts: { filter: "category", addLabel: "Նոր ծախս" } },
      { id: "pay", label: "Եկամուտներ", kind: "payment", opts: { filter: "method", addLabel: "Նոր վճարում" } },
    ]);
  }

  // ---------------------------------------------------------------- staff
  async function staff() {
    const lead = X.role() === "director" ? "Աշխատակիցներ, փաստաթղթեր, հերթափոխեր և արձակուրդներ։ Բժշկի հաստատված արձակուրդն ինքնաշխատ փակում է նրա օրերը ամրագրման համար։"
      : "Աշխատակիցների ցուցակ, հերթափոխեր և արձակուրդի հայտեր։";
    await page("staff", "Անձնակազմ", lead, [
      { id: "people", label: "Աշխատակիցներ", kind: "staff", opts: { filter: "role", addLabel: "Նոր աշխատակից" } },
      { id: "shifts", label: "Հերթափոխեր", kind: "shift", opts: { addLabel: "Նոր հերթափոխ", filter: "room" } },
      { id: "leave", label: "Արձակուրդներ", kind: "leave", opts: { addLabel: "Նոր հայտ", filter: "status" } },
      { id: "docs", label: "Փաստաթղթեր և վերապատրաստումներ", kind: "staff_doc", opts: { filter: "type", addLabel: "Նոր փաստաթուղթ" } },
    ]);
  }

  // ---------------------------------------------------------------- patients (CRM)
  async function patients() {
    const all = await api("/api/erp/patients");
    await Promise.all([schema(), lookups()]);
    const st = (tabState.pq = tabState.pq || { q: "" });
    const FL = { allergy: ["Ալերգիա", "bad"], vip: ["Կարևոր", "ok"], debt: ["Պարտք", "warn"], anxious: ["Վախեցող", "warn"] };
    main.innerHTML = `<div class="ph"><div><h1>Պացիենտներ</h1><p class="muted">Բոլոր պացիենտները, ովքեր ամրագրել են Telegram-ով կամ հավելվածով՝ այցերով, վճարումներով և նշումներով։</p></div></div>
      <section class="panel lpanel"><div class="ltools"><div class="lsearch">${I('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>')}<input type="search" placeholder="Անուն կամ հեռախոս" value="${esc(st.q)}" aria-label="Որոնել պացիենտ"></div></div><div class="lbody"></div></section>`;
    const draw = () => {
      const q = st.q.toLowerCase().replace(/\s/g, "");
      const vis = all.filter((p) => !q || (p.name || "").toLowerCase().replace(/\s/g, "").includes(q) || String(p.phone).replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~"));
      main.querySelector(".lbody").innerHTML = vis.length ? `<table class="rt"><thead><tr><th>Պացիենտ</th><th>Այցեր</th><th>Վերջին այց</th><th>Հաջորդ այց</th><th>Վճարված</th><th>Աղբյուր</th></tr></thead><tbody>
        ${vis.map((p) => `<tr data-ph="${esc(p.phone)}" tabindex="0"><td class="lead" data-l="Պացիենտ"><span class="pwho"><span class="pav">${esc(X.initials(p.name))}</span><span><b>${esc(p.name)}</b>${p.flags.map((f) => `<span class="pill t-${FL[f] ? FL[f][1] : "n"}">${esc(FL[f] ? FL[f][0] : f)}</span>`).join("")}<br><small>${esc(p.phone)}</small></span></span></td>
          <td data-l="Այցեր"><span class="num">${p.visits}</span></td><td data-l="Վերջին այց">${p.last ? esc(fmtDate(p.last)) : "—"}</td><td data-l="Հաջորդ այց">${p.next ? `<b>${esc(fmtDate(p.next))}</b>` : "—"}</td>
          <td data-l="Վճարված"><span class="num">${p.paid ? money(p.paid) : "—"}</span></td><td data-l="Աղբյուր">${p.source.map((s) => `<span class="tag">${s === "app" ? "Հավելված" : "Telegram"}</span>`).join(" ")}</td></tr>`).join("")}</tbody></table>
        <p class="lcount">${vis.length} պացիենտ</p>` : `<div class="nodata">${all.length ? "Ոչինչ չի գտնվել։" : "Պացիենտներ դեռ չկան․ նրանք կհայտնվեն առաջին ամրագրումից հետո։"}</div>`;
      main.querySelectorAll("tr[data-ph]").forEach((tr) => { tr.onclick = () => patientCard(all.find((p) => p.phone === tr.dataset.ph)); tr.onkeydown = (e) => { if (e.key === "Enter") tr.onclick(); }; });
    };
    main.querySelector("input[type=search]").oninput = (e) => { st.q = e.target.value; draw(); };
    draw();
    reload = patients;
  }
  async function patientCard(p) {
    const d = await api("/api/erp/patient?phone=" + encodeURIComponent(p.phone));
    const noteF = SCHEMA.patient_note.fields.find((f) => f.k === "flag");
    dlg.innerHTML = `<div class="dform"><div class="dhead"><h2 id="dlgTitle">${esc(p.name)}</h2><button class="iconbtn" type="button" data-x aria-label="Փակել">${IC.close}</button></div>
      <div class="dbody one">
        <div class="pc-top"><a class="btn small" href="tel:${esc(p.phone)}">${esc(p.phone)}</a>${d.app ? `<span class="tag">Օգտվում է հավելվածից</span>` : ""}<span class="muted small">${p.visits} այց · վճարված ${money(p.paid) || "0 ֏"}</span></div>
        <h3>Նշումներ</h3>
        ${d.notes.length ? `<ul class="notes2">${d.notes.map((n) => { const o = optOf(noteF, n.flag); return `<li>${o && n.flag ? `<span class="pill t-${o[2] || "n"}">${esc(o[1])}</span> ` : ""}${esc(n.text)}<small>${esc((n.updated || "").slice(0, 10))}${n.by ? " · " + esc(n.by) : ""}</small><button class="linkbtn" data-dn="${n.id}">Ջնջել</button></li>`; }).join("")}</ul>` : `<p class="muted small">Նշումներ չկան։</p>`}
        <form class="nform"><select class="text" name="flag">${noteF.opts.map((o) => `<option value="${o[0]}">${esc(o[1])}</option>`).join("")}</select><input class="text" name="text" placeholder="Նոր նշում (օր․՝ ալերգիա լիդոկաինի նկատմամբ)" maxlength="2000" required><button class="btn small" type="submit">Ավելացնել</button></form>
        <h3>Այցեր</h3>
        ${d.visits.length ? `<ul class="vlist">${d.visits.map((v) => `<li><span class="num">${esc(fmtDate(v.date))}, ${esc(v.time)}</span><span>${esc(v.doctor)} · ${esc(v.service)}</span><span class="pill ${esc(v.status)}">${esc(v.status_text)}</span></li>`).join("")}</ul>` : `<p class="muted small">Այցեր չկան։</p>`}
        <h3>Վճարումներ</h3>
        ${d.payments.length ? `<ul class="vlist">${d.payments.map((x) => `<li><span class="num">${esc(fmtDate(x.date))}</span><span>${esc(x.service || "")}</span><b class="num">${money(x.amount)}</b></li>`).join("")}</ul>` : `<p class="muted small">Վճարումներ չկան։</p>`}
      </div>
      <div class="dfoot"><button class="btn ghost" type="button" data-newpay>${IC.cash}<span>Նոր վճարում</span></button><span class="grow"></span><button class="btn" type="button" data-x>Փակել</button></div></div>`;
    if (!dlg.open) dlg.showModal();
    dlg.querySelectorAll("[data-x]").forEach((b) => b.onclick = () => dlg.close());
    dlg.querySelector("[data-newpay]").onclick = () => form("payment", null, { after: () => patients() }, { patient: p.name, phone: p.phone, method: "cash" });
    dlg.querySelector(".nform").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try { await api("/api/erp/r/patient_note", { body: { ...f, phone: p.phone } }); toast("Նշումը պահպանված է։"); patientCard(p); } catch (err) { toast(err.message); }
    };
    dlg.querySelectorAll("[data-dn]").forEach((b) => b.onclick = async () => {
      try { await api("/api/erp/r/patient_note/" + b.dataset.dn, { method: "DELETE" }); patientCard(p); } catch (err) { toast(err.message); }
    });
  }

  // ---------------------------------------------------------------- audit (director)
  async function audit() {
    const rows = await api("/api/erp/audit");
    const ACT = { create: "Ավելացրել է", edit: "Փոփոխել է", delete: "Ջնջել է", login: "Մուտք է գործել" };
    main.innerHTML = `<div class="ph"><div><h1>Գործողությունների մատյան</h1><p class="muted">Ով, երբ և ինչ է փոխել կառավարման համակարգում (վերջին 300 գործողությունը)։</p></div></div>
      <section class="panel lpanel">${rows.length ? `<table class="rt"><thead><tr><th>Երբ</th><th>Ով</th><th>Գործողություն</th><th>Բաժին</th><th>Գրառում</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="lead" data-l="Երբ"><span class="num">${esc((r.at || "").slice(0, 16).replace("T", " "))}</span></td><td data-l="Ով">${esc(r.who || "—")} <span class="tag">${esc(r.role_label)}</span></td>
          <td data-l="Գործողություն">${esc(ACT[r.action] || r.action)}</td><td data-l="Բաժին">${esc(r.kind === "session" ? "Մուտք" : r.kind_label)}</td><td data-l="Գրառում">${esc(r.info || "")}</td></tr>`).join("")}</tbody></table>` : `<div class="nodata">Գործողություններ դեռ չկան։</div>`}</section>`;
  }

  return { control, cleaning, sterilization, equipment, stock, tasks, incidents, payments, finance, staff, patients, audit };
};
