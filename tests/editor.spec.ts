import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test.beforeEach(async ({ page }) => {
  await page.goto(pathToFileURL(process.cwd() + '/dist/index.html').href)
  await expect(page.getByText('Alpine Bloom')).toBeVisible()
})

async function newPattern(page: Page) {
  await page.getByTitle('My patterns').click()
  await page.getByText('New pattern').click()
  await page.getByLabel('Pattern name').fill('Test pattern')
  await page.getByLabel('Stitches').fill('12')
  await page.getByLabel('Rows').fill('10')
  await page.getByText('Create pattern').click()
  await expect(page.getByText('120 sts')).toBeVisible()
}

test('drawing, history, mirror, fill and local saving', async ({ page }) => {
  await newPattern(page)
  const sheet = page.locator('.sheet')
  await sheet.click({ position: { x: 10, y: 10 } })
  await expect(page.getByText('119 sts')).toBeVisible()
  await page.getByTitle('Undo').click()
  await expect(page.getByText('120 sts')).toBeVisible()
  await page.getByTitle('Redo').click()
  await page.getByRole('button', { name: 'Mirror horizontally' }).click()
  const box = (await sheet.boundingBox())!
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 10, box.y + box.height - 10, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByText('20 sts', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Fill' }).click()
  await page.getByText('Sage').click()
  await sheet.click()
  await expect(page.getByText('100 sts')).toBeVisible()
  await page.reload()
  await expect(page.getByText('100 sts')).toBeVisible()
  await page.getByTitle('My patterns').click()
  await page.getByText('Alpine Bloom').click()
  await expect(page.getByText('41 × 35')).toBeVisible()
})

test('custom yarn, resize, weave and both PNG downloads', async ({ page }) => {
  await page.getByTitle('Add yarn').click()
  await page.getByLabel('Yarn name').fill('Lilac')
  await page.getByLabel('Hex color').fill('#cc88ee')
  await page.locator('dialog').getByRole('button', { name: 'Add yarn' }).click()
  await page.locator('.sheet').click()
  await expect(page.getByText('1 st', { exact: true })).toBeVisible()
  await page.getByTitle('Resize grid').click()
  await page.getByLabel('Rows').fill('36')
  await page.getByText('Save changes').click()
  await page.getByText('Weave').click()
  await expect(page.getByLabel('Weave preview')).toBeVisible()
  for (const name of ['Chart with yarn key', 'Weave preview']) {
    await page.getByTitle('Export').click()
    const download = page.waitForEvent('download')
    await page.getByText(name).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.png$/)
    expect(await file.failure()).toBeNull()
  }
})

test('mobile touch and palette', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 375, height: 720 },
    hasTouch: true,
  })
  await page.goto(pathToFileURL(process.cwd() + '/dist/index.html').href)
  await page.getByTitle('Yarn palette').tap()
  await page.getByText('Blush').tap()
  await page.locator('.sheet').tap()
  await page.getByTitle('Yarn palette').tap()
  await expect(page.getByText('14 sts')).toBeVisible()
  await page.close()
})

test('grid size defines one repeat and strokes wrap across seams', async ({
  page,
}) => {
  await newPattern(page)
  const toggle = page.getByRole('switch', { name: 'Show repeats' })
  const sheet = page.locator('.sheet')
  const box = (await sheet.boundingBox())!
  await toggle.click()
  await expect(page.getByTitle('Resize grid')).toContainText('12 × 10')
  await expect(sheet).toHaveAttribute('data-repeat', 'true')
  expect(await sheet.boundingBox()).toEqual(box)
  await expect(page.getByText('120 sts')).toBeVisible()
  const unit = box.width / 12
  for (const [dx, dy] of [
    [-1, 0],
    [0, -1],
  ]) {
    const x = box.x + unit * (dx ? 0.5 : 3.5)
    const y = box.y + unit * (dy ? 0.5 : 3.5)
    await page.mouse.move(x + dx * unit, y + dy * unit)
    await page.mouse.down()
    await page.mouse.move(x, y)
    await page.mouse.up()
  }
  await expect(page.getByText('4 sts', { exact: true })).toBeVisible()
  await page.reload()
  await expect(toggle).toBeChecked()
  await page.getByRole('button', { name: 'Eyedropper' }).click()
  await page.mouse.click(box.x - unit * 0.5, box.y + 3.5 * unit)
  await expect(
    page.getByRole('button', { name: /Poppy/ }).first(),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Fill' }).click()
  await page.mouse.click(box.x - unit * 0.5, box.y - unit * 0.5)
  await expect(page.getByText('120 sts')).toBeVisible()
  await toggle.click()
  await page.getByTitle('Undo').click()
  await expect(toggle).not.toBeChecked()
  await expect(sheet).toHaveAttribute('data-repeat', 'false')
  await expect(page.getByText('4 sts', { exact: true })).toBeVisible()
  await page.reload()
  await expect(toggle).not.toBeChecked()
})

test('chart exports one grid and fabric exports a tiled sample', async ({
  page,
}) => {
  await newPattern(page)
  await page.getByRole('switch').click()
  for (const [label, width, height] of [
    ['Chart with yarn key', 560, 10 * 32 + 162 + 6 * 36],
    ['Knit preview', 36 * 48, 30 * 39],
  ] as const) {
    await page.getByTitle('Export').click()
    const download = page.waitForEvent('download')
    await page.getByText(label).click()
    const stream = await (await download).createReadStream()
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(chunk)
    const png = Buffer.concat(chunks)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
      width,
      height,
    ])
  }
})

