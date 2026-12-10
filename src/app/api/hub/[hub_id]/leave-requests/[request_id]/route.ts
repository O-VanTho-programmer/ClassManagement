import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { dispatchNotification } from "@/lib/notifications";
import { calculateNextSessionExtension, parseDate, formatDateYMD, type CycleExtension } from "@/lib/cycleUtils";
import type { PoolConnection } from "mysql2/promise";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ hub_id: string; request_id: string }> }
) {
  let connection: PoolConnection | undefined;
  try {
    const { hub_id, request_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const hubIdNum = Number(hub_id);
    const requestIdNum = Number(request_id);

    // Strictly restrict review actions to Hub Owner / Master
    const [roleRows]: any[] = await pool.query(
      `SELECT Role, IsOwner FROM hub_role WHERE UserId = ? AND HubId = ?`,
      [user.userId, hubIdNum]
    );
    const isOwner = roleRows.some(
      (r: any) => r.IsOwner === 1 || r.Role === "Owner" || r.Role === "Master"
    );

    if (!isOwner) {
      return NextResponse.json(
        { message: "Forbidden: Only the Hub Owner can approve or reject leave requests." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const status = body.status;
    const reviewNote = body.reviewNote !== undefined ? String(body.reviewNote).trim() : null;

    if (status !== "Approved" && status !== "Rejected") {
      return NextResponse.json({ message: "Status must be 'Approved' or 'Rejected'." }, { status: 400 });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [reqRows]: any[] = await connection.query(
      `SELECT 
          tlr.*,
          DATE_FORMAT(tlr.LeaveDate, '%Y-%m-%d') AS LeaveDateStr,
          TIME_FORMAT(tlr.StartTime, '%H:%i') AS StartTimeStr,
          TIME_FORMAT(tlr.EndTime, '%H:%i') AS EndTimeStr,
          c.Name AS ClassName,
          c.StartDate AS ClassStartDate,
          c.EndDate AS ClassEndDate,
          c.TuitionType,
          c.BillingIntervalMonths
       FROM teacher_leave_request tlr
       INNER JOIN class c ON tlr.ClassId = c.ClassId
       WHERE tlr.LeaveRequestId = ? AND tlr.HubId = ?
       FOR UPDATE`,
      [requestIdNum, hubIdNum]
    );

    if (reqRows.length === 0) {
      await connection.rollback();
      return NextResponse.json({ message: "Leave request not found" }, { status: 404 });
    }

    const leaveReq = reqRows[0];
    if (leaveReq.Status !== "Pending") {
      await connection.rollback();
      return NextResponse.json(
        { message: `Leave request has already been ${leaveReq.Status.toLowerCase()}.` },
        { status: 409 }
      );
    }

    let affectedCycleNumber: number | null = null;
    let extendedDays = 0;
    let newClassEndDate: string | null = null;

    if (status === "Approved" && leaveReq.CompensationType === "ExtendCycle") {
      // Fetch class schedule days and existing approved extensions
      const [schedRows]: any[] = await connection.query(
        "SELECT DaysOfWeek FROM schedule WHERE ClassId = ?",
        [leaveReq.ClassId]
      );
      const scheduleDays = schedRows.map((s: any) => s.DaysOfWeek);

      const [existingExtRows]: any[] = await connection.query(
        `SELECT AffectedCycleNumber AS cycleNumber, ExtendedDays AS extendedDays
         FROM teacher_leave_request
         WHERE ClassId = ?
           AND Status = 'Approved'
           AND CompensationType = 'ExtendCycle'
           AND AffectedCycleNumber IS NOT NULL
           AND ExtendedDays > 0`,
        [leaveReq.ClassId]
      );
      const existingExtensions: CycleExtension[] = existingExtRows.map((e: any) => ({
        cycleNumber: Number(e.cycleNumber),
        extendedDays: Number(e.extendedDays),
      }));

      const classStart = parseDate(
        leaveReq.ClassStartDate instanceof Date
          ? formatDateYMD(leaveReq.ClassStartDate)
          : String(leaveReq.ClassStartDate)
      ) || new Date();
      const leaveDateObj = parseDate(leaveReq.LeaveDateStr) || new Date();
      const intervalMonths =
        leaveReq.BillingIntervalMonths || (leaveReq.TuitionType === "Quarter" ? 3 : 1);

      const ext = calculateNextSessionExtension(
        classStart,
        leaveDateObj,
        intervalMonths,
        scheduleDays,
        existingExtensions
      );

      affectedCycleNumber = ext.affectedCycleNumber;
      extendedDays = ext.extendedDays;

      await connection.query(
        `UPDATE teacher_leave_request
         SET Status = 'Approved',
             ReviewedByUserId = ?,
             ReviewNote = ?,
             ReviewedAt = NOW(),
             AffectedCycleNumber = ?,
             ExtendedDays = ?
         WHERE LeaveRequestId = ?`,
        [user.userId, reviewNote, affectedCycleNumber, extendedDays, requestIdNum]
      );

      if (leaveReq.ClassEndDate) {
        await connection.query(
          `UPDATE class SET EndDate = DATE_ADD(EndDate, INTERVAL ? DAY) WHERE ClassId = ?`,
          [extendedDays, leaveReq.ClassId]
        );
        const [updatedClass]: any[] = await connection.query(
          "SELECT DATE_FORMAT(EndDate, '%Y-%m-%d') AS EndDateStr FROM class WHERE ClassId = ?",
          [leaveReq.ClassId]
        );
        newClassEndDate = updatedClass[0]?.EndDateStr || null;
      }
    } else {
      await connection.query(
        `UPDATE teacher_leave_request
         SET Status = ?,
             ReviewedByUserId = ?,
             ReviewNote = ?,
             ReviewedAt = NOW()
         WHERE LeaveRequestId = ?`,
        [status, user.userId, reviewNote, requestIdNum]
      );
    }

    await connection.commit();

    // Notify the requesting teacher (do not spam Hub Owners)
    try {
      const decisionLabel = status === "Approved" ? "Approved" : "Rejected";
      const extraInfo =
        status === "Approved" && extendedDays > 0
          ? `<p><b>Schedule Adjustment:</b> Cycle ${affectedCycleNumber} has been extended by <b>+${extendedDays} day(s)</b> so your class keeps its full session count.</p>`
          : "";

      await dispatchNotification({
        hubId: hubIdNum,
        classId: Number(leaveReq.ClassId),
        senderUserId: Number(user.userId),
        recipientUserIds: [Number(leaveReq.TeacherUserId)],
        includeHubOwners: false,
        title: `Leave Request ${decisionLabel}: ${leaveReq.ClassName}`,
        snippet: `Your leave request for ${leaveReq.ClassName} on ${leaveReq.LeaveDateStr} has been ${decisionLabel.toLowerCase()}.`,
        content: `<p>Dear Teacher,</p>
                  <p>Your leave request for <b>${leaveReq.ClassName}</b> on <b>${leaveReq.LeaveDateStr} (${leaveReq.StartTimeStr} - ${leaveReq.EndTimeStr})</b> has been <b>${decisionLabel}</b> by ${user.name}.</p>
                  ${extraInfo}
                  ${reviewNote ? `<p><b>Owner Note:</b> ${reviewNote}</p>` : ""}`,
        category: "system",
        type: status === "Approved" ? "leave_request_approved" : "leave_request_rejected",
        deepLink: `/dashboard/hub/${hubIdNum}/request_form`,
      });
    } catch (notifErr) {
      console.error("Error dispatching leave decision notification:", notifErr);
    }

    return NextResponse.json({
      status: "success",
      message: `Leave request ${status.toLowerCase()} successfully.`,
      affectedCycleNumber,
      extendedDays,
      newClassEndDate,
    }, { status: 200 });
  } catch (error: any) {
    if (connection) await connection.rollback();
    console.error("PATCH leave-request error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  } finally {
    if (connection) connection.release();
  }
}
