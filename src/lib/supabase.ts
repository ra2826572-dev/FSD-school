import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://cfvzdzdozwmntxhbkpwk.supabase.co';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_A5ai-0ncs8k7TgYEkw2DzQ_IWNQuInt';

export const supabase = createClient(supabaseUrl, supabaseKey);
