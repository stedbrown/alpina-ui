import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { build } from 'esbuild'
import ts from 'typescript'
import { execSync } from 'node:child_process'
import { scannerNotices } from './scanner-codecs.mjs'
import { buildApiReference } from './api-reference.mjs'
import { readDirectorySources } from './directory-sources.mjs'
import { deploymentLinks, siteUrl } from './site-config.mjs'
import { appearanceHead, buildWebsite, renderGuide, siteGrid } from './site.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const outputDir = path.resolve(process.env.ALPINA_SITE_OUTPUT ?? 'site')
const guides = {}
const componentGuidance = JSON.parse(await readFile('docs/component-guidance.json', 'utf8'))
const packageVersion = JSON.parse(await readFile('package.json', 'utf8')).version
const guideManifest = JSON.parse(await readFile('cli/public-guides.json', 'utf8')).filter(guide => !guide.route)
  .map(guide => guide.id === 'migrate-1-0' && !packageVersion.startsWith('1.0.0-') ? { ...guide, navigation: undefined } : guide)
const redirects = JSON.parse(await readFile('vercel.json', 'utf8')).redirects
// An incremental build may still contain the HTML and Markdown from an older release.
for (const { source } of redirects) {
  const retired = /^\/reference\/[a-z0-9-]+\.md$/.test(source) ? source.slice(1)
    : /^\/(docs\/guides\/[a-z0-9-]+|releases\/\d+(?:\.\d+)*)\/?$/.test(source) ? path.join(source.slice(1), 'index.html') : undefined
  if (retired) await rm(path.join(outputDir, retired), { force: true })
}
const guideAliases = Object.fromEntries(redirects.filter(rule => rule.source.startsWith('/docs/guides/')).map(rule => [rule.source.split('/')[3], rule.destination]))
const guideFiles = Object.fromEntries(guideManifest.flatMap(({ id, file, languages = [] }) => [
  [id, 'docs/' + file], ...languages.map(language => [id + '/' + language, 'docs/' + language + '/' + file]),
]))
for (const [key, file] of Object.entries(guideFiles)) {
  let markdown = await readFile(file, 'utf8')
  if (key === 'beta-review') {
    // Keep pending recommendations visible until the maintainer records the decisions.
    // The review file itself stays in the repository, outside the package and MCP.
    const review = await readFile('docs/beta-review.md', 'utf8')
    const table = review.split(/\r?\n/).filter(line => line.startsWith('|')).join('\n')
    markdown += '\n\n## Proposed status by component\n\n' + table
  }
  guides[key] = await renderGuide(markdown)
}

const directoryStory = await renderGuide(await readFile('docs/directory.md', 'utf8'))
const offlineGuides = Object.fromEntries(Object.entries(guides).map(([key, html]) => [key,
  html.replace(/href="([^"]*)\/docs\/(components|guides)\/([\w-]+)\/"/g, (link, origin, section, slug) =>
    origin === siteUrl ? 'href="#' + (section === 'guides' ? 'guide/' : '') + slug + '"' : link),
]))

