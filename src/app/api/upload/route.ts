import { NextResponse } from "next/server";
import { getImageUploadUrl, isAllowedImage } from "@/lib/r2";
import { getCurrentUser } from "@/lib/supabase/current-user";

/** Gives an admin a five-minute link to upload one article image straight to R2. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await user.isAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!isAllowedImage(body?.contentType)) {
    return NextResponse.json(
      { error: "Only JPEG, PNG, WebP and GIF images are allowed" },
      { status: 400 }
    );
  }

  // Lets the article form be tried locally without a storage account
  if (process.env.NODE_ENV === "development" && !process.env.R2_ACCESS_KEY_ID) {
    return NextResponse.json({
      isMock: true,
      uploadUrl: null,
      fileKey: "mock-key",
      publicUrl:
        "https://placehold.co/600x400/2A5B68/ffffff?text=Mock+Image+Uploaded",
    });
  }

  try {
    return NextResponse.json({
      isMock: false,
      ...(await getImageUploadUrl(body.contentType)),
    });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
