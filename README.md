# YourTube — internship project

A modular YouTube-style platform built with **Express.js + MongoDB** and **Next.js (App Router)**.

## Features implemented

| Feature | Where it lives |
| --- | --- |
| Multilingual comments, translation cache, like/dislike/report, human review queue | `apps/server/src/controllers/comment.controller.js`, `services/commentModeration.service.js`, `services/translation.service.js` |
| Abusive word / spam / special-character spam blocking before storage | `services/commentModeration.service.js` |
| Comment author time + optional location (hidden / region / city opt-in) | `models/Comment.js`, `utils/serialize.js` |
| Reports flag comments for moderators; dislikes never auto-delete | `controllers/comment.controller.js`, `models/Report.js` |
| Free/Bronze/Silver/Gold plans, Razorpay TEST checkout, HMAC verification, invoice email | `controllers/payment.controller.js`, `services/plan.service.js`, `services/email.service.js` |
| Daily download quota (IST day), atomic counter, download history, short-lived signed URLs | `controllers/download.controller.js`, `services/download.service.js`, `models/Download.js` |
| IST login-time theme (10:00–11:59 → light, noon onward dark) with manual override | `middleware/auth.js`, `utils/time.js`, `components/ThemeProvider.tsx` |
| New city/state/device OTP through email or SMS webhook | `middleware/trustedContext.js`, `services/otp.service.js`, `components/OtpModal.tsx` |
| Custom player: play/pause, volume, fullscreen, ±10s, double-tap gestures, buffering, next video, plan watch-time limit | `components/VideoPlayer.tsx` |
| Watch parties: Socket.IO signaling, WebRTC mesh, chat, screen share, mute/camera/leave, participant list, local host recording | `sockets/party.js`, `components/WatchParty.tsx` |

---

## Quick start

Requires **Node.js 20+** and npm.

```bash
npm install
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
# Fill in the credentials listed below
docker compose up -d              # optional local MongoDB
npm run dev                       # API :4000, Web :3000
npm test                          # backend unit tests
npm run build                     # production Next.js build
```

Health check: <http://localhost:4000/health>

## Deploy

### Backend on Render

This repo includes `render.yaml` and `.node-version`.

1. Push the repo to GitHub/GitLab.
2. In Render, create a **Blueprint** or **Web Service** from the repo.
3. Use:
   - **Build command:** `npm install`
   - **Start command:** `npm run start -w yourtube-server`
   - **Health check path:** `/health`
4. Add env vars from `apps/server/.env.example`. Required in production:
   - `NODE_ENV=production`
   - `TRUST_PROXY=true`
   - `APP_BASE_URL=https://<your-vercel-domain>`
   - `CLIENT_ORIGIN=https://<your-vercel-domain>` (comma-separate preview domains if needed)
   - `MONGODB_URI`
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
   - `DEVICE_HASH_SECRET`
5. `RAZORPAY_WEBHOOK_SECRET` is optional because checkout is verified via `/api/v1/payments/verify`. Add it only if you configure a Render webhook URL.

Render sets `PORT`; the server already reads it. For `FIREBASE_PRIVATE_KEY`, paste the key as a single line with `\n`.

### Frontend on Vercel

1. Import the same repo in Vercel.
2. Set **Root Directory** to `apps/web`.
3. Framework preset: **Next.js**. Default build/install commands are fine.
4. Add env vars from `apps/web/.env.example`:
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1`
   - `NEXT_PUBLIC_SOCKET_URL=https://<your-render-service>.onrender.com`
   - `NEXT_PUBLIC_FIREBASE_*` web config values
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID`
5. Deploy, then update Render `APP_BASE_URL` and `CLIENT_ORIGIN` to the final Vercel domain and redeploy Render.

### Post-deploy checks

- Add the Vercel domain to Firebase Auth authorized domains.
- Verify Brevo sender/domain so OTP/invoice emails send.
- If using Razorpay webhooks, point them to `https://<render>/api/v1/payments/webhook`; otherwise client-side verification is used.
- Keep secrets in Render/Vercel env vars only; do not commit `.env` files or Firebase service-account JSON.

---

