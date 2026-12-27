'use strict'
// Push the plugin directory to GitHub via the REST Git Database API,
// bypassing local git push (schannel TLS is broken in this sandbox).
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')

const TOKEN = process.env.GH_TOKEN
const OWNER = 'caiwenjun-1219'
const REPO = 'dsh-plugin-mcqq'
const ROOT = process.argv[2]

function request(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const req = https.request(
      {
        hostname: 'api.github.com',
        path: urlPath,
        method,
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          'User-Agent': 'dsh-plugin-push',
          Accept: 'application/vnd.github+json',
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let buf = ''
        res.on('data', (c) => (buf += c))
        res.on('end', () => {
          let parsed
          try { parsed = JSON.parse(buf) } catch { parsed = buf }
          resolve({ status: res.statusCode, body: parsed })
        })
      },
    )
    req.on('error', reject)
    if (data) req.write(data)
    req.end()
  })
}

function walk(dir, base = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const rel = base ? `${base}/${entry.name}` : entry.name
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(abs, rel))
    else out.push({ path: rel, abs })
  }
  return out
}

async function main() {
  // GitHub returns 409 "Git Repository is empty" for every Git Database call
  // while the repository has no refs. Seed the branch first via the Contents
  // API (this works on an empty repo), then build the real tree/commit and
  // fast-forward the ref onto it.
  const files = walk(ROOT)
  // Build the full tree/commit first (works on an empty repo — only the
  // Contents seed path and the ref update require a non-empty repo).
  const tree = []
  for (const f of files.sort((a, b) => a.path.localeCompare(b.path))) {
    if (f.path === 'push-to-github.js') continue // tooling, not shipped
    const content = fs.readFileSync(f.abs, 'utf8')
    let res
    for (let attempt = 0; attempt < 6; attempt++) {
      res = await request('POST', `/repos/${OWNER}/${REPO}/git/blobs`, {
        content,
        encoding: 'utf-8',
      })
      if (res.status < 300 || res.status !== 409) break
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
    }
    if (res.status >= 300) throw new Error(`blob ${f.path}: ${res.status} ${JSON.stringify(res.body)}`)
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: res.body.sha })
  }
  const treeRes = await request('POST', `/repos/${OWNER}/${REPO}/git/trees`, { tree })
  if (treeRes.status >= 300) throw new Error(`tree: ${treeRes.status} ${JSON.stringify(treeRes.body)}`)
  const treeSha = treeRes.body.sha
  const commitRes = await request('POST', `/repos/${OWNER}/${REPO}/git/commits`, {
    message: 'Initial release: Minecraft QQ bridge DSH plugin\n\nQQ (OneBot 11) group messages\nreach the agent, replies return to Minecraft chat (tellraw), server events\nbroadcast to bound groups, and /qq admin commands manage bindings.',
    tree: treeSha,
    author: { name: 'caiwenjun-1219', email: 'caiwenjun-1219@users.noreply.github.com' },
  })
  if (commitRes.status >= 300) throw new Error(`commit: ${commitRes.status} ${JSON.stringify(commitRes.body)}`)
  const commitSha = commitRes.body.sha
  // Seed the branch if the repo is still empty, then force-update the ref to
  // the full commit (the seed commit's history does not matter).
  const listRes = await request('GET', `/repos/${OWNER}/${REPO}/git/refs/heads`)
  const refExists = Array.isArray(listRes.body) && listRes.body.some((r) => r.ref === 'refs/heads/main')
  if (!refExists) {
    const seed = files.find((f) => f.path === 'README.md')
    const seedRes = await request('PUT', `/repos/${OWNER}/${REPO}/contents/README.md`, {
      message: 'chore: seed repository',
      content: Buffer.from(fs.readFileSync(seed.abs, 'utf8'), 'utf8').toString('base64'),
      branch: 'main',
    })
    if (seedRes.status >= 300) throw new Error(`seed: ${seedRes.status} ${JSON.stringify(seedRes.body)}`)
  }
  const upd = await request('PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/main`, {
    sha: commitSha,
    force: true,
  })
  if (upd.status >= 300) throw new Error(`ref: ${upd.status} ${JSON.stringify(upd.body)}`)
  console.log('pushed tree', treeSha)
  console.log('commit', commitSha)
  console.log('files', files.map((f) => f.path).join(', '))
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
