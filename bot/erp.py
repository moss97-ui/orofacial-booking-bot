"""Clinic management (ERP/CRM) for the staff dashboard.

Module structure and record designs follow the WonderNest ERP (rooms and checks, maintenance, assets and inspection
plans, supplies and procurement, suppliers, finance, HR register with documents, shifts and leave, incidents, tasks,
audit), adapted to a dental clinic. Records live in the bot's SQLite file (table `erp`), next to the bookings, so the
dashboard, the patient app and the Telegram bot work on the same data.

Two staff roles:
  director   everything
  reception  bookings and scheduling, patients, cleaning, sterilization, equipment, stock, payments, shifts,
             leave requests, tasks and incidents; no expenses, finance reports, salaries, prices or website content.

Each record kind declares its fields. `clean()` validates input against them; fields marked `dir` are visible and
editable only for the director (a reception save keeps the stored value).
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from .timeutil import hhmm, now_ms, ymd

D, R = "director", "reception"
BOTH = (D, R)
DIR = (D,)

ROLE_LABEL = {D: "Տնօրեն", R: "Ընդունարան"}

# select options: key -> (label, tone)   tone: ok / warn / bad / "" (pill colour)
FREQ = {"daily": ("Ամեն օր", ""), "after": ("Յուրաքանչյուր պացիենտից հետո", ""), "weekly": ("Շաբաթական", ""), "monthly": ("Ամսական", "")}
AREAS = {"cab1": ("Կաբինետ 1", ""), "cab2": ("Կաբինետ 2", ""), "cab3": ("Կաբինետ 3", ""), "steril": ("Ստերիլիզացիոն", ""),
         "xray": ("Ռենտգեն", ""), "reception": ("Ընդունարան", ""), "waiting": ("Սպասասրահ", ""), "wc": ("Սանհանգույց", ""),
         "storage": ("Պահեստ", ""), "other": ("Այլ", "")}

KINDS: dict[str, dict] = {
    # ---------------------------------------------------------------- cleaning and infection control
    "cleaning_task": {"label": "Մաքրման առաջադրանք", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "title", "t": "text", "l": "Առաջադրանք", "req": True, "list": True},
        {"k": "area", "t": "sel", "l": "Տարածք", "opts": AREAS, "req": True, "list": True},
        {"k": "freq", "t": "sel", "l": "Հաճախականություն", "opts": FREQ, "req": True, "list": True},
        {"k": "assigned", "t": "staff", "l": "Պատասխանատու", "list": True},
        {"k": "method", "t": "long", "l": "Միջոց և եղանակ"},
        {"k": "active", "t": "sel", "l": "Վիճակ", "opts": {"yes": ("Գործող", "ok"), "no": ("Դադարեցված", "")}, "list": True},
    ]},
    "cleaning_log": {"label": "Մաքրման գրառում", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "time", "t": "time", "l": "Ժամ", "list": True, "now": True},
        {"k": "task", "t": "ref", "ref": "cleaning_task", "l": "Առաջադրանք", "req": True, "list": True},
        {"k": "by_name", "t": "staff", "l": "Կատարող", "list": True},
        {"k": "result", "t": "sel", "l": "Արդյունք", "opts": {"done": ("Կատարված", "ok"), "issue": ("Խնդիր կա", "bad")}, "list": True},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "sterilization": {"label": "Ստերիլիզացիայի ցիկլ", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "time", "t": "time", "l": "Ժամ", "list": True, "now": True},
        {"k": "device", "t": "ref", "ref": "equipment", "l": "Ավտոկլավ", "list": True},
        {"k": "cycle", "t": "text", "l": "Ցիկլի համար", "list": True},
        {"k": "program", "t": "sel", "l": "Ծրագիր", "opts": {"134": ("134°C", ""), "121": ("121°C", ""), "test": ("Վակուումի / Bowie-Dick թեստ", "")}, "list": True},
        {"k": "load", "t": "text", "l": "Բեռնվածք (գործիքներ, փաթեթներ)"},
        {"k": "indicator", "t": "sel", "l": "Ինդիկատոր", "opts": {"pass": ("Անցել է", "ok"), "fail": ("Չի անցել", "bad")}, "req": True, "list": True},
        {"k": "operator", "t": "staff", "l": "Օպերատոր", "list": True},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "waste": {"label": "Բժշկական թափոն", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "category", "t": "sel", "l": "Տեսակ", "req": True, "list": True, "opts": {
            "sharps": ("Սուր (ասեղներ, սայրեր)", ""), "infectious": ("Վարակիչ", ""), "chemical": ("Քիմիական", ""),
            "amalgam": ("Ամալգամ", ""), "xray": ("Ռենտգեն թափոն", ""), "other": ("Այլ", "")}},
        {"k": "qty", "t": "num", "l": "Քանակ, կգ", "list": True},
        {"k": "handed_to", "t": "text", "l": "Հանձնվել է (կազմակերպություն)", "list": True},
        {"k": "doc_no", "t": "text", "l": "Ակտի համար", "list": True},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    # ---------------------------------------------------------------- equipment
    "equipment": {"label": "Սարքավորում", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "name", "t": "text", "l": "Անվանում", "req": True, "list": True},
        {"k": "category", "t": "sel", "l": "Տեսակ", "list": True, "opts": {
            "chair": ("Ստոմատոլոգիական բազկաթոռ", ""), "xray": ("Ռենտգեն / ռադիովիզիոգրաֆ", ""), "autoclave": ("Ավտոկլավ", ""),
            "compressor": ("Կոմպրեսոր", ""), "suction": ("Ասպիրացիա", ""), "handpiece": ("Ծայրադիր / միկրոշարժիչ", ""),
            "light": ("Ֆոտոպոլիմերացման լամպ", ""), "scaler": ("Սկեյլեր", ""), "scanner": ("Ինտրաօրալ սկաներ", ""),
            "microscope": ("Մանրադիտակ", ""), "it": ("Համակարգիչ / ՏՏ", ""), "other": ("Այլ", "")}},
        {"k": "room", "t": "sel", "l": "Տեղակայում", "opts": AREAS, "list": True},
        {"k": "code", "t": "text", "l": "Ինվենտար համար"},
        {"k": "serial", "t": "text", "l": "Սերիական համար"},
        {"k": "maker", "t": "text", "l": "Արտադրող / մոդել"},
        {"k": "purchased", "t": "date", "l": "Ձեռքբերման օր"},
        {"k": "cost", "t": "money", "l": "Արժեք, ֏", "dir": True},
        {"k": "warranty", "t": "date", "l": "Երաշխիք մինչև"},
        {"k": "interval", "t": "num", "l": "Սպասարկման պարբերականություն, ամիս"},
        {"k": "last_service", "t": "date", "l": "Վերջին սպասարկում", "list": True},
        {"k": "next_service", "t": "date", "l": "Հաջորդ սպասարկում", "list": True},
        {"k": "status", "t": "sel", "l": "Վիճակ", "req": True, "list": True, "opts": {
            "ok": ("Աշխատում է", "ok"), "service": ("Սպասարկման կարիք", "warn"), "broken": ("Անսարք", "bad"), "retired": ("Դուրս է գրված", "")}},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "maintenance": {"label": "Սպասարկում / նորոգում", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "equipment", "t": "ref", "ref": "equipment", "l": "Սարքավորում", "req": True, "list": True},
        {"k": "type", "t": "sel", "l": "Տեսակ", "req": True, "list": True, "opts": {
            "preventive": ("Պլանային սպասարկում", ""), "repair": ("Նորոգում", "warn"), "calibration": ("Չափաբերում", ""),
            "inspection": ("Ստուգում", ""), "request": ("Անսարքության հայտ", "bad")}},
        {"k": "by_whom", "t": "text", "l": "Կատարող (ընկերություն / տեխնիկ)", "list": True},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "list": True, "opts": {
            "open": ("Բաց", "warn"), "progress": ("Ընթացքում", "warn"), "done": ("Ավարտված", "ok")}},
        {"k": "cost", "t": "money", "l": "Արժեք, ֏", "dir": True},
        {"k": "next_due", "t": "date", "l": "Հաջորդ սպասարկում"},
        {"k": "note", "t": "long", "l": "Նկարագրություն"},
    ]},
    # ---------------------------------------------------------------- stock and purchasing
    "stock_item": {"label": "Նյութ / պաշար", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "name", "t": "text", "l": "Անվանում", "req": True, "list": True},
        {"k": "category", "t": "sel", "l": "Խումբ", "list": True, "opts": {
            "anesthetic": ("Անզգայացում", ""), "filling": ("Լցանյութեր", ""), "endo": ("Էնդոդոնտիա", ""), "impression": ("Դրոշմանյութեր", ""),
            "disposable": ("Միանգամյա պարագաներ", ""), "disinfect": ("Ախտահանում", ""), "steril": ("Ստերիլիզացիա", ""),
            "ortho": ("Օրթոդոնտիա", ""), "surgery": ("Վիրաբուժություն", ""), "hygiene": ("Հիգիենա", ""), "office": ("Գրասենյակ", "")}},
        {"k": "unit", "t": "text", "l": "Միավոր (հատ, տուփ, մլ)", "list": True},
        {"k": "qty", "t": "num", "l": "Մնացորդ", "list": True},
        {"k": "min_qty", "t": "num", "l": "Նվազագույն մնացորդ", "list": True},
        {"k": "supplier", "t": "ref", "ref": "supplier", "l": "Մատակարար"},
        {"k": "price", "t": "money", "l": "Միավորի գին, ֏", "dir": True},
        {"k": "expiry", "t": "date", "l": "Պիտանելիության ժամկետ", "list": True},
        {"k": "place", "t": "text", "l": "Պահման վայր"},
    ]},
    "stock_move": {"label": "Պահեստի շարժ", "read": BOTH, "write": BOTH, "delete": DIR, "create_only": True, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "item", "t": "ref", "ref": "stock_item", "l": "Նյութ", "req": True, "list": True},
        {"k": "type", "t": "sel", "l": "Շարժ", "req": True, "list": True, "opts": {
            "in": ("Մուտք", "ok"), "out": ("Ելք / օգտագործում", ""), "writeoff": ("Դուրսգրում", "bad")}},
        {"k": "qty", "t": "num", "l": "Քանակ", "req": True, "list": True},
        {"k": "doctor", "t": "doctor", "l": "Բժիշկ / կաբինետ", "list": True},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "supplier": {"label": "Մատակարար", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "name", "t": "text", "l": "Անվանում", "req": True, "list": True},
        {"k": "products", "t": "text", "l": "Ինչ է մատակարարում", "list": True},
        {"k": "contact", "t": "text", "l": "Կոնտակտային անձ", "list": True},
        {"k": "phone", "t": "text", "l": "Հեռախոս", "list": True},
        {"k": "email", "t": "text", "l": "Էլ. փոստ"},
        {"k": "terms", "t": "text", "l": "Վճարման պայմաններ", "dir": True},
        {"k": "rating", "t": "sel", "l": "Գնահատական", "list": True, "opts": {
            "good": ("Վստահելի", "ok"), "ok": ("Բավարար", ""), "bad": ("Խնդրահարույց", "bad")}},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "purchase": {"label": "Գնման հայտ", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "item", "t": "text", "l": "Ինչ գնել", "req": True, "list": True},
        {"k": "qty", "t": "text", "l": "Քանակ", "list": True},
        {"k": "supplier", "t": "ref", "ref": "supplier", "l": "Մատակարար", "list": True},
        {"k": "urgency", "t": "sel", "l": "Հրատապություն", "list": True, "opts": {"normal": ("Սովորական", ""), "urgent": ("Շտապ", "bad")}},
        {"k": "amount", "t": "money", "l": "Մոտավոր գումար, ֏", "dir": True},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "list": True, "dir_edit": True, "default": "requested", "opts": {
            "requested": ("Հայտ", "warn"), "approved": ("Հաստատված", "ok"), "ordered": ("Պատվիրված", "ok"),
            "received": ("Ստացված", "ok"), "rejected": ("Մերժված", "bad")}},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    # ---------------------------------------------------------------- finance
    "payment": {"label": "Վճարում", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "booking", "t": "booking", "l": "Այց (ամրագրումից)"},
        {"k": "patient", "t": "text", "l": "Պացիենտ", "req": True, "list": True},
        {"k": "phone", "t": "text", "l": "Հեռախոս"},
        {"k": "doctor", "t": "doctor", "l": "Բժիշկ", "list": True},
        {"k": "service", "t": "text", "l": "Ծառայություն", "list": True},
        {"k": "amount", "t": "money", "l": "Գումար, ֏", "req": True, "list": True},
        {"k": "method", "t": "sel", "l": "Վճարման եղանակ", "req": True, "list": True, "opts": {
            "cash": ("Կանխիկ", ""), "card": ("Քարտ", ""), "transfer": ("Փոխանցում", ""), "insurance": ("Ապահովագրություն", "")}},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "expense": {"label": "Ծախս", "read": DIR, "write": DIR, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "category", "t": "sel", "l": "Հոդված", "req": True, "list": True, "opts": {
            "rent": ("Վարձակալություն", ""), "salary": ("Աշխատավարձ", ""), "materials": ("Նյութեր", ""), "lab": ("Ատամնատեխնիկական լաբորատորիա", ""),
            "equipment": ("Սարքավորումներ", ""), "service": ("Սպասարկում և նորոգում", ""), "utilities": ("Կոմունալ", ""),
            "marketing": ("Մարքեթինգ", ""), "tax": ("Հարկեր և տուրքեր", ""), "waste": ("Թափոնների հեռացում", ""), "other": ("Այլ", "")}},
        {"k": "amount", "t": "money", "l": "Գումար, ֏", "req": True, "list": True},
        {"k": "supplier", "t": "ref", "ref": "supplier", "l": "Ստացող / մատակարար", "list": True},
        {"k": "method", "t": "sel", "l": "Եղանակ", "opts": {"cash": ("Կանխիկ", ""), "card": ("Քարտ", ""), "transfer": ("Փոխանցում", "")}},
        {"k": "doc_no", "t": "text", "l": "Փաստաթղթի համար"},
        {"k": "note", "t": "long", "l": "Նշում", "list": True},
    ]},
    # ---------------------------------------------------------------- staff
    "staff": {"label": "Աշխատակից", "read": BOTH, "write": DIR, "delete": DIR, "fields": [
        {"k": "name", "t": "text", "l": "Անուն, ազգանուն", "req": True, "list": True},
        {"k": "role", "t": "sel", "l": "Պաշտոն", "req": True, "list": True, "opts": {
            "director": ("Տնօրեն", ""), "doctor": ("Բժիշկ", ""), "assistant": ("Ասիստենտ", ""), "hygienist": ("Հիգիենիստ", ""),
            "reception": ("Ադմինիստրատոր", ""), "nurse": ("Բուժքույր", ""), "cleaner": ("Հավաքարար", ""), "technician": ("Տեխնիկ", ""),
            "accountant": ("Հաշվապահ", "")}},
        {"k": "doctor_key", "t": "doctor", "l": "Կապը ամրագրման բժշկի հետ"},
        {"k": "phone", "t": "text", "l": "Հեռախոս", "list": True},
        {"k": "email", "t": "text", "l": "Էլ. փոստ"},
        {"k": "start", "t": "date", "l": "Աշխատանքի ընդունման օր"},
        {"k": "license", "t": "text", "l": "Լիցենզիա / վկայական"},
        {"k": "license_until", "t": "date", "l": "Լիցենզիան վավեր է մինչև", "list": True},
        {"k": "salary", "t": "money", "l": "Աշխատավարձ, ֏", "dir": True},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "req": True, "list": True, "opts": {
            "active": ("Աշխատում է", "ok"), "leave": ("Արձակուրդում", "warn"), "left": ("Ազատված", "")}},
        {"k": "note", "t": "long", "l": "Նշում", "dir": True},
    ]},
    "staff_doc": {"label": "Փաստաթուղթ / վերապատրաստում", "read": BOTH, "write": DIR, "delete": DIR, "fields": [
        {"k": "staff", "t": "ref", "ref": "staff", "l": "Աշխատակից", "req": True, "list": True},
        {"k": "type", "t": "sel", "l": "Տեսակ", "req": True, "list": True, "opts": {
            "license": ("Լիցենզիա", ""), "diploma": ("Դիպլոմ", ""), "training": ("Վերապատրաստում", ""), "medical": ("Բժշկական զննում", ""),
            "contract": ("Պայմանագիր", ""), "other": ("Այլ", "")}},
        {"k": "title", "t": "text", "l": "Անվանում", "req": True, "list": True},
        {"k": "issued", "t": "date", "l": "Տրված է"},
        {"k": "expires", "t": "date", "l": "Վավեր է մինչև", "list": True},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "shift": {"label": "Հերթափոխ", "read": BOTH, "write": BOTH, "delete": BOTH, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "staff", "t": "ref", "ref": "staff", "l": "Աշխատակից", "req": True, "list": True},
        {"k": "start", "t": "time", "l": "Սկիզբ", "req": True, "list": True},
        {"k": "end", "t": "time", "l": "Ավարտ", "req": True, "list": True},
        {"k": "room", "t": "sel", "l": "Կաբինետ", "opts": AREAS, "list": True},
        {"k": "note", "t": "text", "l": "Նշում"},
    ]},
    "leave": {"label": "Արձակուրդ / բացակայություն", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "staff", "t": "ref", "ref": "staff", "l": "Աշխատակից", "req": True, "list": True},
        {"k": "type", "t": "sel", "l": "Տեսակ", "req": True, "list": True, "opts": {
            "vacation": ("Արձակուրդ", ""), "sick": ("Հիվանդություն", ""), "training": ("Վերապատրաստում", ""), "other": ("Այլ", "")}},
        {"k": "from", "t": "date", "l": "Սկսած", "req": True, "list": True},
        {"k": "to", "t": "date", "l": "Մինչև", "req": True, "list": True},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "list": True, "dir_edit": True, "default": "requested", "opts": {
            "requested": ("Հայտ", "warn"), "approved": ("Հաստատված", "ok"), "rejected": ("Մերժված", "bad")}},
        {"k": "note", "t": "text", "l": "Նշում"},
    ]},
    # ---------------------------------------------------------------- quality and work
    "incident": {"label": "Միջադեպ / բողոք", "read": BOTH, "write": BOTH, "delete": DIR, "fields": [
        {"k": "date", "t": "date", "l": "Օր", "req": True, "list": True, "today": True},
        {"k": "type", "t": "sel", "l": "Տեսակ", "req": True, "list": True, "opts": {
            "complaint": ("Պացիենտի բողոք", "warn"), "incident": ("Միջադեպ", "bad"), "nearmiss": ("Վտանգավոր իրավիճակ", "warn"),
            "needlestick": ("Ասեղի ծակոց / ներարկիչ", "bad"), "equipment": ("Սարքավորման խափանում", "warn"), "suggestion": ("Առաջարկ", "")}},
        {"k": "patient", "t": "text", "l": "Պացիենտ (եթե առնչվում է)", "list": True},
        {"k": "description", "t": "long", "l": "Ինչ է տեղի ունեցել", "req": True},
        {"k": "action", "t": "long", "l": "Ձեռնարկված գործողություն"},
        {"k": "responsible", "t": "staff", "l": "Պատասխանատու", "list": True},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "list": True, "default": "open", "opts": {
            "open": ("Բաց", "bad"), "progress": ("Ընթացքում", "warn"), "closed": ("Փակված", "ok")}},
    ]},
    "task": {"label": "Առաջադրանք", "read": BOTH, "write": BOTH, "delete": BOTH, "fields": [
        {"k": "title", "t": "text", "l": "Առաջադրանք", "req": True, "list": True},
        {"k": "due", "t": "date", "l": "Ժամկետ", "list": True},
        {"k": "assigned", "t": "staff", "l": "Պատասխանատու", "list": True},
        {"k": "priority", "t": "sel", "l": "Կարևորություն", "list": True, "opts": {"low": ("Ցածր", ""), "normal": ("Միջին", ""), "high": ("Բարձր", "bad")}},
        {"k": "status", "t": "sel", "l": "Կարգավիճակ", "list": True, "default": "open", "opts": {
            "open": ("Բաց", "warn"), "done": ("Կատարված", "ok")}},
        {"k": "note", "t": "long", "l": "Նշում"},
    ]},
    "patient_note": {"label": "Պացիենտի նշում", "read": BOTH, "write": BOTH, "delete": BOTH, "fields": [
        {"k": "phone", "t": "text", "l": "Հեռախոս", "req": True},
        {"k": "text", "t": "long", "l": "Նշում", "req": True, "list": True},
        {"k": "flag", "t": "sel", "l": "Նշիչ", "list": True, "opts": {
            "": ("—", ""), "allergy": ("Ալերգիա", "bad"), "vip": ("Կարևոր պացիենտ", "ok"), "debt": ("Պարտք", "warn"), "anxious": ("Վախեցող պացիենտ", "warn")}},
    ]},
}


def can(role, kind, what):
    k = KINDS.get(kind)
    return bool(k) and role in k[what]


def public_schema(role):
    """What the dashboard needs to draw lists and forms for this role."""
    out = {}
    for name, k in KINDS.items():
        if role not in k["read"]:
            continue
        fields = []
        for f in k["fields"]:
            if f.get("dir") and role != D:
                continue
            g = {x: f[x] for x in ("k", "t", "l", "req", "list", "ref", "today", "now", "default") if x in f}
            if "opts" in f:
                g["opts"] = [[key, lab, tone] for key, (lab, tone) in f["opts"].items()]
            if f.get("dir_edit") and role != D:
                g["ro"] = True
            fields.append(g)
        out[name] = {"label": k["label"], "fields": fields, "write": role in k["write"], "delete": role in k["delete"],
                     "create_only": bool(k.get("create_only"))}
    return out


def strip(role, kind, rec):
    if role == D:
        return rec
    hidden = {f["k"] for f in KINDS[kind]["fields"] if f.get("dir")}
    return {k: v for k, v in rec.items() if k not in hidden}


DATE_RE, TIME_RE = re.compile(r"\d{4}-\d\d-\d\d$"), re.compile(r"\d\d:\d\d$")


def clean(role, kind, body, old=None):
    """Validated record from user input. Raises ValueError with an Armenian message."""
    k = KINDS[kind]
    old = old or {}
    out = {}
    for f in k["fields"]:
        key, t = f["k"], f["t"]
        locked = (f.get("dir") or f.get("dir_edit")) and role != D
        if locked:
            out[key] = old.get(key, "") if old else f.get("default", "")
            continue
        v = body.get(key, old.get(key, ""))
        if v is None:
            v = ""
        if not old and v == "" and f.get("today"):
            v = ymd(now_ms())
        if not old and v == "" and f.get("now"):
            v = hhmm(now_ms())
        if t in ("num", "money"):
            if v in ("", None):
                v = ""
            else:
                try:
                    v = float(str(v).replace(" ", "").replace(",", "."))
                except ValueError:
                    raise ValueError(f"«{f['l']}»՝ գրեք թիվ։")
                if v < 0:
                    raise ValueError(f"«{f['l']}»՝ թիվը չի կարող բացասական լինել։")
                v = int(v) if v == int(v) else round(v, 2)
        elif t == "date":
            v = str(v).strip()
            if v and not DATE_RE.match(v):
                raise ValueError(f"«{f['l']}»՝ սխալ օր։")
        elif t == "time":
            v = str(v).strip()
            if v and not TIME_RE.match(v):
                raise ValueError(f"«{f['l']}»՝ սխալ ժամ։")
        elif t == "sel":
            v = str(v)
            if v and v not in f["opts"]:
                raise ValueError(f"«{f['l']}»՝ ընտրեք ցանկից։")
            if not v and "default" in f:
                v = f["default"]
        elif t == "ref":
            v = str(v).strip()
            if v and not v.isdigit():
                raise ValueError(f"«{f['l']}»՝ ընտրեք ցանկից։")
        else:
            v = str(v).strip()[: 2000 if t == "long" else 200]
        if f.get("req") and v in ("", None):
            raise ValueError(f"Լրացրեք «{f['l']}» դաշտը։")
        out[key] = v
    return out


# ---------------------------------------------------------------- dates
def d_parse(s):
    try:
        return date.fromisoformat(str(s)[:10])
    except ValueError:
        return None


def add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    day = min(d.day, [31, 29 if y % 4 == 0 and (y % 100 or y % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1])
    return date(y, m, day)


def cleaning_due(tasks, logs, today: date):
    """Active cleaning tasks with what is due today (per-patient tasks are always on the list)."""
    last = {}
    for g in logs:
        if g.get("result") == "done" and g.get("task"):
            dd = d_parse(g.get("date"))
            if dd and (str(g["task"]) not in last or dd > last[str(g["task"])]):
                last[str(g["task"])] = dd
    out = []
    for t in tasks:
        if t.get("active") == "no":
            continue
        ld = last.get(str(t["id"]))
        span = {"daily": 1, "after": 1, "weekly": 7, "monthly": 30}.get(t.get("freq"), 1)
        done = bool(ld and (today - ld).days < span)
        out.append({"id": t["id"], "title": t.get("title", ""), "area": t.get("area", ""), "freq": t.get("freq", ""),
                    "assigned": t.get("assigned", ""), "last": ld.isoformat() if ld else "", "done": done})
    return out


def money_of(text) -> int:
    """'15 000 ֏-ից' -> 15000 (first number in a price text)."""
    m = re.search(r"\d[\d\s.,]*", str(text or ""))
    return int(re.sub(r"\D", "", m.group(0))) if m else 0
