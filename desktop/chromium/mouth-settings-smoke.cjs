const assert = require('node:assert/strict');

async function checkMouthSettings(page) {
  await page.getByRole('button', { name: 'Tracking', exact: true }).click();
  const section = page.getByRole('button', { name: 'Mouth & Faces', exact: true });
  if (await section.getAttribute('aria-expanded') === 'false') await section.click();

  async function choose(label, name) {
    const field = page.getByRole('combobox', { name: label, exact: true });
    await field.scrollIntoViewIfNeeded();
    const widget = await field.locator('..').boundingBox();
    const control = await field.boundingBox();
    assert.ok(control.height >= widget.height - 1, label + ' must fill its visible row');
    await field.click({ position: { x: 8, y: control.height - 3 } });
    await field.getByRole('option', { name, exact: true }).click();
    assert.equal(await field.inputValue(), name);
  }

  await choose('Source', 'face');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('mc-vtuber:settings:v1'))?.mouth?.mouthSource === 'face');
  const microphone = page.getByRole('combobox', { name: 'Microphone', exact: true });
  const devices = await microphone.locator('option').allTextContents();
  await choose('Microphone', devices.at(-1));
  await choose('Microphone', 'Default');
  await page.getByRole('button', { name: 'Edit 8×8 Faces...', exact: true }).click();
  await page.getByRole('dialog', { name: '8×8 Face Editor' }).getByRole('button', { name: 'Talking', exact: true }).click();
  await page.getByRole('button', { name: 'Close face editor', exact: true }).click();
}

module.exports = { checkMouthSettings };
