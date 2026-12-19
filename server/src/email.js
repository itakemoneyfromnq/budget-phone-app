// Sends sign-in codes by email through Resend (https://resend.com) when RESEND_API_KEY is set.
// Without it (local testing), the code is printed in the server log instead.
export async function sendLoginCode(email, code) {
  const subject = `${code} is your Budget sign-in code`;
  const text = `Your Budget sign-in code is ${code}.\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`;
  if (!process.env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === 'production') throw Object.assign(new Error('Email sending is not set up'), { status: 503 });
    console.log(`[dev] Sign-in code for ${email}: ${code}`);
    return { dev: true };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || 'Budget <onboarding@resend.dev>', to: [email], subject, text }),
  });
  if (!res.ok) {
    console.error('Email failed:', res.status, await res.text().catch(() => ''));
    throw Object.assign(new Error('Could not send the email. Try again in a minute.'), { status: 502 });
  }
  return { dev: false };
}
