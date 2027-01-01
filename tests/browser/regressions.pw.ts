import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function pixelPng(page: Page, rgba: [number, number, number, number]) {
  const data = await page.evaluate((color) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(color), 1, 1), 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  }, rgba);
  return Buffer.from(data, 'base64');
}

test('transparent B does not inherit A in the difference or its background', async ({ page }) => {
  await page.goto('/');
  const a = await pixelPng(page, [255, 0, 0, 255]);
  const b = await pixelPng(page, [0, 0, 0, 0]);
  await page.locator('input[type=file]').setInputFiles([{name:'red.png',mimeType:'image/png',buffer:a}, {name:'clear.png',mimeType:'image/png',buffer:b}]);
  await page.getByRole('button', {name:'Compare', exact:true}).click();
  await page.getByRole('button', {name:'Difference', exact:true}).click();
  const canvas = page.locator('canvas[aria-label="Pixel difference visualization"]');
  const sample = () => canvas.evaluate((el: HTMLCanvasElement) => [...el.getContext('2d')!.getImageData(0,0,1,1).data]);
  await expect.poll(sample).toEqual([255, 255, 255, 255]);
  const opacity = page.getByRole('slider', {name:/Difference opacity/});
  await opacity.focus(); await page.keyboard.press('Home');
  await expect.poll(sample).toEqual([0, 0, 0, 0]);
});

test('finishing an import after the selected photo is removed selects the remaining photo', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLImageElement.prototype.decode;
    let count = 0;
    HTMLImageElement.prototype.decode = function () {
      count++;
      if (count === 2) return new Promise<void>(resolve => { (window as any).finishDecode = () => { void original.call(this).then(resolve); }; });
      return original.call(this);
    };
  });
  await page.goto('/');
  const file = 'tests/fixtures/original.png';
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByRole('button', {name:'Remove original.png'})).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({name:'second.png',mimeType:'image/png',buffer:await readFile(file)});
  await expect.poll(() => page.evaluate(() => typeof (window as any).finishDecode)).toBe('function');
  await page.getByRole('button', {name:'Remove original.png'}).click();
  await page.evaluate(() => (window as any).finishDecode());
  await expect(page.locator('.stage img')).toHaveAttribute('alt', 'second.png');
  await expect(page.getByText('Your photos, your call.')).toHaveCount(0);
});

test('a second picker selection waits for the first decode and is imported in order', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLImageElement.prototype.decode;
    let first = true;
    HTMLImageElement.prototype.decode = function () {
      if (first) {
        first = false;
        return new Promise<void>((resolve, reject) => { (window as any).finishFirstDecode = () => { void original.call(this).then(resolve, reject); }; });
      }
      return original.call(this);
    };
  });
  await page.goto('/');
  const data = await readFile('tests/fixtures/original.png');
  await page.locator('input[type=file]').setInputFiles({name:'first.png',mimeType:'image/png',buffer:data});
  await expect.poll(() => page.evaluate(() => typeof (window as any).finishFirstDecode)).toBe('function');
  await expect(page.getByRole('status')).toHaveText('Importing selected photos…');
  await page.locator('input[type=file]').setInputFiles({name:'second.png',mimeType:'image/png',buffer:data});
  await page.locator('input[type=file]').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('unsupported')});
  await page.locator('input[type=file]').setInputFiles({name:'corrupt.png',mimeType:'image/png',buffer:Buffer.from('not a PNG')});
  await page.locator('input[type=file]').setInputFiles({name:'third.png',mimeType:'image/png',buffer:data});
  await page.evaluate(() => (window as any).finishFirstDecode());
  await expect(page.getByRole('button', {name:'Remove first.png'})).toBeVisible();
  await expect(page.getByRole('button', {name:'Remove second.png'})).toBeVisible();
  await expect(page.getByRole('button', {name:'Remove third.png'})).toBeVisible();
  await expect(page.locator('.card strong')).toHaveText(['first.png', 'second.png', 'third.png']);
  await expect(page.getByRole('alert')).toContainText('bad.txt: unsupported format');
  await expect(page.getByRole('alert')).toContainText('corrupt.png: could not decode');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('comparison pan stays in Compare and cannot hide Select or Inspect photos', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(['tests/fixtures/original.png', 'tests/fixtures/altered.png']);
  await page.getByRole('button', {name:'Compare', exact:true}).click();
  await page.getByRole('slider', {name:/Zoom/}).focus();
  await page.keyboard.press('End');
  const pan = page.getByRole('button', {name:'Pan ←'});
  await pan.focus();
  for (let i=0; i<30; i++) await page.keyboard.press('Enter');
  const compareImage = page.locator('.stage img').first();
  await expect(compareImage).toHaveAttribute('style', /translate\(600px, 0px\) scale\(4\)/);
  for (const mode of ['Select', 'Inspect']) {
    await page.getByRole('button', {name:mode, exact:true}).click();
    const image = page.locator('.stage img');
    await expect(image).toHaveCSS('transform', 'none');
    await expect(page.locator('.stage')).toHaveCSS('touch-action', 'auto');
  }
  await page.getByRole('button', {name:'Compare', exact:true}).click();
  await expect(page.locator('.stage img').first()).toHaveAttribute('style', /translate\(600px, 0px\) scale\(4\)/);
});

