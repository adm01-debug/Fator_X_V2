import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(globalThis, 'ResizeObserver', { value: RO, configurable: true });
  }
});

const INVALID = 'aria-[invalid=true]:border-destructive';

function classesOf(el: Element | null) {
  return el?.className ?? '';
}

describe('campos base reagem ao estado inválido e ao mouse (E052)', () => {
  it('Input marca a borda destrutiva quando aria-invalid', () => {
    const { container } = render(<Input aria-invalid="true" onChange={() => {}} />);
    const el = container.querySelector('input');
    expect(el?.getAttribute('aria-invalid')).toBe('true');
    expect(classesOf(el)).toContain(INVALID);
    expect(classesOf(el)).toContain('hover:border-ring/50');
  });

  it('Textarea marca a borda destrutiva quando aria-invalid', () => {
    const { container } = render(<Textarea aria-invalid="true" onChange={() => {}} />);
    const el = container.querySelector('textarea');
    expect(el?.getAttribute('aria-invalid')).toBe('true');
    expect(classesOf(el)).toContain(INVALID);
  });

  it('SelectTrigger usa focus-visible e mostra erro', () => {
    const { container } = render(
      <Select value="a">
        <SelectTrigger aria-invalid="true">
          <SelectValue placeholder="Escolha" />
        </SelectTrigger>
      </Select>,
    );
    const el = container.querySelector('[role="combobox"]');
    expect(classesOf(el)).toContain(INVALID);
    expect(classesOf(el)).toContain('focus-visible:ring-2');
    expect(classesOf(el)).not.toContain('focus:ring-2');
  });

  it('Checkbox mostra erro e reação ao mouse', () => {
    const { container } = render(<Checkbox aria-invalid="true" />);
    const el = container.querySelector('[role="checkbox"]');
    expect(classesOf(el)).toContain(INVALID);
    expect(classesOf(el)).toContain('hover:border-primary/60');
  });

  it('RadioGroupItem mostra erro', () => {
    const { container } = render(
      <RadioGroup defaultValue="a">
        <RadioGroupItem value="a" aria-invalid="true" />
      </RadioGroup>,
    );
    const el = container.querySelector('[role="radio"]');
    expect(classesOf(el)).toContain(INVALID);
  });

  it('Switch mostra erro', () => {
    const { container } = render(<Switch aria-invalid="true" />);
    const el = container.querySelector('[role="switch"]');
    expect(classesOf(el)).toContain(INVALID);
  });

  it('Slider reage ao mouse no botão de arrastar', () => {
    const { container } = render(<Slider defaultValue={[50]} />);
    const thumb = container.querySelector('[role="slider"]');
    expect(classesOf(thumb)).toContain('hover:border-primary/60');
  });
});
