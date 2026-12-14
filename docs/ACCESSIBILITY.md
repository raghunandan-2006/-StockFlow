# Phase 8C accessibility review · F01–F22

14 December 2026 · Windows · base 4089e9e · synthetic data only

WCAG 2.2 AA is the engineering target. Local keyboard, DOM, layout and axe results support the existing F22 acceptance evidence. They cannot establish conformance. See the [browser matrix](BROWSER_COMPATIBILITY.md) for the environment and [finding register](FRONTEND_QUALITY.md) for remaining work.

## Findings and corrections

| ID and severity | Reproduction and affected element | Correction and verification |
|---|---|---|
| C1 · F01/F03 · high privacy risk | Invite an employee or issue a reset. The code was rendered in an output element with implicit status semantics, making an unsolicited announcement possible. | Ordinary selectable code text with a visible label. The static heading receives focus. DOM tests check ancestors, focus and title, and a real invite and redemption passed. No speech capture was performed. A user can still deliberately read or copy the code. Use a private workstation. |
| C2 · F07 · serious per axe | Add synthetic oats and review totals. The disabled product button says “In cart” but its accessible name still begins with “Add”. Chrome reported one label-content-name-mismatch node in the baseline. | Use the visible state plus product name and identify each Remove button. Repeat the same cart review. Zero matching violations in the revised scan. |
| C3 · F01–F22 · medium | Tab from the header or switch workspaces. No skip link, one generic title and inconsistent focus on transitions. Playwright WebKit skipped anchors without an explicit tab stop in a focused test. | Skip to a focusable main, use explicit zero tab stops on links, mark the current destination and use static workspace headings for titles. All three engines activated the skip link. A keyboard walkthrough found body focus after purchase order selection and sale confirmation. Browser assertions now check the section and receipt headings. |
| C4 · F01/F03/F20 · medium | Submit mismatched passwords or a malformed CSV. A message above a long form could be off screen. Required inputs lacked a consistent visible indicator. | Focus the foreground alert, link the invalid confirmation to it, clear that error on edit, show Required with native constraints and explain the branch minimum. The recovery DOM test checks that no password is echoed. Browser runs reject a bad file before a valid upload. Native validation wording depends on the engine. |
| C5 · F06 · medium | Review submission or cancellation at 320 px. Browser confirm prompts had no application-level control over focus and layout. | Native modal dialog with a question as its name, safe initial action, keyboard dismissal and trigger restoration. Tab and reverse Tab did not move into the background application. Escape, submission, cancellation dismissal and the open dialog layout were exercised. |
| C6 · F15–F19 · medium | Resize an expanded report from desktop to mobile. A delayed chart resize could extend the page. Narrow cells could break numbers into individual characters. Series relied on color. | Constrain chart overflow during resizing, verify rendered SVG width against the responsive container, keep scroll inside named table regions, preserve numbers and add dashed line patterns, planning captions and column scope. Report pagination is a named navigation landmark. Equivalent tables remain available for bars and lines. |
| C7 · F22 · low | At narrow widths inspect quiet buttons, input boundaries, checkboxes and compressed landing text. | Darker borders and focus rings, 24 px checkbox controls, 44 px minimum button height, larger narrow-screen inputs and wrapping header and hero. Inspect with the viewport script and keyboard steps below. |

## Automated evidence

