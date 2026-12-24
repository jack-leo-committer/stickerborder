/* Site configuration for StickerBorder (static client-side app) */
window.SITE_CONFIG = {
  domain: "https://stickerborder.pages.dev",
  brandName: "StickerBorder",
  contactEmail: "jeephan.123.com@gmail.com",
  /* Cookie-free Cloudflare Web Analytics ($0 free, zero PII) */
  cfBeaconToken: "fe197f6f89e44ef09c5deea739d42b73",
  /* Optional third-party analytics IDs — leave empty unless needed */
  ga4MeasurementId: "",
  clarityProjectId: "",
  /* Serverless Cloudflare Pages Functions endpoints ($0 free KV + Waffo Pancake MoR) */
  waitlistEndpoint: "/api/waitlist",
  trackEndpoint: "/api/track",
  billingStatusEndpoint: "/api/billing/status",
  checkoutEndpoint: "/api/checkout",
  licenseVerifyEndpoint: "/api/license/verify",
  proPriceRegular: "$12.90",
  proPriceEarlyBird: "$6.90"
};
