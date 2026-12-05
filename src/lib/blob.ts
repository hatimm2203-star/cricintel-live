import { head, put, del } from "@vercel/blob";

export const MAX_MEDIA_BYTES = 2 * 1024 * 1024; // 2 MB cap to protect Hobby Blob limits

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/webp",
  "image/png",
  "image/jpeg",
  "image/avif",
]);

export function isBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

export async function uploadMediaAsset(params: {
  pathname: string;
  body: File | Blob | Buffer | ArrayBuffer;
  contentType: string;
}) {
  if (!isBlobConfigured()) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not configured");
  }
  if (!ALLOWED_IMAGE_TYPES.has(params.contentType)) {
    throw new Error(`Unsupported media type: ${params.contentType}`);
  }
  return put(params.pathname, params.body, {
    access: "public",
    contentType: params.contentType,
    addRandomSuffix: true,
  });
}

export async function verifyBlobStoreAccess(sampleUrl: string) {
  return head(sampleUrl);
}

export async function deleteMediaAsset(url: string) {
  return del(url);
}
