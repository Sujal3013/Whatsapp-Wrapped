export const YEAR = 2026;

/** Change these here and they update everywhere, share images included. Remake opengraph-image.png by hand. */
export const APP_NAME = "Yap Talkies";
export const TAGLINE = "Your year of yapping, the movie";
/** Title and description in search results and shared links. */
export const PITCH = `Your WhatsApp ${YEAR}, wrapped up as a movie`;
/** For file names: yap-talkies. */
export const APP_SLUG = APP_NAME.toLowerCase().replaceAll(" ", "-");

/** Reported by third parties, not confirmed by WhatsApp: only use these for estimates. */
export const EXPORT_LIMIT = { withoutMedia: 40_000, withMedia: 10_000 };

export const MAX_CHAT_BYTES = 100 * 1024 * 1024;
export const MIN_MESSAGES = 20;

/** Who plays "you" in the made-up sample chats. */
export const SAMPLE_USER = "Aarav Mehta";
