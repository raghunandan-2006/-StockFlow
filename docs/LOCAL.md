# StockFlow on Windows

F01–F16/F19–F22 · Local demonstration with invented data only. The database persists between sessions. Keep the machine private and the servers on loopback. No cloud account, hosting bill, worker or AI provider is needed.

For the separate schema 15 supermarket, use the [retail sign-in, private password and switching guide](RETAIL_REFINEMENT.md). The commands below manage the original schema 14 demonstration.

## First run

Open PowerShell in `D:\StockFlow` under your regular Windows account. Start Docker Desktop in Linux container mode. Use Git, Node 26.15.0, npm 12.0.1, the installed workspace dependencies and the [pinned PostgreSQL 17 Alpine image](../backend/scripts/recovery-cluster.mjs). The setup uses local images only. For a fresh checkout with authorized downloads, install the locked workspaces with `npm.cmd ci --engine-strict --strict-peer-deps --ignore-scripts` and obtain the exact pinned image first. Prisma client generation runs if missing.

```powershell
.\scripts\setup-stockflow-local.ps1
```

1. Setup checks the dedicated container and volume, prepares schema 14, applies the existing grants and checks the runtime login. It creates **Synthetic Market** and **Synthetic Central** before adding any staff. An unmarked, nonempty database or unexpected container requires review. Never run the ordinary Phase 2 seed against this database.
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

## Interactive review

