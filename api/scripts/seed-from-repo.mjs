/**
 * Seed local D1 from repo CSV files and nav-config.js.
 * Usage (from api/):
 *   npm run seed
 *
 * Requires: wrangler d1 migrations applied locally first.
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')

function sqlEscape(value) {
  return String(value ?? '').replace(/'/g, "''")
}

/** Stable UUID-shaped id so re-seeding upserts instead of duplicating. */
function stableId(...parts) {
  const hash = createHash('sha256').update(parts.join('|')).digest('hex')
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++
      row.push(field)
      field = ''
      if (row.some((c) => c.length > 0)) rows.push(row)
      row = []
    } else {
      field += ch
    }
  }
  if (field.length || row.length) {
    row.push(field)
    rows.push(row)
  }
  if (!rows.length) return []
  const headers = rows[0]
  return rows.slice(1).map((cells) => {
    const obj = {}
    headers.forEach((h, idx) => {
      obj[h.trim()] = (cells[idx] ?? '').trim()
    })
    return obj
  })
}

function readCsv(relPath) {
  const full = path.join(repoRoot, relPath)
  if (!fs.existsSync(full)) return []
  return parseCsv(fs.readFileSync(full, 'utf8'))
}

function loadNavConfig() {
  const file = path.join(repoRoot, 'js/nav-config.js')
  const text = fs.readFileSync(file, 'utf8')
  const match = text.match(/const navConfig\s*=\s*(\{[\s\S]*\});/)
  if (!match) return null
  // eslint-disable-next-line no-eval
  return eval(`(${match[1]})`)
}

const remote = process.argv.includes('--remote')
const dbName = 'nrcga-cms'
const target = remote ? '--remote' : '--local'

const statements = []

// Members — only Stakeholder / Associate types; officers & directors are flags on stakeholders
statements.push('DELETE FROM members;')
for (const row of readCsv('data/members.csv')) {
  const type = String(row.Type || '').trim()
  if (type === 'Officer' || type === 'Director') continue
  if (type !== 'Stakeholder' && type !== 'Associate') continue
  const id = crypto.randomUUID()
  const isBoard = row['Is Board Member'] === '1' || row['Is Board Member'] === 'true' ? 1 : 0
  const isChair = row['Is Chair'] === '1' || row['Is Chair'] === 'true' ? 1 : 0
  const isViceChair = row['Is Vice Chair'] === '1' || row['Is Vice Chair'] === 'true' ? 1 : 0
  statements.push(
    `INSERT INTO members (id, type, company_name, stakeholder_group, voting_member, website, category, term, contact_person, active, is_board_member, is_chair, is_vice_chair)
     VALUES ('${id}', '${sqlEscape(type)}', '${sqlEscape(row['Company Name'])}', '${sqlEscape(row['Stakeholder Group'])}', '${sqlEscape(row['Voting Member'])}', '${sqlEscape(row.Website)}', '${sqlEscape(row.Category)}', '${sqlEscape(row.Term)}', '${sqlEscape(row['Contact Person'])}', 1, ${isBoard}, ${isChair}, ${isViceChair});`,
  )
}

// Match the CSV's industry groups to the admin-editable list
statements.push(`UPDATE members SET stakeholder_group = 'Telecom' WHERE stakeholder_group IN ('Telecommunication', 'Telecommunications');`)
statements.push(`INSERT OR IGNORE INTO industry_groups (id, name)
  SELECT lower(hex(randomblob(16))), TRIM(stakeholder_group) FROM members
  WHERE type = 'Stakeholder' AND TRIM(COALESCE(stakeholder_group, '')) != '';`)

// Put seeded directors into their board seats (seats themselves come from migrations)
statements.push(`UPDATE board_seats SET member_id = (
  SELECT m.id FROM members m
  WHERE m.type = 'Stakeholder' AND m.is_board_member = 1 AND m.stakeholder_group = board_seats.name COLLATE NOCASE
  ORDER BY m.id LIMIT 1
) WHERE member_id IS NULL;`)

// Programs (replace seeded rows so re-runs do not duplicate links)
statements.push('DELETE FROM programs;')
readCsv('data/programs.csv').forEach((row, idx) => {
  const id = stableId('program', row.link || '', row.title || '')
  statements.push(
    `INSERT OR REPLACE INTO programs (id, title, description, link, icon, sort_order)
     VALUES ('${id}', '${sqlEscape(row.title)}', '${sqlEscape(row.description)}', '${sqlEscape(row.link)}', '${sqlEscape(row.icon)}', ${idx});`,
  )
})

// Archive (replace seeded rows so re-runs do not duplicate links)
statements.push('DELETE FROM archive_items;')
for (const row of readCsv('data/archive.csv')) {
  const id = stableId('archive', row.link || '', row.type || '', row.date || '', row.title || '')
  statements.push(
    `INSERT OR REPLACE INTO archive_items (id, type, title, date, link)
     VALUES ('${id}', '${sqlEscape(row.type)}', '${sqlEscape(row.title)}', '${sqlEscape(row.date)}', '${sqlEscape(row.link)}');`,
  )
}

