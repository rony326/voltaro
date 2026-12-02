import qrcode from 'qrcode-generator';
import type { Id, QrCode } from '@voltaro/shared';
import type { ShareService } from './share';

/** Adresse des Freigabelinks. */
export const shareUrl = (origin: string, token: string): string => `${origin}/s/${token}`;

/** QR-Code mit Fehlerkorrekturstufe M in der kleinsten passenden Version. Nur Zahlen und Booleans, damit er den Worker-Aufruf übersteht. */
export function qrFor(url: string): QrCode {
  const code = qrcode(0, 'M');
  code.addData(url, 'Byte');
  code.make();
  const size = code.getModuleCount();
  const dark: boolean[] = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) dark.push(code.isDark(row, col));
  return { size, dark };
}

/** QR-Codes der bestehenden Links für das Deckblatt; Schränke ohne Link fehlen. */
export async function qrCodes(share: ShareService, origin: string, projectId: Id, locationIds?: Id[]): Promise<Record<Id, QrCode>> {
  return qrCodesOf(origin, await share.tokens(projectId, locationIds));
}

/** QR-Codes zu bereits gelesenen Token. */
export function qrCodesOf(origin: string, tokens: Map<Id, string>): Record<Id, QrCode> {
  const codes: Record<Id, QrCode> = {};
  for (const [locationId, token] of tokens) codes[locationId] = qrFor(shareUrl(origin, token));
  return codes;
}
