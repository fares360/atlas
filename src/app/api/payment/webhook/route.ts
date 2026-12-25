import { NextRequest, NextResponse } from "next/server";
import { fromWebhook, hasValidSignature } from "@/lib/payments/paymob";
import { settlePayment } from "@/lib/payments/settle";
import { createAdminClient } from "@/lib/supabase/admin";

/** Paymob "transaction processed" callback. */
export async function POST(request: NextRequest) {
  const transaction = fromWebhook(await request.json().catch(() => null));
  const hmac = request.nextUrl.searchParams.get("hmac");
  if (!transaction || !hasValidSignature(transaction, hmac)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const result = await settlePayment(createAdminClient(), transaction);
    if (result === "rejected") {
      console.error("Paymob callback does not match an order", {
        orderId: transaction.orderId,
        transactionId: transaction.transactionId,
      });
      return NextResponse.json({ error: "No match" }, { status: 400 });
    }
    return NextResponse.json({ status: result });
  } catch (error) {
    // Not 200: the payment was not recorded, and Paymob should know
    console.error("Webhook error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
