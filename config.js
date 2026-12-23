/* Site configuration for StickerBorder (static client-side app) */
window.SITE_CONFIG = {
  domain: "https://stickerborder.pages.dev",
  brandName: "StickerBorder",
  contactEmail: "support@stickerborder.com",
  /* Optional analytics IDs — leave empty until domain & properties are created */
  ga4MeasurementId: "",
  clarityProjectId: "",
  /* Serverless Cloudflare Pages Functions endpoints ($0 free KV) */
  waitlistEndpoint: "/api/waitlist",
  trackEndpoint: "/api/track",
  proPriceRegular: "$12.90",
  proPriceEarlyBird: "$6.90"
};