test('WebP metadata shows an unsupported state while the file remains available to compare and inspect', async ({ page }) => {
  await page.goto('/');
  const webp = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 2; return c.toDataURL('image/webp').split(',')[1]; });
  await page.locator('input[type=file]').setInputFiles({name:'sample.webp',mimeType:'image/webp',buffer:Buffer.from(webp, 'base64')});
  await page.getByRole('button', {name:'Inspect', exact:true}).click();
  await expect(page.getByText('Metadata inspection is not supported for WebP files.')).toBeVisible();
  await expect(page.getByRole('button', {name:'Check Content Credentials'})).toBeVisible();
  await expect(page.getByText('Metadata could not be parsed.')).toHaveCount(0);
});

test('keyboard focus stays on the Content Credentials control during and after a check', async ({ page }) => {
  let releaseWasm!: () => void;
  const wasmGate = new Promise<void>(resolve => { releaseWasm = resolve; });
  await page.route('**/*.wasm', async route => { await wasmGate; await route.continue(); });
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/original.png');
  await page.getByRole('button', {name:'Inspect', exact:true}).click();
  const section = page.getByRole('region', {name:'Content Credentials'});
  const status = section.getByRole('status');
  await expect(status).toHaveText('');
  const statusElement = await status.elementHandle();
  expect(statusElement).not.toBeNull();
  const check = page.getByRole('button', {name:'Check Content Credentials'});
  await expect(check).toHaveAttribute('aria-disabled', 'false');
  await check.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Checking Content Credentials…');
  expect(await status.evaluate((node, original) => node === original, statusElement)).toBe(true);
  await expect(page.getByRole('button', {name:'Checking Content Credentials…'})).toBeFocused();
  await expect(page.getByRole('button', {name:'Checking Content Credentials…'})).toHaveAttribute('aria-disabled', 'true');
  releaseWasm();
  await expect(status).toHaveText('No embedded manifest found. Remote manifests were not checked.', {timeout:30000});
  expect(await status.evaluate((node, original) => node === original, statusElement)).toBe(true);
  await expect(page.getByRole('button', {name:'Check again'})).toBeFocused();
  await expect(page.getByRole('button', {name:'Check again'})).toHaveAttribute('aria-disabled', 'false');
});

test('C2PA verifies fixture integrity without requesting another origin', async ({ page }) => {
  const external: string[] = [];
  page.context().on('request', request => { if (!request.url().startsWith('http://127.0.0.1:4175/') || request.method() !== 'GET') external.push(`${request.method()} ${request.url()}`); });
  await page.context().route('**/*', route => route.request().url().startsWith('http://127.0.0.1:4175/') && route.request().method() === 'GET' ? route.continue() : route.abort());
  await page.goto('/');
  const valid = await readFile('tests/fixtures/c2pa-valid.jpg');
  const invalid = Buffer.concat([valid.subarray(0, -2), Buffer.from('fffe00045859', 'hex'), valid.subarray(-2)]);
  await page.locator('input[type=file]').setInputFiles([{name:'signed.jpg',mimeType:'image/jpeg',buffer:valid}, {name:'altered.jpg',mimeType:'image/jpeg',buffer:invalid}, {name:'remote-c2pa.png',mimeType:'image/png',buffer:await readFile('tests/fixtures/remote-c2pa.png')}]);
  await page.getByRole('button', {name:'Inspect', exact:true}).click();
  await page.getByRole('button', {name:'Check Content Credentials'}).click();
  await expect(page.getByText('Manifest present. Signature and content binding passed the local integrity check. Signer trust is unknown.')).toBeVisible({timeout:30000});
  await page.getByRole('button', {name:'Assign altered.jpg as A'}).click();
  await page.getByRole('button', {name:'Check Content Credentials'}).click();
  await expect(page.getByText('Manifest present. Signature or content binding failed the local integrity check. Signer trust is unknown.')).toBeVisible({timeout:30000});
  await page.getByRole('button', {name:'Assign remote-c2pa.png as A'}).click();
  await page.getByRole('button', {name:'Check Content Credentials'}).click();
  await expect(page.getByText('A remote manifest was referenced but not fetched. Integrity and signer trust are unknown.')).toBeVisible({timeout:30000});
  expect(external).toEqual([]);
});

test('active controls are exposed and inactive stages allow touch scrolling', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(['tests/fixtures/original.png', 'tests/fixtures/altered.png']);
  await expect(page.getByRole('button', {name:'Select', exact:true})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', {name:'Assign original.png as A'})).toHaveAttribute('aria-pressed', 'true');
  const stage = page.locator('.stage');
  await expect(stage).toHaveCSS('touch-action', 'auto');
  await page.getByRole('button', {name:'Compare', exact:true}).click();
  await expect(page.getByRole('button', {name:'Compare', exact:true})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', {name:'Slider', exact:true})).toHaveAttribute('aria-pressed', 'true');
  await expect(stage).toHaveCSS('touch-action', 'none');
  await page.getByRole('button', {name:'Side by side'}).click();
  await expect(stage).toHaveCSS('touch-action', 'auto');
  await page.getByRole('button', {name:'Inspect', exact:true}).click();
  await expect(stage).toHaveCSS('touch-action', 'auto');
});
