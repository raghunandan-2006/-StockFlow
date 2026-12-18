# StockFlow · Persistent supermarket review

F01–F16/F19/F21/F22 · Synthetic India Market · Synthetic Central · Local core accepted on 18 December 2026 · final commit review pending

[Choose a workspace](http://localhost:5183/staff) · [44 screenshots](../tmp/refinement/retail/index.html) · [Daily and weekly figures](../tmp/refinement/retail/history.json) · [Closing reconciliation](../tmp/refinement/retail/closing.json) · [Restart evidence](../tmp/refinement/retail/restart.json)

## First sign-in

The separate retail installation is populated and verified. Do not rerun setup or reseed. Use PowerShell in `D:\StockFlow` under the same Windows account with Docker Desktop running. The first command safely reuses a running service. The second opens masked local dialogs for all six accounts. Leave off `-All` to claim just the first account in each row.

```powershell
.\scripts\stockflow-retail.ps1
.\scripts\retail-passwords.ps1 -All
```

| Workspace | Primary username | Additional usernames |
| --- | --- | --- |
| [Owner](http://localhost:5183/owner/login) | `synthetic.owner0` | — |
| [Manager](http://localhost:5183/manager/login) | `synthetic.manager1` | `synthetic.manager2` |
| [Cashier](http://localhost:5183/cashier/login) | `synthetic.cashier3` | `synthetic.cashier4`, `synthetic.cashier5` |

Choose a different private passphrase for each username. Enter it twice, using 15–128 characters with at least five distinct characters. Avoid predictable passwords. Never send passwords in chat. The owner was bootstrapped and five staff were invited and activated through the application. Initial random credentials are protected by Windows DPAPI. The handover script changes each password through the authenticated API and verifies a fresh sign-in. It skips accounts already claimed through this script. If interrupted, sign in with any password you already saved and rerun the command for the rest. Later changes belong in My account. Sign out before switching roles or use separate browser profiles.

## Everyday startup and switching

```powershell
# Open the realistic supermarket
.\scripts\stockflow-retail.ps1 -Open

# Switch to the existing schema 14 demo
.\scripts\stockflow-retail.ps1 -Stop
.\scripts\start-stockflow.ps1 -Open

# Switch back to the supermarket
.\scripts\stop-stockflow.ps1
.\scripts\stockflow-retail.ps1 -Open
```

Use `localhost:5183` for this supermarket and `127.0.0.1:5173` for the [original demo](LOCAL.md#everyday-use). The two hosts keep sessions separate. The retail launcher checks the saved container identity, named volume and loopback port. It starts the existing database and application without running migrations. Ordinary changes made in the demo persist.

## Review the simulation

The 15 operating dates run from **4 to 18 December 2026** in Asia/Kolkata. Chrome recorded the last bill and the manager-approved return. Firefox and WebKit reviewed the resulting store. Figures below reflect the initial verified dataset. The demo now uses real time, so rolling reports and expiry status will change. In Reports, choose a custom range of 4–18 December 2026 to revisit the full period.

- **Owner** — [Post-restart overview](../tmp/refinement/retail/chromium-restarted-1366.png) and [4 December sales](../tmp/refinement/retail/chromium-filtered-1366.png). Compare 372 bills and ₹3,44,396.88 gross on 12–18 December with 350 bills and ₹3,33,990.15 on 5–11 December. The first day adds 28 bills. Gross profit for all 15 days was ₹1,00,712.25 rounded to paise.
- **Manager** — [Operations](../tmp/refinement/retail/chromium-manager-1366.png), [expired lots](../tmp/refinement/retail/chromium-expiry-1366.png) and [quarantined goods](../tmp/refinement/retail/chromium-held-1366.png). The run included 12 suppliers, 30 orders, 23 receipts and 41 return requests. Of those requests, 31 were approved, five rejected and five left open. Opening receipts brought in 9,302 units and 990 kg. Closing sellable stock was 3,668 units and 358.5 kg. Ten held units and 205.625 kg of expired produce were excluded.
- **Cashier** — [Dairy](../tmp/refinement/retail/chromium-dairy-1366.png), [weighed checkout](../tmp/refinement/retail/chromium-weighed-1366.png), [UPI bill](../tmp/refinement/retail/chromium-receipt-1366.png) and [return](../tmp/refinement/retail/chromium-requested-1366.png). Browse 150 products across 15 categories. Search for Amul milk, SKU IN041 or barcode 990000000041. The primary cashier recorded the final ₹81.30 bill with milk and 0.625 kg tomatoes. The manager approved the ₹58.80 milk refund.

| Recorded method | Bills | Gross | Refunds |
| --- | ---: | ---: | ---: |
| Cash | 189 | ₹1,79,472.23 | ₹580.65 |
| UPI | 189 | ₹1,74,954.59 | ₹1,200.15 |
| Card | 186 | ₹1,74,768.78 | ₹1,109.85 |
| Other | 186 | ₹1,72,564.78 | ₹345.45 |
| **Total** | **750** | **₹7,01,760.38** | **₹3,236.10** |

UPI records a payment already received. There is no gateway or money transfer. [Demo migration 15](../backend/demo-migrations/202612180015_upi/migration.sql) extends the two method constraints and checkout validation, retains historical Other records and advances the retail version marker. The default application and historical migrations remain on schema 14.

## Isolation and verification

The existing container `stockflow-retail-db` uses volume `stockflow-retail-data` and `stockflow_retail_demo` on loopback port 5434. The original `stockflow_synthetic_dev` was left untouched. The fixture offset business functions and defaults only during isolated posting. Host, session, security audit and rate-limit clocks stayed live. The verifier compared restored function definitions, ownership, grants and column defaults before interactive review. No financial records were redated. Times within days reflect accelerated simulation.

[Disposable regression](../tmp/refinement/dated/index.html) preceded persistent installation. The [earlier schema 14 gallery](../tmp/refinement/review/index.html) documents the single-date baseline. See [Progress](PROGRESS.md) for exact checks, corrections and remaining human review. No worker, AI or ML service is needed.
