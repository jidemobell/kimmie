import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR42mNk+M/wHwMTAxJgFIwCAJlpAwH0b2fHAAAAAElFTkSuQmCC',
  'base64',
);

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

async function openPreview(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the preview/i }).click();
  await expect(page.locator('.home-page')).toBeVisible();
}

async function openSection(page: Page, label: RegExp) {
  await page.locator('.side-nav').getByRole('button', { name: label }).click();
}

function localDateKeyOffset(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

test('preview: three screens, mobile layout and installable Kimmie shell', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');

  await expect(page).toHaveTitle('Kimmie');
  await expect(page.locator('.onboarding-wordmark')).toHaveText('Kimmie');
  await expect(page.getByRole('heading', { name: /Two cities/i })).toBeVisible();

  await openPreview(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Jide');
  // With no countdown date, the empty Days to Hug card stays out of the way.
  await expect(page.locator('.next-hug-card')).toHaveCount(0);
  await expect(page.locator('.active-plan-card--rich')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the countdown' })).toBeVisible();
  await expect(page.getByText('8h together')).toBeVisible();
  await expect(page.getByText(/Dublin 07:00–15:00 = Hong Kong 15:00–23:00/)).toBeVisible();

  // The Baton is gone; the active plan now lives on Our day.
  await expect(page.locator('.side-nav').getByRole('button', { name: /Baton/i })).toHaveCount(0);
  await expect(page.locator('.active-plan-card')).toContainText('Paperwork ceremony in Hong Kong');
  await expect(page.locator('.active-plan-card')).toContainText('to go');
  await expect(page.locator('.active-plan-card')).toContainText('Day 3 of 15');

  await openSection(page, /The Hug List/i);
  await expect(page.getByRole('heading', { name: 'Our plans.' })).toBeVisible();
  await expect(page.getByText('1 of 3 plans ticked off.')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Paperwork ceremony in Hong Kong' }),
  ).toBeVisible();
  await expect(page.getByText('ON OUR DAY', { exact: true })).toBeVisible();
  await expect(page.getByText('Day 3 of 15', { exact: false })).toBeVisible();

  await openSection(page, /Evidence Garden/i);
  await expect(page.getByRole('heading', { name: 'Our memories.' })).toBeVisible();
  await expect(page.getByText('An organizer, not legal advice.')).toBeVisible();

  // The shell is installable and registered as a service worker.
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = await page.evaluate(async (href) => {
    const response = await fetch(href as string);
    return response.json();
  }, manifestHref);
  expect(manifest.name).toBe('Kimmie');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons).toHaveLength(3);

  // iOS uses these for the Home Screen icon and launch screens.
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png',
  );
  const startupLinks = page.locator('link[rel="apple-touch-startup-image"]');
  await expect(startupLinks).toHaveCount(13);
  const startupHrefs = await startupLinks.evaluateAll((links) =>
    links.map((link) => link.getAttribute('href') ?? ''),
  );
  expect(startupHrefs.every((href) => href.startsWith('/splash/apple-splash-'))).toBe(true);
  for (const href of [startupHrefs[0], startupHrefs[startupHrefs.length - 1]]) {
    const response = await page.request.get(href);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }

  const swState = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await new Promise((resolve) => window.setTimeout(resolve, 400));
    return {
      active: registration.active?.scriptURL ?? '',
      hasManifest: Boolean(document.querySelector('link[rel="manifest"]')),
    };
  });
  expect(swState.active).toContain('/sw.js');
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  // Mobile layout should not create horizontal page overflow on any tab.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.mobile-nav')).toBeVisible();
  for (const label of [/Home/i, /Hug List/i, /Garden/i, /Sign/i]) {
    await page.locator('.mobile-nav').getByRole('button', { name: label }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(1);
  }

  expect(errors).toEqual([]);
});

