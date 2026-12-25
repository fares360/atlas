import { NextResponse } from "next/server";
import { fromRedirect, hasValidSignature } from "@/lib/payments/paymob";
import { settlePayment } from "@/lib/payments/settle";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The page the customer returns to sends Paymob's query string here. It is signed
 * like the webhook, so typing success=true in the address bar pays nothing.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const params = new URLSearchParams(
    typeof body?.query === "string" ? body.query : ""
  );
  const transaction = fromRedirect(params);
  if (!hasValidSignature(transaction, params.get("hmac"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const status = await settlePayment(createAdminClient(), transaction);
    return NextResponse.json({ status });
  } catch (error) {
    console.error("Confirm error:", error);
    return NextResponse.json({ error: "فشل التحديث" }, { status: 500 });
  }
}
