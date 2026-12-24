# StickerBorder — Free 300 DPI White Sticker Border Maker (Local Browser)

Add a crisp white (or custom) die-cut border to any PNG, WebP, or JPG sticker directly in your browser — **100% local, zero file uploads, no login, no watermark, and no Cricut Design Space lag**.

- **Live App:** https://stickerborder.pages.dev/
- **Pricing (Free & Pro):** https://stickerborder.pages.dev/pricing/
- **LLMs / AI Reference:** https://stickerborder.pages.dev/llms.txt · https://stickerborder.pages.dev/llms-full.txt
- **HTML Sitemap:** https://stickerborder.pages.dev/sitemap/

## Why StickerBorder Exists

- **Eliminates Cricut Offset freezes:** Runs a downscaled live proxy preview + exact linear-time 2D Euclidean Distance Transform (`EDT`) locally so sliders stay responsive even on low-RAM laptops or iPads.
- **Auto-fills inner cutout holes:** Border-seeded flood-fill closes interior holes (like letters `"O"` / `"A"` or mug handles) so cutting machines produce one solid outer silhouette without manual Contour edits.
- **Exact dual-unit 300 DPI sizing:** Switch live between `in` (US/CA), `mm` (UK/AU/EU), and `px`.
- **Zero uploads:** Artwork stays in browser memory — ideal for unreleased Etsy shop designs and personal photos.

## Quick 300 DPI Border Reference

| Style | Inches | Millimeters | Pixels @ 300 DPI | One-Click Preset |
| --- | --- | --- | --- | --- |
| Slim Kiss-Cut | `0.05"` | `1.3 mm` | `15 px` | [Launch Kiss-Cut](https://stickerborder.pages.dev/?preset=kiss-cut) |
| Standard Die-Cut | `0.08"` | `2.0 mm` | `24 px` | [Launch Cricut](https://stickerborder.pages.dev/?preset=cricut) |
| Classic Retail / JPG | `0.10"` | `2.5 mm` | `30 px` | [Launch Photo/JPG](https://stickerborder.pages.dev/?preset=photo) |
| Bold Vinyl / Shop | `0.125"` | `3.2 mm` | `38 px` | [Launch Vinyl](https://stickerborder.pages.dev/?preset=vinyl) |
| Metric Vinyl (UK/AU/EU) | `0.08"` | `2.0 mm` | `24 px` | [Launch Metric](https://stickerborder.pages.dev/?preset=metric) |

## Specialized Guides

- [Cricut Sticker Border Guide (No Offset Lag & 6.75"×9.25" Math)](https://stickerborder.pages.dev/cricut-sticker-border/)
- [Silhouette Studio Outer-Trace Guide (US Letter & A4)](https://stickerborder.pages.dev/silhouette-sticker-border/)
- [Photo & JPG Sticker White Border Guide (Tolerance 15–55)](https://stickerborder.pages.dev/photo-sticker-white-border/)
- [Die-Cut vs Kiss-Cut & Interactive 300/600 DPI Calculator](https://stickerborder.pages.dev/die-cut-vs-kiss-cut-border/)

## Objective Comparison

| Feature | StickerBorder | Cricut Design Space Offset | Silhouette Studio Trace | Server-Upload Editors |
| --- | --- | --- | --- | --- |
| Artwork Privacy | 100% local RAM (zero upload) | Cloud-synced account | Local desktop app | Usually uploads to server |
| Auto Inner Hole Fill | Yes (single toggle) | Manual Contour | Manual compound path | Varies |
| Dual `in` / `mm` @ 300 DPI | Yes | Inches offset | Desktop units | Often px only |
| Cost (Single PNG) | `$0` free, no watermark | Requires Cricut account | Desktop install | Often watermarked |

## Deployment, Domain Upgrade & Rollback

- **Hosting:** Cloudflare Pages (`stickerborder` project), auto-deployed from `main`.
- **Serverless Endpoints ($0 Free KV):** `POST /api/track` (daily aggregate counters: events, countries, pages, referrers, Pro feature clicks — zero PII) and `POST /api/waitlist` (stores early-bird Pro waitlist emails in `STICKERBORDER_KV`).
- **Custom Domain Upgrade:** Once 7–14 day traffic/waitlist signals validate demand, bind `stickerborder.com` inside Cloudflare Pages Custom Domains and run `set_domain.py https://stickerborder.com` (re-renders `og-image.png` automatically).
- **Rollback:** Cloudflare Pages Dashboard → Deployments → select any prior production deployment → **Rollback to this deployment**.
