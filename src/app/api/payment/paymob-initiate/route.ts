import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { paymentRef } from "@/lib/payments/settle";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/supabase/current-user";

const PAYMOB_API = "https://accept.paymob.com/api";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.union([z.string().min(1), z.number()]),
        type: z.enum(["book", "consultation"]),
      })
    )
    .min(1)
    .max(50),
  billingData: z.object({
    first_name: z.string().trim().min(1).max(100),
    last_name: z.string().trim().min(1).max(100),
    email: z.email(),
    phone_number: z.string().trim().min(5).max(30),
  }),
});

async function paymob<T>(path: string, body: object): Promise<T> {
  const response = await fetch(`${PAYMOB_API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Paymob ${path}: ${response.status}`);
  return response.json();
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "يرجى تسجيل الدخول أولاً" }, { status: 401 });
  }

  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "بيانات الطلب غير مكتملة" }, { status: 400 });
  }
  const { items, billingData } = parsed.data;
  const db = createAdminClient();
  let orderId: string | null = null;

  try {
    const { data: order, error: orderError } = await db
      .from("orders")
      .insert({
        user_id: user.id,
        status: "pending",
        total_amount: 0,
        payment_method: "paymob_card",
      })
      .select("id")
      .single();
    if (orderError) throw orderError;
    orderId = order.id;

    const { error: itemsError } = await db.from("order_items").insert(
      items.map((item) => ({
        order_id: order.id,
        item_type: item.type,
        book_id: item.type === "book" ? item.id : null,
        consultation_id: item.type === "consultation" ? item.id : null,
        price: 0, // the sanitize_item_price trigger sets the real price
      }))
    );
    if (itemsError) throw itemsError;

    // The total after the database triggers priced each item
    const { data: priced, error: totalError } = await db
      .from("orders")
      .select("total_amount")
      .eq("id", order.id)
      .single();
    if (totalError) throw totalError;
    const amountCents = Math.round(Number(priced.total_amount) * 100);
    if (!(amountCents > 0)) throw new Error("Order total is zero");

    const { token: authToken } = await paymob<{ token: string }>("/auth/tokens", {
      api_key: process.env.PAYMOB_API_KEY,
    });

    const paymobOrder = await paymob<{ id: number }>("/ecommerce/orders", {
      auth_token: authToken,
      delivery_needed: "false",
      amount_cents: String(amountCents),
      currency: "EGP",
      merchant_order_id: order.id,
      items: [],
    });

    // Must be saved before the customer can pay: callbacks are matched against it
    const { error: refError } = await db
      .from("orders")
      .update({ payment_ref: paymentRef(paymobOrder.id) })
      .eq("id", order.id);
    if (refError) throw refError;

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin;
    const { token: paymentToken } = await paymob<{ token: string }>(
      "/acceptance/payment_keys",
      {
        auth_token: authToken,
        amount_cents: String(amountCents),
        expiration: 3600,
        order_id: paymobOrder.id,
        billing_data: {
          ...billingData,
          apartment: "NA",
          floor: "NA",
          street: "NA",
          building: "NA",
          shipping_method: "NA",
          postal_code: "NA",
          city: "Cairo",
          country: "EG",
          state: "NA",
        },
        currency: "EGP",
        integration_id: process.env.PAYMOB_INTEGRATION_ID,
        redirection_url: `${siteUrl}/payment/callback`,
        lock_order_when_paid: "false",
      }
    );

    return NextResponse.json({
      paymentUrl: `${PAYMOB_API}/acceptance/iframes/${process.env.PAYMOB_IFRAME_ID}?payment_token=${paymentToken}`,
    });
  } catch (error) {
    console.error("Checkout error:", error);
    // Nobody can pay for it, so do not leave it waiting
    if (orderId) {
      await db.from("orders").update({ status: "cancelled" }).eq("id", orderId);
    }
    return NextResponse.json(
      { error: "تعذر بدء عملية الدفع. حاول مرة أخرى." },
      { status: 502 }
    );
  }
}
