# 🅿 ParkKA – Karnataka Smart Parking

## Project Structure

```
parkka/
├── app.py                  # Flask backend (all API routes)
├── requirements.txt
├── templates/
│   └── index.html          # Single-page HTML shell
└── static/
    ├── css/
    │   └── style.css       # All styles
    └── js/
        └── app.js          # All frontend logic (Leaflet + API calls)
```

## Setup & Run

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Run the server
python app.py
# → http://localhost:5000
```

## Features

| Feature | Details |
|---|---|
| Sign Up / Login | Session-based auth via `/api/signup` and `/api/login` |
| Karnataka Map | Leaflet.js (dark theme) – 8 areas across Karnataka |
| Search | Live filter sidebar + map focus |
| Slots | 20 per area – 5 EV charging stations each |
| Dynamic Pricing | 10% off ≥4 hrs, 20% off ≥8 hrs. +GST 18% + ₹5 booking fee |
| Booking Flow | Details → Payment → OTP → Confirmation |
| OTP | Generated server-side, printed to console (integrate SMS via Fast2SMS/Twilio) |
| Invoice | Downloadable HTML invoice generated client-side |

## Production Notes

- Replace `users = {}` / `bookings = {}` with a real DB (PostgreSQL via SQLAlchemy)
- Remove `otp_hint` from `/api/booking/initiate` response
- Integrate SMS: [Fast2SMS](https://www.fast2sms.com/) or [Twilio](https://www.twilio.com/)
- Set a secure random `SECRET_KEY` in environment variables
- Add HTTPS via Nginx + Certbot

## API Endpoints

| Method | Route | Description |
|---|---|---|
| POST | `/api/signup` | Register new user |
| POST | `/api/login` | Login |
| POST | `/api/logout` | Logout |
| GET  | `/api/areas` | All areas with availability counts |
| GET  | `/api/slots/<area_id>` | 20 slots for an area |
| POST | `/api/booking/preview` | Calculate price for given slot + hours |
| POST | `/api/booking/initiate` | Store pending booking, generate & return OTP |
| POST | `/api/booking/confirm` | Verify OTP, finalise booking |
| GET  | `/api/booking/<id>` | Get a booking by ID |