## Credentials you need to create

### Required (server will refuse to boot in production without these)

| Provider | What to create / copy | Where to put it |
| --- | --- | --- |
| MongoDB | Local Docker instance or MongoDB Atlas cluster + database user. Copy the connection string. | `MONGODB_URI` |
| Firebase | Firebase project → **Project settings → Service accounts → Generate new private key**. Enable **Email/Password** and **Google** sign-in methods. Add `localhost` (and your domain) to authorized domains. | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (server); `NEXT_PUBLIC_FIREBASE_*` (web) |
| Cloudinary | Cloud name + API key + API secret from the Cloudinary dashboard. Signed direct uploads are used, so no unsigned preset is required. | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Brevo | Create a Brevo account, verify a sender email/domain, create an **SMTP/API key** with email sending permission. | `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` |
| Razorpay | Switch to **Test mode**, copy the test key ID and secret. Add a webhook for `POST https://your-domain/api/v1/payments/webhook` and generate a webhook secret. Subscribe to `payment.captured`, `payment.failed`, `order.paid`. | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (server); `NEXT_PUBLIC_RAZORPAY_KEY_ID` (web) |
| App secret | Generate a random HMAC secret for device fingerprinting. | `DEVICE_HASH_SECRET` |

Generate `DEVICE_HASH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Optional but recommended

| Provider | Why | Variables |
| --- | --- | --- |
| Cloudinary auth token | Short-lived signed download URLs instead of permanently signed attachment URLs. Paste the hex **Auth token key** from Console → Settings → Security; leave empty to use the signed attachment fallback. | `CLOUDINARY_AUTH_TOKEN_SECRET`, `CLOUDINARY_DOWNLOAD_TOKEN_TTL` |
| Google Cloud Translation OR LibreTranslate | Enables the comment translate button | `TRANSLATE_PROVIDER=google` + `GOOGLE_TRANSLATE_API_KEY`, or `TRANSLATE_PROVIDER=libretranslate` + `TRANSLATE_API_URL` + `TRANSLATE_API_KEY` |
| IP geolocation service | Reliable city/state for new-location OTP (e.g. `https://ipapi.co/{ip}/json/`) | `IP_GEOLOCATION_URL`, `TRUST_PROXY=true` behind a proxy |
| TURN server (coturn) | WebRTC connectivity on restrictive networks | `TURN_URL`, `TURN_USERNAME`, `TURN_SECRET` |
| SMS webhook provider | OTP to mobile numbers when a verified phone exists | `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN` |
| Moderation mailbox | Email notification when a comment is reported | `MODERATION_EMAIL` |

---

## Exact environment variables

### `apps/server/.env`

```dotenv
NODE_ENV=development
PORT=4000
APP_BASE_URL=http://localhost:3000
CLIENT_ORIGIN=http://localhost:3000
TRUST_PROXY=false
LOG_LEVEL=info

MONGODB_URI=mongodb://127.0.0.1:27017/yourtube

FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_VIDEO_FOLDER=yourtube/videos
CLOUDINARY_AUTH_TOKEN_SECRET=
CLOUDINARY_DOWNLOAD_TOKEN_TTL=600

BREVO_API_KEY=
BREVO_SENDER_EMAIL=no-reply@yourdomain.com
BREVO_SENDER_NAME=YourTube
MODERATION_EMAIL=

SMS_WEBHOOK_URL=
SMS_WEBHOOK_TOKEN=

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

DEVICE_HASH_SECRET=
TRUST_LOCATION_HEADERS=false
IP_GEOLOCATION_URL=

ABUSIVE_WORDS=idiot,stupid,bastard,fuck,shit,asshole
MAX_COMMENT_LENGTH=2000
TRANSLATE_PROVIDER=none
TRANSLATE_API_URL=http://localhost:5000
TRANSLATE_API_KEY=
GOOGLE_TRANSLATE_API_KEY=

TURN_URL=
TURN_USERNAME=
TURN_SECRET=

RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
AUTH_RATE_LIMIT_MAX=20
OTP_RATE_LIMIT_MAX=5
DOWNLOAD_RATE_LIMIT_MAX=10
```

