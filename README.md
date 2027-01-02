# Pinch

Pinch is a budgeting app for iPhone and Android that connects to people's bank accounts, tracks spending against monthly budgets and savings goals, and sends a phone notification when a card purchase puts them over budget.

<img src="docs/screenshot-home.png" alt="Pinch home screen" width="300">

```
app/      The phone app (Expo / React Native, TypeScript)
server/   The server that talks to banks through Plaid and sends notifications (Node.js)
```

## What it does

- **Bank connection.** People sign in to their bank through Plaid. Purchases and income arrive on their own and are sorted into categories.
- **Reconnecting a bank.** When a bank asks for a new sign-in, the app says so and shows a Reconnect button. History stays.
- **Purchases by category.** Tap a category on the Budget tab, or search or tap its name in Activity. Tap the month in Activity to pick another, or switch to All months to see the whole history.
- **Transfers** are not counted as spending. If the bank labels a real purchase a transfer, tap it in Activity and pick a category, and it counts.
- **Learning.** When someone picks a category for a purchase, Pinch remembers it for that store and sorts the next ones the same way (and that store's other purchases from the same month on, except ones they sorted themselves). The latest pick wins. Typing a store's name in + Add suggests it with its category. Names that aren't a store, such as e-transfers and withdrawals, are never remembered. It all happens on the server; nothing goes to an outside AI service. See `storeKey` in `server/src/budget.js` and `pickCategory` in `server/src/service.js`.
- **Budgets.** A monthly amount per category, "left to spend" for the month, and an on-pace marker. Changing a budget applies from that month onward.
- **Phone alerts.**
  - *Over budget:* sent only when a card purchase (in a store or online) puts a category over its budget.
  - *Early heads-up (optional):* sent when a category passes 75% or 90%, so people are warned before they go over.
  - Never sent for the months of history imported when a bank is first connected, for transfers, or for rent and bill payments.
- **Warning before saving** a purchase typed in by hand, if it would go over budget.
- **Greeting.** The Budget page opens with Good morning, Good afternoon or Good evening (by the phone's clock) and the person's first and last name. Pinch asks for a first and last name once after sign-in; "Not now" is fine, and Settings can add or change it later.
- **Guide for newcomers.** The first two times someone opens Pinch on a new phone, it points at the real buttons one by one: sign up or log in, edit budgets, add a purchase, set a goal, see Stats, turn on alerts, connect a bank. Tapping a highlighted button opens it, and the guide carries on after. Phones that already had Pinch don't see it on their own; Settings → Show me around Pinch plays it any time. See `app/lib/guide.tsx`.
- **Email sign-in** with a 6-digit code (no passwords). A budget set up before signing in is kept, the same email on a second phone shows the same budget, and people can sign out or delete their account.
- **Savings goals** with how much to save each month to hit the date.
- **Statistics:** where the money went, six months of income against spending, a savings-rate scale, and month-by-month figures.

### What is not possible

iPhone and Android don't let apps see or pause a card payment before it goes through, so no app can pop up a warning *during* checkout. Alerts arrive when the bank reports the purchase to Plaid, usually within minutes and sometimes a few hours later. The early heads-up is the way to warn people ahead of time. The only way to act on a purchase *before* it's approved is to issue your own card (for example through Stripe Issuing), which makes the app a regulated financial product.

## Try it on your computer

You need Node.js 22.13 or newer.

```bash
cd server && npm install && npm start
```

With no Plaid keys, the server uses a **test bank** with sample transactions. On the Bank tab, "Make purchase" pretends you just paid by card, so you can see the alerts working.

```bash
cd app && npm install && npx expo start
```

Press `w` to open it in a web browser. To try it on a phone, set `EXPO_PUBLIC_API_URL` to your computer's address on your Wi-Fi network (for example `http://192.168.1.20:4000`) before `npx expo start`.

```bash
cd server && npm test
```

## Connecting real banks (Plaid)

1. Create a free account at plaid.com and copy your **client ID** and **sandbox secret** from the dashboard.
2. Copy `server/.env.example` to `server/.env`, then fill in `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=sandbox` and `ENCRYPTION_KEY`.
3. In sandbox, Plaid's test login is `user_good` / `pass_good`.
   To check the whole bank flow without a phone, run `npm run check:plaid` in `server/`. It connects a test bank, imports its transactions, adds a purchase that goes over budget, and confirms the alert fires.
4. For new purchases to arrive on their own, the server needs a public HTTPS address. Set `PLAID_WEBHOOK_URL` to `https://<your-server>/api/plaid/webhook`. The server checks Plaid's signature on every webhook. On Render this address is set up automatically.
   Pinch also looks for new purchases when the app opens, when someone pulls a page down, and every few hours, in case a webhook is lost. Opening the app (at most once an hour) and pulling down also have Plaid ask the bank right away, which a paid Plaid plan charges for. Set `PLAID_REFRESH=off` to stop that.
5. To connect real banks in the US or Canada, apply for Plaid's [Trial plan](https://dashboard.plaid.com/trial-plan) (free, up to 10 connections) or paid **production** access. Then set `PLAID_ENV=production` and `PLAID_SECRET` to the production secret on the server, and list the emails allowed to connect a bank in `BANK_ALLOWED_EMAILS` (separated by commas; empty means nobody).

Plaid's sign-in screen uses native code, so it doesn't run in Expo Go. Build a development version of the app once:

```bash
cd app && npx eas-cli@latest build --profile development --platform ios
```

Use `--platform android` for Android.

## Email sign-in

Sign-in codes are emailed through [Resend](https://resend.com):

1. Create a Resend account and verify the domain you'll send from.
2. In `server/.env`, set `RESEND_API_KEY` and `EMAIL_FROM` (for example `Budget <codes@your-domain.com>`).

Without a key, the server prints each code in its log. Set `EMAIL_DEV_RETURN_CODE=1` while testing to also show the code inside the app. Codes last 10 minutes, allow 5 wrong tries, and only work on the phone that asked for them. Each phone can ask for 5 codes an hour, each email gets at most 20 a day, and each network address can ask for 20 an hour and 25 a day. A sign-in that isn't used for 90 days ends. The other limits are in `server/src/index.js`.

## Phone notifications

1. Run `npx eas-cli@latest init` in `app/`. This adds your EAS project ID to `app.json` and lets phones get a push address.
2. In the app, open **Bank → Turn on phone notifications**. A test notification confirms it works.
3. Push notifications only work on real phones, not simulators or the web preview.
4. To follow Apple's rules, phone notifications only name the budget ("You went over your Eating out budget"); amounts and stores appear only inside the app.

## Before launching to the public

- [x] Bundle ID set to `com.itakemoneyfromnq.budget` in `app/app.json` (use the same value for `PLAID_ANDROID_PACKAGE`).
- [ ] Set up Resend (or another email service) for sign-in codes. You may also want Sign in with Apple, which Apple requires if you add other social logins such as Google.
- [ ] Host the server somewhere always on (Render, Fly.io, Railway or similar) with HTTPS and database backups, and set `NODE_ENV=production`.
  - `render.yaml` uses Render's paid Starter plan with a 1 GB disk. The database is on that disk (`DB_FILE=/var/data/budget.db`), so it survives restarts. A free server has no disk and loses all accounts when it restarts.
- [x] Rate limiting on the whole server, with tighter limits on sign-in, new accounts and bank requests.
- [ ] Get Plaid production approval, and write a privacy policy that explains what bank data you keep.
- [ ] Apple Developer account ($99 a year) and Google Play account ($25 once) to publish. Then run `eas build --profile production` and `eas submit`.

## How the server decides to send an alert

See `server/src/budget.js` (`evaluatePurchase`, `isCardPurchase`) and `syncItem` in `server/src/service.js`:

1. Plaid reports a new transaction. The server sorts it into the category the person last picked for that store, or else by Plaid's category codes.
2. It skips anything that isn't a card purchase, is more than 3 days old, is from an earlier month, or was already alerted on (pending and posted versions of the same purchase count once).
3. It compares what the category had spent *before* this purchase with what it has spent *after*. If this purchase crossed the budget, or the category was already over and this added more, the person gets an over-budget alert. If it crossed the heads-up line, they get a heads-up.

## Privacy policy

The server serves the app's privacy policy at `/privacy` (for example https://budget-server-3zjo.onrender.com/privacy), and the app links to it from Settings. Use that link for App Store Connect. Set `PRIVACY_CONTACT_EMAIL` on the server to show a contact address; the policy's wording lives in `server/src/privacy.js`.
