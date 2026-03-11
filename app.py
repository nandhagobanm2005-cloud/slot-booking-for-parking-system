from flask import Flask, render_template, request, jsonify, session
from datetime import datetime
import random, string, json, os

app = Flask(__name__)
app.secret_key = "parkka-secret-2024"

# ── In-memory stores (swap for DB in production) ──────────────────────────
users    = {}   # email -> user dict
bookings = {}   # booking_id -> booking dict
slots    = {}   # "area_id-slot_idx" -> booking_id | None

# ── Static data ───────────────────────────────────────────────────────────
AREAS = [
    {"id":"mg-road",      "name":"MG Road",         "city":"Bangalore", "lat":12.9748,"lng":77.6099},
    {"id":"koramangala",  "name":"Koramangala",      "city":"Bangalore", "lat":12.9352,"lng":77.6245},
    {"id":"indiranagar",  "name":"Indiranagar",      "city":"Bangalore", "lat":12.9783,"lng":77.6408},
    {"id":"mysore-palace","name":"Mysore Palace",    "city":"Mysore",    "lat":12.3052,"lng":76.6552},
    {"id":"hubli-station","name":"Hubli Station",    "city":"Hubli",     "lat":15.3647,"lng":75.1240},
    {"id":"mangalore-port","name":"Mangalore Port",  "city":"Mangalore", "lat":12.8698,"lng":74.8422},
    {"id":"belgaum-city", "name":"Belgaum City",     "city":"Belgaum",   "lat":15.8497,"lng":74.4977},
    {"id":"tumkur-ring",  "name":"Tumkur Ring Road", "city":"Tumkur",    "lat":13.3379,"lng":77.1017},
]

SLOT_PRICES = [30,40,50,60,70,80,50,40,60,30,80,70,50,40,60,70,30,80,50,60]
EV_SLOTS    = [3,7,12,16,19]  # 0-indexed

def gen_id(prefix="PKA", n=8):
    return prefix + ''.join(random.choices(string.digits, k=n))

# ── Auth ──────────────────────────────────────────────────────────────────
@app.route("/api/signup", methods=["POST"])
def signup():
    d = request.json
    if d["email"] in users:
        return jsonify({"ok":False,"msg":"Email already registered"}), 400
    users[d["email"]] = {
        "name":d["name"],"email":d["email"],
        "phone":d["phone"],"vehicle":d["vehicle"],"password":d["password"]
    }
    session["user"] = d["email"]
    return jsonify({"ok":True,"user":{"name":d["name"],"email":d["email"],"phone":d["phone"],"vehicle":d["vehicle"]}})

@app.route("/api/login", methods=["POST"])
def login():
    d = request.json
    u = users.get(d["email"])
    if not u or u["password"] != d["password"]:
        return jsonify({"ok":False,"msg":"Invalid credentials"}), 401
    session["user"] = d["email"]
    return jsonify({"ok":True,"user":{"name":u["name"],"email":u["email"],"phone":u["phone"],"vehicle":u["vehicle"]}})

@app.route("/api/logout", methods=["POST"])
def logout():
    session.pop("user", None)
    return jsonify({"ok":True})

# ── Areas & Slots ─────────────────────────────────────────────────────────
@app.route("/api/areas")
def get_areas():
    result = []
    for a in AREAS:
        booked = sum(1 for i in range(20) if slots.get(f"{a['id']}-{i}"))
        result.append({**a,"total":20,"booked":booked,"available":20-booked})
    return jsonify(result)

@app.route("/api/slots/<area_id>")
def get_slots(area_id):
    area = next((a for a in AREAS if a["id"]==area_id), None)
    if not area:
        return jsonify({"ok":False,"msg":"Area not found"}), 404
    slot_list = []
    for i in range(20):
        key = f"{area_id}-{i}"
        bk_id = slots.get(key)
        bk = bookings.get(bk_id,{}) if bk_id else {}
        slot_list.append({
            "idx":i,"label":f"P{str(i+1).zfill(2)}",
            "price":SLOT_PRICES[i],"is_ev":(i in EV_SLOTS),
            "booked":bool(bk_id),
            "booking_id":bk_id,
            "booked_until":bk.get("to","") if bk_id else ""
        })
    return jsonify({"area":area,"slots":slot_list})

