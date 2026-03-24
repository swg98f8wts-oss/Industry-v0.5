import { chromium } from 'playwright';

const baseURL = 'http://localhost:3000';
const creds = { email: 'ben1@gmail.com', password: 'huvra3-qepbys-jUdqac' };

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });

  const loginResult = await page.evaluate(async (creds) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: creds.email, password: creds.password }),
    });
    const text = await res.text();
    return { status: res.status, text };
  }, creds);

  const me = await page.evaluate(async () => {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    const text = await res.text();
    return { status: res.status, text };
  });

  const cookies = await context.cookies();

  console.log(JSON.stringify({ loginResult, me, cookies }, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
