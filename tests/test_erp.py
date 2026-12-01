"""Clinic management (ERP/CRM): roles, records, and the links to bookings, the calendar and payments."""
from __future__ import annotations

from tests.test_web import app, first_free, j, login  # noqa: F401  (fixture and helpers)


async def staff_login(a, password, name="TEST"):
    data = await j(await a.c.post("/api/admin/login", json={"password": password, "name": name}))
    return {"Authorization": "Bearer " + data["token"], "X-Staff-Name": "TEST"}, data["role"]


async def save(a, h, kind, body, status=200):
    return await j(await a.c.post(f"/api/erp/r/{kind}", headers=h, json=body), status)


async def test_roles_and_permissions(app):
    a = app
    d, role = await staff_login(a, "secret-pass")
    assert role == "director"
    r, role = await staff_login(a, "desk-pass")
    assert role == "reception"
    assert (await j(await a.c.get("/api/admin/me", headers=r)))["label"] == "Ընդունարան"
    patient = await login(a)
    await j(await a.c.get("/api/erp/r/equipment", headers=patient), 401)            # patients never see management data
    # reception: no expenses, finance, audit, salaries, staff edits, prices or promo codes
    await j(await a.c.get("/api/erp/r/expense", headers=r), 403)
    await j(await a.c.get("/api/erp/finance", headers=r), 403)
    await j(await a.c.get("/api/erp/audit", headers=r), 403)
    await save(a, r, "staff", {"name": "X", "role": "doctor", "status": "active"}, 403)
    await j(await a.c.post("/api/admin/catalog", headers=r, json={"reasons": {}}), 403)
    await j(await a.c.get("/api/admin/promos", headers=r), 403)
    await j(await a.c.get("/api/admin/overview", headers=r))                          # but bookings, yes
    schema = (await j(await a.c.get("/api/erp/schema", headers=r)))["kinds"]
    assert "expense" not in schema and "salary" not in [f["k"] for f in schema["staff"]["fields"]]
    st = await save(a, d, "staff", {"name": "TEST Doctor", "role": "doctor", "status": "active", "salary": 500000})
    assert "salary" not in (await j(await a.c.get("/api/erp/r/staff", headers=r)))[0]
    assert (await j(await a.c.get("/api/erp/r/staff", headers=d)))[0]["salary"] == 500000
    # a reception purchase request cannot approve itself; the director can
    p = await save(a, r, "purchase", {"item": "Ձեռնոցներ", "status": "approved"})
    assert (await j(await a.c.get("/api/erp/r/purchase", headers=r)))[0]["status"] == "requested"
    await save(a, d, "purchase", {"id": p["id"], "status": "approved"})
    assert (await j(await a.c.get("/api/erp/r/purchase", headers=d)))[0]["status"] == "approved"
    await j(await a.c.delete(f"/api/erp/r/staff/{st['id']}", headers=r), 403)
    # validation
    assert "Լրացրեք" in (await save(a, r, "equipment", {"category": "chair"}, 400))["error"]
    assert "ցանկից" in (await save(a, r, "equipment", {"name": "A", "status": "nope"}, 400))["error"]
    log = await j(await a.c.get("/api/erp/audit", headers=d))
    assert any(x["action"] == "create" and x["kind"] == "purchase" for x in log)


