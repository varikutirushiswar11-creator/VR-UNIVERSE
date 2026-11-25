import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const envFile = fs.readFileSync('./.env', 'utf8');
const urlMatch = envFile.match(/VITE_SUPABASE_URL\s*=\s*(\S+)/);
const keyMatch = envFile.match(/VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)/);

const supabase = createClient(urlMatch[1], keyMatch[1]);

async function check() {
  const { data: d1, error: e1 } = await supabase.from('chat_messages').select('id').limit(1);
  console.log('chat_messages table:', e1 ? e1.message : 'EXISTS');

  const { data: d2, error: e2 } = await supabase.from('messages').select('id').limit(1);
  console.log('messages table:', e2 ? e2.message : 'EXISTS');

  const { data: d3, error: e3 } = await supabase.from('call_logs').select('id').limit(1);
  console.log('call_logs table:', e3 ? e3.message : 'EXISTS');
}

check().catch(console.error);
