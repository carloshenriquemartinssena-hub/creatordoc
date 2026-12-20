/**
 * Public places of the project. Installers and update manifests live in a
 * public repository of their own; the source code stays private.
 */
export const RELEASES_REPO = "https://github.com/carloshenriquemartinssena-hub/creatordoc-releases";
export const FEEDBACK_URL = `${RELEASES_REPO}/discussions`;
export const RELEASE_NOTES_URL = `${RELEASES_REPO}/releases`;
/** Newest release, where the Android APK is downloaded. */
export const LATEST_RELEASE_URL = `${RELEASES_REPO}/releases/latest`;
/** Fixed link to the newest APK (the release attaches IMUNIXX-android.apk). */
export const ANDROID_APK_URL = `${RELEASES_REPO}/releases/latest/download/IMUNIXX-android.apk`;
/** Shown next to the version while the app is in public testing. */
export const BETA = false;

/** Lifetime license: one payment, every update and future module included. */
export const LICENSE_PRICE = "R$\u00a078,90";
/**
 * Where direct copies are bought. The page lists the sellers (Hotmart, Kiwify,
 * Ticto), so their links can change without a new version of the app.
 */
export const PURCHASE_URL = `${RELEASES_REPO}#comprar`;
