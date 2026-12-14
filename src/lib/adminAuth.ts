import pool from "@/lib/db";
import { getCurrentUser } from "@/lib/curentUser";

export interface AdminUser {
  userId: number;
  name: string;
  email: string;
  role: string;
}

export type AdminAuthResult =
  | { ok: true; admin: AdminUser }
  | { ok: false; status: 401 | 403; message: string };

/**
 * Verifies the current session belongs to a System Administrator
 * (`IsAdmin = 1` or `Role = 'Admin'` in the `user` table).
 */
export async function requireSystemAdmin(): Promise<AdminAuthResult> {
  const session = await getCurrentUser();
  if (!session?.userId) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  const [rows]: any[] = await pool.query(
    "SELECT UserId, Name, Email, Role, IsAdmin FROM user WHERE UserId = ? LIMIT 1",
    [session.userId]
  );

  if (!rows || rows.length === 0) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }

  const row = rows[0];
  const isAdmin = Number(row.IsAdmin) === 1 || row.Role === "Admin";

  if (!isAdmin) {
    return {
      ok: false,
      status: 403,
      message: "Forbidden: System Administrator access required.",
    };
  }

  return {
    ok: true,
    admin: {
      userId: Number(row.UserId),
      name: String(row.Name),
      email: String(row.Email),
      role: String(row.Role || "Admin"),
    },
  };
}
