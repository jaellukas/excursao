import QRCode from "qrcode";

function stripAccents(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 .\-@/]/g, "")
    .trim();
}

function tlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, "0");
  return `${id}${len}${value}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface PixPayloadInput {
  pixKey: string;
  receiverName: string;
  receiverCity?: string;
  amountCents: number;
  txId: string;
  description?: string;
}

/**
 * Generates an EMVCo / BACEN Pix "Copia e Cola" payload with valid CRC16-CCITT.
 */
export function buildPixCopyPaste(input: PixPayloadInput): string {
  const cleanKey = input.pixKey.trim();
  const cleanName = (stripAccents(input.receiverName) || "EXCURSAO").slice(0, 25);
  const cleanCity = (stripAccents(input.receiverCity || "SAO PAULO") || "BRASIL").slice(0, 15);
  const cleanTxId =
    stripAccents(input.txId).replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "EXCURSAO01";
  const amountStr = (input.amountCents / 100).toFixed(2);

  const gui = tlv("00", "br.gov.bcb.pix");
  const key = tlv("01", cleanKey);
  const desc = input.description
    ? tlv("02", stripAccents(input.description).slice(0, 40))
    : "";
  const merchantAccountInfo = tlv("26", `${gui}${key}${desc}`);

  const additionalData = tlv("62", tlv("05", cleanTxId));

  const withoutCrc = [
    tlv("00", "01"),
    tlv("01", "12"), // Dynamic/single-use style indicator
    merchantAccountInfo,
    tlv("52", "0000"),
    tlv("53", "986"), // BRL
    tlv("54", amountStr),
    tlv("58", "BR"),
    tlv("59", cleanName),
    tlv("60", cleanCity),
    additionalData,
    "6304",
  ].join("");

  return `${withoutCrc}${crc16Ccitt(withoutCrc)}`;
}

export async function generatePixQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 280,
    margin: 2,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
