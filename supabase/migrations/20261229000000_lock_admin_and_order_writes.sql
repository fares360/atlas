-- Row-level security let every signed-in user update their own profile row, with
-- no limit on columns, so anyone could set is_admin = true on themselves.
-- The app never writes profiles from the browser: sign-up fills them in the
-- handle_new_user trigger.
revoke insert, update, delete on public.profiles from anon, authenticated;

-- Orders are created and settled only by the server, with the service role.
revoke insert, update, delete on public.orders, public.order_items from anon, authenticated;