# ── Booking ───────────────────────────────────────────────────────────────
@app.route("/api/booking/preview", methods=["POST"])
def booking_preview():
    """Calculate total price based on duration."""
    d = request.json
    base  = SLOT_PRICES[d["slot_idx"]]
    hours = int(d["hours"])
    rate  = base
    if hours >= 8: rate = round(base * 0.8)
    elif hours >= 4: rate = round(base * 0.9)
    parking = rate * hours
    gst     = round(parking * 0.18)
    total   = parking + gst + 5
    return jsonify({"rate":rate,"hours":hours,"parking":parking,"gst":gst,"booking_fee":5,"total":total})

@app.route("/api/booking/initiate", methods=["POST"])
def initiate_booking():
    """Store pending booking & return OTP (in prod: send SMS)."""
    d = request.json
    key = f"{d['area_id']}-{d['slot_idx']}"
    if slots.get(key):
        return jsonify({"ok":False,"msg":"Slot already booked"}), 409
    otp = ''.join(random.choices(string.digits, k=4))
    session["pending_booking"] = {**d,"otp":otp}
    # In production: send SMS via Twilio/Fast2SMS
    print(f"[OTP] {otp} → {d['phone']}")
    return jsonify({"ok":True,"otp_hint":otp})  # remove otp_hint in production

@app.route("/api/booking/confirm", methods=["POST"])
def confirm_booking():
    """Verify OTP and finalise booking."""
    d = request.json
    pending = session.get("pending_booking")
    if not pending:
        return jsonify({"ok":False,"msg":"No pending booking"}), 400
    if d["otp"] != pending["otp"]:
        return jsonify({"ok":False,"msg":"Wrong OTP"}), 401
    key = f"{pending['area_id']}-{pending['slot_idx']}"
    if slots.get(key):
        return jsonify({"ok":False,"msg":"Slot just got booked"}), 409
    bk_id = gen_id()
    area  = next(a for a in AREAS if a["id"]==pending["area_id"])
    bookings[bk_id] = {
        "booking_id":bk_id,"area_id":pending["area_id"],
        "area_name":area["name"],"city":area["city"],
        "slot_idx":pending["slot_idx"],
        "slot_label":f"P{str(pending['slot_idx']+1).zfill(2)}",
        "is_ev":(pending["slot_idx"] in EV_SLOTS),
        "phone":pending["phone"],"vehicle":pending["vehicle"],
        "date":pending["date"],"from":pending["from"],"to":pending["to"],
        "hours":pending["hours"],"rate":pending["rate"],
        "parking":pending["parking"],"gst":pending["gst"],
        "booking_fee":pending["booking_fee"],"total":pending["total"],
        "created_at":datetime.now().isoformat()
    }
    slots[key] = bk_id
    session.pop("pending_booking", None)
    return jsonify({"ok":True,"booking":bookings[bk_id]})

@app.route("/api/booking/<bk_id>")
def get_booking(bk_id):
    bk = bookings.get(bk_id)
    if not bk:
        return jsonify({"ok":False,"msg":"Not found"}), 404
    return jsonify(bk)

@app.route("/api/my-bookings")
def my_bookings():
    """Return all bookings for the logged-in user."""
    email = session.get("user")
    if not email:
        return jsonify({"ok":False,"msg":"Not authenticated"}), 401
    user = users.get(email,{})
    phone = user.get("phone","")
    result = [b for b in bookings.values() if b.get("phone") == phone]
    # attach area lat/lng for routing
    for b in result:
        area = next((a for a in AREAS if a["id"]==b["area_id"]),None)
        if area:
            b["area_lat"] = area["lat"]
            b["area_lng"] = area["lng"]
    return jsonify({"ok":True,"bookings":result})

# ── Pages ─────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html")

if __name__ == "__main__":
    app.run(debug=True, port=5000)
