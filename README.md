# WA Store

A WhatsApp commerce assistant with an AI sales agent, product catalog, cart, checkout, order tracking and admin dashboard. The Windows desktop build runs WA Store and GoWA together in one installed application.

## Architecture

~~~text
Customer WhatsApp
      |
      v
GoWA (local Windows service)
      | signed local webhook
      v
WA Store / Nuxt server --- Gemini AI
      |
      +-- SQLite database (local file)
      +-- Admin dashboard (Electron window)
~~~

- **WA Store:** Nuxt 4, Vue 3, Nitro server and Nuxt UI.
- **WhatsApp transport:** GoWA, a local WhatsApp Web multi-device service.
- **AI:** Google Gemini through the Vercel AI SDK.
- **Database:** SQLite local file with Drizzle ORM; no database server or cloud database account required.
- **Desktop:** Electron + NSIS installer for Windows 10/11 x64.

GoWA is an unofficial WhatsApp Web integration and is not affiliated with or endorsed by WhatsApp/Meta. Use a test number first; unofficial clients may carry account restriction or service-compatibility risks.

## Windows installer (test-drive build)

The GitHub Actions workflow **Build Windows installer** creates a Windows x64 Setup.exe artifact:

1. Build the Nuxt production server.
2. Download the pinned GoWA Windows release and verify its SHA-256 checksum.
3. Package the Nuxt server, GoWA executable and Electron shell into one NSIS installer.
4. On first launch, enter the Gemini API key and WA Store admin password. SQLite is created automatically. WA Store initializes its database tables automatically.
5. GoWA starts automatically in the background. Open Dashboard → Koneksi WhatsApp → Hubungkan dengan QR and scan the code from WhatsApp → Perangkat tertaut.

The installer stores its local configuration and GoWA session under the current Windows user's application-data directory. Closing WA Store stops both background services.

## Development setup

Requirements: Node.js 22+, pnpm 10+, GoWA v10.11.0 (or a compatible version), a Google AI Studio API key and a local SQLite database (created automatically).

~~~bash
pnpm install
cp .env.example .env
~~~

Set these values in .env:

- WA_STORE_DB_PATH (optional; defaults to .data/wa-store.sqlite)
- GOOGLE_GENERATIVE_AI_API_KEY
- NUXT_ADMIN_PASSWORD
- NUXT_SESSION_PASSWORD (32+ random characters)
- NUXT_GOWA_BASE_URL=http://127.0.0.1:3001
- NUXT_GOWA_DEVICE_ID=wa-store
- NUXT_GOWA_WEBHOOK_SECRET (same secret passed to GoWA when provisioning its device)

Create the local SQLite database and seed sample products:

~~~bash
pnpm db:seed
~~~

Run GoWA locally on port 3001, bound to loopback, with a persistent working directory. The first QR connection request provisions the wa-store device and registers the signed webhook at http://127.0.0.1:3000/api/whatsapp/webhook. Then start Nuxt:

~~~bash
pnpm dev
~~~

Open http://localhost:3000/admin.

## Build the Windows installer

On Windows x64:

~~~bash
pnpm install
pnpm desktop:build
~~~

The installer is written to dist/. The build downloads GoWA v10.11.0 from its official GitHub release and verifies the pinned archive checksum before packaging.

## Current test-drive scope

- Text conversations and interactive button/list/carousel replies are routed through GoWA.
- Incoming messages are deduplicated using the GoWA message ID.
- Direct one-to-one customer chats are supported in this first pass. Group chats and status broadcasts are intentionally ignored.
- Read receipts/typing indicators are not yet implemented in the GoWA adapter.
- The SQLite database and tables initialize automatically on desktop startup. The database file is stored in the Windows user application-data folder and can be backed up by copying that file while WA Store is closed.
- License activation is intentionally not included in this test-drive build.

## Existing application features

- AI shopping assistant with product search, cart, checkout and order status.
- Admin dashboard for product management, order tracking and customer conversations.
- Gemini agent tools and SQLite/Drizzle persistence.
