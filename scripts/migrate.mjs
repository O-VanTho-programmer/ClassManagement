import crypto from "crypto";
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";

const ALREADY_EXISTS_ERRNOS = new Set([1050, 1060, 1061, 1826]);

function loadEnvLocalIfNeeded() {
  if (process.env.DB_HOST) return;
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const rawVal = trimmed.slice(eqIdx + 1).trim();
    const val = rawVal.replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function splitSqlStatements(sql) {
  const statements = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1] || "";

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "-" && next === "-") {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        continue;
      }
      if (ch === ";") {
        const trimmed = current.trim();
        if (trimmed) statements.push(trimmed);
        current = "";
        continue;
      }
    }

    if (ch === "'" && !inDouble && !inBacktick && sql[i - 1] !== "\\") {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && !inBacktick && sql[i - 1] !== "\\") {
      inDouble = !inDouble;
    } else if (ch === "`" && !inSingle && !inDouble) {
      inBacktick = !inBacktick;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

function splitTopLevelCommas(body) {
  const parts = [];
  let current = "";
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && !inDouble && !inBacktick && body[i - 1] !== "\\") {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && !inBacktick && body[i - 1] !== "\\") {
      inDouble = !inDouble;
    } else if (ch === "`" && !inSingle && !inDouble) {
      inBacktick = !inBacktick;
    } else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "(") depth++;
      else if (ch === ")" && depth > 0) depth--;
      else if (ch === "," && depth === 0) {
        const trimmed = current.trim();
        if (trimmed) parts.push(trimmed);
        current = "";
        continue;
      }
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

async function executeStatementSafely(conn, stmt, filename) {
  try {
    await conn.query(stmt);
  } catch (err) {
    const isAlreadyExists = ALREADY_EXISTS_ERRNOS.has(err?.errno);
    const isTiDbChainedAfter = err?.errno === 1054;
    if (!isAlreadyExists && !isTiDbChainedAfter) {
      throw err;
    }

    const alterMatch = stmt.match(/^ALTER\s+TABLE\s+(`[^`]+`|\S+)\s+([\s\S]+)$/i);
    if (alterMatch) {
      const tableName = alterMatch[1];
      const clauses = splitTopLevelCommas(alterMatch[2]);
      if (clauses.length > 1) {
        for (const clause of clauses) {
          try {
            await conn.query(`ALTER TABLE ${tableName} ${clause}`);
          } catch (clauseErr) {
            if (ALREADY_EXISTS_ERRNOS.has(clauseErr?.errno)) {
              console.log(
                `[migrate] Already applied clause in ${filename} (errno ${clauseErr.errno}) — skipping.`
              );
            } else {
              throw clauseErr;
            }
          }
        }
        return;
      }
    }

    if (!isAlreadyExists) {
      throw err;
    }

    console.log(
      `[migrate] Already applied in ${filename} (errno ${err.errno}) — adopting.`
    );
  }
}

async function main() {
  loadEnvLocalIfNeeded();

  const statusOnly = process.argv.includes("--status");
  const host = process.env.DB_HOST || "localhost";
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || "root";
  const password = process.env.DB_PASSWORD ?? "";
  const database = process.env.DB_NAME || "class_management";

  if (host.includes("192.168.1.87")) {
    console.error("[migrate] Refusing to connect to forbidden host 192.168.1.87.");
    process.exit(1);
  }

  const isCloudHost =
    host.includes("tidbcloud.com") ||
    host.includes("aivencloud.com") ||
    host.includes("psdb.cloud") ||
    String(port) === "4000";
  const useSsl =
    process.env.DB_SSL === "true" ||
    (isCloudHost && process.env.DB_SSL !== "false");

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    ...(useSsl
      ? {
          ssl: {
            minVersion: "TLSv1.2",
            rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
          },
        }
      : {}),
  });

  try {
    console.log(`[migrate] Connected to ${host}:${port}/${database} (ssl=${useSsl})`);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`schema_migrations\` (
        \`Filename\` VARCHAR(255) NOT NULL,
        \`Checksum\` CHAR(64) NOT NULL,
        \`AppliedAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`Filename\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const migrationsDir = path.resolve(process.cwd(), "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => /^\d{3}_.*\.sql$/i.test(f))
      .sort((a, b) => a.localeCompare(b));

    const [appliedRows] = await conn.query(
      "SELECT Filename, Checksum, AppliedAt FROM `schema_migrations`"
    );
    const appliedMap = new Map(appliedRows.map((r) => [r.Filename, r]));

    if (statusOnly) {
      for (const file of files) {
        const rec = appliedMap.get(file);
        console.log(
          `  ${rec ? "[APPLIED]" : "[PENDING]"} ${file}${rec ? ` (at ${new Date(rec.AppliedAt).toISOString()})` : ""}`
        );
      }
      return;
    }

    let newlyApplied = 0;
    let alreadyApplied = 0;

    for (const file of files) {
      if (appliedMap.has(file)) {
        alreadyApplied++;
        continue;
      }

      const fullPath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(fullPath, "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");
      const statements = splitSqlStatements(sql);

      console.log(`[migrate] Applying ${file} (${statements.length} statement(s))...`);
      try {
        for (const stmt of statements) {
          await executeStatementSafely(conn, stmt, file);
        }
        await conn.query(
          "INSERT INTO `schema_migrations` (`Filename`, `Checksum`) VALUES (?, ?)",
          [file, checksum]
        );
        newlyApplied++;
        console.log(`[migrate] Applied ${file}.`);
      } catch (err) {
        console.error(`[migrate] FAILED on ${file}:`, err?.message || err);
        process.exitCode = 1;
        return;
      }
    }

    if (newlyApplied === 0) {
      console.log(`[migrate] 0 migrations to apply, all up to date (${alreadyApplied} applied).`);
    } else {
      console.log(`[migrate] Done: ${newlyApplied} applied, ${alreadyApplied} skipped.`);
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("[migrate] Fatal error:", err?.message || err);
  process.exit(1);
});
