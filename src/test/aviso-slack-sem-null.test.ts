/**
 * A edge `slack-agent-notify` aceita campo opcional ausente, não `null`. O trigger
 * do banco tem `error` nulo (run_completed) e `cost_usd` nulo (traces).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  resolve(__dirname, '../../supabase/migrations/20261228200900_aviso_slack_le_o_cofre.sql'),
  'utf8',
);

describe('aviso do Slack disparado pelo banco', () => {
  it('a migration remove os null antes de enviar', () => {
    expect(sql).toContain('body := jsonb_strip_nulls(jsonb_build_object(');
  });
});
