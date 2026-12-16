import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const hubIdNum = Number(hub_id);
    const { searchParams } = new URL(req.url);
    const jobIdParam = searchParams.get("jobId");
    const classHomeworkIdParam = searchParams.get("classHomeworkId");
    const rawLimit = Number(searchParams.get("limit") || 15);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(50, Math.round(rawLimit)))
      : 15;

    const conditions = ["j.HubId = ?"];
    const queryParams: any[] = [hubIdNum];

    if (jobIdParam && Number.isFinite(Number(jobIdParam))) {
      conditions.push("j.JobId = ?");
      queryParams.push(Number(jobIdParam));
    }

    if (classHomeworkIdParam && Number.isFinite(Number(classHomeworkIdParam))) {
      conditions.push("j.ClassHomeworkId = ?");
      queryParams.push(Number(classHomeworkIdParam));
    }

    queryParams.push(limit);

    const [rows]: any[] = await pool.query(
      `SELECT
          j.JobId AS jobId,
          j.HubId AS hubId,
          j.ClassId AS classId,
          c.Name AS className,
          j.ClassHomeworkId AS classHomeworkId,
          h.Title AS homeworkTitle,
          j.TriggeredByUserId AS triggeredByUserId,
          j.TriggerSource AS triggerSource,
          j.Status AS status,
          j.PendingCount AS pendingCount,
          j.Threshold AS threshold,
          j.GradedCount AS gradedCount,
          j.NeedsReviewCount AS needsReviewCount,
          j.ModelUsed AS modelUsed,
          j.ErrorMessage AS errorMessage,
          j.CreatedAt AS createdAt,
          j.StartedAt AS startedAt,
          j.CompletedAt AS completedAt
       FROM ai_grading_job j
       LEFT JOIN class c ON j.ClassId = c.ClassId
       LEFT JOIN class_homework ch ON j.ClassHomeworkId = ch.ClassHomeworkId
       LEFT JOIN homework h ON ch.HomeworkId = h.HomeworkId
       WHERE ${conditions.join(" AND ")}
       ORDER BY j.JobId DESC
       LIMIT ?`,
      queryParams
    );

    const jobs = rows.map((r: any) => ({
      jobId: Number(r.jobId),
      hubId: Number(r.hubId),
      classId: Number(r.classId),
      className: r.className || `Class #${r.classId}`,
      classHomeworkId: Number(r.classHomeworkId),
      homeworkTitle: r.homeworkTitle || `Assignment #${r.classHomeworkId}`,
      triggeredByUserId: Number(r.triggeredByUserId),
      triggerSource: r.triggerSource,
      status: r.status,
      pendingCount: Number(r.pendingCount || 0),
      threshold: r.threshold !== null ? Number(r.threshold) : null,
      gradedCount: Number(r.gradedCount || 0),
      needsReviewCount: Number(r.needsReviewCount || 0),
      modelUsed: r.modelUsed || null,
      errorMessage: r.errorMessage || null,
      createdAt: r.createdAt,
      startedAt: r.startedAt,
      completedAt: r.completedAt,
    }));

    return NextResponse.json(
      {
        jobs,
        ...(jobIdParam ? { job: jobs[0] || null } : {}),
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("[GradingJobs GET] Error:", error);
    return NextResponse.json(
      { message: "Failed to load AI grading jobs.", error: error?.message },
      { status: 500 }
    );
  }
}
