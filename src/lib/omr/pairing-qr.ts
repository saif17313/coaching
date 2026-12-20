/**
 * What the scanner app reads from the pairing QR on the "স্ক্যানার ফোন"
 * panel: this site's address and the one-time pairing code. The app
 * (lib/core/pairing_qr.dart in omr-scanner) parses the same format.
 *
 *   omrscanner://pair?site=https%3A%2F%2Fexample.com&code=ABCD2345
 */
export function pairingQrText(siteUrl: string, code: string): string {
  const params = new URLSearchParams({ site: siteUrl, code: code.replace(/[^A-Za-z0-9]/g, "") });
  return `omrscanner://pair?${params.toString()}`;
}