async def test_stock_equipment_cleaning(app):
    a = app
    r, _ = await staff_login(a, "desk-pass")
    it = await save(a, r, "stock_item", {"name": "Լիդոկաին", "unit": "ամպուլա", "qty": 10, "min_qty": 5})
    await save(a, r, "stock_move", {"item": it["id"], "type": "in", "qty": 20})
    mv = await save(a, r, "stock_move", {"item": it["id"], "type": "out", "qty": 26})
    items = await j(await a.c.get("/api/erp/r/stock_item", headers=r))
    assert items[0]["qty"] == 4
    dash = await j(await a.c.get("/api/erp/dashboard", headers=r))
    assert any("Լիդոկաին" in x["text"] for x in dash["alerts"])                    # below the minimum
    await save(a, r, "stock_move", {"id": mv["id"], "qty": 1}, 400)                 # movements are not edited
    d, _ = await staff_login(a, "secret-pass")
    await j(await a.c.delete(f"/api/erp/r/stock_move/{mv['id']}", headers=d))       # deleting reverts the stock
    assert (await j(await a.c.get("/api/erp/r/stock_item", headers=r)))[0]["qty"] == 30
    # a finished service moves the equipment's service dates
    eq = await save(a, r, "equipment", {"name": "Ավտոկլավ", "status": "service", "interval": 6})
    await save(a, r, "maintenance", {"equipment": eq["id"], "date": "2026-10-10", "type": "preventive", "status": "done"})
    e = (await j(await a.c.get("/api/erp/r/equipment", headers=r)))[0]
    assert e["last_service"] == "2026-10-10" and e["next_service"] == "2027-04-10" and e["status"] == "ok"
    # cleaning checklist
    t = await save(a, r, "cleaning_task", {"title": "Մակերեսների ախտահանում", "area": "cab1", "freq": "daily", "active": "yes"})
    today = await j(await a.c.get("/api/erp/cleaning/today", headers=r))
    assert today[0]["done"] is False
    await j(await a.c.post(f"/api/erp/cleaning/{t['id']}/done", headers=r, json={}))
    assert (await j(await a.c.get("/api/erp/cleaning/today", headers=r)))[0]["done"] is True


async def test_links_to_bookings_calendar_and_payments(app):
    a = app
    d, _ = await staff_login(a, "secret-pass")
    r, _ = await staff_login(a, "desk-pass")
    h = await login(a)
    day, times = await first_free(a)
    rid = (await j(await a.c.post("/api/book", headers=h, json={"doctor": "aram", "reason": "consult", "date": day, "time": times[0]})))["id"]
    await j(await a.c.post(f"/api/admin/bookings/{rid}/approve", headers=r))
    # the patient appears in the CRM with the visit
    people = await j(await a.c.get("/api/erp/patients", headers=r))
    assert people[0]["name"] == "Աննա Պետրոսյան" and people[0]["next"] == day
    await save(a, r, "patient_note", {"phone": people[0]["phone"], "text": "Ալերգիա լիդոկաինի նկատմամբ", "flag": "allergy"})
    card = await j(await a.c.get("/api/erp/patient", headers=r, params={"phone": people[0]["phone"]}))
    assert card["app"] and card["visits"][0]["id"] == rid and card["notes"][0]["flag"] == "allergy"
    # a payment picked from the booking fills the patient, doctor, service and price
    pay = await save(a, r, "payment", {"booking": rid, "method": "card", "date": day})
    p = (await j(await a.c.get("/api/erp/r/payment", headers=r)))[0]
    assert p["id"] == pay["id"] and p["patient"] == "Աննա Պետրոսյան" and p["doctor"] == "aram" and p["amount"] > 0
    assert not any(v["id"] == rid for v in await j(await a.c.get("/api/erp/unpaid", headers=r)))
    await save(a, d, "expense", {"category": "rent", "amount": 100000, "date": day})
    fin = await j(await a.c.get("/api/erp/finance", headers=d, params={"months": 3}))
    month = next(s for s in fin["series"] if s["month"] == day[:7])
    assert month["income"] == p["amount"] and month["expense"] == 100000
    # a doctor's approved leave closes those days for booking (app and Telegram), rejecting it opens them again
    st = await save(a, d, "staff", {"name": "Արամ", "role": "doctor", "doctor_key": "aram", "status": "active"})
    lv = await save(a, r, "leave", {"staff": st["id"], "type": "vacation", "from": day, "to": day})
    assert (await j(await a.c.get("/api/slots", params={"doctor": "aram", "reason": "consult", "date": day})))["times"]
    res = await save(a, d, "leave", {"id": lv["id"], "status": "approved"})
    assert "փակվեց" in res["note"]
    assert (await j(await a.c.get("/api/slots", params={"doctor": "aram", "reason": "consult", "date": day})))["times"] == []
    await save(a, d, "leave", {"id": lv["id"], "status": "rejected"})
    assert (await j(await a.c.get("/api/slots", params={"doctor": "aram", "reason": "consult", "date": day})))["times"]