// Export the source of the actual demo shown for each component, with the imports it uses.
const brandMark = 'data:image/svg+xml;base64,' + (await readFile('web/assets/logo.svg')).toString('base64')
const sources = {}
for (const file of [
  ...['elements-v3', 'actions-v3', 'workflows-v3', 'portal-v3'].map(
    (name) => 'catalog/' + name + '.tsx',
  ),
  'catalog/stack-example.tsx',
  'catalog/icon-example.tsx',
  'catalog/payment-examples.tsx',
  'catalog/composition-examples.tsx',
  'catalog/demos.tsx',
  'catalog/address-example.tsx',
  'catalog/design-examples.tsx',
  'catalog/data-examples.tsx',
]) {
  const source = ts.createSourceFile(
    file,
    await readFile(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const imports = source.statements.filter(ts.isImportDeclaration)
  for (const stmt of source.statements.filter(ts.isFunctionDeclaration)) {
    if (!stmt.name || !stmt.name.text.endsWith('Example')) continue
    const names = new Set()
    function visit(node) {
      if (ts.isIdentifier(node)) names.add(node.text)
      ts.forEachChild(node, visit)
    }
    visit(stmt)
    const used = []
    for (const declaration of imports) {
      const parts = (declaration.importClause?.namedBindings?.elements ?? [])
        .filter((el) => names.has(el.name.text))
        .map((el) => (el.isTypeOnly ? 'type ' : '') + el.name.text)
      if (parts.length)
        used.push(
          'import { ' +
            parts.join(', ') +
            ' } from "' +
            (declaration.moduleSpecifier.text === 'react' ? 'react' : 'alpina-ui') +
            '"',
        )
    }
    used.push('import "alpina-ui/styles.css"')
    sources[stmt.name.text] = '"use client"\n\n' + used.join('\n') + '\n\n' + stmt.getText(source)
  }
}
const registry = JSON.parse(await readFile('registry.json', 'utf8'))
const licenseFile = 'ALPINA-LICENSE.txt'
const license = await readFile('LICENSE', 'utf8')
const componentFiles = Object.fromEntries(
  registry.items.map((item) => [
    item.name,
    [item.entry, ...item.files.filter((file) => file !== item.entry), licenseFile],
  ]),
)
const sourceFiles = Object.fromEntries(
  await Promise.all(
    [...new Set(Object.values(componentFiles).flat())].map(async (file) => [
      file,
      file === licenseFile ? license : await readFile('src/' + file, 'utf8'),
    ]),
  ),
)
if (Object.keys(sources).length !== registry.items.length)
  throw new Error('The example count does not match the component registry')
const apiReference = await buildApiReference()
const directorySources = (await readDirectorySources()).map(file => file.path.endsWith('.md')
  ? { ...file, content: deploymentLinks(file.content) } : file)
await mkdir(outputDir, { recursive: true })
const archiveName = 'alpina-ui-' + registry.version + '.tgz'
if (process.argv.includes('--release-package')) {
  // Build hosts can produce different tar headers for identical package contents.
  // Serve the exact release bytes pinned by the standalone example's lockfile.
  const directory = 'recipes/rubrica/'
  const archive = await readFile(directory + 'vendor/' + archiveName)
  const lock = JSON.parse(await readFile(directory + 'package-lock.json', 'utf8'))
  const expected = lock.packages['node_modules/alpina-ui']
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
  if (expected.version !== registry.version || expected.integrity !== integrity)
    throw new Error('The release package does not match the address book lockfile.')
  await writeFile(path.join(outputDir, archiveName), archive)
  // Preserve installation URLs for projects pinned to earlier releases.
  for (const previous of ['alpina-ui-0.6.0.tgz', 'alpina-ui-0.7.0.tgz', 'alpina-ui-0.7.1.tgz', 'alpina-ui-0.8.0.tgz', 'alpina-ui-0.9.0.tgz', 'alpina-ui-0.10.0.tgz', 'alpina-ui-0.11.0.tgz', 'alpina-ui-0.12.0.tgz', 'alpina-ui-0.13.0.tgz', 'alpina-ui-0.14.0.tgz', 'alpina-ui-1.0.0-rc.1.tgz', 'alpina-ui-1.0.0-rc.2.tgz', 'alpina-ui-1.0.0-rc.3.tgz', 'alpina-ui-1.0.0-rc.4.tgz', 'alpina-ui-1.0.0-rc.5.tgz', 'alpina-ui-1.0.0-rc.6.tgz', 'alpina-ui-1.0.0-rc.7.tgz']) {
    const bytes = await readFile(directory + 'vendor/' + previous)
    await writeFile(path.join(outputDir, previous), bytes)
    await writeFile(path.join(outputDir, previous + '.sha512'), createHash('sha512').update(bytes).digest('hex') + '  ' + previous + '\n')
  }
} else {
  execSync('npm pack --ignore-scripts --silent', { stdio: 'pipe', env: { ...process.env, npm_config_pack_destination: outputDir } })
}
const archive = await readFile(path.join(outputDir, archiveName))
await writeFile(path.join(outputDir, archiveName + '.sha512'), createHash('sha512').update(archive).digest('hex') + '  ' + archiveName + '\n')
const release = {
  name: archiveName,
  bytes: archive.length,
  data: 'data:application/gzip;base64,' + archive.toString('base64'),
}
const catalogOptions = offline => ({
  entryPoints: ['catalog/app.tsx'],
  // The portal and the independently installable recipe share one React dispatcher.
  alias: { react: fileURLToPath(new URL('../node_modules/react', import.meta.url)) },
  outdir: path.join(outputDir, 'assets'),
  bundle: true,
  jsx: 'automatic',
  write: false,
  minify: true,
  platform: 'browser',
  conditions: ['alpina-postal-chunk', 'alpina-scanner-chunk'],
  target: ['es2022'],
  format: offline ? 'iife' : 'esm',
  splitting: !offline,
  chunkNames: '[name]-[hash]',
  legalComments: 'inline',
  charset: 'utf8',
  loader: { '.woff2': 'dataurl', '.webp': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'guide-offline',
      setup(ctx) {
        ctx.onResolve({ filter: /^alpina:atelier$/ }, () => ({
          path: fileURLToPath(new URL('../recipes/rubrica/src/app.tsx', import.meta.url)),
        }))
        // Resolve the recipe against the same public package entry as the rest of the portal.
        ctx.onResolve({ filter: /^alpina-ui$/ }, () => ({
          path: fileURLToPath(import.meta.resolve('alpina-ui')),
        }))
        ctx.onResolve({ filter: /^alpina:content$/ }, () => ({ path: 'content', namespace: 'alpina' }))
        ctx.onResolve({ filter: /^alpina:postal-source$/ }, () => ({ path: 'postal-source', namespace: 'raw-source' }))
        ctx.onLoad({ filter: /.*/, namespace: 'raw-source' }, () => ({
          contents: 'export default ' + JSON.stringify(sourceFiles['swiss/postal-localities.data.ts']),
        }))
        ctx.onLoad({ filter: /.*/, namespace: 'alpina' }, () => ({
          contents:
            'export const guides=' +
            JSON.stringify(offline ? offlineGuides : Object.fromEntries(Object.entries(guides).filter(([key]) => !key.includes('/')))) +
            ';export const directoryStory=' + JSON.stringify(directoryStory) +
            ';export const guideAliases=' + JSON.stringify(guideAliases) +
            ';export const guideManifest=' + JSON.stringify(guideManifest) +
            ';export const componentGuidance=' + JSON.stringify(offline ? componentGuidance : {}) +
            ';export const usageNotes=' +
            JSON.stringify(Object.fromEntries(registry.items.map(({ name, usage }) => [name, usage]))) +
            ';export const sources=' +
            JSON.stringify(sources) +
            ';export const brandMark=' +
            JSON.stringify(brandMark) +
            ';export const sourceFiles=' +
            JSON.stringify(Object.fromEntries(Object.entries(sourceFiles).filter(([file]) => !file.endsWith('postal-localities.data.ts')))) +
            ';export const loadPostalSource=()=>import("alpina:postal-source").then(module=>module.default)' +
            ';export const componentFiles=' +
            JSON.stringify(componentFiles) +
            ';export const directorySources=' +
            JSON.stringify(directorySources) +
            ';export const release=' +
            JSON.stringify(offline ? release : { ...release, data: '/' + archiveName }) +
            ';export const apiReference=' +
            JSON.stringify(apiReference) +
            ';export const version=' +
            JSON.stringify(registry.version),
        }))
      },
    },
  ],
})
const serverOptions = catalogOptions(true)
const [result, hosted, prerender] = await Promise.all([
  build(catalogOptions(true)), build(catalogOptions(false)),
  build({ ...serverOptions, alias: {}, platform: 'node', format: 'esm', splitting: false,
    plugins: [{
      name: 'server-react',
      setup(ctx) {
        ctx.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-dom(?:\/client)?|alpina-ui)$/ }, args => ({
          path: import.meta.resolve(args.path), external: true,
        }))
      },
    }, ...serverOptions.plugins],
  }),
])
const { App } = await import('data:text/javascript;base64,' + Buffer.from(prerender.outputFiles.find(f => f.path.endsWith('.js')).contents).toString('base64'))
const renderComponent = pathname => renderToString(createElement(App, { pathname }))
const script = result.outputFiles
  .find((f) => f.path.endsWith('.js'))
  .text.replace(/<\/script/gi, '<\\/script')
