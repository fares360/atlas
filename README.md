# Mawaddah Academy

An Arabic (RTL) platform for a family consultant: paid books, training programs, consultations and articles, with an admin area to run it.

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Supabase (PostgreSQL, Auth, Realtime), Cloudflare R2, Paymob

## What it does

**Visitors** read articles, browse programs and books, book consultations over WhatsApp, and sign in with email or Google.

**Customers** pay by card through Paymob, download their books from a personal library, and chat with the academy.

**Admins** edit books, prices and consultations, write articles in a rich-text editor (TipTap), answer chats, and see sales totals.

## How the important parts work

- **Prices come from the database.** The checkout sends item ids only. Database triggers price each item and total the order before Paymob is called.
- **An order is paid only when Paymob's signature says so.** The webhook and the page the customer returns to both check the HMAC-SHA512 signature. The signed Paymob order id must match the one saved on our order, so a real callback cannot be replayed on another order, and the amount must match the total.
- **Books are private.** The server checks the signed-in user's paid orders, then creates a Cloudflare R2 link that expires after one hour.
- **Admin rights are checked on the server** for every admin action and upload, not only in the page.
- **Uploads go straight to R2** with a five-minute link. The server picks the file name and only accepts images.

## Run it

You need Node.js 22.18+ and a Supabase project.

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev                  # http://localhost:3000
```

The database schema is not part of this repository yet. The code expects the tables `profiles`, `books`, `consultation_types`, `orders`, `order_items`, `downloads_log`, `articles`, `conversations` and `messages`, the `has_purchased_book` function, and the triggers that price order items. Row-level security must stop users from changing `orders`, `order_items` and `profiles.is_admin` themselves. Run the files in `supabase/migrations` on an existing database.

In the Paymob integration, set:

- Transaction processed callback: `https://<your-site>/api/payment/webhook`
- Transaction response callback: `https://<your-site>/payment/callback`

## Checks

```bash
npm test        # payment signatures, order settlement, redirects, chat
npm run build
```

## Author

**Fares Haitham** · [GitHub](https://github.com/fares360) · [LinkedIn](https://linkedin.com/in/fares-haitham)
