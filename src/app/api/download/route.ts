import { NextResponse } from "next/server";
import { getDownloadUrl } from "@/lib/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/current-user";

/** Gives the buyer of a book a link to its file that expires after one hour. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "يرجى تسجيل الدخول" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const bookId = body?.bookId;
  if (!["string", "number"].includes(typeof bookId) || bookId === "") {
    return NextResponse.json({ error: "بيانات ناقصة" }, { status: 400 });
  }

  try {
    const db = createAdminClient();
    const { data: purchase, error: purchaseError } = await db
      .from("order_items")
      .select("orders!inner(status, user_id)")
      .eq("book_id", bookId)
      .eq("item_type", "book")
      .eq("orders.user_id", user.id)
      .eq("orders.status", "paid")
      .limit(1)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) {
      return NextResponse.json(
        { error: "عذراً، يجب شراء الكتاب أولاً." },
        { status: 403 }
      );
    }

    const { data: book, error: bookError } = await db
      .from("books")
      .select("r2_file_key")
      .eq("id", bookId)
      .single();
    if (bookError || !book?.r2_file_key) {
      return NextResponse.json({ error: "ملف الكتاب غير موجود" }, { status: 404 });
    }

    const url = await getDownloadUrl(
      book.r2_file_key,
      `mawaddah-book-${String(bookId).replace(/[^\w-]/g, "")}.pdf`
    );
    await db.from("downloads_log").insert({ user_id: user.id, book_id: bookId });
    return NextResponse.json({ url });
  } catch (error) {
    console.error("Download error:", error);
    return NextResponse.json({ error: "خطأ في السيرفر" }, { status: 500 });
  }
}
