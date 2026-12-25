import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaymobTransaction } from "./paymob.ts";

export type SettleResult = "paid" | "failed" | "pending" | "rejected";

/** Saved on the order before the customer pays, so a callback can be tied to it. */
export const paymentRef = (paymobOrderId: string | number) =>
  `order:${paymobOrderId}`;

/**
 * Applies a Paymob callback whose signature was already checked.
 *
 * Our own order id is not part of what Paymob signs, so a real callback for one
 * order could be replayed with another order's id. The signed Paymob order id
 * must therefore match the one saved on the order, and the amount its total.
 */
export async function settlePayment(
  db: SupabaseClient,
  transaction: PaymobTransaction
): Promise<SettleResult> {
  const { data: order, error } = await db
    .from("orders")
    .select("id, status, total_amount, payment_ref")
    .eq("id", transaction.orderId)
    .maybeSingle();
  if (error) throw error;

  const ref = paymentRef(transaction.paymobOrderId);
  if (!order || String(order.payment_ref ?? "").split("/")[0] !== ref) {
    return "rejected";
  }

  // Callbacks repeat and arrive in any order; nothing undoes a payment here
  if (order.status === "paid") return "paid";
  if (transaction.outcome === "other") return "pending";

  if (transaction.outcome === "failed") {
    const { error: cancelError } = await db
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .eq("status", "pending");
    if (cancelError) throw cancelError;
    return "failed";
  }

  if (
    transaction.currency !== "EGP" ||
    transaction.amountCents !== Math.round(Number(order.total_amount) * 100)
  ) {
    return "rejected";
  }

  const { error: paidError } = await db
    .from("orders")
    .update({
      status: "paid",
      payment_ref: `${ref}/txn:${transaction.transactionId}`,
    })
    .eq("id", order.id);
  if (paidError) throw paidError;
  return "paid";
}
