import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import extract from 'extract-zip'

const version = '10.11.0'
const filename = `whatsapp_${version}_windows_amd64.zip`
const url = `https://github.com/aldinokemal/go-whatsapp-web-multidevice/releases/download/v${version}/${filename}`
const expectedSha256 = '4c5b1cec7d10188016fde53d4332425736f2aed29745b09ae1b738ef1ed20d32'
const archive = path.join(process.cwd(), 'build', filename)
const destination = path.join(process.cwd(), 'build', 'gowa')

await mkdir(path.dirname(archive), { recursive: true })
await rm(destination, { recursive: true, force: true })
const response = await fetch(url)
if (!response.ok || !response.body) throw new Error(`GoWA download failed: HTTP ${response.status}`)
await pipeline(Readable.fromWeb(response.body), createWriteStream(archive))
const digest = createHash('sha256').update(await readFile(archive)).digest('hex')
if (digest !== expectedSha256) {
  await rm(archive, { force: true })
  throw new Error(`GoWA checksum mismatch: expected ${expectedSha256}, got ${digest}`)
}
await mkdir(destination, { recursive: true })
await extract(archive, { dir: destination })

async function findExe(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name)
    if (item.isFile() && item.name.toLowerCase() === 'windows-amd64.exe') return full
    if (item.isDirectory()) {
      const found = await findExe(full)
      if (found) return found
    }
  }
}
const executable = await findExe(destination)
if (!executable) throw new Error('windows-amd64.exe was not found in the GoWA release archive')
const finalPath = path.join(destination, 'whatsapp.exe')
if (executable !== finalPath) await copyFile(executable, finalPath)
console.log(`Prepared GoWA v${version}: ${finalPath} (${(await stat(finalPath)).size} bytes)`)
