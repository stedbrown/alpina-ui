import { execFileSync } from 'node:child_process'
import { access, copyFile, mkdir, mkdtemp, readFile, rm, rmdir, unlink, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const demos = {
  'grid-studio': { props: ' initialLocale={navigator.language.toLowerCase().startsWith("it") ? "it" : "en"}' },
  login: {
    props: ' initialEmail="demo@example.org" workspaceName="Demo studio" onSignIn={({ email, password }) => {\n' +
      '      if (email !== "demo@example.org" || password !== "atelier-demo") throw new Error("Invalid demo credentials")\n    }}',
    hint: 'This local demo uses demo@example.org and the password atelier-demo. Replace onSignIn to connect your service.',
  },
  'account-settings': {
    props: ' initial={{ fullName: "Alex Meier", email: "alex@example.org", locale: "it-CH", weeklyDigest: false }}\n' +
      '      onSave={() => { /* Connect your save endpoint here. */ }}',
  },
}

// The starter carries the exact runtime that supplied the block, including local
// or prerelease changes. npm only packs files here. Installation is a separate step.
function packLibrary(root, destination) {
  const args = ['pack', '--offline', '--ignore-scripts', '--json']
  const options = { cwd: root, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, npm_config_pack_destination: destination } }
  const output = process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/c', 'npm.cmd ' + args.join(' ')], options)
    : execFileSync('npm', args, options)
  return JSON.parse(output)[0].filename
}

export async function createProject(root, name, block) {
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(name) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name))
    throw new Error('Choose a project name using lowercase letters, digits and hyphens.')
  await access(path.join(root, 'dist/index.js')).catch(() => {
    throw new Error('Build this Alpina checkout with npm run build before creating a project.')
  })
  const target = path.resolve(name)
  await mkdir(target).catch(error => {
    if (error.code === 'EEXIST') throw new Error('Choose a new project directory. Already exists: ' + name)
    throw error
  })
  const directories = new Set([target])
  const written = []
  let scratch
  try {
    scratch = await mkdtemp(path.join(tmpdir(), 'alpina-starter-'))
    const archive = packLibrary(root, scratch)
    const slug = block.name.slice('block/'.length)
    const component = slug.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join('') + 'Block'
    const demo = demos[slug]
    const manifest = {
      name, private: true, version: '0.0.0', type: 'module',
      scripts: { dev: 'vite', build: 'tsc --noEmit && vite build', preview: 'vite preview' },
      dependencies: { 'alpina-ui': 'file:vendor/' + archive, react: '^19.0.0', 'react-dom': '^19.0.0' },
      devDependencies: { '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0', typescript: '~5.9.0', vite: '^8.0.0' },
    }
    const json = value => JSON.stringify(value, null, 2) + '\n'
    const files = new Map([
      ['package.json', json(manifest)],
      ['tsconfig.json', json({ compilerOptions: { target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true }, include: ['src'] })],
      ['.gitignore', 'node_modules/\ndist/\n'],
      ['vite.config.ts', await readFile(path.join(root, 'cli/starter/vite.config.ts'))],
      ['index.html', '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n' +
        '  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>' + name + '</title>\n' +
        '</head>\n<body data-al-page>\n  <div id="root"></div>\n  <script type="module" src="/src/main.tsx"></script>\n</body>\n</html>\n'],
      ['src/main.tsx', "import { createRoot } from 'react-dom/client'\n" +
        "import 'alpina-ui/styles.css'\nimport 'alpina-ui/fonts.css'\n" +
        (demo?.hint ? "import { Typography } from 'alpina-ui'\n" : '') +
        "import { " + component + " } from './blocks/" + slug + "'\n\n" +
        "createRoot(document.getElementById('root')!).render(\n" +
        (demo?.hint ? '  <>\n    <Typography>' + demo.hint + '</Typography>\n  ' : '') +
        '  <' + component + (demo?.props ?? '') + ' />\n' + (demo?.hint ? '  </>\n' : '') + ')\n'],
      ['ALPINA-LICENSE.txt', await readFile(path.join(root, 'LICENSE'))],
    ])
    for (const file of block.files) files.set('src/' + file, await readFile(path.join(root, file)))
    const archivePath = 'vendor/' + archive
    for (const file of [...files.keys(), archivePath]) {
      const dest = path.join(target, file)
      const parent = path.dirname(dest)
      if (!directories.has(parent)) {
        // Record only directories we create so a failed run can remove empty ones.
        const relative = path.relative(target, parent).split(path.sep)
        let directory = target
        for (const part of relative) {
          directory = path.join(directory, part)
          if (!directories.has(directory)) { await mkdir(directory); directories.add(directory) }
        }
      }
      if (file === archivePath) await copyFile(path.join(scratch, archive), dest, constants.COPYFILE_EXCL)
      else await writeFile(dest, files.get(file), { flag: 'wx' })
      written.push(dest)
    }
  } catch (error) {
    for (const file of written.reverse()) await unlink(file).catch(() => {})
    for (const dir of [...directories].reverse()) await rmdir(dir).catch(() => {})
    throw error
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true })
  }
  console.log('Created ' + name + ' from ' + block.name + '.\n\n  cd ' + name + '\n  npm install\n  npm run dev')
}