// Carousel
readCsv('data/front-page-carousel.csv').forEach((row) => {
  const id = crypto.randomUUID()
  statements.push(
    `INSERT OR REPLACE INTO carousel_slides (id, image_url, alt_text, link_url, display_order, active)
     VALUES ('${id}', '${sqlEscape(row.image_url)}', '${sqlEscape(row.alt_text)}', '${sqlEscape(row.link_url)}', ${Number(row.display_order) || 0}, ${row.active === '1' ? 1 : 0});`,
  )
})

// Q&A (811 FAQ)
const qaFile = path.join(repoRoot, 'data/qa.json')
if (fs.existsSync(qaFile)) {
  const qaItems = JSON.parse(fs.readFileSync(qaFile, 'utf8'))
  for (const row of qaItems) {
    statements.push(
      `INSERT OR REPLACE INTO qa_items (id, question, answer_md, sort_order, published)
       VALUES ('${sqlEscape(row.id)}', '${sqlEscape(row.question)}', '${sqlEscape(row.answer_md)}', ${Number(row.sort_order) || 0}, ${row.published === 0 || row.published === false ? 0 : 1});`,
    )
  }
}

// Zero damages
for (const row of readCsv('assets/zerodamages.csv')) {
  const company = row.company || row.Company || Object.values(row)[0]
  if (!company) continue
  const id = crypto.randomUUID()
  statements.push(
    `INSERT OR IGNORE INTO zero_damages (id, company) VALUES ('${id}', '${sqlEscape(company)}');`,
  )
}

// Committees
const committeeRows = readCsv('data/committee-members-committees.csv')
const memberRows = readCsv('data/committee-members-members.csv')
for (const row of committeeRows) {
  const id = row.id || row.committee_id || crypto.randomUUID()
  statements.push(
    `INSERT OR REPLACE INTO committees (id, slug, name) VALUES ('${sqlEscape(id)}', '${sqlEscape(id)}', '${sqlEscape(row.name || row.Name)}');`,
  )
}
for (const row of memberRows) {
  const memberId = row.id || crypto.randomUUID()
  statements.push(
    `INSERT OR REPLACE INTO committee_members (id, name, company, email)
     VALUES ('${sqlEscape(memberId)}', '${sqlEscape(row.name || row.Name)}', '${sqlEscape(row.company || row.Company)}', '${sqlEscape(row.email || row.Email)}');`,
  )
}

// Site settings
const nav = loadNavConfig()
if (nav) {
  statements.push(
    `INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('navigation', '${sqlEscape(JSON.stringify(nav))}');`,
  )
}
statements.push(
  `INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('contact', '${sqlEscape(JSON.stringify({ organization_name: 'Nevada Regional Common Ground Alliance', email: 'info@nrcga.org', phone: '', address: '', hours: '', response_time: 'We typically respond within 1-2 business days.' }))}');`,
)
statements.push(
  `INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('footer', '${sqlEscape(JSON.stringify({ tagline: 'Promoting public safety and damage prevention across Nevada.', copyright: '© 2026 NRCGA. All rights reserved.' }))}');`,
)

const memberTypes = [
  {
    name: 'Stakeholder',
    slug: 'stakeholder',
    description: 'Voting membership for organizations actively involved in damage prevention across Nevada.',
    sort_order: 1,
  },
  {
    name: 'Associate',
    slug: 'associate',
    description: 'Non-voting membership for organizations that support NRCGA\'s mission and programs.',
    sort_order: 2,
  },
  {
    name: 'Affiliate',
    slug: 'affiliate',
    description: 'Affiliate membership for partners and related organizations aligned with damage prevention.',
    sort_order: 3,
  },
]
for (const t of memberTypes) {
  statements.push(
    `INSERT OR REPLACE INTO membership_types (id, name, slug, description, sort_order, active) VALUES ('${randomUUID()}', '${sqlEscape(t.name)}', '${sqlEscape(t.slug)}', '${sqlEscape(t.description)}', ${t.sort_order}, 1);`,
  )
}

const breakingRows = readCsv('data/front-page-breaking-news.csv')
if (breakingRows.length) {
  const items = breakingRows.map((breaking, index) => {
    const id = breaking.storage_key || `item-${index + 1}`
    return {
      id,
      active: breaking.active === 'true' || breaking.active === '1',
      title: breaking.title,
      content: breaking.content,
      image_url: breaking.image_url,
      read_more_url: breaking.read_more_url,
      storage_key: breaking.storage_key || `nrcga_breaking_news_${id}`,
      expires_at: null,
    }
  })
  statements.push(
    `INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('breaking_news', '${sqlEscape(
      JSON.stringify({ items }),
    )}');`,
  )
}

const seedFile = path.join(__dirname, 'seed.generated.sql')
fs.writeFileSync(seedFile, statements.join('\n'))

execSync(`node "${path.join(__dirname, 'generate-page-seeds.mjs')}"`, { stdio: 'inherit' })
const pageSeeds = fs.readFileSync(path.join(__dirname, 'page-seeds.generated.sql'), 'utf8')
fs.appendFileSync(seedFile, `\n${pageSeeds}`)

console.log(`Wrote ${statements.length} statements to ${seedFile} (plus page seeds)`)

execSync(`npx wrangler d1 execute ${dbName} ${target} --file="${seedFile}"`, {
  stdio: 'inherit',
  cwd: path.join(__dirname, '..'),
})

console.log('Seed complete.')
