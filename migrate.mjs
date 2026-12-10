import fs from 'node:fs'
import { neon } from '@neondatabase/serverless'
const env = Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(Boolean).map(line => { const i=line.indexOf('='); return [line.slice(0,i), line.slice(i+1).replace(/^"|"$/g,'')] }))
const sql = neon(env.DATABASE_URL_UNPOOLED)
for (const statement of fs.readFileSync('schema.sql','utf8').split(';').map(s=>s.trim()).filter(Boolean)) await sql.query(statement)
console.log('schema applied')
