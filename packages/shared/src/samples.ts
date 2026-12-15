/** Sample recipes, clearly tagged "sample". Used by `npm run seed` and the "Add sample recipes" button in the browser-only build. */
import { newId } from './ids';
import { parseIngredientLine } from './ingredient';
import type { RecipeInput } from './schemas';

type Sample = Omit<RecipeInput, 'ingredients' | 'steps' | 'favorite' | 'sourceType' | 'sourceUrl' | 'sourceAuthor' | 'sourceName' | 'imageUrl' | 'originalYield'> & {
  ingredients: (string | [group: string, ...lines: string[]])[];
  steps: (string | [group: string, ...lines: string[]])[];
  favorite?: boolean;
};

const SAMPLES: Sample[] = [
  {
    title: 'Lemon Garlic Chicken Thighs',
    description: 'Crisp-skinned thighs finished in a bright, buttery pan sauce. A dependable weeknight dinner.',
    baseServings: 4, yieldUnit: null, prepMinutes: 10, cookMinutes: 30, totalMinutes: 40, category: 'dinner',
    tags: ['chicken', 'quick dinner', 'one pan', 'sample'], favorite: true,
    notes: 'Development sample recipe.',
    ingredients: [
      ['For the chicken', '1 1/2 lb bone-in chicken thighs', '1/2 tsp kosher salt, divided', '2–3 tbsp olive oil'],
      ['For the sauce', '4 cloves garlic, minced', '1/3 cup chicken broth', 'Juice of 1 lemon', '2 tbsp cold butter', 'Fresh parsley, for garnish'],
    ],
    steps: [
      'Pat the chicken dry and season all over with 1/4 tsp of the salt.',
      'Heat the oil in a large skillet over medium-high heat. Lay the thighs in skin-side down and cook for 12 minutes without moving them.',
      'Flip and cook for 8–10 minutes more, until cooked through. Move to a plate.',
      'Pour off all but a spoonful of fat. Add the garlic and cook for 1 minute.',
      'Add the broth, lemon juice and remaining salt; simmer for 3 minutes. Swirl in the butter, spoon over the chicken and scatter with parsley.',
    ],
  },
  {
    title: 'Buttermilk Pancakes',
    description: 'Tall, tender pancakes with a lightly crisp edge.',
    baseServings: 4, yieldUnit: null, prepMinutes: 10, cookMinutes: 20, totalMinutes: null, category: 'breakfast',
    tags: ['weekend', 'sample'], notes: 'Development sample recipe.',
    ingredients: ['2 cups all-purpose flour', '2 tbsp sugar', '1 1/2 tsp baking powder', '1/2 tsp baking soda', '1/2 tsp salt', '2 cups buttermilk', '2 eggs', '3 tbsp melted butter', 'Maple syrup, for serving'],
    steps: [
      'Whisk the flour, sugar, baking powder, baking soda and salt in a large bowl.',
      'In another bowl, whisk the buttermilk, eggs and melted butter. Pour into the dry ingredients and stir until just combined; a few lumps are fine.',
      'Rest the batter for 5 minutes while a griddle heats over medium heat.',
      'Cook 1/4 cup portions for about 2 minutes per side, until golden. Serve with maple syrup.',
    ],
  },
  {
    title: 'Brown Butter Chocolate Chip Cookies',
    description: 'Nutty, chewy cookies with crisp edges.',
    baseServings: 24, yieldUnit: 'cookies', prepMinutes: 25, cookMinutes: 12, totalMinutes: 60, category: 'desserts',
    tags: ['baking', 'chocolate', 'sample'], notes: 'Development sample recipe. Chill the dough for 30 minutes for thicker cookies.',
    ingredients: ['1 cup (226g) unsalted butter', '2 1/4 cups (280g) all-purpose flour', '1 tsp baking soda', '1 tsp kosher salt', '1 cup packed brown sugar', '1/2 cup granulated sugar', '1 egg', '1 egg yolk', '2 tsp vanilla extract', '10 oz dark chocolate, chopped'],
    steps: [
      'Brown the butter in a saucepan over medium heat, swirling, until it smells nutty. Cool for 10 minutes.',
      'Whisk the flour, baking soda and salt.',
      'Beat the butter with both sugars, then the egg, yolk and vanilla. Fold in the flour, then the chocolate.',
      'Scoop 2-tablespoon balls onto lined sheets and bake at 350°F for 10–12 minutes.',
    ],
  },
  {
    title: 'Weeknight Tomato Soup',
    description: 'Silky and quick, from pantry staples.',
    baseServings: 4, yieldUnit: null, prepMinutes: 10, cookMinutes: 25, totalMinutes: 35, category: 'lunch',
    tags: ['vegetarian', 'soup', 'sample'], notes: 'Development sample recipe.',
    ingredients: ['2 tbsp butter', '1 onion, diced', '2 cloves garlic, sliced', '1 (28 oz) can whole tomatoes', '2 cups vegetable stock', '1/4 cup heavy cream (optional)', 'Salt and pepper, to taste'],
    steps: [
      'Melt the butter in a pot and soften the onion for about 8 minutes. Add the garlic for 1 minute.',
      'Add the tomatoes and stock. Simmer for 20 minutes.',
      'Blend until smooth, stir in the cream if using, and season to taste.',
    ],
  },
  {
    title: 'Charred Green Beans with Almonds',
    description: null,
    baseServings: null, yieldUnit: null, prepMinutes: 5, cookMinutes: 10, totalMinutes: null, category: 'sides',
    tags: ['vegetables', 'sample'], notes: 'Development sample with no servings, to show the "set servings" flow.',
    ingredients: ['1 lb green beans, trimmed', '1 tbsp olive oil', '1/4 cup sliced almonds', '1 tsp lemon zest', 'Flaky salt'],
    steps: ['Heat a skillet until very hot. Add the oil and beans and cook for 6–8 minutes, tossing occasionally, until charred in spots.', 'Toss with almonds, lemon zest and salt.'],
  },
  {
    title: 'Salsa Verde',
    description: 'A sharp herb sauce for grilled meat, fish and vegetables.',
    baseServings: 6, yieldUnit: null, prepMinutes: 10, cookMinutes: null, totalMinutes: 10, category: 'sauces',
    tags: ['herbs', 'no-cook', 'sample'], notes: 'Development sample recipe.',
    ingredients: ['1 cup flat-leaf parsley, finely chopped', '2 tbsp capers, chopped', '1 clove garlic, grated', '1 tsp Dijon mustard', '1/2 cup olive oil', '1 tbsp red wine vinegar'],
    steps: ['Stir everything together and season with salt. Rest 10 minutes before serving.'],
  },
];

function expand(items: Sample['ingredients']) {
  return items.flatMap((item) => {
    const [group, ...lines] = typeof item === 'string' ? [null, item] : item;
    return lines.map((line) => ({ id: newId(), group, ...parseIngredientLine(line) }));
  });
}

function expandSteps(items: Sample['steps']) {
  return items.flatMap((item) => {
    const [group, ...lines] = typeof item === 'string' ? [null, item] : item;
    return lines.map((text) => ({ id: newId(), group, text }));
  });
}

export function sampleRecipes(note = 'Sample recipe.'): RecipeInput[] {
  return SAMPLES.map((s) => ({
    ...s,
    notes: s.notes === 'Development sample recipe.' ? note : s.notes,
    favorite: s.favorite ?? false,
    originalYield: null,
    imageUrl: null,
    sourceType: 'manual',
    sourceUrl: null,
    sourceAuthor: null,
    sourceName: null,
    ingredients: expand(s.ingredients),
    steps: expandSteps(s.steps),
  }));
}
