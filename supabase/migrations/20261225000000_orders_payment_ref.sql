-- The checkout saves the Paymob order id here before the customer pays, and the
-- payment callbacks are matched against it. Safe to run if the column exists.
alter table public.orders add column if not exists payment_ref text;