test('our photos: each partner adds their own polaroid and both see the pair', async ({ page }) => {
  const errors = collectErrors(page);
  await openPreview(page);

  const ring = page.locator('.photo-ring');
  const jideCard = ring.locator('.photo-card--dublin');
  const kimmyCard = ring.locator('.photo-card--hongKong');
  await expect(ring).toBeVisible();
  await expect(jideCard).toHaveClass(/is-empty/);
  await expect(kimmyCard).toHaveClass(/is-empty/);
  await expect(jideCard.locator('.photo-card-caption')).toHaveText('jide.');
  await expect(kimmyCard.locator('.photo-card-caption')).toHaveText('kimmy.');
  await expect(kimmyCard).toContainText('waiting');
  await expect(page.getByRole('button', { name: 'Add your photo' })).toHaveCount(1);

  // Jide adds his own photo.
  let chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add your photo' }).click();
  await (await chooserPromise).setFiles({
    name: 'jide.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await expect(jideCard).not.toHaveClass(/is-empty/);
  await expect(jideCard.locator('.photo-card-frame img')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change your photo' })).toBeVisible();

  // Kimmy's side starts empty on her phone — Jide's photo is waiting for her.
  await page.locator('.demo-switch-btn').filter({ hasText: 'Kimmy' }).click();
  await expect(jideCard).not.toHaveClass(/is-empty/);
  await expect(kimmyCard).toHaveClass(/is-empty/);
  await expect(page.getByRole('button', { name: 'Add your photo' })).toHaveCount(1);

  chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add your photo' }).click();
  await (await chooserPromise).setFiles({
    name: 'kimmy.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await expect(kimmyCard).not.toHaveClass(/is-empty/);
  await expect(jideCard).not.toHaveClass(/is-empty/);

  // Back on Jide's phone both polaroids are visible; only his own can be removed.
  await page.locator('.demo-switch-btn').filter({ hasText: 'Jide' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const images = Array.from(document.querySelectorAll('.photo-card-frame img')) as HTMLImageElement[];
        return images.filter((image) => image.complete && image.naturalWidth > 0).length;
      }),
    )
    .toBe(2);
  await expect(page.getByRole('button', { name: 'Remove your photo' })).toHaveCount(1);
  await expect(kimmyCard.locator('.photo-card-remove')).toHaveCount(0);

  // Removing his photo leaves Kimmy's polaroid in place.
  await page.getByRole('button', { name: 'Remove your photo' }).click();
  await expect(jideCard).toHaveClass(/is-empty/);
  await expect(jideCard.locator('.photo-card-frame img')).toHaveCount(0);
  await expect(kimmyCard).not.toHaveClass(/is-empty/);
  await expect(kimmyCard.locator('.photo-card-frame img')).toBeVisible();

  expect(errors).toEqual([]);
});

test('signatures: a finger signature is captured, saved as a transparent PNG and downloadable by the partner', async ({ page }) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /Our signatures/i);

  await expect(page.getByRole('heading', { name: 'Signed by hand.' })).toBeVisible();
  const cards = page.locator('.signature-card');
  const jideCard = cards.filter({ hasText: 'Jide' });
  const kimmyCard = cards.filter({ hasText: 'Kimmy' });
  await expect(jideCard.locator('.signature-frame')).toHaveClass(/is-empty/);
  await expect(kimmyCard.locator('.signature-frame')).toHaveClass(/is-empty/);
  await expect(page.getByRole('button', { name: 'Sign your name' })).toHaveCount(1);

  // Kimmy opens the pad on her side of the preview.
  await page.locator('.demo-switch-btn').filter({ hasText: 'Kimmy' }).click();
  await page.getByRole('button', { name: 'Sign your name' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sign your name' })).toBeVisible();
  const canvas = dialog.locator('.signature-pad-canvas');
  await expect(canvas).toBeVisible();
  const saveButton = dialog.getByRole('button', { name: 'Save signature' });
  await expect(saveButton).toBeDisabled();

  const box = await canvas.boundingBox();
  expect(box).toBeTruthy();
  if (!box) {
    throw new Error('Signature pad is not visible.');
  }
  const drawStroke = async (points: [number, number][]) => {
    const [first, ...rest] = points;
    await page.mouse.move(box.x + box.width * first[0], box.y + box.height * first[1]);
    await page.mouse.down();
    for (const [x, y] of rest) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 5 });
    }
    await page.mouse.up();
  };
  const strokeOne: [number, number][] = [
    [0.18, 0.66],
    [0.24, 0.32],
    [0.3, 0.64],
    [0.37, 0.34],
    [0.44, 0.6],
    [0.5, 0.42],
  ];
  const strokeTwo: [number, number][] = [
    [0.56, 0.54],
    [0.66, 0.46],
    [0.76, 0.56],
    [0.84, 0.44],
  ];

  // A stray tap is refused — a signature needs a real stroke.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(saveButton).toBeEnabled();
  await saveButton.click();
  await expect(dialog.getByRole('alert')).toContainText('a single tap is too small');
  await dialog.getByRole('button', { name: 'Clear' }).click();
  await expect(saveButton).toBeDisabled();

  // Undo removes only the last stroke.
  await drawStroke(strokeOne);
  await expect(saveButton).toBeEnabled();
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(saveButton).toBeDisabled();

  await drawStroke(strokeOne);
  await drawStroke(strokeTwo);
  await expect(saveButton).toBeEnabled();
  await saveButton.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Your signature is saved.')).toBeVisible();
  await expect(kimmyCard.locator('.pill')).toHaveText('Signed');
  await expect
    .poll(() =>
      kimmyCard.locator('.signature-frame img').evaluate((image: HTMLImageElement) =>
        Boolean(image.complete && image.naturalWidth > 0),
      ),
    )
    .toBe(true);

  // On Jide's side the partner's signature is ready to take.
  await page.locator('.demo-switch-btn').filter({ hasText: 'Jide' }).click();
  await expect(jideCard.locator('.signature-frame')).toHaveClass(/is-empty/);
  await expect(kimmyCard.locator('.signature-frame img')).toBeVisible();
  await expect(jideCard.getByRole('link', { name: 'Download PNG' })).toHaveCount(0);

  const jideToken = await page.evaluate(
    () => (JSON.parse(localStorage.getItem('kimmie-session-v1') ?? '{}') as { token?: string }).token ?? '',
  );
  const forbidden = await page.request.post('/api/space/signatures/hongKong', {
    headers: { Authorization: `Bearer ${jideToken}` },
    multipart: { image: { name: 'fake.png', mimeType: 'image/png', buffer: TINY_PNG } },
  });
  expect(forbidden.status()).toBe(403);
  const forbiddenDelete = await page.request.delete('/api/space/signatures/hongKong', {
    headers: { Authorization: `Bearer ${jideToken}` },
  });
  expect(forbiddenDelete.status()).toBe(403);

  const downloadPromise = page.waitForEvent('download');
  await kimmyCard.getByRole('link', { name: 'Download PNG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('kimmy-signature.png');
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const buffer = await readFile(downloadPath as string);
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  // PNG IHDR colour type 6 means RGBA — the transparent background is baked in.
  expect(buffer[25]).toBe(6);
  const analysis = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No 2D context available.');
    }
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let transparent = 0;
    let ink = 0;
    for (let index = 0; index < data.length; index += 4) {
      const alpha = data[index + 3];
      if (alpha === 0) {
        transparent += 1;
      } else if (alpha > 200 && data[index] < 90 && data[index + 1] < 90 && data[index + 2] < 90) {
        ink += 1;
      }
    }
    return { width: canvas.width, height: canvas.height, transparent, ink, cornerAlpha: data[3] };
  }, buffer.toString('base64'));
  expect(analysis.width).toBeGreaterThan(300);
  expect(analysis.width).toBeGreaterThan(analysis.height);
  expect(analysis.cornerAlpha).toBe(0);
  expect(analysis.transparent).toBeGreaterThan(0);
  expect(analysis.ink).toBeGreaterThan(100);

  // Only Kimmy can remove her signature; doing so brings the empty pad back.
  await page.locator('.demo-switch-btn').filter({ hasText: 'Kimmy' }).click();
  page.once('dialog', (confirm) => confirm.accept());
  await kimmyCard.getByRole('button', { name: 'Remove' }).click();
  await expect(kimmyCard.locator('.signature-frame')).toHaveClass(/is-empty/);
  await expect(kimmyCard.locator('.pill')).toHaveText('Not yet');

  expect(errors).toEqual([]);
});