test('wheel deltas accumulate and panning keeps repeated stitches aligned', async ({
  page,
}) => {
  await newPattern(page)
  await page.getByRole('switch').click()
  const sheet = page.locator('.sheet')
  const initial = (await sheet.boundingBox())!
  await page.locator('.stage').evaluate((stage) => {
    for (let i = 0; i < 20; i++)
      stage.dispatchEvent(
        new WheelEvent('wheel', { bubbles: true, deltaY: -5 }),
      )
  })
  await expect(page.getByTitle('Reset zoom')).toHaveText('110%')
  const box = (await sheet.boundingBox())!
  expect(box.width).toBeCloseTo(initial.width * 1.1, 0)
  await page.getByRole('button', { name: 'Pan', exact: true }).click()
  await page.mouse.move(box.x + 50, box.y + 50)
  await page.mouse.down()
  await page.mouse.move(box.x + 137, box.y + 18, { steps: 10 })
  await page.mouse.up()
  await expect
    .poll(async () => (await sheet.boundingBox())!.x)
    .toBeCloseTo(box.x + 87, 0)
  const moved = (await sheet.boundingBox())!
  expect(moved.y).toBeCloseTo(box.y - 32, 0)
  await page.getByRole('button', { name: 'Pencil' }).click()
  const x = moved.x - moved.width / 24,
    y = moved.y + moved.height / 20
  await page.mouse.click(x, y)
  await expect(page.getByText('1 st', { exact: true })).toBeVisible()
  await page.mouse.click(x + moved.width, y, { button: 'right' })
  await expect(page.getByText('120 sts')).toBeVisible()
  await page.getByTitle('Reset zoom').click()
  await expect(sheet).toHaveCSS('width', initial.width + 'px')
  expect((await sheet.boundingBox())!.x).toBeCloseTo(initial.x, 0)
})

test('maximum zoom keeps a viewport-sized canvas and aligned edits', async ({
  page,
}) => {
  await newPattern(page)
  await page.getByRole('switch').click()
  const viewport = page.locator('.stage canvas:visible')
  const size = () =>
    viewport.evaluate((c: HTMLCanvasElement) => [c.width, c.height])
  const initial = await size()
  await page.mouse.move(400, 350)
  await page.mouse.wheel(0, -9000)
  await expect(page.getByTitle('Reset zoom')).toHaveText('800%')
  await expect(page.getByTitle('Zoom in')).toBeDisabled()
  await page.getByRole('button', { name: 'Pan', exact: true }).click()
  await page.mouse.move(200, 350)
  await page.mouse.down()
  await page.mouse.move(680, 380, { steps: 12 })
  await page.mouse.up()
  expect(await size()).toEqual(initial)
  await page.getByRole('button', { name: 'Pencil' }).click()
  await page.mouse.click(450, 380)
  await expect(page.getByText('1 st', { exact: true })).toBeVisible()
  await expect.poll(() => pixelAt(page, 450, 380)).toEqual([223, 80, 60, 255])
})

// Read the composited result so both WebGL and Canvas 2D are covered.
async function pixelAt(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(image, 0, 0)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  }, png.toString('base64'))
}

