// The app's privacy policy, served at /privacy so the app and App Store can link to it.
// Set PRIVACY_CONTACT_EMAIL on the server to show a contact address.

const UPDATED = 'December 31, 2026';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function privacyPage() {
  const email = process.env.PRIVACY_CONTACT_EMAIL;
  const contact = email
    ? `email <a href="mailto:${esc(email)}">${esc(email)}</a>`
    : 'use the contact details on the app’s App Store page';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pinch: Privacy Policy</title>
<style>
  body { font: 17px/1.55 -apple-system, system-ui, sans-serif; max-width: 680px; margin: 0 auto; padding: 24px 20px 60px; color: #1a1a1a; background: #fff; }
  h1 { color: #00a86b; margin-bottom: 4px; }
  h2 { margin-top: 32px; font-size: 20px; }
  .soft { color: #666; }
  li { margin: 6px 0; }
  a { color: #00a86b; }
  @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } .soft { color: #aaa; } }
</style>
</head>
<body>
<h1>Privacy Policy</h1>
<p class="soft">Pinch app · Last updated ${UPDATED}</p>

<p>Pinch helps you track your spending, stick to monthly budgets and save toward goals. This page explains, in plain words, what information the app uses, why, and what control you have over it.</p>

<h2>The short version</h2>
<ul>
  <li>We only use your information to run the app for you.</li>
  <li>We <strong>never sell</strong> your information, and there are no ads.</li>
  <li>You can delete your account and all your data at any time, right in the app.</li>
</ul>

<h2>What we collect</h2>
<ul>
  <li><strong>Your email address</strong>, if you choose to sign in. It is used to send you sign-in codes and to keep your data with your account across phones.</li>
  <li><strong>Your first and last name</strong>, if you choose to add them. Your first name is used to greet you in the app. You can change your name in Settings.</li>
  <li><strong>Bank information</strong>, if you choose to connect a bank: the names and balances of your accounts, and your transactions (date, amount, description and category). This comes through <a href="https://plaid.com/legal/#end-user-privacy-policy">Plaid</a>, a service that connects apps to banks. We never see or store your bank username or password.</li>
  <li><strong>What you enter in the app</strong>: budgets, savings goals, categories and any purchases you add by hand.</li>
  <li><strong>A notification token</strong>, if you turn on phone notifications, so we can send alerts to your phone.</li>
</ul>
<p>We do not collect your location, contacts, photos or advertising identifier, and we do not track you across other apps or websites.</p>

<h2>How we use it</h2>
<ul>
  <li>To show your spending, budgets, goals and statistics.</li>
  <li>To remember which category you pick for a store, so your next purchase there is sorted the same way. This happens on our own server and is only used for your account.</li>
  <li>To alert you when a card purchase takes you close to or over a budget. Phone notifications only name the budget; amounts and stores are shown only inside the app.</li>
  <li>To greet you by your first name.</li>
  <li>To send sign-in codes to your email.</li>
</ul>

<h2>Who we share it with</h2>
<p>Only the services needed to run the app, and only for that purpose:</p>
<ul>
  <li><strong>Plaid</strong>, to connect to your bank.</li>
  <li><strong>Our hosting provider</strong>, which runs the server where your data is stored, in the United States.</li>
  <li><strong>Expo and Apple</strong>, to deliver phone notifications.</li>
  <li><strong>Our email provider</strong>, to send sign-in codes.</li>
</ul>
<p>We do not sell, rent or trade your information, and we do not share it with advertisers or data brokers. We would only disclose it if the law requires us to.</p>

<h2>How we protect it</h2>
<p>Information travels over encrypted connections, and the keys that let us read your bank transactions are stored encrypted. If your information is ever exposed in a data breach, we will tell you as the law requires.</p>

<h2>Keeping and deleting your data</h2>
<p>We keep your information while you have an account. To delete everything, open <strong>Settings → Delete account</strong> in the app. This disconnects your banks from Plaid and erases your account, name, transactions, budgets and goals from our server. You can also disconnect a single bank at any time in Settings.</p>

<h2>Children</h2>
<p>Pinch is not meant for children under 13, and we do not knowingly collect information from them.</p>

<h2>Changes</h2>
<p>If we change this policy, we will update the date at the top. For big changes, we will let you know in the app.</p>

<h2>Contact</h2>
<p>Questions about your privacy? Please ${contact}.</p>
</body>
</html>`;
}
