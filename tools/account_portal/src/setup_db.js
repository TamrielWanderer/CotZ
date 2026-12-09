// Creates the portal's own tables by running sql/portal_tables.sql.
// Usage: node --env-file=.env src/setup_db.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

import { loadConfig } from './config.js';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql', 'portal_tables.sql');
const sql = (await fs.readFile(file, 'utf8')).replace(/^--.*$/gm, '');
const connection = await mysql.createConnection(loadConfig().db);

try {
    for (const statement of sql.split(';')) {
        if (statement.trim() !== '') {
            await connection.query(statement);
        }
    }
    console.log('Portal tables are ready.');
} finally {
    await connection.end();
}
