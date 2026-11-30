/**
 * FIX GAP-2: createRateLimitResponse(rateCheck) → add corsHeaders
 * Each file needs either: const corsHeaders = {...} before the RL check
 * OR: use getCorsHeaders(req) inline
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

const fixes = {
  'a2a-server': () => {
    const c = fs.readFileSync('supabase/functions/a2a-server/index.ts', 'utf8');
    // Insert const corsHeaders after line 196 (OPTIONS check)
    // Line 196: if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    let c2 = c.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    c2 = c2.replace(
      /return createRateLimitResponse\(rateCheck\);/,
      "return createRateLimitResponse(rateCheck, corsHeaders);"
    );
    return { changed: c2 !== c, content: c2 };
  },

  'audio-transcribe': () => {
    const c = fs.readFileSync('supabase/functions/audio-transcribe/index.ts', 'utf8');
    let c2 = c.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    c2 = c2.replace(
      /return createRateLimitResponse\(rateCheck\);/,
      "return createRateLimitResponse(rateCheck, corsHeaders);"
    );
    return { changed: c2 !== c, content: c2 };
  },

  'bitrix24-api': () => {
    const c = fs.readFileSync('supabase/functions/bitrix24-api/index.ts', 'utf8');
    let c2 = c.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    c2 = c2.replace(
      /return createRateLimitResponse\(rateCheck\);/,
      "return createRateLimitResponse(rateCheck, corsHeaders);"
    );
    return { changed: c2 !== c, content: c2 };
  },

  'bitrix24-oauth': () => {
    // bitrix24-oauth imports getCorsHeaders
    const c = fs.readFileSync('supabase/functions/bitrix24-oauth/index.ts', 'utf8');
    const c2 = c.replace(
      /return createRateLimitResponse\(rateCheck\);/,
      "return createRateLimitResponse(rateCheck, getCorsHeaders(req));"
    );
    return { changed: c2 !== c, content: c2 };
  },

  'doc-ocr': () => {
    const c = fs.readFileSync('supabase/functions/doc-ocr/index.ts', 'utf8');
    let c2 = c.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    c2 = c2.replace(
      /return createRateLimitResponse\(rateCheck\);/,
      "return createRateLimitResponse(rateCheck, corsHeaders);"
    );
    return { changed: c2 !== c, content: c2 };
  },
};

Object.entries(fixes).forEach(([name, fn]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': FILE NOT FOUND'); return; }
  const result = fn();
  if (result.changed) {
    fs.writeFileSync(fp, result.content);
    console.log(name + ': GAP-2 FIXED ✓');
  } else {
    console.log(name + ': no changes (already fixed?)');
  }
});
