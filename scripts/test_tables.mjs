import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const envFile = fs.readFileSync('./.env', 'utf8');
const urlMatch = envFile.match(/VITE_SUPABASE_URL\s*=\s*(\S+)/);
const keyMatch = envFile.match(/VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)/);

const supabase = createClient(urlMatch[1], keyMatch[1]);

async function check() {
  const tables = [
    'spaces', 'users', 'albums', 'memories', 'space_members',
    'love_notes', 'special_dates', 'reactions', 'comments', 'notifications',
    'chat_messages', 'messages', 'call_logs'
  ];
  for (const t of tables) {
    const { data, error } = await supabase.from(t).select('id').limit(1);
    console.log(`Table ${t}:`, error ? `ERROR: ${error.message}` : 'EXISTS');
  }
}

check().catch(console.error);