test('pairing: an invite code joins two real sessions and shares the planner', async ({ browser }) => {
  const jideContext = await browser.newContext();
  const kimmyContext = await browser.newContext();
  const jide = await jideContext.newPage();
  const kimmy = await kimmyContext.newPage();
  const errors = collectErrors(jide);
  collectErrors(kimmy);

  await jide.goto('/');
  await jide.getByRole('button', { name: 'Start our space' }).click();
  await expect(jide.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  await jide.getByRole('button', { name: 'Create our space' }).click();
  await expect(jide.locator('.home-page')).toBeVisible();
  await expect(jide.getByText('Kimmy hasn’t joined yet.')).toBeVisible();

  // A real space starts with an empty Hug List — no wedding or visa assumptions.
  await openSection(jide, /The Hug List/i);
  await expect(jide.getByRole('heading', { name: 'No plans yet.' })).toBeVisible();
  await expect(jide.getByText(/Add the first one whenever/)).toBeVisible();
  await openSection(jide, /Our day/i);
  await expect(jide.locator('.home-page')).toBeVisible();

  await jide.getByRole('button', { name: 'Share invite' }).click();
  const inviteDialog = jide.getByRole('dialog');
  await expect(inviteDialog.getByRole('heading', { name: 'Invite Kimmy in' })).toBeVisible();
  const inviteCode = (await inviteDialog.locator('.invite-code').textContent())?.trim() ?? '';
  expect(inviteCode).toMatch(/^[A-Z0-9]{6}$/);
  await expect(inviteDialog.locator('.invite-qr-card img')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/,
  );
  await inviteDialog.getByRole('button', { name: 'Close dialog' }).click();

  await kimmy.goto(`/?invite=${inviteCode}`);
  await expect(
    kimmy.getByRole('heading', { name: 'Join Jide & Kimmy’s space.' }),
  ).toBeVisible();
  await kimmy.getByRole('button', { name: 'Step inside' }).click();
  await expect(kimmy.locator('.home-page')).toBeVisible();
  await expect(kimmy.getByRole('heading', { level: 1 })).toContainText('Kimmy');

  // Creator refreshes and sees the partner is in.
  await jide.reload();
  await expect(jide.locator('.home-page')).toBeVisible();
  await expect(jide.getByText('Kimmy hasn’t joined yet.')).toHaveCount(0);

  // Jide adds a shared plan with dates and pins it to Our day.
  await openSection(jide, /The Hug List/i);
  await jide.getByRole('button', { name: 'Add a plan' }).click();
  let planDialog = jide.getByRole('dialog');
  await planDialog.getByLabel('Plan name').fill('Paperwork ceremony in Hong Kong');
  await planDialog.getByLabel('Start date (optional)').fill(localDateKeyOffset(-3));
  await planDialog.getByLabel('Target date (optional)').fill(localDateKeyOffset(7));
  await planDialog.getByLabel(/Pin this plan to Our day/i).check();
  await planDialog.getByLabel(/Show a countdown on Our day/i).check();
  await planDialog.getByRole('button', { name: 'Add to the list' }).click();
  await expect(jide.getByRole('heading', { name: 'Paperwork ceremony in Hong Kong' }).first()).toBeVisible();

  // Kimmy refreshes and sees the same active plan + duration counter on Our day.
  await kimmy.locator('.side-nav').getByRole('button', { name: /Our day/i }).click();
  await kimmy.reload();
  await expect(kimmy.locator('.home-page')).toBeVisible();
  await expect(kimmy.locator('.active-plan-card')).toContainText('Paperwork ceremony in Hong Kong');
  await expect(kimmy.locator('.active-plan-number')).toHaveText(/^[0-9]+$/);
  await expect(kimmy.locator('.active-plan-unit')).toHaveText('days');
  await expect(kimmy.locator('.active-plan-tail')).toHaveText('to go');
  await expect(kimmy.locator('.active-plan-detail')).toContainText(/Day \d+ of 11/);

  // The invite is single-use: a third browser is told how to open the space on another device.
  const thirdContext = await browser.newContext();
  const third = await thirdContext.newPage();
  await third.goto(`/?invite=${inviteCode}`);
  await expect(third.getByRole('alert')).toContainText('already been used');
  await expect(third.getByText(/Copy device link/i)).toBeVisible();
  await thirdContext.close();

  // A device link copied from Settings opens this same space — no invite needed.
  await jideContext.grantPermissions(['clipboard-read', 'clipboard-write']);
  await jide.getByRole('button', { name: 'Open settings' }).first().click();
  let settings = jide.getByRole('dialog');
  await expect(settings.getByText('Use on another device')).toBeVisible();
  await settings.getByRole('button', { name: 'Copy device link' }).click();
  await expect(jide.getByText(/Device link copied/i)).toBeVisible();
  const deviceLink = await jide.evaluate(() => navigator.clipboard.readText());
  expect(deviceLink).toMatch(/#resume=dublin\.[a-f0-9]{24,}$/);
  await settings.getByRole('button', { name: 'Close dialog' }).click();

  const otherDeviceContext = await browser.newContext();
  const otherDevice = await otherDeviceContext.newPage();
  await otherDevice.goto(deviceLink);
  await expect(otherDevice.locator('.home-page')).toBeVisible();
  await expect(otherDevice).toHaveURL(/\/$/);
  await openSection(otherDevice, /The Hug List/i);
  await expect(
    otherDevice.getByRole('heading', { name: 'Paperwork ceremony in Hong Kong' }).first(),
  ).toBeVisible();
  await otherDeviceContext.close();

  expect(errors).toEqual([]);
  await jideContext.close();
  await kimmyContext.close();
});

test('notifications: push config, per-device subscriptions and Settings UI', async ({ browser }) => {
  const jideContext = await browser.newContext();
  const kimmyContext = await browser.newContext();
  const jide = await jideContext.newPage();
  const kimmy = await kimmyContext.newPage();
  const errors = collectErrors(jide);
  collectErrors(kimmy);
  await jideContext.grantPermissions(['notifications']);
  // Headless Chromium reports Notification.permission as "denied"; stub "granted" for the UI check.
  await jide.addInitScript(() => {
    try {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
    } catch {
      // Ignore — the assertion below will tell us if the stub did not apply.
    }
  });

  await jide.goto('/');
  await jide.getByRole('button', { name: 'Start our space' }).click();
  await jide.getByRole('button', { name: 'Create our space' }).click();
  await expect(jide.locator('.home-page')).toBeVisible();

  await jide.getByRole('button', { name: 'Share invite' }).click();
  const inviteDialog = jide.getByRole('dialog');
  const inviteCode = (await inviteDialog.locator('.invite-code').textContent())?.trim() ?? '';
  await inviteDialog.getByRole('button', { name: 'Close dialog' }).click();

  await kimmy.goto(`/?invite=${inviteCode}`);
  await kimmy.getByRole('button', { name: 'Step inside' }).click();
  await expect(kimmy.locator('.home-page')).toBeVisible();

  const tokenOf = (page: Page) =>
    page.evaluate(() => (JSON.parse(localStorage.getItem('kimmie-session-v1') ?? '{}') as { token?: string }).token ?? '');
  const jideToken = await tokenOf(jide);
  const kimmyToken = await tokenOf(kimmy);
  expect(jideToken).toMatch(/^[a-f0-9]{24,}$/);
  expect(kimmyToken).toMatch(/^[a-f0-9]{24,}$/);

  // The server advertises its VAPID public key and serves the push handler script.
  const config = await jide.request.get('/api/push/config');
  expect(config.ok()).toBe(true);
  const pushConfig = (await config.json()) as { enabled: boolean; publicKey: string | null };
  expect(pushConfig.enabled).toBe(true);
  expect((pushConfig.publicKey ?? '').length).toBeGreaterThan(20);
  const pushSw = await jide.request.get('/push-sw.js');
  expect(pushSw.ok()).toBe(true);
  expect(await pushSw.text()).toContain('showNotification');

  // Kimmy's phone subscribes; the subscription is stored on her seat only.
  const fakeSubscription = {
    endpoint: 'https://example.invalid/kimmie-push-test',
    keys: { p256dh: 'not-a-real-p256dh-key', auth: 'not-a-real-auth-secret' },
  };
  const subscribe = await jide.request.post('/api/space/push/subscribe', {
    headers: { Authorization: `Bearer ${kimmyToken}` },
    data: { subscription: fakeSubscription },
  });
  expect(subscribe.status()).toBe(201);
  expect(await subscribe.json()).toEqual({ ok: true, subscriptions: 1 });

  // Partner activity still saves even if a push endpoint is unreachable.
  await openSection(jide, /The Hug List/i);
  await jide.getByRole('button', { name: 'Add a plan' }).click();
  const planDialog = jide.getByRole('dialog');
  await planDialog.getByLabel('Plan name').fill('Hong Kong — visit + registry wedding');
  await planDialog.getByRole('button', { name: 'Add to the list' }).click();
  await expect(jide.getByRole('heading', { name: 'Hong Kong — visit + registry wedding' }).first()).toBeVisible();

  // Jide can nudge Kimmy's subscribed phone (the fake endpoint fails delivery but the action succeeds).
  const nudge = await jide.request.post('/api/space/push/nudge', {
    headers: { Authorization: `Bearer ${jideToken}` },
    data: {},
  });
  expect(nudge.ok()).toBe(true);
  expect(await nudge.json()).toEqual({ ok: true, devices: 1 });

  const testPush = await jide.request.post('/api/space/push/test', {
    headers: { Authorization: `Bearer ${kimmyToken}` },
    data: {},
  });
  expect(testPush.ok()).toBe(true);

  // Turning notifications off removes the subscription; test now explains why it cannot send.
  const unsubscribe = await jide.request.post('/api/space/push/unsubscribe', {
    headers: { Authorization: `Bearer ${kimmyToken}` },
    data: { endpoint: fakeSubscription.endpoint },
  });
  expect(unsubscribe.ok()).toBe(true);
  const testAfter = await jide.request.post('/api/space/push/test', {
    headers: { Authorization: `Bearer ${kimmyToken}` },
    data: {},
  });
  expect(testAfter.status()).toBe(400);
  expect(((await testAfter.json()) as { error: string }).error).toContain('Turn on notifications');

  // With no partner subscription left, a nudge explains what Kimmy needs to do.
  const nudgeAfter = await jide.request.post('/api/space/push/nudge', {
    headers: { Authorization: `Bearer ${jideToken}` },
    data: {},
  });
  expect(nudgeAfter.status()).toBe(400);
  expect(((await nudgeAfter.json()) as { error: string }).error).toContain(
    'Kimmy hasn’t turned on notifications yet',
  );

  // Settings shows the Notifications section with the enable control on a ready phone.
  await jide.getByRole('button', { name: 'Open settings' }).first().click();
  const settings = jide.getByRole('dialog');
  await expect(settings.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Enable notifications' })).toBeVisible();
  await settings.getByRole('button', { name: /Nudge Kimmy/ }).click();
  await expect(jide.getByText(/Kimmy hasn’t turned on notifications yet/i)).toBeVisible();

  // The only console noise is the browser reporting the deliberate 400 from the unavailable nudge.
  expect(errors.filter((error) => !error.includes('status of 400'))).toEqual([]);
  await jideContext.close();
  await kimmyContext.close();
});

test('planner: pin an active plan, show Day X of Y, then tick it off', async ({ page }) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /The Hug List/i);

  // Add a dated plan and pin it as the active plan.
  await page.getByRole('button', { name: 'Add a plan' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Hong Kong visa application');
  await dialog.getByLabel('Start date (optional)').fill(localDateKeyOffset(-3));
  await dialog.getByLabel('Target date (optional)').fill(localDateKeyOffset(7));
  await dialog.getByLabel(/Pin this plan to Our day/i).check();
  await dialog.getByLabel(/Show a countdown on Our day/i).check();
  await dialog.getByRole('button', { name: 'Add to the list' }).click();

  const planItem = page.locator('.plan-row').filter({ hasText: 'Hong Kong visa application' });
  await expect(planItem).toBeVisible();
  await expect(planItem).toContainText('ON OUR DAY');
  await expect(planItem).toContainText('Day 4 of 11');
  await expect(planItem).toContainText('7 days to go');

  // Our day shows the active plan with a countdown and duration progress.
  await openSection(page, /Our day/i);
  const card = page.locator('.active-plan-card');
  await expect(card).toContainText('Hong Kong visa application');
  await expect(card.locator('.active-plan-number')).toHaveText('7');
  await expect(card).toContainText('to go');
  await expect(card).toContainText('Day 4 of 11');
  await expect(card.locator('.active-plan-progress span')).toBeVisible();

  // Clearing the target date switches the counter to "Day X and counting".
  await openSection(page, /The Hug List/i);
  await planItem.getByRole('button', { name: 'Edit plan' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Start date (optional)')).toHaveValue(localDateKeyOffset(-3));
  await dialog.getByLabel('Target date (optional)').fill('');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await openSection(page, /Our day/i);
  await expect(card).toContainText('Hong Kong visa application');
  await expect(card.locator('.active-plan-number')).toContainText('Day 4');
  await expect(card).toContainText('and counting');

  // Unpinning removes it from Our day; pinning brings it back.
  await openSection(page, /The Hug List/i);
  await planItem.getByRole('button', { name: 'Unpin from Our day' }).click();
  await expect(planItem).not.toContainText('ON OUR DAY');
  await openSection(page, /Our day/i);
  await expect(card).toContainText('No plan in focus.');
  await openSection(page, /The Hug List/i);
  await planItem.getByRole('button', { name: 'Pin to Our day' }).click();
  await expect(planItem).toContainText('ON OUR DAY');

  // Ticking off the active plan clears it from Our day.
  await planItem.getByRole('button', { name: 'Tick it off' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Date ticked off').fill(localDateKeyOffset(0));
  await dialog.getByRole('button', { name: 'Tick it off' }).click();
  await expect(planItem).toContainText('Ticked off');
  await openSection(page, /Our day/i);
  await expect(card).toContainText('No plan in focus.');

  expect(errors).toEqual([]);
});

test('journey, evidence exports, next visit and awake hours all work', async ({ page }) => {
  const errors = collectErrors(page);
  await openPreview(page);

  // Days to Hug stays hidden until a date is confirmed; the toolbar button opens it.
  await expect(page.locator('.next-hug-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start the countdown' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Date').fill('2027-05-20');
  await dialog.getByLabel('A little note').fill('Spring trip');
  await dialog.getByRole('button', { name: 'Save date' }).click();
  await expect(page.getByText('Spring trip')).toBeVisible();
  await expect(page.getByText('2027.05.20')).toBeVisible();
  await expect(page.locator('.hug-headline')).toContainText('days until our next hug');

  // Awake hours feed the overlap chart.
  await page.getByRole('button', { name: 'Open settings' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Hong Kong awake until').fill('22:00');
  await dialog.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('7h together')).toBeVisible();
  await expect(page.getByText('15:00–22:00')).toBeVisible();

  // Tick a plan off from the Hug List.
  await openSection(page, /The Hug List/i);
  await page.locator('.plan-row').first().getByRole('button', { name: 'Tick it off' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/A line for the memory/i).fill('We booked the registry.');
  await dialog.getByRole('button', { name: 'Tick it off' }).click();
  await expect(page.getByText('2 of 3 plans ticked off.')).toBeVisible();
  await expect(page.getByText('“We booked the registry.”')).toBeVisible();
  await expect(page.locator('.plans-progress .progress-bar span')).toHaveAttribute('style', /width: 67%/);

  // Reopen removes the automatic evidence entry.
  page.once('dialog', (confirm) => confirm.accept());
  await page.locator('.plan-row').first().getByRole('button', { name: /Reopen/i }).click();
  await expect(page.getByText('1 of 3 plans ticked off.')).toBeVisible();

  // Add an evidence memory with a photo.
  await openSection(page, /Evidence Garden/i);
  await page.getByRole('button', { name: 'Add a memory' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Trip to see her');
  await dialog.getByLabel(/A few details/i).fill('Window seat and a silly photo.');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'trip.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await dialog.getByRole('button', { name: 'Add memory' }).click();
  await expect(page.getByRole('heading', { name: 'Trip to see her' })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const image = document.querySelector('.evidence-image img') as HTMLImageElement | null;
        return Boolean(image && image.complete && image.naturalWidth > 0);
      }),
    )
    .toBe(true);

  // Filter to visits, then back to all entries.
  await page.getByLabel('Filter memories').selectOption('visit');
  await expect(page.getByRole('heading', { name: 'Trip to see her' })).toBeVisible();
  await page.getByLabel('Filter memories').selectOption('all');

  // JSON index export.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export index/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^kimmie-evidence-index-\d{4}-\d{2}-\d{2}\.json$/);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const exported = JSON.parse(await readFile(downloadPath as string, 'utf8')) as {
    app: string;
    evidence: { title: string }[];
  };
  expect(exported.app).toBe('Kimmie');
  expect(exported.evidence.some((item) => item.title === 'Trip to see her')).toBe(true);

  // The PDF pack opens a Kimmie-branded document with the app logo.
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: /Download PDF pack/i }).click();
  const popup = await popupPromise;
  await popup.waitForFunction(() => document.title.includes('Kimmie'));
  await expect(popup.locator('h1')).toContainText('Jide & Kimmy');
  await expect(popup.locator('body')).toContainText('Trip to see her');
  await expect(popup.locator('.brand')).toContainText('Kimmie');
  await expect(popup.locator('.brand .mark svg')).toBeVisible();
  await expect(popup.locator('button', { hasText: 'Print / Save as PDF' })).toBeVisible();
  await popup.close();

  expect(errors).toEqual([]);
});

test('WhatsApp in-app browser: points to Safari/Chrome and copies the link', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.10.79',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto('/');

  const hint = page.locator('.ios-install-hint--inapp');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Open Kimmie in Safari or Chrome');
  await expect(hint).toContainText('Open in Safari');
  await expect(hint).toContainText('Open in Chrome');
  await expect(page.locator('.ios-install-hint:not(.ios-install-hint--inapp)')).toHaveCount(0);

  await hint.getByRole('button', { name: 'Copy link' }).click();
  await expect(hint.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('http://127.0.0.1');

  await page.getByRole('button', { name: /Explore the preview/i }).click();
  await expect(page.locator('.home-page')).toBeVisible();
  await expect(page.locator('.main-content > .ios-install-hint--inapp')).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});

test('iPhone Safari: shows a Home Screen hint that can be dismissed', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await page.goto('/');

  const hint = page.locator('.ios-install-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Add Kimmie to your Home Screen');
  await expect(hint).toContainText('Share');
  await expect(hint).toContainText('Add to Home Screen');

  await page.getByRole('button', { name: /Explore the preview/i }).click();
  await expect(page.locator('.home-page')).toBeVisible();
  await expect(page.locator('.main-content > .ios-install-hint')).toBeVisible();

  await page.getByRole('button', { name: 'Dismiss Home Screen hint' }).click();
  await expect(page.locator('.ios-install-hint')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.home-page')).toBeVisible();
  await expect(page.locator('.ios-install-hint')).toHaveCount(0);

  expect(errors).toEqual([]);
  await context.close();
});

test('phone PWA: install guidance and an offline last-synced snapshot', async ({ page, context }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /Explore the preview/i }).click();
  await expect(page.locator('.home-page')).toBeVisible();
  await expect(page.locator('.mobile-nav')).toBeVisible();
  await expect(page.locator('.next-hug-card')).toHaveCount(0);
  await expect(page.locator('.active-plan-card--rich')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the countdown' })).toBeVisible();

  // Settings explains how to install Kimmie on a phone when no native prompt is available.
  await page.locator('.mobile-settings').click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /On your phone/i })).toBeVisible();
  await expect(dialog.getByText('Add to Home Screen', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  // Let the service worker take control, then reload with the network switched off.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await new Promise((resolve) => window.setTimeout(resolve, 500));
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  await expect(page.locator('.home-page')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.offline-banner')).toBeVisible();
  await expect(page.locator('.home-page')).toBeVisible();
  await expect(page.locator('.active-plan-card--rich')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the countdown' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.locator('.offline-banner')).toHaveCount(0);
  await expect(page.locator('.home-page')).toBeVisible();
  // Chromium logs the deliberately failed offline fetch; ignore that expected network noise.
  expect(errors.filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED'))).toEqual([]);
});

test('hug list: add a plan from a suggestion, edit it, and remove it', async ({ page }) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /The Hug List/i);

  await page.getByRole('button', { name: 'Add a plan' }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add a plan' })).toBeVisible();
  await expect(dialog.getByText('Paperwork ceremony in Hong Kong')).toBeVisible();
  await dialog.getByRole('button', { name: /Set our Days to Hug date/i }).click();
  await expect(dialog.getByLabel('Plan name')).toHaveValue('Set our Days to Hug date');
  await dialog.getByRole('button', { name: 'Add to the list' }).click();

  await expect(page.getByRole('heading', { name: 'Set our Days to Hug date' })).toBeVisible();
  await expect(page.getByText('1 of 4 plans ticked off.')).toBeVisible();

  // Edit the plan.
  let item = page.locator('.plan-row').filter({ hasText: 'Set our Days to Hug date' });
  await item.getByRole('button', { name: 'Edit plan' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Pick our Days to Hug date');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Pick our Days to Hug date' })).toBeVisible();

  // Remove it again.
  item = page.locator('.plan-row').filter({ hasText: 'Pick our Days to Hug date' });
  await item.getByRole('button', { name: 'Edit plan' }).click();
  dialog = page.getByRole('dialog');
  page.once('dialog', (confirm) => confirm.accept());
  await dialog.getByRole('button', { name: 'Remove plan' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('1 of 3 plans ticked off.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick our Days to Hug date' })).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('hug list: attach a plan link, pin it to Our day, and keep it when ticking off', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /The Hug List/i);

  await page.getByRole('button', { name: 'Add a plan' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Our Hong Kong plan');
  await dialog
    .getByLabel('A little detail (optional)')
    .fill('Applications, documents and our registry wedding — everything in one place.');
  await dialog.getByLabel('Plan link (optional)').fill('https://kimmie.atensai.com/plan/');
  await dialog.getByLabel(/Pin this plan to Our day/i).check();
  await dialog.getByRole('button', { name: 'Add to the list' }).click();

  const item = page.locator('.plan-row').filter({ hasText: 'Our Hong Kong plan' });
  await expect(item).toBeVisible();
  let rowLink = item.getByRole('link', { name: 'Open our plan' });
  await expect(rowLink).toHaveAttribute('href', 'https://kimmie.atensai.com/plan/');
  await expect(rowLink).toHaveAttribute('target', '_blank');
  await expect(rowLink).toHaveAttribute('rel', 'noopener noreferrer');

  // The pinned plan also exposes the link on Our day.
  await openSection(page, /Our day/i);
  const homeLink = page
    .locator('.active-plan-card')
    .getByRole('link', { name: 'Open our plan' });
  await expect(homeLink).toHaveAttribute('href', 'https://kimmie.atensai.com/plan/');

  // Unsafe schemes are rejected; a valid edit replaces the link.
  await openSection(page, /The Hug List/i);
  await item.getByRole('button', { name: 'Edit plan' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan link (optional)').fill('javascript:alert(1)');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(/https:\/\/ or http:\/\//);
  await dialog.getByLabel('Plan link (optional)').fill('https://kimmie.atensai.com/plan/v2');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  rowLink = item.getByRole('link', { name: 'Open our plan' });
  await expect(rowLink).toHaveAttribute('href', 'https://kimmie.atensai.com/plan/v2');

  // Ticking the plan off keeps its link on the completed row.
  await item.getByRole('button', { name: 'Tick it off' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('A line for the memory (optional)').fill('Sent our application today.');
  await dialog.getByRole('button', { name: 'Tick it off' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(item).toContainText('Ticked off');
  await expect(item.getByRole('link', { name: 'Open our plan' })).toHaveAttribute(
    'href',
    'https://kimmie.atensai.com/plan/v2',
  );

  // The only console noise is the browser reporting the deliberate 400 for the unsafe link.
  expect(errors.filter((error) => !error.includes('status of 400'))).toEqual([]);
});

test('plan doc: private Hug Plan opens for a member and not for strangers', async ({
  page,
  request,
}) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /The Hug List/i);

  await page.getByRole('button', { name: 'Add a plan' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Our Hug Plan document');
  await dialog.getByRole('button', { name: 'Use our Kimmie plan doc' }).click();
  await expect(dialog.getByLabel('Plan link (optional)')).toHaveValue('/api/plan');
  await dialog.getByRole('button', { name: 'Add to the list' }).click();

  const item = page.locator('.plan-row').filter({ hasText: 'Our Hug Plan document' });
  const link = item.getByRole('link', { name: 'Open our plan' });
  const href = await link.getAttribute('href');
  expect(href).toMatch(/^\/api\/plan\?token=[a-f0-9]+$/);

  // Without a member token neither the API route nor the built file is served.
  const unauthorized = await request.get('/api/plan', { failOnStatusCode: false });
  expect(unauthorized.status()).toBe(401);
  const staticFile = await request.get('/plan.html', { failOnStatusCode: false });
  expect(staticFile.status()).toBe(401);

  // A signed-in member opens the plan in a new tab; the page's script still runs under CSP.
  const [planPage] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  await expect(planPage).toHaveTitle('Hug Plan · Our Hong Kong 2027');
  await expect(planPage.getByRole('heading', { name: /Our Hong Kong/i })).toBeVisible();
  await expect(planPage.getByText('One trip · one application.')).toBeVisible();
  await planPage.locator('#documents .check input').first().click();
  await expect(planPage.locator('#count')).toHaveText('0 / 12 done · 1 in progress');

  // Home-screen PWA opens the plan in the same window, so a sticky Back control returns to the app.
  await planPage.setViewportSize({ width: 375, height: 812 });
  const back = planPage.getByRole('link', { name: 'Back to Kimmie', exact: true });
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('href', '/#journey');
  expect(await planPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await back.click();
  await expect(planPage.locator('.journey-page')).toBeVisible();
  await expect(planPage.getByRole('heading', { name: 'Our plans.' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('planner: a pinned plan stays simple until you opt into a counter, and can become Days to Hug', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openPreview(page);
  await openSection(page, /The Hug List/i);

  await page.getByRole('button', { name: 'Add a plan' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Our Hong Kong plan');
  await dialog.getByLabel('Target date (optional)').fill(localDateKeyOffset(7));
  await expect(dialog.getByLabel(/Show a countdown on Our day/i)).not.toBeChecked();
  await dialog.getByLabel(/Pin this plan to Our day/i).check();
  await dialog.getByRole('button', { name: 'Add to the list' }).click();

  const planItem = page.locator('.plan-row').filter({ hasText: 'Our Hong Kong plan' });
  await expect(planItem).toContainText('ON OUR DAY');
  await expect(planItem.getByRole('button', { name: 'Use as Days to Hug' })).toBeVisible();

  // A pinned plan without the opt-in shows as a plain plan — no counter, no progress bar —
  // and with no Days to Hug date it is the sole hero card (no empty "No date" widget).
  await openSection(page, /Our day/i);
  const card = page.locator('.active-plan-card');
  await expect(card).toContainText('Our Hong Kong plan');
  await expect(card).toHaveClass(/active-plan-card--rich/);
  await expect(page.locator('.next-hug-card')).toHaveCount(0);
  await expect(page.locator('.home-focus-grid--solo')).toBeVisible();
  await expect(card.locator('.active-plan-number')).toHaveCount(0);
  await expect(card.locator('.active-plan-progress')).toHaveCount(0);

  // Promote it to Days to Hug using its target date: the countdown hero appears beside the plan.
  await openSection(page, /The Hug List/i);
  await planItem.getByRole('button', { name: 'Use as Days to Hug' }).click();
  await expect(planItem).toContainText('On Days to Hug');
  await expect(planItem.getByRole('button', { name: 'Use as Days to Hug' })).toHaveCount(0);
  await openSection(page, /Our day/i);
  await expect(page.locator('.next-hug-card')).toBeVisible();
  await expect(page.locator('.home-focus-grid--solo')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Start the countdown' })).toHaveCount(0);
  await expect(page.locator('.hug-label')).toHaveText('Our Hong Kong plan');
  await expect(page.locator('.hug-date')).toHaveText(localDateKeyOffset(7).replace(/-/g, '.'));
  await expect(page.locator('.hug-headline')).toContainText('days until our next hug');
  await expect(card.locator('.active-plan-number')).toHaveCount(0);

  // Opting into the counter later shows Day X of Y on the dashboard.
  await openSection(page, /The Hug List/i);
  await planItem.getByRole('button', { name: 'Edit plan' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Show a countdown on Our day/i).check();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await openSection(page, /Our day/i);
  await expect(card.locator('.active-plan-number')).toHaveText('7');
  await expect(card).toContainText('to go');

  // A second dated plan can replace Days to Hug, but only after confirming.
  await openSection(page, /The Hug List/i);
  await page.getByRole('button', { name: 'Add a plan' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plan name').fill('Registry wedding');
  await dialog.getByLabel('Target date (optional)').fill(localDateKeyOffset(10));
  await dialog.getByRole('button', { name: 'Add to the list' }).click();
  const weddingItem = page.locator('.plan-row').filter({ hasText: 'Registry wedding' });

  page.once('dialog', (confirm) => confirm.dismiss());
  await weddingItem.getByRole('button', { name: 'Use as Days to Hug' }).click();
  await openSection(page, /Our day/i);
  await expect(page.locator('.hug-label')).toHaveText('Our Hong Kong plan');

  await openSection(page, /The Hug List/i);
  page.once('dialog', (confirm) => confirm.accept());
  await weddingItem.getByRole('button', { name: 'Use as Days to Hug' }).click();
  await expect(weddingItem).toContainText('On Days to Hug');
  await expect(planItem.locator('.plan-days-badge')).toHaveCount(0);
  await openSection(page, /Our day/i);
  await expect(page.locator('.hug-label')).toHaveText('Registry wedding');
  await expect(page.locator('.hug-date')).toHaveText(localDateKeyOffset(10).replace(/-/g, '.'));

  expect(errors).toEqual([]);
});
