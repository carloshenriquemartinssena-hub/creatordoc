import { isDesktop, native } from "./native";

/** The product owner's Pix code built into the app (src-tauri/src/commands/donation.rs). */
export interface Donation {
  /** The whole "Pix copia e cola" text. */
  code: string;
  /** The same code as a QR code (SVG made by the core). */
  qrSvg: string;
}

/** Nothing in the browser preview or in a build without the code: the button stays hidden. */
export const donationPix = (): Promise<Donation | null> => (isDesktop ? native.call<Donation | null>("donation_pix") : Promise.resolve(null));
