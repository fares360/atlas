import crypto from "node:crypto";

/** A Paymob transaction, the same shape whichever callback it came from. */
export interface PaymobTransaction {
  /** The fields Paymob signs, already in signing order. */
  signedText: string;
  transactionId: string;
  paymobOrderId: string;
  /** Our order id. Paymob does not sign this one: see settlePayment. */
  orderId: string;
  amountCents: number;
  currency: string;
  outcome: "paid" | "failed" | "other";
}

type Read = (field: string) => unknown;

function toTransaction(read: Read, orderField: string): PaymobTransaction {
  const is = (field: string) => String(read(field)) === "true";
  const signedFields = [
    "amount_cents",
    "created_at",
    "currency",
    "error_occured",
    "has_parent_transaction",
    "id",
    "integration_id",
    "is_3d_secure",
    "is_auth",
    "is_capture",
    "is_refunded",
    "is_standalone_payment",
    "is_voided",
    orderField,
    "owner",
    "pending",
    "source_data.pan",
    "source_data.sub_type",
    "source_data.type",
    "success",
  ];

  let outcome: PaymobTransaction["outcome"] = "other";
  if (!is("pending") && !is("is_voided") && !is("is_refunded")) {
    outcome = is("success") ? "paid" : "failed";
  }

  return {
    signedText: signedFields.map((field) => read(field) ?? "").join(""),
    transactionId: String(read("id") ?? ""),
    paymobOrderId: String(read(orderField) ?? ""),
    orderId: "",
    amountCents: Number(read("amount_cents")),
    currency: String(read("currency") ?? ""),
    outcome,
  };
}

/** "Transaction processed" callback: Paymob's server posts JSON to ours. */
export function fromWebhook(body: unknown): PaymobTransaction | null {
  const obj = (body as { obj?: Record<string, unknown> } | null)?.obj;
  if (!obj || typeof obj !== "object") return null;

  const read: Read = (path) =>
    path
      .split(".")
      .reduce<unknown>(
        (value, key) => (value as Record<string, unknown> | undefined)?.[key],
        obj
      );
  const transaction = toTransaction(read, "order.id");
  transaction.orderId = String(read("order.merchant_order_id") ?? "");
  return transaction;
}

/** "Transaction response" callback: the customer's browser returns with a query string. */
export function fromRedirect(params: URLSearchParams): PaymobTransaction {
  const orderField = params.has("order") ? "order" : "order_id";
  const transaction = toTransaction((field) => params.get(field), orderField);
  transaction.orderId = params.get("merchant_order_id") ?? "";
  return transaction;
}

/** Paymob sends the signature as the `hmac` query parameter in both callbacks. */
export function hasValidSignature(
  transaction: PaymobTransaction,
  hmac: string | null,
  secret = process.env.PAYMOB_HMAC_SECRET
): boolean {
  if (!hmac || !secret) return false;
  const expected = crypto
    .createHmac("sha512", secret)
    .update(transaction.signedText)
    .digest();
  const received = Buffer.from(hmac, "hex");
  return (
    received.length === expected.length &&
    crypto.timingSafeEqual(received, expected)
  );
}