`FIREBASE_PRIVATE_KEY` must be a single line. Replace real newlines with `\n` when storing it in `.env`, hosted config, or CI secrets.

### `apps/web/.env.local`

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000

NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

NEXT_PUBLIC_RAZORPAY_KEY_ID=
```

Only `NEXT_PUBLIC_*` values are exposed to the browser. **Never put** the Firebase service account private key, Cloudinary API secret, Razorpay key secret, Brevo API key, or webhook secret in the web app.

---

## API surface

Base URL: `/api/v1`

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Health check (`/health`, outside versioned API) |
| GET | `/plans` | Public | Plan catalog |
| POST | `/payments/webhook` | Razorpay signature | Payment lifecycle events |
| GET | `/auth/me` | Firebase token | Sync/create profile, apply IST theme |
| POST | `/auth/verify-otp` | Firebase token | Verify new city/state/device OTP |
| POST | `/auth/resend-otp` | Firebase token | Resend OTP |
| GET/PATCH | `/users/me`, `/users/theme`, `/users/privacy` | Firebase + trusted context | Profile, theme, location privacy |
| GET/POST | `/videos`, `/videos/upload-signature`, `/videos` | Firebase + trusted context | Feed, signed upload, publish |
| GET/POST | `/videos/:id`, `/videos/:id/view`, `/videos/:id/download` | Firebase + trusted context | Watch, view count, quota-controlled download |
| POST/GET | `/videos/:videoId/comments`, `/videos/:videoId/comments?lang=hi` | Firebase + trusted context | Post/translate/list comments |
| POST | `/comments/:id/like`, `/dislike`, `/report` | Firebase + trusted context | Reactions and reports |
| GET/PATCH | `/comments/reported`, `/comments/:id/moderate` | Moderator/admin | Review queue |
| GET/POST | `/downloads`, `/downloads/:id/refresh` | Firebase + trusted context | Download history and URL refresh |
| POST | `/payments/orders`, `/payments/verify` | Firebase + trusted context | Razorpay order + verification |
| GET/POST | `/parties/rtc-config`, `/parties`, `/parties/:id` | Firebase + trusted context | Watch party setup and TURN config |

Socket.IO uses the same Firebase ID token in `socket.handshake.auth.token`.

---

## Security measures included

- Firebase ID tokens are verified server-side with revocation checks; no client-supplied identity is trusted.
- Every protected route passes through a **new city/state/device OTP gate**; device IDs are HMAC-hashed and codes are hashed, single-use, attempt-limited and expiring.
- Strict CORS allowlist, Helmet headers, rate limits, request-size limits, Zod validation and HTML sanitization.
- Cloudinary uploads use server-generated signatures restricted to the project folder; published assets must exist in Cloudinary.
- Downloads consume an **atomic per-day quota** keyed by an IST date, with a unique `(user, video, day)` index and rollback on failure. Download URLs are signed and optionally short-lived.
- Razorpay amounts come from the server plan catalog (never from the client), client payment signatures are HMAC-verified, webhook raw bodies are signature-verified, and fulfillment is idempotent.
- Reports set `status: flagged` for human review. Dislike counts cannot delete comments.
- Exact city is stored privately and only shown when the author explicitly opts in.
- Secrets stay in the server `.env`; the frontend receives only public Firebase/Razorpay identifiers.

### Production notes

- Set `TRUST_PROXY=true` behind a proxy/load balancer and use signed CDN geo headers or `IP_GEOLOCATION_URL`. Do not enable `TRUST_LOCATION_HEADERS` on the public internet.
- Watch parties use a peer-to-peer WebRTC mesh suitable for small groups. For larger groups, replace it with an SFU.
- Recording is intentionally local to the host browser; the server never stores recordings.
- Configure TURN credentials for reliable mobile/NAT connections.

---

## Suggested test accounts

To exercise moderation, create a MongoDB user document and set `role: "moderator"` (or `"admin"`) after first login:

```js
db.users.updateOne({ email: "you@example.com" }, { $set: { role: "moderator" } })
```

Then `GET /api/v1/comments/reported` and `PATCH /api/v1/comments/:id/moderate` become available.
