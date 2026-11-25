# Our Little Universe — private memory PWA

A responsive installable Progressive Web App for two people to store photos and videos in a private shared space. Built with React, Vite and Supabase.

## Features

- Phone-number OTP verification, then set a password.
- Returning users sign in with phone number + password.
- Private cloud storage for image/video uploads (max 250 MB per file).
- Albums, search, favorite memory, and four themes.
- Favorite photo/video is featured as a subtle home-page backdrop.
- Two separate accounts can join one shared space using an invite code.
- Short-lived signed media URLs; private Supabase Storage bucket.
- Installable PWA with offline app-shell caching (media is not cached offline).

## 1. Requirements

- Node.js 20+ (Node 18.18+ should also work with compatible npm)
- A Supabase project
- An SMS provider configured in Supabase Auth
- A real phone number that can receive verification messages

## 2. Configure Supabase

1. Create a project at https://supabase.com.
2. Open **SQL Editor**, create a new query, paste all of `supabase/schema.sql`, and run it.
3. Open **Authentication → Providers → Phone** and enable phone authentication.
4. Configure an SMS provider (for example, Twilio) in Supabase Auth settings. Add the provider credentials there, not in this source code. SMS providers may charge per message.
5. Review **Authentication → URL Configuration**. Add your local URL `http://localhost:5173` and your eventual deployed HTTPS origin to the allowed redirect/site URLs if requested by your Supabase settings.
6. In **Project Settings → API**, copy the project URL and publishable/anon key. Never use a `service_role` or secret key in the browser.

Phone OTP settings and provider setup vary by provider and Supabase plan. Test with a permitted test number before relying on live SMS delivery.

## 3. Run locally

```bash
npm install
cp .env.example .env
```

Edit `.env`:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

Then:

```bash
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`.

Windows PowerShell alternative to `cp`:

```powershell
Copy-Item .env.example .env
```

## 4. First-time user flow

1. Open the site and enter your phone in E.164 format, such as `+919876543210`.
2. Enter the SMS OTP.
3. Set and confirm a password of at least 10 characters.
4. Create the shared memory space. The app shows an invite code.
5. Your girlfriend opens the same site on her device, creates her own account with her own phone number, verifies her OTP, and sets her own password.
6. She selects **Join with code** and enters the invite code. The space allows a maximum of two members; the code rotates after a successful join.

The invite code is a bearer secret. Share it privately. The database limits a space to two members and rotates the code after joining. For a stronger production rollout, add a separate owner-only invite rotation/recovery flow and rate-limit the join RPC.

## 5. Build and deploy

```bash
npm run build
npm run preview
```

Deploy the generated `dist/` folder to a static host such as Vercel, Netlify, Cloudflare Pages, or your own HTTPS server. Add the deployed HTTPS URL to Supabase Auth's allowed site URLs. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables on the host.

For PWA installability, use HTTPS in production (localhost is accepted for local development). In Chrome/Android, use the browser menu → **Install app** or **Add to Home screen**. On iPhone, use Safari → Share → **Add to Home Screen**.

## Security notes before uploading sensitive media

- This app is a starter implementation, not a security audit or end-to-end encrypted vault.
- The Supabase Storage bucket is private; media is accessed through signed URLs that expire after 30 minutes. Do not switch it to public.
- RLS policies restrict database and storage access to members of the same space.
- Keep all secret/service-role keys on a trusted server only. The frontend must use only the publishable/anon key.
- SMS OTP proves access to a phone number, not a person's identity. Use a strong unique password and protect both phones.
- Consider enabling Supabase Auth rate limits, bot protection/CAPTCHA, database backups, and monitoring before production.
- File type and size are checked in the UI and bucket policy. For higher assurance, validate actual media content server-side, add malware scanning, and use resumable uploads for large videos.
- A selected favorite is shared across both accounts. Deleting a memory is permanent for both people.
- Only upload media you have consent and permission to store. Both people should agree on sharing and deletion.
- Browser/PWA cache only stores the app shell, not private photos or videos. Signed media URLs expire; refresh the page if a preview expires.
- The app has no password recovery screen yet. Add a secure phone OTP recovery flow before relying on it for long-term use.

## Project structure

```text
src/
  App.jsx          React UI, authentication, albums, uploads and theme
  main.jsx         Entry point and PWA registration
  styles.css       Responsive romantic UI
  supabase.js      Supabase client configuration
supabase/
  schema.sql       Tables, RLS, RPC functions and private storage policies
```

## Current limitations / next hardening steps

- The app intentionally supports one shared space per user account and up to two members per space.
- Invite codes rotate on successful joining; after rotation, the displayed code changes on reload. The owner should keep a private note of the new code or implement an owner-only invite management screen before launch.
- Supabase Storage policies use the space UUID as the first folder in each object path.
- For very large videos, consider TUS resumable uploads.
- Add automated tests, error telemetry, account deletion/export, invite recovery, and a security review before public launch.
