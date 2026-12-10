import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import { dispatchNotification } from "@/lib/notifications";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const hubIdNum = Number(hub_id);
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope");

    const [roleRows]: any[] = await pool.query(
      `SELECT Role, IsOwner FROM hub_role WHERE UserId = ? AND HubId = ?`,
      [user.userId, hubIdNum]
    );

    const isOwner = roleRows.some(
      (r: any) => r.IsOwner === 1 || r.Role === "Owner" || r.Role === "Master"
    );

    let whereClause = "WHERE tlr.HubId = ?";
    const queryParams: any[] = [hubIdNum];

    if (scope === "schedule") {
      // Calendar schedule needs Pending & Approved leaves across the hub so sessions can be disabled/rendered
      whereClause += " AND tlr.Status IN ('Pending', 'Approved')";
    } else if (!isOwner) {
      // In Request Form list, non-owner teachers see their own submitted requests
      whereClause += " AND tlr.TeacherUserId = ?";
      queryParams.push(user.userId);
    }

    const [rows]: any[] = await pool.query(
      `SELECT 
          tlr.LeaveRequestId,
          tlr.HubId,
          tlr.ClassId,
          tlr.TeacherUserId,
          DATE_FORMAT(tlr.LeaveDate, '%Y-%m-%d') AS LeaveDate,
          tlr.DayOfWeek,
          TIME_FORMAT(tlr.StartTime, '%H:%i') AS StartTime,
          TIME_FORMAT(tlr.EndTime, '%H:%i') AS EndTime,
          tlr.Reason,
          tlr.CompensationType,
          DATE_FORMAT(tlr.ProposedMakeupDate, '%Y-%m-%d') AS ProposedMakeupDate,
          TIME_FORMAT(tlr.ProposedMakeupStartTime, '%H:%i') AS ProposedMakeupStartTime,
          TIME_FORMAT(tlr.ProposedMakeupEndTime, '%H:%i') AS ProposedMakeupEndTime,
          tlr.AffectedCycleNumber,
          tlr.ExtendedDays,
          tlr.Status,
          tlr.ReviewedByUserId,
          tlr.ReviewNote,
          tlr.ReviewedAt,
          tlr.CreatedDate,
          c.Name AS ClassName,
          c.Subject AS Subject,
          t.Name AS TeacherName,
          t.Email AS TeacherEmail,
          rev.Name AS ReviewerName
       FROM teacher_leave_request tlr
       INNER JOIN class c ON tlr.ClassId = c.ClassId
       INNER JOIN user t ON tlr.TeacherUserId = t.UserId
       LEFT JOIN user rev ON tlr.ReviewedByUserId = rev.UserId
       ${whereClause}
       ORDER BY tlr.CreatedDate DESC, tlr.LeaveRequestId DESC`,
      queryParams
    );

    const stats = {
      total: rows.length,
      pending: rows.filter((r: any) => r.Status === "Pending").length,
      approved: rows.filter((r: any) => r.Status === "Approved").length,
      rejected: rows.filter((r: any) => r.Status === "Rejected").length,
    };

    return NextResponse.json({
      status: "success",
      isOwner,
      requests: rows,
      stats,
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET leave-requests error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const hubIdNum = Number(hub_id);
    const body = await req.json();

    const classId = Number(body.classId);
    const leaveDate = String(body.leaveDate || "").trim();
    const dayOfWeek = String(body.dayOfWeek || "").trim();
    const startTime = String(body.startTime || "").trim();
    const endTime = String(body.endTime || "").trim();
    const reason = String(body.reason || "").trim();
    const compensationType = body.compensationType === "MakeupSession" ? "MakeupSession" : "ExtendCycle";
    const proposedMakeupDate = body.proposedMakeupDate ? String(body.proposedMakeupDate).trim() : null;
    const proposedMakeupStartTime = body.proposedMakeupStartTime ? String(body.proposedMakeupStartTime).trim() : null;
    const proposedMakeupEndTime = body.proposedMakeupEndTime ? String(body.proposedMakeupEndTime).trim() : null;

    if (!classId || !leaveDate || !dayOfWeek || !startTime || !endTime || !reason) {
      return NextResponse.json({
        message: "classId, leaveDate, dayOfWeek, startTime, endTime, and reason are required."
      }, { status: 400 });
    }

    // Verify class belongs to hub
    const [classRows]: any[] = await pool.query(
      "SELECT ClassId, Name, Subject, HubId FROM class WHERE ClassId = ? AND HubId = ?",
      [classId, hubIdNum]
    );
    if (classRows.length === 0) {
      return NextResponse.json({ message: "Class not found in this hub" }, { status: 404 });
    }
    const classInfo = classRows[0];

    // Prevent duplicate Pending or Approved leave request for the exact same session
    const [duplicate]: any[] = await pool.query(
      `SELECT LeaveRequestId, Status
       FROM teacher_leave_request
       WHERE ClassId = ? AND LeaveDate = ? AND TIME_FORMAT(StartTime, '%H:%i') = ? AND Status IN ('Pending', 'Approved')
       LIMIT 1`,
      [classId, leaveDate, startTime.slice(0, 5)]
    );

    if (duplicate.length > 0) {
      return NextResponse.json({
        message: `A ${duplicate[0].Status.toLowerCase()} leave request already exists for this session on ${leaveDate}.`
      }, { status: 409 });
    }

    const [insertRes]: any = await pool.query(
      `INSERT INTO teacher_leave_request (
          HubId, ClassId, TeacherUserId, LeaveDate, DayOfWeek, StartTime, EndTime,
          Reason, CompensationType, ProposedMakeupDate, ProposedMakeupStartTime, ProposedMakeupEndTime, Status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        hubIdNum,
        classId,
        user.userId,
        leaveDate,
        dayOfWeek,
        startTime,
        endTime,
        reason,
        compensationType,
        proposedMakeupDate || null,
        proposedMakeupStartTime || null,
        proposedMakeupEndTime || null,
      ]
    );

    const leaveRequestId = insertRes.insertId;

    // Notify Hub Owner(s)
    try {
      const [owners]: any[] = await pool.query(
        `SELECT UserId FROM hub_role WHERE HubId = ? AND (IsOwner = 1 OR Role IN ('Owner', 'Master'))`,
        [hubIdNum]
      );
      const ownerIds = owners.map((o: any) => Number(o.UserId)).filter(Boolean);

      const compLabel =
        compensationType === "ExtendCycle"
          ? "Dời lịch học (Gia hạn kỳ hiện tại +1 buổi)"
          : `Đề xuất lịch dạy bù${proposedMakeupDate ? ` (${proposedMakeupDate}${proposedMakeupStartTime ? ` ${proposedMakeupStartTime}-${proposedMakeupEndTime || ""}` : ""})` : ""}`;

      if (ownerIds.length > 0) {
        await dispatchNotification({
          hubId: hubIdNum,
          classId,
          senderUserId: Number(user.userId),
          recipientUserIds: ownerIds,
          includeHubOwners: true,
          title: `Leave Request: ${user.name} (${classInfo.Name})`,
          snippet: `${user.name} requested leave on ${leaveDate} (${startTime}-${endTime}) for ${classInfo.Name}.`,
          content: `<p>Dear Hub Owner,</p>
                    <p>Teacher <b>${user.name}</b> has submitted a new leave request requiring your review.</p>
                    <div class="my-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                      <ul class="text-xs text-amber-900 space-y-1">
                        <li><b>Class:</b> ${classInfo.Name} (${classInfo.Subject || "Course"})</li>
                        <li><b>Leave Date:</b> ${leaveDate} (${dayOfWeek})</li>
                        <li><b>Session Time:</b> ${startTime} - ${endTime}</li>
                        <li><b>Compensation Option:</b> ${compLabel}</li>
                        <li><b>Reason:</b> ${reason}</li>
                      </ul>
                    </div>
                    <p>Please open <b>Request Form</b> to approve or reject this request.</p>`,
          category: "system",
          type: "leave_request",
          deepLink: `/dashboard/hub/${hubIdNum}/request_form`,
        });
      }
    } catch (notifErr) {
      console.error("Error dispatching leave request notification:", notifErr);
    }

    return NextResponse.json({
      status: "success",
      message: "Leave request submitted successfully.",
      leaveRequestId,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST leave-request error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
