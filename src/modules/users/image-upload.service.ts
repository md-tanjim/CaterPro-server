import { env } from "../../config/env.js";

const IMGBB_UPLOAD_URL = "https://api.imgbb.com/1/upload";
const UPLOAD_TIMEOUT_MS = 20_000;

export class ImageUploadError extends Error {
  constructor(message: string, public readonly statusCode = 502) {
    super(message);
    this.name = "ImageUploadError";
  }
}

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    return buffer.length >= 8
      && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }

  if (mimeType === "image/webp") {
    return buffer.length >= 12
      && buffer.toString("ascii", 0, 4) === "RIFF"
      && buffer.toString("ascii", 8, 12) === "WEBP";
  }

  return false;
}

export async function uploadProfileImage(file: Express.Multer.File): Promise<string> {
  if (!hasValidImageSignature(file.buffer, file.mimetype)) {
    throw new ImageUploadError("The uploaded file is not a valid JPEG, PNG or WebP image.", 400);
  }

  if (!env.IMGBB_API_KEY) {
    throw new ImageUploadError("Image uploads are not configured on the server.", 503);
  }

  const form = new FormData();
  form.append(
    "image",
    new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }),
    file.originalname,
  );

  let response: Response;
  try {
    response = await fetch(
      `${IMGBB_UPLOAD_URL}?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      },
    );
  } catch {
    throw new ImageUploadError("Image hosting is temporarily unavailable. Please try again.");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object" || !("data" in payload)) {
    const providerMessage = payload && typeof payload === "object" && "error" in payload
      && payload.error && typeof payload.error === "object" && "message" in payload.error
      && typeof payload.error.message === "string"
      ? payload.error.message
      : "No provider error details were returned.";
    console.error("ImgBB upload rejected:", response.status, providerMessage);
    if (/maintenance|temporarily unavailable/i.test(providerMessage)) {
      throw new ImageUploadError("ImgBB is temporarily unavailable. Please try again later.", 503);
    }
    throw new ImageUploadError("The image host rejected the upload. Please try again.", 502);
  }

  const data = payload.data;
  if (!data || typeof data !== "object" || !("url" in data) || typeof data.url !== "string") {
    throw new ImageUploadError("The image host returned an invalid upload response.");
  }

  let hostedUrl: URL;
  try {
    hostedUrl = new URL(data.url);
  } catch {
    throw new ImageUploadError("The image host returned an invalid image URL.");
  }

  if (hostedUrl.protocol !== "https:" || hostedUrl.hostname !== "i.ibb.co") {
    throw new ImageUploadError("The image host returned an unexpected image URL.");
  }

  return hostedUrl.toString();
}
