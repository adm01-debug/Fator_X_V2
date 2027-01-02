import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

// E132 — caixa e rádio desenham 16 px, mas o alvo de toque precisa ter 24 px
// (WCAG 2.5.8) e 44 px no dedo (WCAG 2.5.5, `data-touch-target` + pointer: coarse).
const css = readFileSync('src/index.css', 'utf8');

describe('área de toque dos controles pequenos', () => {
  it('caixa de marcar estende o alvo com before:absolute', () => {
    render(<Checkbox aria-label="Selecionar linha" />);
    const caixa = screen.getByRole('checkbox', { name: 'Selecionar linha' });
    expect(caixa.className).toContain('before:absolute');
    expect(caixa.className).toContain('before:-inset-1');
  });

  it('rádio estende o alvo com before:absolute', () => {
    render(
      <RadioGroup aria-label="Prioridade">
        <RadioGroupItem value="alta" aria-label="Alta" />
      </RadioGroup>,
    );
    const radio = screen.getByRole('radio', { name: 'Alta' });
    expect(radio.className).toContain('before:-inset-1');
  });

  it('index.css aplica 44 px quando o apontador é o dedo', () => {
    expect(css).toMatch(/@media \(pointer: coarse\)/);
    expect(css).toMatch(/\[data-touch-target\][^{]*\{[^}]*min-height: 44px/);
  });

  it('botão e aba carregam data-touch-target', () => {
    expect(readFileSync('src/components/ui/button.tsx', 'utf8')).toContain('data-touch-target');
    expect(readFileSync('src/components/ui/tabs.tsx', 'utf8')).toContain('data-touch-target');
  });
});
