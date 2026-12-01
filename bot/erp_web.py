"""HTTP API for clinic management (see erp.py). Mounted on the same aiohttp app as the patient app and dashboard,
so it reads the same bookings, doctors and calendar as the Telegram bot and the web booking."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from urllib.parse import unquote

from aiohttp import web

from . import erp
from .calendar_service import CalendarError
from .erp import D, R, KINDS, add_months, d_parse
from .timeutil import hhmm, now_ms, ymd

MONTHS = ["Հուն", "Փետ", "Մար", "Ապր", "Մայ", "Հուն", "Հուլ", "Օգս", "Սեպ", "Հոկ", "Նոյ", "Դեկ"]


class ErpApi:
    def __init__(self, webapp):
        self.w = webapp
        self.appdb = webapp.appdb

    # ---------------------------------------------------------------- helpers
    def who(self, request):
        role = self.w.staff(request)
        name = unquote(request.headers.get("X-Staff-Name", ""))[:60].strip()
        return role, name

    def need(self, role, kind, what):
        if kind not in KINDS:
            raise web.HTTPNotFound(text='{"error":"Բաժինը չի գտնվել։"}', content_type="application/json")
        if not erp.can(role, kind, what):
            raise web.HTTPForbidden(text='{"error":"Այս գործողությունը հասանելի է միայն տնօրենին։"}', content_type="application/json")

    @staticmethod
    def today():
        return date.fromisoformat(ymd(now_ms()))

    def label_of(self, kind, rec):
        first = KINDS[kind]["fields"][0]["k"]
        if kind in ("cleaning_log", "sterilization", "maintenance", "stock_move", "payment", "expense", "shift", "leave", "incident", "waste", "purchase"):
            return f"{rec.get('date') or rec.get('from') or ''} #{rec['id']}"
        return str(rec.get(first) or f"#{rec['id']}")

    def bookings(self):
        return self.w.db.all_requests()

    # ---------------------------------------------------------------- basics
    async def h_me(self, request):
        role, name = self.who(request)
        return web.json_response({"role": role, "label": erp.ROLE_LABEL[role], "name": name})

    async def h_schema(self, request):
        role, _ = self.who(request)
        return web.json_response({"kinds": erp.public_schema(role), "role": role})

    async def h_lookups(self, request):
        role, _ = self.who(request)
        out = {}
        for kind in ("cleaning_task", "equipment", "stock_item", "supplier", "staff"):
            if erp.can(role, kind, "read"):
                out[kind] = [{"id": r["id"], "label": self.label_of(kind, r),
                              **({"unit": r.get("unit", ""), "qty": r.get("qty", "")} if kind == "stock_item" else {}),
                              **({"active": r.get("status") != "left"} if kind == "staff" else {})}
                             for r in self.appdb.erp_list(kind)]
        out["doctors"] = [{"id": d["doctor_key"], "label": d["doctor_name"]} for d in self.w.doctors()]
        return web.json_response(out)

    async def h_list(self, request):
        role, _ = self.who(request)
        kind = request.match_info["kind"]
        self.need(role, kind, "read")
        rows = [erp.strip(role, kind, r) for r in self.appdb.erp_list(kind)]
        return web.json_response(rows)

    async def h_save(self, request):
        role, name = self.who(request)
        kind = request.match_info["kind"]
        self.need(role, kind, "write")
        b = await self.w.body(request)
        rid = b.get("id")
        old = self.appdb.erp_get(kind, rid) if rid else None
        if rid and not old:
            return self.w.err(404, "Գրառումը չի գտնվել։")
        if old and KINDS[kind].get("create_only"):
            return self.w.err(400, "Այս գրառումը հնարավոր չէ խմբագրել․ ջնջեք և ավելացրեք նորը։")
        if kind == "payment":
            self.fill_from_booking(b)
        try:
            rec = erp.clean(role, kind, b, old)
        except ValueError as e:
            return self.w.err(400, str(e))
        if kind == "payment" and not rec.get("amount"):
            return self.w.err(400, "Լրացրեք «Գումար» դաշտը։")
        if kind in ("shift", "leave") and rec.get("from") and rec.get("to") and rec["to"] < rec["from"]:
            return self.w.err(400, "Ավարտը չի կարող լինել սկզբից առաջ։")
        if kind == "shift" and rec["end"] <= rec["start"]:
            return self.w.err(400, "Ավարտի ժամը պետք է լինի սկզբից հետո։")
        if old:
            for k in ("block_ids",):  # internal fields survive edits
                if k in old:
                    rec[k] = old[k]
        new_id = self.appdb.erp_save(kind, rec, rid, by=(name or erp.ROLE_LABEL[role]))
        rec["id"] = new_id
        msg = await self.after_save(kind, rec, old)
        self.appdb.log(role, name, "edit" if old else "create", kind, new_id, self.label_of(kind, rec))
        return web.json_response({"ok": True, "id": new_id, "note": msg})

    async def h_delete(self, request):
        role, name = self.who(request)
        kind = request.match_info["kind"]
        self.need(role, kind, "delete")
        rec = self.appdb.erp_get(kind, request.match_info["rid"])
        if not rec:
            return self.w.err(404, "Գրառումը չի գտնվել։")
        if kind == "stock_move":
            self.move_stock(rec, -1)
        if kind == "leave" and rec.get("block_ids"):
            await self.unblock_leave(rec)
        self.appdb.erp_delete(kind, rec["id"])
        self.appdb.log(role, name, "delete", kind, rec["id"], self.label_of(kind, rec))
        return web.json_response({"ok": True})

    # ---------------------------------------------------------------- links between records
    def fill_from_booking(self, b):
        rid = str(b.get("booking") or "").strip()
        if not rid:
            return
        x = self.w.db.get_request(rid)
        if not x:
            b["booking"] = ""
            return
        d = self.w.clinic.doctor(x["doctor_key"]) or {}
        b.setdefault("patient", "")
        b["patient"] = b.get("patient") or x.get("patient_full_name") or x.get("patient_name") or ""
        b["phone"] = b.get("phone") or x.get("patient_phone") or ""
        b["doctor"] = b.get("doctor") or x["doctor_key"]
        b["service"] = b.get("service") or x.get("service") or ""
        if not b.get("amount"):
            reason = next((r for r in self.w.clinic.reasons if r["name"] == x.get("service")), None)
            if reason:
                b["amount"] = erp.money_of(reason["price"]) or ""
        b["doctor_name"] = d.get("doctor_name", "")

    def move_stock(self, mv, sign=1):
        item = self.appdb.erp_get("stock_item", mv.get("item") or 0)
        if not item:
            return
        q = float(mv.get("qty") or 0) * (1 if mv.get("type") == "in" else -1) * sign
        cur = float(item.get("qty") or 0) + q
        item["qty"] = int(cur) if cur == int(cur) else round(cur, 2)
        self.appdb.erp_save("stock_item", item, item["id"], by=item.get("by", ""))

    async def after_save(self, kind, rec, old):
        if kind == "stock_move" and not old:
            self.move_stock(rec)
        if kind == "maintenance":
            eq = self.appdb.erp_get("equipment", rec.get("equipment") or 0)
            if eq:
                if rec.get("type") == "request" and rec.get("status") != "done":
                    if eq.get("status") == "ok":
                        eq["status"] = "service"
                elif rec.get("status") in ("done", ""):
                    if rec.get("type") in ("preventive", "calibration", "inspection", "repair"):
                        eq["last_service"] = max(str(eq.get("last_service") or ""), rec["date"])
                        nd = rec.get("next_due")
                        if not nd and eq.get("interval"):
                            base = d_parse(rec["date"])
                            nd = add_months(base, int(float(eq["interval"]))).isoformat() if base else ""
                        if nd:
                            eq["next_service"] = nd
                    if eq.get("status") in ("service", "broken"):
                        eq["status"] = "ok"
                self.appdb.erp_save("equipment", eq, eq["id"], by=eq.get("by", ""))
        if kind == "leave":
            return await self.sync_leave(rec)
        return ""

    # Approved leave of a doctor closes those days in the booking calendar (app and Telegram stop offering them).
    async def sync_leave(self, rec):
        staff = self.appdb.erp_get("staff", rec.get("staff") or 0)
        doc = self.w.doctor((staff or {}).get("doctor_key") or "")
        if not doc:
            return ""
        if rec.get("status") == "approved" and not rec.get("block_ids"):
            a, z = d_parse(rec["from"]), d_parse(rec["to"])
            if not a or not z or (z - a).days > 62:
                return "Օրացույցում ժամերը չփակվեցին (առավելագույնը 62 օր)։"
            ids, day = [], a
            try:
                while day <= z:
                    iso = day.isoformat()
                    eid = await self.w.bot.cal.create_event(doc.get("calendar_id") or "", iso + "T00:00:00+04:00", iso + "T23:59:00+04:00",
                                                            "⛔ Փակ — " + doc["doctor_name"], "Բացակայություն (կառավարման համակարգ)։")
                    ids.append([iso, eid])
                    day += timedelta(days=1)
            except CalendarError:
                rec["block_ids"] = ids
                self.appdb.erp_save("leave", rec, rec["id"], by=rec.get("by", ""))
                return "Օրացույցը հասանելի չէ․ ոչ բոլոր օրերն են փակվել։"
            rec["block_ids"] = ids
            self.appdb.erp_save("leave", rec, rec["id"], by=rec.get("by", ""))
            self.w._next_cache = None
            return f"Բժշկի {len(ids)} օրը փակվեց ամրագրման համար։"
        if rec.get("status") != "approved" and rec.get("block_ids"):
            await self.unblock_leave(rec)
            rec["block_ids"] = []
            self.appdb.erp_save("leave", rec, rec["id"], by=rec.get("by", ""))
            return "Բժշկի օրերը կրկին բաց են ամրագրման համար։"
        return ""

    async def unblock_leave(self, rec):
        staff = self.appdb.erp_get("staff", rec.get("staff") or 0)
        doc = self.w.doctor((staff or {}).get("doctor_key") or "")
        if not doc:
            return
        for _, eid in rec.get("block_ids") or []:
            try:
                await self.w.bot.cal.delete_event(doc.get("calendar_id") or "", eid)
            except CalendarError:
                pass
        self.w._next_cache = None

    # ---------------------------------------------------------------- cleaning checklist
    async def h_cleaning_today(self, request):
        role, _ = self.who(request)
        self.need(role, "cleaning_task", "read")
        return web.json_response(erp.cleaning_due(self.appdb.erp_list("cleaning_task"), self.appdb.erp_list("cleaning_log"), self.today()))

    async def h_cleaning_done(self, request):
        role, name = self.who(request)
        self.need(role, "cleaning_log", "write")
        task = self.appdb.erp_get("cleaning_task", request.match_info["tid"])
        if not task:
            return self.w.err(404, "Առաջադրանքը չի գտնվել։")
        now = now_ms()
        rec = {"date": ymd(now), "time": hhmm(now), "task": str(task["id"]), "by_name": name or erp.ROLE_LABEL[role],
               "result": "done", "note": ""}
        rid = self.appdb.erp_save("cleaning_log", rec, by=name or erp.ROLE_LABEL[role])
        self.appdb.log(role, name, "create", "cleaning_log", rid, task.get("title", ""))
        return web.json_response({"ok": True})

    # ---------------------------------------------------------------- patients (CRM) from bookings + payments
    def patient_index(self):
        pays = defaultdict(int)
        paid_bookings = set()
        for p in self.appdb.erp_list("payment"):
            ph = norm_phone(p.get("phone"))
            if ph:
                pays[ph] += int(float(p.get("amount") or 0))
            if p.get("booking"):
                paid_bookings.add(str(p["booking"]))
        people = {}
        today = self.today().isoformat()
        for x in self.bookings():
            ph = norm_phone(x.get("patient_phone"))
            if not ph:
                continue
            p = people.setdefault(ph, {"phone": x.get("patient_phone"), "name": "", "visits": 0, "last": "", "next": "", "source": set(), "doctors": set()})
            p["name"] = x.get("patient_full_name") or x.get("patient_name") or p["name"]
            p["source"].add("app" if str(x.get("chat_id", "")).startswith("web:") else "telegram")
            day = x["slot_start"][:10]
            if x["status"] == "approved":
                p["doctors"].add(x["doctor_key"])
                if day < today:
                    p["visits"] += 1
                    p["last"] = max(p["last"], day)
                elif not p["next"] or day < p["next"]:
                    p["next"] = day
        notes = defaultdict(list)
        for n in self.appdb.erp_list("patient_note"):
            notes[norm_phone(n.get("phone"))].append(n)
        out = []
        for ph, p in people.items():
            out.append({**p, "source": sorted(p["source"]), "doctors": [self.w.doctor_name(k) for k in p["doctors"]],
                        "paid": pays.get(ph, 0), "flags": sorted({n.get("flag") for n in notes.get(ph, []) if n.get("flag")}), "key": ph})
        return sorted(out, key=lambda p: (p["next"] or "9999", p["last"]), reverse=False), paid_bookings

    async def h_patients(self, request):
        self.who(request)
        people, _ = self.patient_index()
        return web.json_response(people)

    async def h_patient(self, request):
        role, _ = self.who(request)
        ph = norm_phone(request.query.get("phone", ""))
        if not ph:
            return self.w.err(400, "Հեռախոսահամարը նշված չէ։")
        now = now_ms()
        visits = [self.w.admin_row(x, now) for x in self.bookings() if norm_phone(x.get("patient_phone")) == ph]
        visits.sort(key=lambda v: (v["date"], v["time"]), reverse=True)
        pays = [p for p in self.appdb.erp_list("payment") if norm_phone(p.get("phone")) == ph]
        notes = [n for n in self.appdb.erp_list("patient_note") if norm_phone(n.get("phone")) == ph]
        acc = self.appdb.account_by_phone("+" + ph if not ph.startswith("+") else ph) or self.appdb.account_by_phone(ph)
        return web.json_response({"visits": visits, "payments": pays, "notes": notes, "app": bool(acc)})

    async def h_unpaid(self, request):
        """Approved visits of the last 30 days and today that have no payment yet: the reception's to-collect list."""
        role, _ = self.who(request)
        _, paid = self.patient_index()
        today = self.today()
        start = (today - timedelta(days=30)).isoformat()
        out = []
        for x in self.bookings():
            day = x["slot_start"][:10]
            if x["status"] == "approved" and start <= day <= today.isoformat() and x["request_id"] not in paid:
                reason = next((r for r in self.w.clinic.reasons if r["name"] == x.get("service")), None)
                out.append({"id": x["request_id"], "date": day, "time": x["slot_start"][11:16], "patient": x.get("patient_full_name") or x.get("patient_name") or "",
                            "phone": x.get("patient_phone") or "", "doctor": self.w.doctor_name(x["doctor_key"]), "service": x.get("service") or "",
                            "price": erp.money_of(reason["price"]) if reason else 0})
        return web.json_response(sorted(out, key=lambda v: (v["date"], v["time"]), reverse=True))

    # ---------------------------------------------------------------- dashboard: what needs attention
    async def h_dashboard(self, request):
        role, _ = self.who(request)
        t = self.today()
        soon = lambda s, days: (lambda d: d is not None and d <= t + timedelta(days=days))(d_parse(s)) if s else False
        alerts = []
        clean = erp.cleaning_due(self.appdb.erp_list("cleaning_task"), self.appdb.erp_list("cleaning_log"), t)
        left = [c for c in clean if not c["done"]]
        eq = self.appdb.erp_list("equipment")
        for e in eq:
            if e.get("status") == "retired":
                continue
            if e.get("status") in ("broken", "service"):
                alerts.append({"tone": "bad" if e["status"] == "broken" else "warn", "kind": "equipment", "id": e["id"],
                               "text": f"{e.get('name')}՝ {'անսարք է' if e['status'] == 'broken' else 'սպասարկման կարիք ունի'}"})
            if soon(e.get("next_service"), 14):
                over = d_parse(e["next_service"]) < t
                alerts.append({"tone": "bad" if over else "warn", "kind": "equipment", "id": e["id"],
                               "text": f"{e.get('name')}՝ սպասարկում {'ուշացած է' if over else 'մոտենում է'} ({e['next_service']})"})
        stock = self.appdb.erp_list("stock_item")
        low = [s for s in stock if s.get("min_qty") not in ("", None) and float(s.get("qty") or 0) <= float(s.get("min_qty") or 0)]
        for s in low:
            alerts.append({"tone": "warn", "kind": "stock_item", "id": s["id"], "text": f"{s.get('name')}՝ մնացել է {s.get('qty') or 0} {s.get('unit') or ''}"})
        for s in stock:
            if soon(s.get("expiry"), 45):
                alerts.append({"tone": "bad" if d_parse(s["expiry"]) < t else "warn", "kind": "stock_item", "id": s["id"],
                               "text": f"{s.get('name')}՝ պիտանելիության ժամկետ {s['expiry']}"})
        for s in self.appdb.erp_list("staff"):
            if s.get("status") != "left" and soon(s.get("license_until"), 60):
                alerts.append({"tone": "warn", "kind": "staff", "id": s["id"], "text": f"{s.get('name')}՝ լիցենզիան վավեր է մինչև {s['license_until']}"})
        for s in self.appdb.erp_list("staff_doc"):
            if soon(s.get("expires"), 45):
                alerts.append({"tone": "warn", "kind": "staff_doc", "id": s["id"], "text": f"{s.get('title')}՝ վավեր է մինչև {s['expires']}"})
        steril = self.appdb.erp_list("sterilization")
        fails = [x for x in steril if x.get("indicator") == "fail" and d_parse(x.get("date")) and 0 <= (t - d_parse(x["date"])).days <= 7]
        for x in fails:
            alerts.append({"tone": "bad", "kind": "sterilization", "id": x["id"], "text": f"Ստերիլիզացիա {x['date']}՝ ինդիկատորը չի անցել"})
        incidents = [x for x in self.appdb.erp_list("incident") if x.get("status") != "closed"]
        tasks = [x for x in self.appdb.erp_list("task") if x.get("status") != "done"]
        overdue = [x for x in tasks if x.get("due") and d_parse(x["due"]) and d_parse(x["due"]) < t]
        purchases = [x for x in self.appdb.erp_list("purchase") if x.get("status") == "requested"]
        leaves = [x for x in self.appdb.erp_list("leave") if x.get("status") == "requested"]
        pays = self.appdb.erp_list("payment")
        today_s = t.isoformat()
        out = {
            "cleaning": {"total": len(clean), "left": len(left), "list": left[:8]},
            "sterilization_today": sum(1 for x in steril if x.get("date") == today_s),
            "alerts": alerts[:30],
            "incidents_open": len(incidents), "tasks_open": len(tasks), "tasks_overdue": len(overdue),
            "purchases_waiting": len(purchases), "leave_waiting": len(leaves),
            "paid_today": sum(int(float(p.get("amount") or 0)) for p in pays if p.get("date") == today_s),
            "payments_today": sum(1 for p in pays if p.get("date") == today_s),
            "role": role,
        }
        if role == D:
            out["finance"] = self.finance_summary(1)
        return web.json_response(out)

    # ---------------------------------------------------------------- finance (director)
    def finance_summary(self, months=6):
        t = self.today()
        pays, exps = self.appdb.erp_list("payment"), self.appdb.erp_list("expense")
        series = []
        for i in range(months - 1, -1, -1):
            m = add_months(t.replace(day=1), -i)
            key = m.isoformat()[:7]
            inc = sum(int(float(p.get("amount") or 0)) for p in pays if str(p.get("date", "")).startswith(key))
            exp = sum(int(float(e.get("amount") or 0)) for e in exps if str(e.get("date", "")).startswith(key))
            series.append({"month": key, "label": MONTHS[m.month - 1] + " " + str(m.year)[2:], "income": inc, "expense": exp, "profit": inc - exp})
        cur = t.isoformat()[:7]
        by_cat, by_doc, by_method = defaultdict(int), defaultdict(int), defaultdict(int)
        for e in exps:
            if str(e.get("date", "")).startswith(cur):
                by_cat[e.get("category") or "other"] += int(float(e.get("amount") or 0))
        for p in pays:
            if str(p.get("date", "")).startswith(cur):
                by_doc[self.w.doctor_name(p.get("doctor")) or "—"] += int(float(p.get("amount") or 0))
                by_method[p.get("method") or "cash"] += int(float(p.get("amount") or 0))
        cats = dict(KINDS["expense"]["fields"][1]["opts"])
        methods = dict(KINDS["payment"]["fields"][7]["opts"])
        stock_value = sum(float(s.get("qty") or 0) * float(s.get("price") or 0) for s in self.appdb.erp_list("stock_item"))
        salaries = sum(int(float(s.get("salary") or 0)) for s in self.appdb.erp_list("staff") if s.get("status") != "left")
        return {"series": series, "month": series[-1],
                "expense_by_category": sorted([[cats.get(k, (k,))[0], v] for k, v in by_cat.items()], key=lambda x: -x[1]),
                "income_by_doctor": sorted([[k, v] for k, v in by_doc.items()], key=lambda x: -x[1]),
                "income_by_method": sorted([[methods.get(k, (k,))[0], v] for k, v in by_method.items()], key=lambda x: -x[1]),
                "stock_value": int(stock_value), "salaries": salaries}

    async def h_finance(self, request):
        role, _ = self.who(request)
        if role != D:
            return self.w.err(403, "Ֆինանսական հաշվետվությունները հասանելի են միայն տնօրենին։")
        months = max(1, min(24, int(request.query.get("months", "6") or 6)))
        return web.json_response(self.finance_summary(months))

    async def h_audit(self, request):
        role, _ = self.who(request)
        if role != D:
            return self.w.err(403, "Մատյանը հասանելի է միայն տնօրենին։")
        rows = self.appdb.audit()
        return web.json_response([{**r, "kind_label": KINDS.get(r["kind"], {}).get("label", r["kind"]), "role_label": erp.ROLE_LABEL.get(r["role"], r["role"])} for r in rows])

    def routes(self, app):
        g, p, dl = app.router.add_get, app.router.add_post, app.router.add_delete
        g("/api/admin/me", self.h_me)
        g("/api/erp/schema", self.h_schema); g("/api/erp/lookups", self.h_lookups); g("/api/erp/dashboard", self.h_dashboard)
        g("/api/erp/finance", self.h_finance); g("/api/erp/audit", self.h_audit)
        g("/api/erp/patients", self.h_patients); g("/api/erp/patient", self.h_patient); g("/api/erp/unpaid", self.h_unpaid)
        g("/api/erp/cleaning/today", self.h_cleaning_today); p("/api/erp/cleaning/{tid}/done", self.h_cleaning_done)
        g("/api/erp/r/{kind}", self.h_list); p("/api/erp/r/{kind}", self.h_save); dl("/api/erp/r/{kind}/{rid}", self.h_delete)


def norm_phone(p):
    digits = "".join(ch for ch in str(p or "") if ch.isdigit())
    if digits.startswith("0") and len(digits) == 9:
        digits = "374" + digits[1:]
    return digits
