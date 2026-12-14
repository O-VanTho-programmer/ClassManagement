import pool from "@/lib/db";

export interface TeacherAgentConfig {
  configId: number;
  hubId: number;
  userId: number;
  agentName: string;
  isEnabled: boolean;
  canReadClassesSchedule: boolean;
  canReadHomework: boolean;
  canReadNotifications: boolean;
  canReadAttendanceGrades: boolean;
  canTriggerAutoGrading: boolean;
  canDraftLeaveRequest: boolean;
  canSendTelegramReminder: boolean;
  autoBriefingOnHubEnter: boolean;
  lastBriefingDate: string | null;
  autoGradeEnabled: boolean;
  autoGradeThreshold: number;
  autoGradeClassIds: number[] | null;
}

function parseClassIds(raw: any): number[] | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) {
    const nums = raw.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
    return nums;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
      }
    } catch {
      return null;
    }
  }
  return null;
}

function mapConfigRow(row: any): TeacherAgentConfig {
  return {
    configId: Number(row.ConfigId),
    hubId: Number(row.HubId),
    userId: Number(row.UserId),
    agentName: String(row.AgentName || "ClassHub Copilot"),
    isEnabled: Boolean(row.IsEnabled),
    canReadClassesSchedule: Boolean(row.CanReadClassesSchedule),
    canReadHomework: Boolean(row.CanReadHomework),
    canReadNotifications: Boolean(row.CanReadNotifications),
    canReadAttendanceGrades: Boolean(row.CanReadAttendanceGrades),
    canTriggerAutoGrading: Boolean(row.CanTriggerAutoGrading),
    canDraftLeaveRequest: Boolean(row.CanDraftLeaveRequest),
    canSendTelegramReminder: Boolean(row.CanSendTelegramReminder ?? 1),
    autoBriefingOnHubEnter: Boolean(row.AutoBriefingOnHubEnter),
    lastBriefingDate: row.LastBriefingDateStr || null,
    autoGradeEnabled: Boolean(row.AutoGradeEnabled),
    autoGradeThreshold: Number(row.AutoGradeThreshold || 5),
    autoGradeClassIds: parseClassIds(row.AutoGradeClassIds),
  };
}

export async function getOrCreateAgentConfig(
  hubId: number,
  userId: number
): Promise<TeacherAgentConfig> {
  const selectSql = `
    SELECT *, DATE_FORMAT(LastBriefingDate, '%Y-%m-%d') AS LastBriefingDateStr
    FROM teacher_agent_config
    WHERE HubId = ? AND UserId = ?
    LIMIT 1
  `;

  const [rows]: any[] = await pool.query(selectSql, [hubId, userId]);
  if (rows.length > 0) {
    return mapConfigRow(rows[0]);
  }

  await pool.query(
    `INSERT IGNORE INTO teacher_agent_config (HubId, UserId) VALUES (?, ?)`,
    [hubId, userId]
  );

  const [createdRows]: any[] = await pool.query(selectSql, [hubId, userId]);
  return mapConfigRow(createdRows[0]);
}