test('WebGL recovers edits made during context loss', async ({ page }) => {
  const surface = page.locator('.surface')
  const gpu = page.locator('.gpuGrid')
  if (process.env.TEST_GPU)
    await expect(surface).toHaveAttribute('data-renderer', 'WebGL 2')
  test.skip(
    (await surface.getAttribute('data-renderer')) !== 'WebGL 2',
    'Hardware WebGL unavailable',
  )
  const extension = await gpu.evaluateHandle((c: HTMLCanvasElement) =>
    c.getContext('webgl2')!.getExtension('WEBGL_lose_context'),
  )
  await extension.evaluate((ext) => ext!.loseContext())
  await expect(surface).toHaveAttribute('data-renderer', 'Canvas 2D')
  const box = (await page.locator('.sheet').boundingBox())!
  const x = Math.floor(box.x + box.width / 82),
    y = Math.floor(box.y + box.height / 70)
  await page.mouse.click(x, y)
  await expect.poll(() => pixelAt(page, x, y)).toEqual([223, 80, 60, 255])
  await extension.evaluate((ext) => ext!.restoreContext())
  await expect(surface).toHaveAttribute('data-renderer', 'WebGL 2')
  await expect.poll(() => pixelAt(page, x, y)).toEqual([223, 80, 60, 255])
})

test('native axis labels follow stitches on high-density screens', async ({
  browser,
}) => {
  const page = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width: 1250, height: 800 },
  })
  await page.goto(pathToFileURL(process.cwd() + '/dist/index.html').href)
  const sheet = page.locator('.sheet')
  const column = sheet.locator('.axis.columns').getByText('20', { exact: true })
  const row = sheet.locator('.axis.rows').getByText('20', { exact: true })
  async function checkAlignment() {
    await expect(column).toBeVisible()
    await expect(row).toBeVisible()
    const box = (await sheet.boundingBox())!
    const x = (await column.boundingBox())!
    const y = (await row.boundingBox())!
    expect(
      Math.abs(x.x + x.width / 2 - box.x - (box.width * 21.5) / 41),
    ).toBeLessThan(1)
    expect(
      Math.abs(y.y + y.height / 2 - box.y - (box.height * 15.5) / 35),
    ).toBeLessThan(1)
  }
  await checkAlignment()
  await page.getByTitle('Zoom in').click()
  await expect(page.getByTitle('Reset zoom')).toHaveText('125%')
  await page.getByRole('button', { name: 'Pan', exact: true }).click()
  await page.mouse.move(400, 350)
  await page.mouse.down()
  await page.mouse.move(460, 400)
  await page.mouse.up()
  await checkAlignment()
  await page.getByTitle('Toggle grid').click()
  await expect(column).toBeHidden()
  await page.getByTitle('Toggle grid').click()
  await page.getByRole('switch').click()
  await expect(row).toBeHidden()
  await page.close()
})

test('cross-stitch preview uses bare cloth, repeats and exports', async ({
  page,
}) => {
  await newPattern(page)
  await page.getByRole('button', { name: 'Cross-stitch' }).click()
  const preview = page.locator('.thumbnail canvas')
  const sample = () =>
    preview.evaluate((c: HTMLCanvasElement) => {
      const ctx = c.getContext('2d')!
      const pixel = (x: number, y: number) => [
        ...ctx.getImageData(x, y, 1, 1).data,
      ]
      return [pixel(12, 12), pixel(12, 35), pixel(24, 5), pixel(60, 12)]
    })
  const cloth = await sample()
  await page.locator('.sheet').click({ position: { x: 10, y: 10 } })
  const stitched = await sample()
  expect(stitched[0]).not.toEqual(cloth[0])
  expect(stitched[1]).not.toEqual(cloth[1])
  expect(stitched.slice(2)).toEqual(cloth.slice(2))
  await page.getByRole('switch').click()
  await page.getByTitle('Expand preview').click()
  const expanded = page.locator('dialog').getByLabel('Cross-stitch preview')
  await expect(expanded).toHaveAttribute('width', String(36 * 48))
  await expect(expanded).toHaveAttribute('height', String(30 * 48))
  const expected = await expanded.evaluate(
    (c: HTMLCanvasElement) => c.toDataURL().split(',')[1],
  )
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByTitle('Export').click()
  const download = page.waitForEvent('download')
  await page.getByText('Cross-stitch preview · PNG').click()
  const stream = await (await download).createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk)
  expect(Buffer.concat(chunks).equals(Buffer.from(expected, 'base64'))).toBe(
    true,
  )
})
