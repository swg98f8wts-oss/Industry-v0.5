import { chromium } from 'playwright';

const baseURL = 'http://localhost:3000';
const creds = { email: 'ben1@gmail.com', password: 'huvra3-qepbys-jUdqac' };

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto(baseURL, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"], input[name*="email" i]').first().fill(creds.email);
  await page.locator('input[type="password"], input[name*="password" i]').first().fill(creds.password);
  await page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Sign in"), button:has-text("Log in"), button:has-text("Войти"), button:has-text("Вход")').first().click();
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2000);

  const items = await page.$$eval('nav, aside, header', (containers) => {
    const results = [];
    for (const c of containers) {
      const candidates = c.querySelectorAll('a[href], button, [role="tab"], [role="menuitem"]');
      for (const el of candidates) {
        const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
        if (!text) continue;
        results.push({
          text,
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || '',
          href: el.getAttribute('href') || '',
        });
      }
    }
    return results;
  });

  console.log(JSON.stringify(items, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