Phase 8I-C · F01–F22. [Retail review](RETAIL_ACCEPTANCE.md) · [39 local captures](../tmp/8ic/index.html). The large assortment lives only in a disposable verifier. Start the original demo with the everyday command above. Open it at [Choose a workspace](http://127.0.0.1:5173/staff) or [universal sign-in](http://127.0.0.1:5173/?staff). The previous local gallery is `tmp/8ib/index.html`. All transactions persist here. Use only synthetic data and run repeatable tests in the disposable verifier.

| Sign in | Active login at Synthetic Central | Workspace |
|---|---|---|
| [Business owner](http://127.0.0.1:5173/owner/login) | demo.owner | /owner |
| [Store manager](http://127.0.0.1:5173/manager/login) | demo.manager | /manager |
| [Cashier](http://127.0.0.1:5173/cashier/login) | demo.cashier | /cashier |

Use the unchanged owner password and the two distinct passwords chosen privately. Setup is complete here. Never put credentials or codes in chat, logs, commands or screenshots. For a separately authorized fresh synthetic installation, `scripts\add-demo-staff.ps1` prompts privately for the existing owner password and two new passphrases. It creates only missing demo logins through owner invitations and single-use redemption. It cannot reset existing accounts. Follow the first-run passphrase rules.

- Choose English, తెలుగు or हिन्दी. Sign out before changing users or use separate browser profiles. The server returns one role per login. The workspace checks the current session before showing a login form. An existing session takes precedence over the portal. If you chose a different role, **Switch account** signs out and opens that role’s sign-in form. A failed session check offers **Retry**. A page loading failure offers **Reload workspace**. Check recent activity before repeating a transaction. Select the working branch in the top bar. Use the menu on small screens and the account initials for password changes or sign-out. Finish transactions before changing screens or branches.
- **Business overview** opens for owners. Check today, then switch to this month if the demo has aged. A dash means unavailable. Stock is current and the chart and top products cover seven days on Today, otherwise the selected period. Recorded payments, refunds, lowest gross sales among sold products and gross margin follow the selected period. Use the dropdown beside payments for all assigned branches. Other combines UPI with other recorded methods. Gross profit excludes operating expenses. **Reports** has detailed filters, table alternatives and CSV exports.
- **Store overview** opens for managers. Use **Check damaged stock** for quarantined products, including holds for other reasons. Open stock alerts, receive submitted or partly delivered orders, check drafts, review return lines and see recent stock activity. A plus after a count indicates more records beyond the first page. Refresh to update the queues. The manager workspace omits financial reports. The existing API still supports manager analytics for authorized branches.
- **New bill** opens directly for cashiers. Choose **All products** or a category, then type part of a name, brand in the name, or product code. Select **Exact barcode** for a full match and press Enter. **Clear filters** restores the shelf. Category labels use the product description’s leading bracketed name when supplied, otherwise a sample product followed by an ellipsis. Grouping always uses catalog category membership. Add a pack or enter kilograms with up to three decimals. Review server prices and GST. Record payment only after receiving it separately. If confirmation is interrupted, retry unchanged. If you leave, check **Sales history** before billing again. **Print receipt** uses the browser print dialog. No GST invoice certification, payment processing or scanner hardware support is claimed.
- In **Sales** or **Sales history**, open a bill and request an eligible return. A different owner or manager must inspect and approve the return. Verify the full reference before acting.
- **Products** includes categories, GST codes and CSV. Select a product for availability. **Stock** shows available, expired and quarantined quantities. Use **Low stock & expiry**, **Correct stock**, **Stock counts** and **Stock history**. Alerts may include catalog products without a recorded lot or branch policy.
- **Purchases** includes suppliers, supplier products, batches and orders. Link products to a supplier before ordering. Choose a submitted order under **Awaiting delivery** or use **Partly received**. Check quantities and expiry before posting. Approval does not contact the supplier.
- **Staff & Access** groups owners, managers and cashiers for the owner. Managers can manage only fully covered cashiers. The directory covers all authorized branches. Choose **Add staff** or **Add cashier**, enter a name and login, confirm the permitted role and branches, then create the invitation. Verify the person and privately give them the login and code. They select **Use an invite or reset code** and choose their own password within 15 minutes. Reset requires your own password and immediately retires the other person's password and sessions. Use **Edit** and **Active account** to change status. See [boundaries](IDENTITY.md#delegated-access-under-d49). Keep demo.till inactive. **Activity history** remains owner-only. AI and automatic forecasts stay off.

### Review checklist

Check language and legibility with the staff who will use each screen, including long names, weighted items, GST and return instructions. Try keyboard-only use, screen reader announcements, a real phone and high zoom. Review errors, approval boundaries, the reference details and the recorded totals against the bills. Report any confusing step before accepting the redesign. Do not share passwords, codes or real customer data.

## Disposable Phase 8I-C simulation

From the workspace root with Docker Desktop running, installed dependencies, the cached pinned PG17 image and the existing temp/quality browser tools, run the following. No persistent login is required.

```powershell
npm.cmd run build
node backend/scripts/verify-db.mjs --supermarket
node tests/supermarket/gallery.mjs
```

Open [the gallery](../tmp/8ic/index.html). The harness uses a new, marked tmpfs database on a random loopback port and releases it when finished. Only aggregate evidence, synthetic task measurements and screenshots are written under tmp/8ic. A rerun refreshes those outputs. The historical before captures used the saved original build in tmp/8ic/before-build and the separate `--supermarket --before` invocation. Preserve that build to repeat the comparison. `--supermarket --api-only` omits the final browser bill and return. Never pass the persistent demo URL or run the standard seed on the demo.

## Troubleshooting and credentials

- If Docker is unavailable, start Docker Desktop and select its local Linux context. If 5433, 3000 or 5173 is occupied, inspect `Get-NetTCPConnection -State Listen -LocalPort 5433,3000,5173`. Close only your own conflicting development sessions. Do not run the two manual npm servers alongside these scripts.
- A 503 means the API cannot confirm readiness. Check Docker, the selected Windows account and the setup output. Preserve the data if a migration, marker or grant check fails. Existing backend/.env is left untouched and setup stops for review. A detached volume requires inspection before reuse. No reset or global execution-policy change is part of setup.
- PostgreSQL listens on 127.0.0.1:5433 via `stockflow-local-db`. Data lives in `stockflow-local-data`. Initial adoption rotates the administrator password. The old image environment value is obsolete. Windows DPAPI protects separate administrator, schema owner and application secrets under the Git-ignored `.secrets/stockflow-local`. Keep that folder with the same Windows profile. Do not copy it into images, logs or frontend assets.
- Only the migration and bootstrap processes receive the direct owner URL. The development API receives only the runtime URL. Loopback development permits unencrypted transport. Production requires verified TLS. The tooling leaves copilot off, starts no ML worker and uses no managed database.
