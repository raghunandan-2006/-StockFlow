# StockFlow on Windows

F01–F16/F19–F22 · Local demonstration with invented data only. The database persists between sessions. Keep the machine private and the servers on loopback. No cloud account, hosting bill, worker or AI provider is needed.

## First run

Open PowerShell in `D:\StockFlow` under your regular Windows account. Start Docker Desktop in Linux container mode. Use Git, Node 26.15.0, npm 12.0.1, the installed workspace dependencies and the [pinned PostgreSQL 17 Alpine image](../backend/scripts/recovery-cluster.mjs). The setup uses local images only. For a fresh checkout with authorized downloads, install the locked workspaces with `npm.cmd ci --engine-strict --strict-peer-deps --ignore-scripts` and obtain the exact pinned image first. Prisma client generation runs if missing.

```powershell
.\scripts\setup-stockflow-local.ps1
```

1. Setup checks the dedicated container and volume, prepares schema 13, applies the existing grants and checks the runtime login. It creates **Synthetic Market** and **Synthetic Central** before adding any staff. An unmarked, nonempty database or unexpected container requires review. Never run the ordinary Phase 2 seed against this database.
2. Enter and confirm a private passphrase for **demo.owner** in the masked prompt. Use `.\scripts\setup-stockflow-local.ps1 -Window` for a masked Windows dialog instead of console input. Use 15–128 characters, at least five distinct characters and at least ten after trimming. Avoid common passwords and the login. Enter it only at that prompt and at sign-in. Keep it in your own password manager. Do not include it in a command, transcript or chat.
3. Setup pipes the passphrase to the existing one-time operator, signs in through a temporary loopback API and posts the demo. It then starts the everyday services. Open [Staff sign in](http://127.0.0.1:5173/?staff). Use the login above and select Synthetic Central if prompted. Setup with `-PrepareOnly` stops before password entry and service startup. Rerun normally to continue.

An already completed setup preserves your data. Bootstrap cannot reset an owner. A pending prompt after an earlier successful bootstrap requires the existing password. If posting failed partway through, inspect the catalog, orders, sales and audit trail before continuing. Never blindly retry a transaction with a new request key. The script refuses to reseed an existing product catalog. Ask for a reviewed recovery if you lose the only owner's password.

## Everyday use

```powershell
.\scripts\start-stockflow.ps1 -Open
```

Omit `-Open` to leave the browser closed. [Landing page](http://127.0.0.1:5173/) · [Sign in](http://127.0.0.1:5173/?staff) · [Live](http://127.0.0.1:3000/health/live) · [Ready](http://127.0.0.1:3000/health/ready). Both health checks must return 200 directly and through the frontend. Use 127.0.0.1 consistently for Origin and cookie checks.

Sign out and finish any writes before stopping. Start again with the same command above.

```powershell
.\scripts\stop-stockflow.ps1
```

Shutdown checks the recorded process ID, start time, Node path and launch token before terminating each development process. It stops only the matching database container. Never remove the volume or the protected state folder. Local persistence does not provide a backup.

## Five-minute walkthrough

- In **Catalog and supply**, search for OATS and RICE. Review two suppliers, their offers, two received orders and four batches. For a new order, use an offered product, submit the draft, then receive a unique lot with a future expiry for fresh goods.
- In **Sales and inventory**, sell a pack or a fractional kilogram, verify stock and find the receipt. Review the existing approved refund. The demonstration uses a temporary cashier with a random in-memory credential, then deactivates it. Invite your own manager and cashier with **Invite employee** and share each one-time code privately. Use separate accounts for a return request and a manager or owner decision. See [employee access](IDENTITY.md).
- Check low milk stock and the fresh-food expiry window. The batches age with the business calendar. Review today's revenue, costs and refund in **Business dashboard**, filter and export CSV, then inspect owner audit history. Use the setup date if the demo has aged. No forecast should appear.

## Troubleshooting and credentials

- If Docker is unavailable, start Docker Desktop and select its local Linux context. If 5433, 3000 or 5173 is occupied, inspect `Get-NetTCPConnection -State Listen -LocalPort 5433,3000,5173`. Close only your own conflicting development sessions. Do not run the two manual npm servers alongside these scripts.
- A 503 means the API cannot confirm readiness. Check Docker, the selected Windows account and the setup output. Preserve the data if a migration, marker or grant check fails. Existing backend/.env is left untouched and setup stops for review. A detached volume requires inspection before reuse. No reset or global execution-policy change is part of setup.
- PostgreSQL listens on 127.0.0.1:5433 via `stockflow-local-db`. Data lives in `stockflow-local-data`. Initial adoption rotates the administrator password. The old image environment value is obsolete. Windows DPAPI protects separate administrator, schema owner and application secrets under the Git-ignored `.secrets/stockflow-local`. Keep that folder with the same Windows profile. Do not copy it into images, logs or frontend assets.
- Only the migration and bootstrap processes receive the direct owner URL. The development API receives only the runtime URL. Loopback development permits unencrypted transport. Production requires verified TLS. The tooling leaves copilot off, starts no ML worker and uses no managed database.
