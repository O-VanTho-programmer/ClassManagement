import pool from "@/lib/db";
import type { PoolConnection } from "mysql2/promise";

export interface CreateNotificationInput {
  hubId: number;
  classId?: number | null;
  senderUserId?: number | null;
  title: string;
  snippet: string;
  content: string;
  category: 'homework' | 'class' | 'system' | 'tuition' | 'billing';
  type: string;
  deepLink?: string | null;
  recipientUserIds?: number[];
  includeHubOwners?: boolean;
}

export async function dispatchNotification(input: CreateNotificationInput) {
  let connection: PoolConnection | undefined;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    let finalRecipients = input.recipientUserIds || [];

    // Automatically resolve receivers
    if (finalRecipients.length === 0 && input.classId) {
      const [classStaff]: any[] = await connection.query(
        "SELECT TeacherUserId, AssistantUserId FROM class WHERE ClassId = ?",
        [input.classId]
      );

      if (classStaff && classStaff.length > 0) {
        const { TeacherUserId, AssistantUserId } = classStaff[0];
        const staffIds = [TeacherUserId, AssistantUserId].filter(id => id !== null && id !== undefined);
        finalRecipients = Array.from(new Set(staffIds));
      }
    }

    if (input.hubId) {
      if (input.includeHubOwners !== false) {
        const [hubOwners]: any[] = await connection.query(
          "SELECT UserId FROM hub_role WHERE HubId = ? AND (IsOwner = 1 OR Role = 'Owner' OR Role = 'Master')",
          [input.hubId]
        );

        if (hubOwners && hubOwners.length > 0) {
          const ownerIds = hubOwners.map((o: any) => o.UserId).filter((id: any) => id !== null && id !== undefined);
          finalRecipients = Array.from(new Set([...finalRecipients, ...ownerIds]));
        }
      }

      // Cashier get all tuition & billing events
      const isTuitionEvent = input.category === 'tuition' || input.type.includes('tuition') || input.type.includes('invoice');
      if (isTuitionEvent) {
        const [cashierStaff]: any[] = await connection.query(
          `SELECT DISTINCT hr.UserId
           FROM hub_role hr
           LEFT JOIN hub_permissions hp ON hr.HubRoleId = hp.HubRoleId
           LEFT JOIN permissions p ON hp.PermissionId = p.PermissionId
           WHERE hr.HubId = ? AND (p.Code = 'TUITION_MANAGEMENT' OR hr.Role = 'Cashier')`,
          [input.hubId]
        );

        if (cashierStaff && cashierStaff.length > 0) {
          const cashierIds = cashierStaff.map((c: any) => c.UserId).filter((id: any) => id !== null && id !== undefined);
          finalRecipients = Array.from(new Set([...finalRecipients, ...cashierIds]));
        }
      }
    }

    // Write log
    const [notifResult] = await connection.query(
      `INSERT INTO notification (HubId, ClassId, SenderUserId, Title, Snippet, Content, Category, Type, DeepLink)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.hubId,
        input.classId || null,
        input.senderUserId || null,
        input.title,
        input.snippet,
        input.content,
        input.category,
        input.type,
        input.deepLink || null
      ]
    );

    const notificationId = (notifResult as any).insertId;

    if (finalRecipients.length > 0) {
      const recipientValues = finalRecipients.map(userId => [notificationId, userId]);
      await connection.query(
        `INSERT INTO notification_recipient (NotificationId, RecipientUserId) VALUES ?`,
        [recipientValues]
      );
    }

    await connection.commit();
    return { success: true, notificationId };

  } catch (error) {
    if (connection) {
      await connection.rollback();
    }
    console.error("Error in dispatchNotification:", error);
    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}
