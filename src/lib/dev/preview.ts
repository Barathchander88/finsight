/**
 * The development preview (/preview) renders the full interface from the
 * fictional PRD §32 records without a database. It is on in development and
 * off in production unless FINSIGHT_ENABLE_PREVIEW=1 is set (for example to
 * screenshot a production build locally). It never reads or writes user data.
 */
export function isPreviewEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.FINSIGHT_ENABLE_PREVIEW === "1";
}