Run the [Chromium command](BROWSER_COMPATIBILITY.md#reproduction). The local runner loads axe-core 4.14.1 through Playwright only in the test page. It scans the document at 1280 × 900 after the width sweep. Tags are wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa and best-practice. Any violation fails the run. No rule exclusions, selectors ignored by axe, or accepted exceptions.

The original 15-state sample produced C2. The final 23-state sample had zero violations. These are state scans within a browser scenario, separate from the 36 frontend tests. The open dialog was tested with its background inert. Login, recovery, employee invitation, invalid CSV, checkout, refund and chart disclosure are among the [sampled states](BROWSER_COMPATIBILITY.md#responsive-coverage).

Axe returned incomplete color-contrast results on the landing page, dashboard and revenue report. The final run also flagged planning. See the individual target review below. Source-color calculations using sRGB relative luminance give the following sampled ratios. These are rounded, opaque pairs. They do not resolve all composited, overlaid, disabled, tooltip or anti-aliased text.

| Sample | Foreground / background | Ratio |
|---|---|---|
| Hero heading and emphasis | #18392f and #37644f on #dce8d7 | 9.95 and 5.35 |
| Hero paragraph | #365548 on #dce8d7 | 6.50 |
| Help text and field edge | #405d50 and #526f61 on #fffef8 | 7.17 and 5.46 |
| Primary action | white on #204b3c | 9.84 |
| Focus on cart and analytics panel | #805208 on #eaf1e7 and #325bb4 on white | 5.83 and 6.38 |
| Recorded sales line | #536558 on #fffef8 | 6.17 |

## Manual contrast review · F15/F16/F17/F22

Run `node backend/scripts/verify-db.mjs --browser chromium contrast` on the production build. At 1280 × 900 inspect each unresolved node, including the SVG fill, rendered size, opacity and containing backgrounds. For each opaque pair, linearize each sRGB channel, weight by 0.2126, 0.7152 and 0.0722, then divide the lighter luminance plus 0.05 by the darker plus 0.05. Compare unrounded ordinary text against 4.5:1. Results below are rounded. Counts refer to nodes in the diagnostic run.

| Target | Actual colors | Result |
|---|---|---|
| Landing signal glyph (1) | #18392f on #e4ebe1 | 10.37:1 |
| Dashboard and finance legend labels (3 and 8) | #8c4a0b, #335bb2, #176044 on white | 6.78:1, 6.40:1, 7.52:1 |
| Dashboard and finance axis ticks (15 and 36) | #666666 on white | 5.74:1 |
| **C16 · confirmed** dashboard and finance Y-axis titles (1 and 4) | 16 px #808080 on white, changed to #405d50 | **3.95:1 → 7.24:1** verified after rebuilding |
| Short finance table cells (3) | #18392f on white | 12.61:1 |
| Planning ticks (13), table headers and cells (66) | #666666 and #18392f on #fffef8 | 5.68:1 and 12.48:1 |

The four automated results remain incomplete. Manual review resolved the sampled color pairs. No rule suppression or claim about every state. Audit results, no matches and retry had no axe violations or incomplete findings.

## Keyboard walkthrough

A separate, agent-directed headless Chrome walkthrough used individual Playwright key sequences and screenshot inspection at 320 × 900. No pointer interaction after opening staff access. The temporary driver supplied generated fixture credentials. No human or screen-reader session was observed.

1. Tab to Skip to content, Enter, Tab to login, enter manager credentials and submit. The account heading had a visible outline. Reverse Tab to Catalog and supply and navigate to Purchase orders.
2. Tab to Details, open the order, then open Cancel remaining. Go back received focus. Tab to the destructive action and press Escape. The dialog closed and Cancel remaining regained its ring. No cancellation was posted.
3. Reverse Tab into Sales and inventory. Search P7, activate Add and enter 99 with only nine available. Review and confirm. The focused alert explained insufficient stock. Tab to Edit cart, change to one and confirm. The receipt showed net INR 10.00, GST 0.50 and total INR 10.50.
4. The walkthrough exposed the two focus gaps in C3. The final automated runs rechecked those targets. All engines also traversed the adjustment disclosure, signed quantity, reason and post button by keyboard at 320 px. They checked focus-visible and computed outline widths on the targeted stops. Some other workflow tests use Playwright locators, including initial dialog trigger focus.

## Limits and assisted review

Chrome’s own page zoom at 200% and 400% passed the [targeted checks](BROWSER_COMPATIBILITY.md#responsive-coverage). The audit page opens by Enter, focuses its heading, moves focus to the result status on pagination, announces a failed load and clears rows on session loss.

Windows Narrator was present on disk. The desktop helper reset on both initialization attempts, so no usable assisted session or speech evidence was available. NVDA and JAWS were not found on the checked paths. No actual screen reader, refreshable braille, speech input, switch device, forced-color theme, OS magnifier, physical touch device or human usability session was tested. Browser accessibility queries and axe cannot predict the speech sequence. With a screen reader and private synthetic workstation, check landmarks and skip navigation, heading and error speech, silence of the handoff until intentionally read, repeated polling, dialog confinement, table headers, horizontal keyboard scrolling, refunds and recovery. Repeat assisted testing at native zoom including 200% and 400%. CSS reflow, the root text-size probe and reduced-motion emulation are partial evidence. Recharts series animation is disabled. Preserve these release checks.