const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text
const notices = await Promise.all(
  ['react', 'react-dom', 'scheduler'].map(
    async (name) => name + '\n' + (await readFile('node_modules/' + name + '/LICENSE', 'utf8')),
  ),
)
for (const [file, label] of scannerNotices) notices.push(label + '\n' + await readFile(file, 'utf8'))
notices.unshift('Alpina UI\n' + license)
notices.push(await readFile('src/swiss/UNICODE-LICENSE.txt', 'utf8'))
notices.push('Postal localities ©swisstopo. https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices')
notices.push(await readFile('src/ui/OCTICONS-LICENSE.txt', 'utf8'))
notices.push('Inter\n' + await readFile('src/fonts/OFL.txt', 'utf8'))
const offlineFonts = await build({
  entryPoints: ['src/fonts.css'], bundle: true, write: false, minify: true, loader: { '.woff2': 'dataurl' },
})
const html =
  '<!doctype html>\n<html lang="en" data-al-theme="auto"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff"><meta name="robots" content="noindex"><title>Alpina UI offline catalog</title>' + appearanceHead + '<style>' +
  css + offlineFonts.outputFiles[0].text +
  '</style></head><body data-al-page>' + siteGrid + '<div id="app"></div><noscript>Enable JavaScript to try the interactive components.</noscript><script>' +
  script +
  '</script><script type="text/plain" id="third-party-notices">' +
  notices.join('\n\n') +
  '</script></body></html>'
await mkdir(outputDir, { recursive: true })
await writeFile(path.join(outputDir, 'catalog.html'), html)
const hostedEntry = hosted.outputFiles.find(file => path.basename(file.path) === 'app.js')
await mkdir(path.join(outputDir, 'assets'), { recursive: true })
for (const file of hosted.outputFiles) {
  if (file !== hostedEntry && file.path.endsWith('.js')) await writeFile(file.path, file.contents)
}
await buildWebsite({ outputDir, guides, guideFiles, guideManifest, apiReference, componentGuidance, registry, script: hostedEntry.text, css, notices, renderComponent })
console.log(
  'Offline catalog: ' + path.join(outputDir, 'catalog.html') + ' (' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' KiB)',
)
