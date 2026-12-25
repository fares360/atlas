import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Cloudflare R2, through its S3-compatible API. */
const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  },
});

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export const isAllowedImage = (contentType: unknown): contentType is string =>
  typeof contentType === "string" && Object.hasOwn(IMAGE_EXTENSIONS, contentType);

/** The server names the file, so an upload can never replace a book or another image. */
export async function getImageUploadUrl(contentType: string) {
  const fileKey = `articles/covers/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[contentType]}`;
  const uploadUrl = await getSignedUrl(
    r2,
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: fileKey,
      ContentType: contentType,
    }),
    { expiresIn: 300 }
  );
  const publicUrl = process.env.NEXT_PUBLIC_R2_DOMAIN
    ? `${process.env.NEXT_PUBLIC_R2_DOMAIN}/${fileKey}`
    : `https://${process.env.R2_BUCKET_NAME}.r2.cloudflarestorage.com/${fileKey}`;

  return { uploadUrl, fileKey, publicUrl };
}

export const getDownloadUrl = (fileKey: string, filename: string) =>
  getSignedUrl(
    r2,
    new GetObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: fileKey,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    }),
    { expiresIn: 3600 }
  );
