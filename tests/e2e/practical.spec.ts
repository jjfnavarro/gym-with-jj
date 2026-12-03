import { test, expect, type Page } from '@playwright/test';
import { createId, newSession } from '@gym/shared';
test.use({ reducedMotion: 'reduce' });

async function openApp(page: Page) {
  await page.context().addCookies([
    {
      name: 'gym_session',
      value: process.env.E2E_SESSION_TOKEN!,
      url: process.env.E2E_BASE_URL ?? 'http://localhost:4173',
      httpOnly: true,
      sameSite: 'Strict',
    },
  ]);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
}
async function headers(page: Page) {
  return {
    Origin: new URL(page.url()).origin,
    'X-CSRF-Token': (await (await page.request.get('/api/auth/me')).json()).csrfToken,
  };
}

test('chooses and edits alternatives, reorders cards, and deletes a pending completed workout', async ({
  page,
}) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Start new workout', exact: true }).click();
  await page.getByRole('button', { name: /^01 Upper A/ }).click();
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  await expect(page).toHaveURL(/\/session\/[\da-f-]+$/);
  const sessionId = page.url().split('/session/')[1]!;
  let card = page.locator('.live-exercise').first();
  const phoneViewport = page.viewportSize()!;
  if (phoneViewport.width < 700) {
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ ...phoneViewport, width });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      const grip = await card.getByRole('button', { name: /^Reorder / }).boundingBox();
      expect(grip!.width).toBeGreaterThanOrEqual(44);
      expect(grip!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize(phoneViewport);
  }
  await expect(card.getByText('Alternative: Incline Smith Press', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Use alternative', exact: true }).click();
  await expect(
    card.getByRole('heading', { name: 'Incline Smith Press', exact: true }),
  ).toBeVisible();
  await card
    .getByRole('button', { name: 'Edit sets for Incline Smith Press', exact: true })
    .click();
  await card.getByLabel('Exercise name', { exact: true }).fill('Busy gym chest press');
  await card.getByRole('combobox', { name: 'Equipment', exact: true }).selectOption('Machine');
  await card.getByRole('button', { name: 'Save exercise', exact: true }).click();
  await expect(
    card.getByRole('heading', { name: 'Busy gym chest press', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Complete Pull-ups set 1', exact: true }).click();
  await expect(
    page.locator('.live-exercise').first().getByRole('heading', { name: 'Pull-ups', exact: true }),
  ).toBeVisible();
  const handle = page.getByRole('button', { name: 'Reorder Busy gym chest press', exact: true });
  const keyboardTarget = (await page.locator('.live-exercise').nth(2).getAttribute('id'))!.replace(
    'exercise-',
    '',
  );
  await handle.focus();
  await handle.press('Space');
  await expect(handle).toHaveAttribute('aria-pressed', 'true');
  await handle.press('ArrowDown');
  await expect
    .poll(() =>
      handle.evaluate(
        (element) => new DOMMatrix(getComputedStyle(element.closest('section')!).transform).m42,
      ),
    )
    .toBeGreaterThan(0);
  await expect(
    page.getByRole('status').filter({ hasText: `was moved over droppable area ${keyboardTarget}` }),
  ).toHaveCount(1);
  await handle.press('Space');
  await expect(
    page
      .locator('.live-exercise')
      .nth(2)
      .getByRole('heading', { name: 'Busy gym chest press', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page
      .locator('.live-exercise')
      .nth(2)
      .getByRole('heading', { name: 'Busy gym chest press', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.app-layout')).toHaveAttribute('data-sync-state', 'synced');
  const saved = (await (await page.request.get('/api/bootstrap')).json()).sessions.find(
    (entry: { id: string }) => entry.id === sessionId,
  );
  expect(saved.exercises[2]).toMatchObject({
    name: 'Busy gym chest press',
    plannedName: 'Incline Dumbbell Press',
    equipment: 'Machine',
  });
  // Exercise the pointer sensor as well as keyboard ordering. Use a taller
  // viewport so the adjacent cards are visible without simulated auto-scroll.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ ...viewport, height: 2400 });
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const position of [1, 2]) {
    const active = handle.locator('xpath=ancestor::section');
    const target = page.locator('.live-exercise').nth(position);
    const targetId = (await target.getAttribute('id'))!.replace('exercise-', '');
    const sourceBox = (await active.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    const grip = (await handle.boundingBox())!;
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 12);
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(
      x,
      y + targetBox.y + targetBox.height / 2 - sourceBox.y - sourceBox.height / 2,
      { steps: 20 },
    );
    await expect(
      page.getByRole('status').filter({ hasText: `was moved over droppable area ${targetId}` }),
    ).toHaveCount(1);
    await page.mouse.up();
    await expect(
      page.locator('.live-exercise').nth(position).getByRole('heading', {
        name: 'Busy gym chest press',
        exact: true,
      }),
    ).toBeVisible();
  }
  await page.setViewportSize(viewport);
  let rejectFinish = true;
  await page.route('**/api/sessions/sync', async (route) => {
    if (rejectFinish && route.request().postDataJSON().session.status === 'completed')
      await route.fulfill({
        status: 503,
        json: { error: 'Simulated temporary connection failure' },
      });
    else await route.continue();
  });
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workout completed', exact: true })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Delete workout', exact: true });
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect(
    page.getByRole('dialog', { name: 'Delete this workout?', exact: true }),
  ).toBeVisible();
  rejectFinish = false;
  await page
    .getByRole('dialog', { name: 'Delete this workout?', exact: true })
    .getByRole('button', { name: 'Confirm', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  expect(
    (await (await page.request.get('/api/bootstrap')).json()).sessions.some(
      (entry: { id: string }) => entry.id === sessionId,
    ),
  ).toBe(false);
});

test('shows strength direction from completed sets and saves weekly body check-ins', async ({
  page,
}) => {
  await openApp(page);
  const bootstrap = await (await page.request.get('/api/bootstrap')).json();
  const originalSettings = bootstrap.settings;
  const authHeaders = await headers(page);
  const created: Array<{ id: string; version: number }> = [];
  const exerciseId = createId();
  for (const [days, weight] of [
    [14, 20],
    [7, 25],
  ]) {
    const session = newSession(
      bootstrap.splits[0],
      bootstrap.splits[0].days.find((day: { isRest: boolean }) => !day.isRest),
      bootstrap.exercises,
      [],
      'kg',
    );
    session.startedAt = new Date(Date.now() - days! * 86400000 - 3600000).toISOString();
    session.finishedAt = new Date(Date.now() - days! * 86400000).toISOString();
    session.status = 'completed';
    session.exercises = [session.exercises[0]!];
    session.exercises[0]!.exerciseId = exerciseId;
    session.exercises[0]!.name = 'Progress test press';
    session.exercises[0]!.sets[0] = {
      ...session.exercises[0]!.sets[0]!,
      completed: true,
      weightKg: weight!,
      reps: 10,
    };
    const response = await page.request.post('/api/sessions/sync', {
      headers: authHeaders,
      data: { session, baseVersion: 0, mutationId: createId() },
    });
    expect(response.status()).toBe(200);
    created.push(await response.json());
  }
  const priorDate = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const priorId = createId();
  expect(
    (
      await page.request.put('/api/body-check-ins', {
        headers: authHeaders,
        data: { id: priorId, date: priorDate, weightKg: 80 },
      })
    ).status(),
  ).toBe(200);
  try {
    await page.goto('/progress');
    await page
      .getByRole('combobox', { name: 'Choose progress exercise' })
      .selectOption({ label: 'Progress test press · Dumbbell · external' });
    await expect(
      page.getByRole('heading', { name: 'Estimated strength up', exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/\+25.0% versus your previous workout/)).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Body weight (kg)', exact: true }).fill('79.5');
    await page
      .getByRole('combobox', {
        name: 'How does your physique look to you this week? (optional)',
        exact: true,
      })
      .selectOption('more-defined');
    await page.getByRole('button', { name: /^(Save|Update) check-in$/ }).click();
    await expect(page.getByText('Checked in this week', { exact: true })).toBeVisible();
    await expect(page.getByText(/Weekly average down: -0.5 kg/)).toBeVisible();
    await page.reload();
    await expect(page.locator('.body-weight-result strong')).toHaveText('79.5 kg');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: '.local/progress-mobile-review.png', fullPage: true });
    expect(
      (
        await page.request.put('/api/settings', {
          headers: authHeaders,
          data: { ...originalSettings, unit: 'lb' },
        })
      ).status(),
    ).toBe(200);
    await page.reload();
    await expect(page.locator('.body-weight-result strong')).toHaveText('175.27 lb');
    await page.goto('/history');
    const row = page
      .locator('.history-entry')
      .filter({ has: page.locator(`a[href="/history/${created[0]!.id}"]`) });
    await row.getByRole('button', { name: 'Delete workout', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Delete this workout?', exact: true })
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await expect(row).toHaveCount(0);
  } finally {
    await page.request.put('/api/settings', { headers: authHeaders, data: originalSettings });
    const current = await (await page.request.get('/api/bootstrap')).json();
    for (const entry of current.bodyCheckIns)
      await page.request.delete(`/api/body-check-ins/${entry.id}`, { headers: authHeaders });
    for (const entry of created)
      await page.request.delete(`/api/sessions/${entry.id}`, {
        headers: authHeaders,
        data: { version: entry.version },
      });
  }
});

test('never replays an expired alarm on opening or navigating the app', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: boolean[] = [];
    Object.assign(window, { alarmCalls: calls });
    class QuietAudio {
      loop = false;
      currentTime = 0;
      volume = 1;
      preload = '';
      setAttribute() {}
      pause() {}
      load() {}
      async play() {
        calls.push(this.loop);
      }
    }
    Object.defineProperty(window, 'Audio', { value: QuietAudio });
    localStorage.setItem(
      'jj-timer',
      JSON.stringify({
        endAt: Date.now() - 60000,
        durationMs: 90000,
        remainingMs: 90000,
        exerciseName: 'Old rest',
        done: false,
        kind: 'set',
        nextExerciseId: null,
      }),
    );
  });
  await openApp(page);
  await expect(page.getByRole('alertdialog', { name: 'Rest complete' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).last().click();
  await page.getByRole('link', { name: 'Home', exact: true }).last().click();
  await page.reload();
  await expect(page.getByRole('alertdialog', { name: 'Rest complete' })).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { alarmCalls: boolean[] }).alarmCalls),
  ).toEqual([]);
  // A suspended page may resume just after zero. It must stay quiet even when
  // the deadline is recent enough to pass the foreground timing guard.
  await page.evaluate(() => {
    const value = JSON.stringify({
      endAt: Date.now() + 600,
      durationMs: 600,
      remainingMs: 600,
      exerciseName: 'Hidden rest',
      done: false,
      kind: 'set',
      nextExerciseId: null,
    });
    window.dispatchEvent(new StorageEvent('storage', { key: 'jj-timer', newValue: value }));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('alertdialog', { name: 'Rest complete' })).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as unknown as { alarmCalls: boolean[] }).alarmCalls),
  ).toEqual([]);
});
