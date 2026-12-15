/**
 * Forward-only migrations. Never edit a shipped migration; add a new one.
 * Each runs inside a transaction together with its version bookkeeping.
 */
export type Migration = { version: number; name: string; sql: string };

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    sql: `
      CREATE TABLE recipes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        base_servings INTEGER,
        yield_unit TEXT,
        original_yield TEXT,
        prep_minutes INTEGER,
        cook_minutes INTEGER,
        total_minutes INTEGER,
        ingredients TEXT NOT NULL,
        steps TEXT NOT NULL,
        category TEXT NOT NULL,
        tags TEXT NOT NULL,
        notes TEXT,
        image_url TEXT,
        favorite INTEGER NOT NULL DEFAULT 0,
        source_type TEXT NOT NULL,
        source_url TEXT,
        source_key TEXT,
        source_author TEXT,
        source_name TEXT,
        search_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_cooked_at TEXT
      );
      CREATE INDEX idx_recipes_created ON recipes(created_at);
      CREATE INDEX idx_recipes_source_key ON recipes(source_key);
      CREATE INDEX idx_recipes_category ON recipes(category);

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX idx_sessions_expires ON sessions(expires_at);
    `,
  },
];
