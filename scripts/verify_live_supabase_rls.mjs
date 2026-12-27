/**
 * Live Supabase Security Verification Script
 * Tests direct Supabase REST & Storage API isolation against the deployed project.
 * Run: node scripts/verify_live_supabase_rls.mjs
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .filter(l => !l.startsWith('#'))
    .map(l => l.split('=').map(s => s.trim()))
)

const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)

async function main() {
  console.log('=== LIVE SUPABASE SECURITY CHECK ===')
  const checks = []

  for (const table of ['users', 'spaces', 'space_members', 'albums', 'memories', 'partnerships', 'profiles']) {
    const { data, error } = await sb.from(table).select('*', { count: 'exact', head: false }).limit(1)
    const blocked = Boolean(error) || !data || data.length === 0
    checks.push({ check: `Anon SELECT public.${table}`, status: blocked ? 'BLOCKED (SECURE)' : `EXPOSED (${data.length}+ rows)`, detail: error?.message || null })
  }

  const { data: bucketList, error: bucketErr } = await sb.storage.from('memories').list('', { limit: 5 })
  const storageBlocked = Boolean(bucketErr) || !bucketList || bucketList.length === 0
  checks.push({
    check: 'Anon storage.from("memories").list()',
    status: storageBlocked ? 'BLOCKED (SECURE)' : `EXPOSED (${bucketList.length} folders)`,
    detail: bucketErr?.message || null
  })

  console.table(checks)
  const anyExposed = checks.some(c => c.status.startsWith('EXPOSED'))
  if (anyExposed) {
    console.log('\n[ACTION REQUIRED] Run supabase/migrations/20261227_critical_security_isolation.sql in Supabase Dashboard -> SQL Editor to lock down live RLS & private storage.')
  } else {
    console.log('\n[PASS] Live Supabase RLS and private storage are locked down against unauthenticated access.')
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
