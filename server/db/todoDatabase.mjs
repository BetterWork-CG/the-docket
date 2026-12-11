import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { listInstances, legacyAppDbPath, appDbPathForInstance } from "../lib/jiraInstances.mjs";

export function openTodoDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "personal-todos.sqlite"));
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL DEFAULT '',
      priority INTEGER NOT NULL DEFAULT 3,
      due_date TEXT NOT NULL DEFAULT '',
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT NOT NULL DEFAULT '',
      client_id TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS todo_migration_ledger (
      source_id TEXT NOT NULL,
      source_table TEXT NOT NULL,
      source_record_id INTEGER NOT NULL,
      destination_id INTEGER NOT NULL,
      PRIMARY KEY (source_id, source_table, source_record_id)
    );
  `);
  initTrackerSchema(db);
  return db;
}

const addColumnIfMissing = (db, table, column, definition) => {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
};

export function initTrackerSchema(db) {
  addColumnIfMissing(db, "todos", "show_on_task_management", "INTEGER NOT NULL DEFAULT 1");
  db.exec(`
    CREATE TABLE IF NOT EXISTS tracker_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'hours',
      goal_type TEXT NOT NULL DEFAULT 'none' CHECK (goal_type IN ('none', 'minimum', 'limit')),
      goal_amount REAL,
      period_start TEXT,
      period_end TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE UNIQUE INDEX IF NOT EXISTS tracker_categories_name_nocase ON tracker_categories (name COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS tracker_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES tracker_categories(id),
      entry_date TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS tracker_entries_category_date ON tracker_entries (category_id, entry_date);
    CREATE TABLE IF NOT EXISTS tracker_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS personal_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      criteria TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      period_start TEXT,
      period_end TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS personal_goal_links (
      goal_id INTEGER NOT NULL REFERENCES personal_goals(id) ON DELETE CASCADE,
      link_type TEXT NOT NULL CHECK (link_type IN ('tracker_category', 'jira_issue')),
      ref TEXT NOT NULL,
      PRIMARY KEY (goal_id, link_type, ref)
    );
    CREATE TABLE IF NOT EXISTS praise_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS praise_types_name_nocase ON praise_types (name COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS praise_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      received_date TEXT NOT NULL,
      type_id INTEGER NOT NULL REFERENCES praise_types(id),
      from_name TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      link TEXT NOT NULL DEFAULT '',
      goal_id INTEGER REFERENCES personal_goals(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS praise_entries_received ON praise_entries (received_date);
    CREATE TABLE IF NOT EXISTS calendar_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('file', 'url')),
      url TEXT NOT NULL DEFAULT '',
      imported_at TEXT,
      event_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS calendar_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES calendar_sources(id),
      uid TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      organizer TEXT NOT NULL DEFAULT '',
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      all_day INTEGER NOT NULL DEFAULT 0,
      busy INTEGER NOT NULL DEFAULT 1,
      logged_entry_id INTEGER
    );
    CREATE INDEX IF NOT EXISTS calendar_events_start ON calendar_events (start_at);
    CREATE TABLE IF NOT EXISTS mcp_activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      tool TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      ok INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS eod_notes (
      note_date TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const praiseSeeded = db.prepare("SELECT value FROM tracker_meta WHERE key = 'seeded_praise_types'").get();
  if (!praiseSeeded) {
    db.transaction(() => {
      if (db.prepare("SELECT COUNT(*) AS n FROM praise_types").get().n === 0) {
        const insert = db.prepare("INSERT INTO praise_types (name, sort_order) VALUES (?, ?)");
        ["Praise email", "Chat or Teams message", "Feedback", "Recognition award", "Other"].forEach((name, index) => insert.run(name, index));
      }
      db.prepare("INSERT INTO tracker_meta (key, value) VALUES ('seeded_praise_types', '1')").run();
    })();
  }
  const seeded = db.prepare("SELECT value FROM tracker_meta WHERE key = 'seeded_default_categories'").get();
  if (!seeded) {
    db.transaction(() => {
      if (db.prepare("SELECT COUNT(*) AS n FROM tracker_categories").get().n === 0) {
        const insert = db.prepare("INSERT INTO tracker_categories (name, unit, goal_type, sort_order) VALUES (?, 'hours', ?, ?)");
        insert.run("Training", "minimum", 0);
        insert.run("Time off", "limit", 1);
      }
      db.prepare("INSERT INTO tracker_meta (key, value) VALUES ('seeded_default_categories', '1')").run();
    })();
  }
}

export function listTodoSources(metaDb, dataDir) {
  const ids = new Set(listInstances(metaDb).map((instance) => instance.id));
  // Site deletion leaves recovery databases behind; their filenames retain source identity.
  for (const name of fs.readdirSync(dataDir)) {
    const match = /^workweek-(.+)\.sqlite$/.exec(name);
    if (match) ids.add(match[1]);
  }
  return [
    { sourceId: "legacy", dbPath: legacyAppDbPath(dataDir) },
    ...Array.from(ids, (id) => {
      const copy = metaDb.prepare("SELECT value FROM jira_instance_meta WHERE key = ?").get(`legacy_db_copy_records:${id}`);
      const seeded = metaDb.prepare("SELECT value FROM jira_instance_meta WHERE key = ?").get(`legacy_db_seeded:${id}`);
      return {
        sourceId: `site:${id}`,
        dbPath: appDbPathForInstance(dataDir, id),
        copiedRecords: copy ? JSON.parse(copy.value) : null,
        // The old flag also means copying was skipped. It cannot establish lineage.
        ambiguousLineage: Boolean(seeded && !copy),
      };
    }),
  ];
}

function copyTodoRecord(todoDb, source, table, row, result) {
  const remember = todoDb.prepare("INSERT INTO todo_migration_ledger VALUES (?, ?, ?, ?)");
  if (source.copiedRecords?.[table]?.includes(row.source_record_id)) {
    const original = todoDb.prepare("SELECT destination_id FROM todo_migration_ledger WHERE source_id = 'legacy' AND source_table = ? AND source_record_id = ?")
      .get(table, row.source_record_id);
    if (!original) {
      result.unresolved.push({ sourceId: source.sourceId, sourceTable: table, count: 1,
        reason: "Copied legacy record has no canonical migration; source retained for recovery." });
      return;
    }
    remember.run(source.sourceId, table, row.source_record_id, original.destination_id);
    result.alreadyMigrated++;
    return;
  }
  const values = table === "todos" ? row : {
    text: row.text, priority: 3, due_date: "", done: row.done,
    // Reminder updated_at is neither a creation date nor a completion date.
    created_at: "", completed_at: "",
  };
  const inserted = todoDb.prepare(`INSERT INTO todos (text, priority, due_date, done, created_at, completed_at)
    VALUES (@text, @priority, @due_date, @done, @created_at, @completed_at)`).run(values);
  remember.run(source.sourceId, table, row.source_record_id, inserted.lastInsertRowid);
  result.copied++;
}

function migrateTodoTable(todoDb, sourceDb, source, table, result) {
  const hasTable = (name) => Boolean(sourceDb.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  if (!hasTable(table)) return;
  const ledger = todoDb.prepare("SELECT destination_id FROM todo_migration_ledger WHERE source_id = ? AND source_table = ? AND source_record_id = ?");
  const sql = table === "todos" ? "SELECT *, id AS source_record_id FROM todos ORDER BY id"
    : "SELECT *, slot_index AS source_record_id FROM reminders WHERE trim(text) != '' ORDER BY slot_index";
  const rows = sourceDb.prepare(sql).all().filter((row) => {
    if (!ledger.get(source.sourceId, table, row.source_record_id)) return true;
    result.alreadyMigrated++;
    return false;
  });
  if (rows.length === 0) return;
  if (source.ambiguousLineage || (table === "reminders" && hasTable("todos"))) {
    // No old conversion ledger exists, even when todos is empty after deletion.
    result.unresolved.push({ sourceId: source.sourceId, sourceTable: table, count: rows.length,
      reason: source.ambiguousLineage ? "Legacy copy lineage is unknown; source records retained for recovery." : "Reminder conversion history is unknown; source records retained for recovery." });
    return;
  }
  for (const row of rows) copyTodoRecord(todoDb, source, table, row, result);
}

export function migratePersonalTodos(todoDb, sources) {
  const result = { copied: 0, alreadyMigrated: 0, unresolved: [] };
  const seen = new Set();
  todoDb.transaction(() => {
    for (const source of sources) {
      if (seen.has(source.sourceId) || !fs.existsSync(source.dbPath)) continue;
      seen.add(source.sourceId);
      const db = new Database(source.dbPath, { readonly: true, fileMustExist: true });
      try {
        for (const table of ["todos", "reminders"]) migrateTodoTable(todoDb, db, source, table, result);
      } finally {
        db.close();
      }
    }
  })();
  return result;
}
