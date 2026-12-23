# StickerBorder — Free 300 DPI White Sticker Border Maker (Local Browser)

Add a crisp white die-cut outline to any transparent PNG (or solid-background JPG) directly in your browser — **100% local, zero file uploads, no Cricut Design Space lag**.

- **Live App:** https://stickerborder.pages.dev/
- **Privacy Policy:** https://stickerborder.pages.dev/privacy/
- **Border Thickness Chart (300 DPI):** https://stickerborder.pages.dev/#thickness-chart

## Key Features (Free, No Login)

- Exact 2D Euclidean Distance Transform (`EDT`) for smooth rounded borders at 300 DPI.
- **Auto-fill inner cutout holes** (border-seeded flood-fill) so hollow art like the letter "O" or looped cup handles export as one solid Cricut-safe silhouette.
- Optional corner-seeded solid background removal for JPGs and opaque PNGs.
- Dark transparency checkerboard preview so pure white borders stand out clearly.
- Live dashed vector cut-line overlay preview and optional outer scissor guide.
- Zero watermark, zero server upload, zero database or runtime API cost.

## Local Preview

No build step or dependencies are required:

```bash
python3 -m http.server 8765 -d .
```

Open `http://127.0.0.1:8765` in your browser.

## Deployment

- **Platform:** Cloudflare Pages (Git integration, free tier)
- **Project Name:** `stickerborder`
- **Production Branch:** `main`
- **Framework Preset:** `None`
- **Build Command:** *(empty — pure static site)*
- **Build Output Directory:** `/` *(repository root)*
- **Environment Variables:** None required (optional client-side config lives in `config.js`: `ga4MeasurementId`, `clarityProjectId`, `waitlistEndpoint` — values are non-secret public identifiers).

## Domain

- **Current Origin (Validation Phase):** `https://stickerborder.pages.dev` (default Cloudflare Pages HTTPS)
- **Planned Custom Domain Upgrade:** `https://stickerborder.pages.dev` (once traffic and waitlist validation signals justify registration, attach the custom domain directly in Cloudflare Pages and run `set_domain.py`).

## Rollback

- **Code Rollback:** `git revert <commit-sha> && git push origin main` triggers an automatic Cloudflare Pages redeploy.
- **Platform Rollback:** In Cloudflare Pages **Deployments**, select a previous healthy deployment and promote/roll back to production.
