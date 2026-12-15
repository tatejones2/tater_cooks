/**
 * Development-only sample recipes, clearly tagged "sample". Run with: npm run seed
 * Skips any sample whose title already exists, and refuses to run in production unless --force.
 */
import { sampleRecipes } from '@mise/shared';
import { loadConfig } from '../config';
import { RecipeRepository } from '../services/recipes/repository';
import { openDatabase } from './index';

const config = loadConfig({ ...process.env, AUTH_MODE: process.env.AUTH_MODE || 'none', HOST: '127.0.0.1' });
if (config.production && !process.argv.includes('--force')) {
  console.error('Refusing to seed sample data in production. Pass --force if you really want it.');
  process.exit(1);
}
const db = openDatabase(config.databasePath);
const repo = new RecipeRepository(db);
const existing = new Set(repo.list().map((r) => r.title));
let added = 0;
for (const recipe of sampleRecipes('Development sample recipe.')) {
  if (existing.has(recipe.title)) continue;
  repo.create(recipe);
  added++;
}
console.log(`Seeded ${added} sample recipe(s) into ${config.databasePath}`);
db.close();
