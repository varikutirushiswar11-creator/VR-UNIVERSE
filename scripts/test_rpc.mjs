import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const envFile = fs.readFileSync('./.env', 'utf8');
const urlMatch = envFile.match(/VITE_SUPABASE_URL\s*=\s*(\S+)/);
const keyMatch = envFile.match(/VITE_SUPABASE_ANON_KEY\s*=\s*(\S+)/);

const supabase = createClient(urlMatch[1], keyMatch[1]);

async function check() {
  const { data, error } = await supabase.rpc('exec_sql', { sql: 'SELECT 1;' });
  console.log('rpc exec_sql:', error ? error.message : data);
}

check().catch(console.error);
