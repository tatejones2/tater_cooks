import { type Ingredient, ONE, newId, parseIngredientLine, scaleFactor } from '@mise/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { IngredientList } from './IngredientList';
import { ServingControl } from './ServingControl';

const ingredients: Ingredient[] = [
  '2 cups flour',
  '1/2 tsp salt',
  '1 1/2 lb chicken',
  '2–3 tbsp olive oil',
  '2 eggs',
  'Salt to taste',
  '1 (14 oz) can tomatoes',
  'Juice of 1 lemon',
].map((line) => ({ id: newId(), group: null, ...parseIngredientLine(line) }));

function Harness({ base = 4, yieldUnit = null as string | null }) {
  const [servings, setServings] = useState(base);
  return (
    <>
      <ServingControl value={servings} base={base} yieldUnit={yieldUnit} onChange={setServings} />
      <IngredientList ingredients={ingredients} factor={scaleFactor(servings, base)} fractionStyle="ascii" />
    </>
  );
}

const lines = () => screen.getAllByRole('listitem').map((li) => li.textContent?.replace(/\s+/g, ' ').trim());

describe('serving scaling in the UI', () => {
  it('scales 4 → 6 and restores the exact original display at 4', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const original = lines();
    expect(original).toEqual([
      '2 cups flour', '1/2 tsp salt', '1 1/2 lb chicken', '2–3 tbsp olive oil', '2 eggs', 'Salt to taste', '1 (14 oz) can tomatoes', 'Juice of 1 lemon',
    ]);
    await user.click(screen.getByRole('button', { name: 'More servings' }));
    await user.click(screen.getByRole('button', { name: 'More servings' }));
    expect(screen.getByRole('textbox', { name: 'Servings' })).toHaveValue('6');
    expect(lines()).toEqual([
      '3 cups flour', '3/4 tsp salt', '2 1/4 lb chicken', '3–4 1/2 tbsp olive oil', '3 eggs', 'Salt to taste', '1 1/2 (14 oz) cans tomatoes Partial amount',
      'Juice of 1 lemon Not scaled — check this amount by hand',
    ]);
    await user.click(screen.getByRole('button', { name: /Original \(4\)/ }));
    expect(lines()).toEqual(original);
  });

  it('accepts typed servings and rejects invalid input without applying it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Servings' });
    await user.clear(input);
    await user.type(input, '8');
    expect(lines()[0]).toBe('4 cups flour');
    for (const bad of ['0', '-2', 'abc', '.5']) {
      await user.clear(input);
      await user.type(input, `${bad}{Enter}`);
      expect(screen.getByRole('alert')).toHaveTextContent('whole number from 1 to 100');
      expect(lines()[0]).toBe('4 cups flour');
    }
    // Leaving the field with invalid text restores the last valid value
    await user.tab();
    expect(input).toHaveValue('8');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Out of range is refused; the last valid value (10) stays applied
    await user.clear(input);
    await user.type(input, '101');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(lines()[0]).toBe('5 cups flour');
  });

  it('labels non-person yields by their unit', () => {
    render(<Harness base={24} yieldUnit="cookies" />);
    expect(screen.getByRole('textbox', { name: 'Cookies' })).toHaveValue('24');
    expect(screen.getByRole('button', { name: 'More cookies' })).toBeInTheDocument();
  });

  it('keeps checked items readable and toggleable', async () => {
    const user = userEvent.setup();
    function Checklist() {
      const [checked, setChecked] = useState(new Set<string>());
      return (
        <IngredientList
          ingredients={ingredients.slice(0, 2)}
          factor={ONE}
          fractionStyle="unicode"
          checked={checked}
          onToggle={(id) => setChecked((c) => new Set(c.has(id) ? [...c].filter((x) => x !== id) : [...c, id]))}
        />
      );
    }
    render(<Checklist />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes[1]!.closest('label')).toHaveTextContent('½ tsp salt');
    await user.click(boxes[0]!);
    expect(boxes[0]).toBeChecked();
    expect(boxes[0]!.closest('label')).toHaveTextContent('2 cups flour');
    await user.click(boxes[0]!);
    expect(boxes[0]).not.toBeChecked();
  });
});
