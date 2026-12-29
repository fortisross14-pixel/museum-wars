import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** The version shown in the options: it goes up by itself with every published change. */
const version = {
  v: (() => { try { return Number(execSync('git rev-list --count HEAD').toString()) || 0 } catch { return 0 } })(),
  date: new Date().toISOString().slice(0, 10),
}

/** After the build, tell the service worker (public/sw.js) which files to keep for
 *  offline play, and stamp it with a version that changes whenever any of them does. */
function offlineFiles(): Plugin {
  let outDir = 'dist'
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
  return {
    name: 'museum-wars-offline-files',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
    closeBundle() {
      const sw = join(outDir, 'sw.js')
      // read straight from the site by the update check, so it is never among the offline files
      writeFileSync(join(outDir, 'version.json'), JSON.stringify(version))
      const files = walk(outDir)
        .map(p => relative(outDir, p).split('\\').join('/'))
        .filter(f => f !== 'sw.js' && f !== 'index.html' && f !== 'version.json')
        .sort()
      const hash = createHash('sha256')
      for (const f of ['index.html', ...files]) hash.update(f).update(readFileSync(join(outDir, f)))
      const src = readFileSync(sw, 'utf8')
        .replace('__SW_VERSION__', hash.digest('hex').slice(0, 12))
        .replace('self.__SW_FILES__ || []', JSON.stringify(files))
      writeFileSync(sw, src)
    },
  }
}

// GitHub Pages: the repo is served at /museum-wars/, so the base
// path must match for assets to resolve. The live URL is then the
// repo URL: https://<user>.github.io/museum-wars/
export default defineConfig({
  plugins: [react(), offlineFiles()],
  base: '/museum-wars/',
  define: { __APP_VERSION__: JSON.stringify(version) },
})
