import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { transform } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const site = new URL('../site/', import.meta.url)
const origin = 'https://alpina.test'
const executablePath = process.env.CHROME_PATH ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
const browser = await chromium.launch(executablePath ? { executablePath }
  : existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(origin + '/**', route => {
    const { pathname } = new URL(route.request().url())
    const file = pathname.endsWith('/') ? pathname + 'index.html' : pathname
    return route.fulfill({ path: fileURLToPath(new URL('.' + file, site)) })
  })
  const main = page.getByRole('main')
  // Hold the entry off the network while the server-rendered form is already visible.
  let resume
  const held = new Promise(resolve => { resume = resolve })
  const blockEntry = origin + '/assets/block-preview-*.js'
  await page.route(blockEntry, async route => { await held; await route.fallback() })
  await page.goto(origin + '/blocks/grid-studio/', { waitUntil: 'commit' })
  const language = main.getByLabel('Interface language')
  await page.locator('[data-block-preview][aria-busy="true"]').waitFor()
  assert.ok(await language.isDisabled())
  assert.ok(await main.getByLabel('Headline').isDisabled())
  const selecting = language.selectOption('it')
  resume()
  await selecting
  await main.getByLabel('Disposizione', { exact: true }).waitFor()
  assert.equal(await main.getAttribute('lang'), 'it')
  await page.unroute(blockEntry)
  async function open(slug, title) {
    await page.goto(origin + '/blocks/' + slug + '/')
    await main.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.equal(await main.count(), 1)
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }

  await open('login', 'Sign in')
  const password = main.getByLabel('Password', { exact: true })
  const email = main.getByLabel('Email address')
  const reveal = main.getByRole('button', { name: 'Show password' })
  assert.equal(await email.getAttribute('autocomplete'), 'username')
  assert.equal(await password.getAttribute('autocomplete'), 'current-password')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  await password.focus()
  await page.evaluate(() => navigator.clipboard.writeText('paste-permitted'))
  await page.keyboard.press('Control+v')
  assert.equal(await password.inputValue(), 'paste-permitted')
  await reveal.press('Enter')
  assert.equal(await password.getAttribute('type'), 'text')
  await main.getByRole('button', { name: 'Hide password' }).press('Enter')
  for (const control of [email, password, reveal, main.getByRole('button', { name: 'Sign in', exact: true })]) {
    await control.focus()
    const visible = await control.evaluate(el => {
      const { width, height, x, y } = el.getBoundingClientRect()
      return width >= 24 && height >= 24 && el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })
    assert.ok(visible, 'A focused sign-in control stays visible and meets the minimum target size')
  }
  await password.fill('invalid-preview-password')
  await main.getByRole('button', { name: 'Sign in', exact: true }).press('Enter')
  await main.getByRole('alert').waitFor()
  await password.fill('atelier-demo')
  await main.getByRole('button', { name: 'Sign in', exact: true }).press('Enter')
  await main.getByRole('heading', { name: 'Signed in' }).waitFor()
  assert.equal(await main.getByRole('link', { name: 'Continue to workspace' }).getAttribute('href'), '/blocks/dashboard/')

  await open('account-settings', 'Account settings')
  const fullName = main.getByLabel('Full name')
  const save = main.getByRole('button', { name: 'Save changes' })
  await fullName.fill('Anna Meier')
  await main.getByLabel('Preferred language').selectOption('it-CH')
  await save.click()
  await main.getByText('Changes saved.', { exact: true }).waitFor()
  assert.ok(await main.getByRole('heading', { name: 'Anna Meier' }).isVisible())
  await fullName.fill('Unsaved draft')
  await main.getByRole('button', { name: 'Discard changes' }).click()
  assert.equal(await fullName.inputValue(), 'Anna Meier')
  assert.ok(await save.isDisabled())

  await open('dashboard', 'Studio accounts')
  await main.getByLabel('Invoice status').selectOption('Open')
  const ledger = main.getByRole('table', { name: 'Invoices in the selected period' })
  assert.equal(await ledger.getByRole('row').count(), 3)
  await ledger.getByRole('button', { name: 'Amount' }).click()
  assert.deepEqual(await ledger.locator('tbody data').evaluateAll(nodes => nodes.map(node => node.value)), ['840', '2460'])
  await main.getByRole('searchbox').fill('Maison')
  assert.equal(await main.getByRole('status').innerText(), '1 matching invoice')

  await open('pricing', 'Studio pricing')
  const plan = main.getByRole('article', { name: 'Studio', exact: true })
  assert.equal(await plan.locator('data').getAttribute('value'), '49')
  await main.getByRole('button', { name: 'Annual' }).click()
  assert.equal(await plan.locator('data').getAttribute('value'), '490')
  const download = page.waitForEvent('download')
  await plan.getByRole('link', { name: 'Download Studio quote' }).click()
  const quote = await download
  assert.equal(quote.suggestedFilename(), 'studio-annual-quote.txt')
  assert.match(await readFile(await quote.path(), 'utf8'), /Billing interval: annual\nTotal per year: .*490/)
  await open('grid-studio', 'Grid studio')
  const cover = main.getByRole('region', { name: 'Composition preview' })
  assert.equal(await cover.locator('[data-field="title"] h2').evaluate(el => getComputedStyle(el).whiteSpace), 'pre-line')
  assert.equal(await cover.locator('[data-field="issue"]').evaluate(el => getComputedStyle(el).borderBlockStartWidth), '4px')
  await main.getByLabel('Layout', { exact: true }).selectOption('Index')
  const title = 'Studio «A» {"é"} & <B>'
  await main.getByLabel('Headline').fill(title)
  await main.getByRole('button', { name: 'Paper', exact: true }).click()
  const preview = main.getByRole('region', { name: 'Composition preview' })
  await preview.getByRole('heading', { name: title }).waitFor()
  await main.getByText('Edit grid areas', { exact: true }).click()
  const editor = main.getByRole('form', { name: 'Edit grid areas' })
  await editor.getByLabel('Small', { exact: true }).fill('title title\nissue')
  await editor.getByRole('button', { name: 'Apply grid' }).click()
  assert.match(await editor.getByRole('alert').innerText(), /equally wide/)
  assert.equal(await main.getByLabel('Layout', { exact: true }).inputValue(), 'Index')
  await editor.getByLabel('Small', { exact: true }).fill('series issue\ntitle title\nnote place')
  await editor.getByLabel('Medium').fill('')
  await editor.getByRole('button', { name: 'Apply grid' }).press('Enter')
  assert.equal(await editor.getByRole('status').innerText(), 'Layout applied.')
  assert.equal(await main.getByLabel('Layout', { exact: true }).inputValue(), 'Custom')
  await main.getByRole('switch', { name: 'Show grid' }).check()
  for (const [width, columns] of [[360, 2], [720, 2], [1080, 5]]) {
    await main.getByRole('button', { name: width + ' px' }).click()
    assert.equal(await preview.locator('.al-grid-guides i:visible').count(), columns)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const sourceDownload = page.waitForEvent('download')
  await main.getByRole('link', { name: 'Download React component' }).click()
  const file = await sourceDownload
  assert.equal(file.suggestedFilename(), 'Composition.tsx')
  const source = await readFile(await file.path(), 'utf8')
  await main.getByText('View React source', { exact: true }).click()
  assert.equal(await main.locator('pre code').textContent(), source)
  const results = fileURLToPath(new URL('../test-results/', import.meta.url))
  await mkdir(results, { recursive: true })
  const temp = await mkdtemp(path.join(results, 'composition-'))
  try {
    const module = path.join(temp, 'component.mjs')
    // A browser bundler consumes this CSS import. Bare Node renders the same TSX without it.
    const stylesheet = "import 'alpina-ui/styles.css'"
    assert.ok(source.split('\n').includes(stylesheet))
    await writeFile(module, (await transform(source.replace(stylesheet, ''), { loader: 'tsx', jsx: 'automatic', format: 'esm' })).code)
    const { default: Composition } = await import(pathToFileURL(module).href)
    const exported = renderToStaticMarkup(createElement(Composition))
    const same = await preview.evaluate((proof, html) => {
      const article = new DOMParser().parseFromString(html, 'text/html').querySelector('article')
      const shape = el => ({
        surface: el.dataset.surface, areas: ['s', 'm', 'l'].map(size =>
          el.firstElementChild.style.getPropertyValue('--al-areas-' + size)),
        fields: [...el.querySelectorAll('[data-field]')].map(field =>
          [field.dataset.field, field.dataset.rule, field.firstElementChild.dataset.role, field.textContent]),
      })
      return JSON.stringify(shape(article)) === JSON.stringify(shape(proof.querySelector('article')))
    }, exported)
    assert.ok(same, 'The downloaded React component reproduces the edited proof')
  } finally { await rm(temp, { recursive: true, force: true }) }
  await main.getByText('Save or open an editable project', { exact: true }).click()
  const saving = page.waitForEvent('download')
  await main.getByRole('link', { name: 'Save editable project' }).click()
  const saved = await saving
  assert.equal(saved.suggestedFilename(), 'composition.alpina.json')
  const data = await readFile(await saved.path())
  await page.reload()
  await main.getByText('Save or open an editable project', { exact: true }).click()
  const upload = main.getByLabel('Open project file')
  const uploadProject = buffer => upload.setInputFiles({ name: 'draft.json', mimeType: 'application/json', buffer })
  await uploadProject(data)
  await preview.getByRole('heading', { name: title }).waitFor()
  assert.equal(await main.getByLabel('Layout', { exact: true }).inputValue(), 'Custom')
  await uploadProject(Buffer.from('{"version":42}'))
  await main.getByRole('alert').waitFor()
  assert.equal(await main.getByLabel('Headline').inputValue(), title)
  await main.getByLabel('Interface language').selectOption('it')
  assert.equal(await main.getAttribute('lang'), 'it')
  assert.equal(await main.getByLabel('Titolo').inputValue(), title)
  assert.equal(await main.getByLabel('Disposizione', { exact: true }).inputValue(), 'Custom')
  assert.ok(await main.getByRole('link', { name: 'Scarica componente React' }).isVisible())
  assert.match(await main.getByRole('alert').innerText(), /Scegli un file/)
  await main.getByText('Personalizza le celle della griglia', { exact: true }).click()
  await main.getByLabel('Piccola', { exact: true }).fill('title')
  await main.getByRole('button', { name: 'Applica griglia' }).click()
  assert.match(await main.getByRole('form').getByRole('alert').innerText(), /Ogni riga/)
  assert.deepEqual(errors, [])
  console.log('Verified mobile blocks, editable grid areas and the downloaded React composition.')
} finally {
  await browser.close()
}
