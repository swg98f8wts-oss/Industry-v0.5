import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const baseURL = 'http://localhost:3000';
const outDir = path.resolve('/Users/vitaliy/Documents/Industry code/artifacts/ui');
const creds = { email: 'ben1@gmail.com', password: 'huvra3-qepbys-jUdqac' };

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function safeScreenshot(page, name) {
  const filePath = path.join(outDir, name);
  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}

async function waitForSession(page) {
  try {
    await page.waitForFunction(async () => {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        return res.ok;
      } catch {
        return false;
      }
    }, { timeout: 45000 });
    return true;
  } catch {
    return false;
  }
}

async function waitForFeed(page) {
  try {
    await page.waitForFunction(() => {
      const text = (document.body.innerText || '').toLowerCase();
      return text.includes('for you') || text.includes('following') || text.includes('no posts yet');
    }, { timeout: 20000 });
    return true;
  } catch {
    return false;
  }
}

async function login(page) {
  const email = page.locator('input[type="email"], input[name*="email" i]').first();
  const password = page.locator('input[type="password"], input[name*="password" i]').first();
  if (await email.count()) {
    await email.fill(creds.email);
    await password.fill(creds.password);
    const submit = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Sign in"), button:has-text("Log in"), button:has-text("Войти"), button:has-text("Вход")').first();
    if (await submit.count()) {
      await submit.click();
    } else {
      await page.keyboard.press('Enter');
    }
    const ok = await waitForSession(page);
    if (ok) {
      await waitForFeed(page);
    }
    return ok;
  }
  return false;
}

async function checkScroll(page) {
  return await page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement;
    const scrollable = el.scrollHeight > window.innerHeight + 8;
    return { scrollable, scrollHeight: el.scrollHeight, innerHeight: window.innerHeight };
  });
}

async function scrollToBottom(page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(500);
}

async function clickIfVisible(page, text) {
  const locator = page.locator(`text=${text}`).first();
  if (await locator.count()) {
    await locator.click();
    await page.waitForTimeout(1000);
    return true;
  }
  return false;
}

async function main() {
  await ensureDir(outDir);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const report = {
    baseURL,
    views: [],
    loginSucceeded: false,
  };

  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  await safeScreenshot(page, '00-login.png');

  report.loginSucceeded = await login(page);
  await page.waitForTimeout(1000);

  if (report.loginSucceeded) {
    const scrollInfo = await checkScroll(page);
    const topShot = await safeScreenshot(page, '01-feed-for-you-top.png');
    if (scrollInfo.scrollable) {
      await scrollToBottom(page);
    }
    const bottomShot = await safeScreenshot(page, '01-feed-for-you-bottom.png');
    report.views.push({ name: 'For You', scrollable: scrollInfo.scrollable, screenshots: { top: topShot, bottom: bottomShot } });

    if (await clickIfVisible(page, 'Following')) {
      const s2 = await checkScroll(page);
      const top2 = await safeScreenshot(page, '02-feed-following-top.png');
      if (s2.scrollable) {
        await scrollToBottom(page);
      }
      const bottom2 = await safeScreenshot(page, '02-feed-following-bottom.png');
      report.views.push({ name: 'Following', scrollable: s2.scrollable, screenshots: { top: top2, bottom: bottom2 } });
    }
  } else {
    await safeScreenshot(page, '01-after-login-failed.png');
  }

  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
