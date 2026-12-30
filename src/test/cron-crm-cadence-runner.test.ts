/** L12-052: o job do crm-cadence-runner e o que o gateway precisa para aceita-lo. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = process.cwd();
const tudo = readFileSync(
  resolve(ROOT, 'supabase/migrations/20261228500600_cron_crm_cadence_runner.sql'),
  'utf-8',
).replace(/^\s*--[^\n]*$/gm, '');

describe('L12-052: agendamento do crm-cadence-runner', () => {
  it('o job envia x-cron-secret do banco e o gateway nao exige JWT', () => {
    const job = /cron\.schedule\(\s*'crm-cadence-runner'[\s\S]+?\$sql\$([\s\S]+?)\$sql\$/.exec(
      tudo,
    );
    expect(job?.[1]).toContain('/functions/v1/crm-cadence-runner');
    expect(job?.[1]).toContain("'x-cron-secret'");
    expect(job?.[1]).toContain("internal.cron_tokens WHERE name = 'crm-cadence-runner'");
    const config = readFileSync(resolve(ROOT, 'supabase/config.toml'), 'utf-8');
    expect(config).toMatch(/\[functions\.crm-cadence-runner\]\nverify_jwt = false/);
  });
});