export async function updateAgentConfig(
  hubId: number,
  userId: number,
  patch: Partial<TeacherAgentConfig>
): Promise<TeacherAgentConfig> {
  const current = await getOrCreateAgentConfig(hubId, userId);

  const agentName =
    patch.agentName !== undefined
      ? String(patch.agentName).trim().slice(0, 100) || "ClassHub Copilot"
      : current.agentName;
  const isEnabled = patch.isEnabled !== undefined ? (patch.isEnabled ? 1 : 0) : current.isEnabled ? 1 : 0;
  const canReadClassesSchedule =
    patch.canReadClassesSchedule !== undefined
      ? patch.canReadClassesSchedule ? 1 : 0
      : current.canReadClassesSchedule ? 1 : 0;
  const canReadHomework =
    patch.canReadHomework !== undefined
      ? patch.canReadHomework ? 1 : 0
      : current.canReadHomework ? 1 : 0;
  const canReadNotifications =
    patch.canReadNotifications !== undefined
      ? patch.canReadNotifications ? 1 : 0
      : current.canReadNotifications ? 1 : 0;
  const canReadAttendanceGrades =
    patch.canReadAttendanceGrades !== undefined
      ? patch.canReadAttendanceGrades ? 1 : 0
      : current.canReadAttendanceGrades ? 1 : 0;
  const canTriggerAutoGrading =
    patch.canTriggerAutoGrading !== undefined
      ? patch.canTriggerAutoGrading ? 1 : 0
      : current.canTriggerAutoGrading ? 1 : 0;
  const canDraftLeaveRequest =
    patch.canDraftLeaveRequest !== undefined
      ? patch.canDraftLeaveRequest ? 1 : 0
      : current.canDraftLeaveRequest ? 1 : 0;
  const canSendTelegramReminder =
    patch.canSendTelegramReminder !== undefined
      ? patch.canSendTelegramReminder ? 1 : 0
      : current.canSendTelegramReminder ? 1 : 0;
  const autoBriefingOnHubEnter =
    patch.autoBriefingOnHubEnter !== undefined
      ? patch.autoBriefingOnHubEnter ? 1 : 0
      : current.autoBriefingOnHubEnter ? 1 : 0;
  const autoGradeEnabled =
    patch.autoGradeEnabled !== undefined
      ? patch.autoGradeEnabled ? 1 : 0
      : current.autoGradeEnabled ? 1 : 0;

  let threshold =
    patch.autoGradeThreshold !== undefined
      ? Number(patch.autoGradeThreshold)
      : current.autoGradeThreshold;
  if (!Number.isFinite(threshold)) threshold = 5;
  threshold = Math.max(1, Math.min(50, Math.round(threshold)));

  let classIdsJson: string | null = current.autoGradeClassIds
    ? JSON.stringify(current.autoGradeClassIds)
    : null;
  if (patch.autoGradeClassIds !== undefined) {
    if (patch.autoGradeClassIds === null) {
      classIdsJson = null;
    } else if (Array.isArray(patch.autoGradeClassIds)) {
      const cleaned = Array.from(
        new Set(patch.autoGradeClassIds.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))
      );
      classIdsJson = JSON.stringify(cleaned);
    }
  }

  await pool.query(
    `UPDATE teacher_agent_config
     SET AgentName = ?,
         IsEnabled = ?,
         CanReadClassesSchedule = ?,
         CanReadHomework = ?,
         CanReadNotifications = ?,
         CanReadAttendanceGrades = ?,
         CanTriggerAutoGrading = ?,
         CanDraftLeaveRequest = ?,
         CanSendTelegramReminder = ?,
         AutoBriefingOnHubEnter = ?,
         AutoGradeEnabled = ?,
         AutoGradeThreshold = ?,
         AutoGradeClassIds = ?
     WHERE HubId = ? AND UserId = ?`,
    [
      agentName,
      isEnabled,
      canReadClassesSchedule,
      canReadHomework,
      canReadNotifications,
      canReadAttendanceGrades,
      canTriggerAutoGrading,
      canDraftLeaveRequest,
      canSendTelegramReminder,
      autoBriefingOnHubEnter,
      autoGradeEnabled,
      threshold,
      classIdsJson,
      hubId,
      userId,
    ]
  );

  return getOrCreateAgentConfig(hubId, userId);
}

export async function logAgentActivity(input: {
  hubId: number;
  userId: number;
  eventType: string;
  summary: string;
  details?: any;
  status?: "Success" | "Skipped" | "Failed";
}) {
  try {
    await pool.query(
      `INSERT INTO teacher_agent_activity_log (HubId, UserId, EventType, Summary, DetailsJson, Status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.hubId,
        input.userId,
        input.eventType.slice(0, 50),
        input.summary.slice(0, 500),
        input.details ? JSON.stringify(input.details) : null,
        input.status || "Success",
      ]
    );
  } catch (err) {
    console.error("[AgentLog] Failed to record agent activity:", err);
  }
}

export async function getTeacherScopedClasses(hubId: number, userId: number): Promise<{
  isOwner: boolean;
  canViewAll: boolean;
  classes: Array<{ classId: number; name: string; subject: string; status: string }>;
}> {
  const [roleRows]: any[] = await pool.query(
    `SELECT DISTINCT hr.Role, hr.IsOwner, p.Code
     FROM hub_role hr
     LEFT JOIN hub_permissions hp ON hr.HubRoleId = hp.HubRoleId
     LEFT JOIN permissions p ON hp.PermissionId = p.PermissionId
     WHERE hr.UserId = ? AND hr.HubId = ?`,
    [userId, hubId]
  );

  const isOwner = roleRows.some(
    (r: any) => r.IsOwner === 1 || r.Role === "Owner" || r.Role === "Master"
  );
  const canViewAll = isOwner || roleRows.some((r: any) => r.Code === "VIEW_ALL_CLASS");

  const sql = canViewAll
    ? `SELECT ClassId AS classId, Name AS name, Subject AS subject, Status AS status
       FROM class WHERE HubId = ? ORDER BY ClassId ASC`
    : `SELECT ClassId AS classId, Name AS name, Subject AS subject, Status AS status
       FROM class WHERE HubId = ? AND (TeacherUserId = ? OR AssistantUserId = ?) ORDER BY ClassId ASC`;

  const params = canViewAll ? [hubId] : [hubId, userId, userId];
  const [classes]: any[] = await pool.query(sql, params);

  return { isOwner, canViewAll, classes };
}
