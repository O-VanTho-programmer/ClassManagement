import mysql from "mysql2/promise";

const dbHost = process.env.DB_HOST || "localhost";
const isCloudHost =
  dbHost.includes("tidbcloud.com") ||
  dbHost.includes("aivencloud.com") ||
  dbHost.includes("psdb.cloud") ||
  process.env.DB_PORT === "4000";
const useSsl =
  process.env.DB_SSL === "true" ||
  (isCloudHost && process.env.DB_SSL !== "false");
const defaultConnectionLimit = process.env.NODE_ENV === "production" ? 5 : 10;

const pool = mysql.createPool({
  host: dbHost,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "class_management",
  port: parseInt(process.env.DB_PORT || "3306", 10),
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT || String(defaultConnectionLimit), 10),
  enableKeepAlive: true,
  connectTimeout: 10000,
  ...(useSsl
    ? {
        ssl: {
          minVersion: "TLSv1.2",
          rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
        },
      }
    : {}),
});

export default pool;
