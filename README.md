# Johnsen Family Antiques

Single-page site (`index.html`, no build step) for antique blacksmithing and tinsmithing tools.
Dark "Rust & Bone" theme by default, with a light-mode toggle.

## Accessibility checks (WCAG 2.2 AA)

Run before every change is published:

    pip install playwright && playwright install chromium
    python3 audit/a11y_audit.py

Writes `audit/audit-report.md` and `.json`; exits non-zero on any failure.

## Admin

Press Ctrl+Shift+A to open the product admin panel (exports JSON).
