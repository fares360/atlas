import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fromRedirect, fromWebhook, hasValidSignature } from "../src/lib/payments/paymob.ts";
import type { PaymobTransaction } from "../src/lib/payments/paymob.ts";
import { settlePayment } from "../src/lib/payments/settle.ts";

const ORDER = "order-1";

// The sample callback from Paymob's documentation, and the text it says is signed
const sample = {
  id: 192036465, pending: false, amount_cents: 100000, success: true,
  is_auth: false, is_capture: false, is_standalone_payment: true,
  is_voided: false, is_refunded: false, is_3d_secure: true,
  integration_id: 4097558, has_parent_transaction: false,
  order: { id: 217503754, merchant_order_id: ORDER },
  created_at: "2024-06-13T11:33:44.592345", currency: "EGP",
  source_data: { pan: "2346", type: "card", sub_type: "MasterCard" },
  error_occured: false, owner: 302852,
};
const signedText =
  "1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue";

const webhook = (changes: object = {}) => fromWebhook({ obj: { ...sample, ...changes } })!;
const redirectQuery = () => {
  const { order, source_data, ...rest } = sample;
  const query = new URLSearchParams(
    Object.entries(rest).map(([key, value]) => [key, String(value)])
  );
  query.set("order", String(order.id));
  query.set("merchant_order_id", order.merchant_order_id);
  for (const [key, value] of Object.entries(source_data)) query.set(`source_data.${key}`, value);
  return query;
};
const sign = (text: string) => crypto.createHmac("sha512", "secret").update(text).digest("hex");

test("both callbacks build the text Paymob documents", () => {
  assert.equal(webhook().signedText, signedText);
  assert.equal(fromRedirect(redirectQuery()).signedText, signedText);
  assert.deepEqual(webhook(), fromRedirect(redirectQuery()));
});

test("only a correct signature is accepted", () => {
  const hmac = sign(signedText);
  assert.equal(hasValidSignature(webhook(), hmac, "secret"), true);
  assert.equal(hasValidSignature(webhook({ amount_cents: 1 }), hmac, "secret"), false);
  assert.equal(hasValidSignature(webhook(), hmac, "other"), false);
  assert.equal(hasValidSignature(webhook(), hmac, ""), false);
  assert.equal(hasValidSignature(webhook(), null, "secret"), false);
  assert.equal(hasValidSignature(webhook(), "zz", "secret"), false);
});

test("a body that is not a transaction is refused", () => {
  assert.equal(fromWebhook(null), null);
  assert.equal(fromWebhook({ type: "TOKEN" }), null);
});

// Just enough of the Supabase client for one order
function database(order: Record<string, unknown>) {
  const from = () => {
    let changes: Record<string, unknown> | null = null;
    const filters: [string, unknown][] = [];
    const matches = () => filters.every(([key, value]) => order[key] === value);
    const query = {
      select: () => query,
      update: (values: Record<string, unknown>) => ((changes = values), query),
      eq: (key: string, value: unknown) => (filters.push([key, value]), query),
      maybeSingle: async () => ({ data: matches() ? { ...order } : null, error: null }),
      then: (done: (result: { error: null }) => void) => {
        if (matches()) Object.assign(order, changes);
        done({ error: null });
      },
    };
    return query;
  };
  return { from } as unknown as SupabaseClient;
}
const pendingOrder = (values = {}) => ({
  id: ORDER, status: "pending", total_amount: 1000, payment_ref: "order:217503754", ...values,
});
const settle = (order: Record<string, unknown>, transaction: PaymobTransaction) =>
  settlePayment(database(order), transaction);

test("a full payment marks the order paid, and stays paid", async () => {
  const order = pendingOrder();
  assert.equal(await settle(order, webhook()), "paid");
  assert.equal(order.status, "paid");
  assert.equal(order.payment_ref, "order:217503754/txn:192036465");

  assert.equal(await settle(order, webhook()), "paid"); // repeated callback
  assert.equal(await settle(order, webhook({ id: 5, success: false })), "paid");
  assert.equal(order.status, "paid");
});

test("a declined card can be followed by a successful one", async () => {
  const order = pendingOrder();
  assert.equal(await settle(order, webhook({ success: false })), "failed");
  assert.equal(order.status, "cancelled");
  assert.equal(await settle(order, webhook({ id: 6 })), "paid");
});

test("a real callback replayed on another order is rejected", async () => {
  const other = pendingOrder({ payment_ref: "order:999" });
  assert.equal(await settle(other, webhook()), "rejected");
  assert.equal(await settle(pendingOrder({ payment_ref: null }), webhook()), "rejected");
  assert.equal(await settle(pendingOrder({ id: "order-2" }), webhook()), "rejected");
  assert.equal(other.status, "pending");
});

test("a wrong amount or currency, or an unfinished payment, pays nothing", async () => {
  for (const changes of [{ amount_cents: 100 }, { currency: "USD" }]) {
    const order = pendingOrder();
    assert.equal(await settle(order, webhook(changes)), "rejected");
    assert.equal(order.status, "pending");
  }
  for (const changes of [{ pending: true }, { is_voided: true }, { is_refunded: true }]) {
    const order = pendingOrder();
    assert.equal(await settle(order, webhook(changes)), "pending");
    assert.equal(order.status, "pending");
  }
});
