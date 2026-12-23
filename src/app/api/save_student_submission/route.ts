import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, PERMISSIONS } from "@/lib/permissions";
import type { PoolConnection } from "mysql2/promise";
import { deleteCloudImage } from "@/lib/cloudinary/cloudinary";
import { dispatchNotification } from "@/lib/notifications";
import { enqueueAgentAutoGradingIfEligible } from "@/lib/agent/autoGradingEngine";
import { dispatchGradingJobToQueue } from "@/lib/queue/gradingQueue";

export const maxDuration = 300;


export async function POST(req: Request) {
    let connection: PoolConnection | undefined;
    try {
        const { studentHomeworkId, dueDate, submissionDataUrls } = await req.json();

        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Get hubId from studentHomeworkId
        const [studentHomework]: any[] = await connection.query(`
            SELECT h.HubId, sh.UploadSubmission
            FROM student_homework sh
            JOIN class_homework ch ON sh.ClassHomeworkId = ch.ClassHomeworkId
            JOIN homework h ON ch.HomeworkId = h.HomeworkId
            WHERE sh.StudentHomeworkId = ?
        `, [studentHomeworkId]);

        if (studentHomework.length === 0) {
            await connection.rollback();
            return NextResponse.json({ message: "Student homework not found" }, { status: 404 });
        }

        const hubId = studentHomework[0].HubId;
        const existingSubmission = studentHomework[0].UploadSubmission;

        // Check permission - students can submit their own homework, but we still check VIEW_HOMEWORK
        // In a real system, you might want to check if the user is the student themselves
        const permissionCheck = await checkPermission(req, PERMISSIONS.VIEW_HOMEWORK, hubId);
        if (permissionCheck instanceof NextResponse) {
            await connection.rollback();
            return permissionCheck;
        }

        const dueDateHomework = new Date(dueDate);
        const currentDate = new Date();

        let timingStatus = 'InTime';

        if (dueDateHomework < currentDate) {
            timingStatus = 'Overdue';
        }

        // Delete old images if they exist (before updating the database)
        if (existingSubmission) {
            try {
                const oldImagesUrl = JSON.parse(existingSubmission);

                if (Array.isArray(oldImagesUrl)) {
                    // Delete old images from Cloudinary (non-transactional, but we handle errors)
                    await Promise.all(oldImagesUrl.map(async (item: any) => {
                        const publicId = item.public_id;
                        if (publicId) {
                            try {
                                await deleteCloudImage(publicId);
                            } catch (deleteError) {
                                console.error("Error deleting old image from Cloudinary:", deleteError);
                                // Continue even if deletion fails
                            }
                        }
                    }));
                }
            } catch (parseError) {
                console.error("Error parsing old submission JSON:", parseError);
            }
        }

        const jsonUrlsList = JSON.stringify(submissionDataUrls);

        const querySaveStudentSubmission = `
            UPDATE student_homework 
            SET 
                UploadSubmission = ?,
                Status = 'Submitted',
                TimingStatus = ?,
                SubmittedDate = NOW()
            WHERE StudentHomeworkId = ?
        `;

        await connection.query(querySaveStudentSubmission, [jsonUrlsList, timingStatus, studentHomeworkId]);

        // Retrieve metadata for notifications
        const [metaData]: any[] = await connection.query(`
            SELECT 
                ch.ClassId, 
                h.Title AS HomeworkTitle,
                s.Name AS StudentName
            FROM student_homework sh
            JOIN class_homework ch ON sh.ClassHomeworkId = ch.ClassHomeworkId
            JOIN homework h ON ch.HomeworkId = h.HomeworkId
            JOIN student s ON sh.StudentId = s.StudentId
            WHERE sh.StudentHomeworkId = ?
        `, [studentHomeworkId]);

        await connection.commit();

        if (metaData && metaData.length > 0) {
            const { ClassId, HomeworkTitle, StudentName } = metaData[0];
            try {
                await dispatchNotification({
                    hubId,
                    classId: ClassId,
                    title: `Homework Submitted: ${HomeworkTitle}`,
                    snippet: `${StudentName} has submitted homework for ${HomeworkTitle}.`,
                    content: `<p>Dear Teacher,</p>
                              <p>We are notifying you that student <b>${StudentName}</b> has submitted their homework for <b>${HomeworkTitle}</b>.</p>
                              <div class="my-4 p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-1">
                                <ul class="list-disc pl-5 text-xs text-gray-600">
                                  <li><b>Submission Status:</b> Submitted (${timingStatus})</li>
                                  <li><b>Timestamp:</b> ${new Date().toLocaleString()}</li>
                                </ul>
                              </div>
                              <p>Please review the gradebook and grade the sheet at your earliest convenience.</p>`,
                    category: 'homework',
                    type: 'submission_received',
                    deepLink: `/dashboard/hub/${hubId}/grade_book/${ClassId}`
                });
            } catch (errNotif) {
                console.error("Error dispatching submission notification:", errNotif);
            }
        }

        // Check Teacher AI Agent threshold rule (N ungraded submissions -> enqueue async auto-grade)
        let autoGradingQueued = false;
        let jobId: number | null = null;
        try {
            const [chRow]: any[] = await connection.query(
                "SELECT ClassHomeworkId FROM student_homework WHERE StudentHomeworkId = ?",
                [studentHomeworkId]
            );
            if (chRow.length > 0) {
                const classHomeworkId = Number(chRow[0].ClassHomeworkId);
                const enqueueResult = await enqueueAgentAutoGradingIfEligible(classHomeworkId);
                if (
                    enqueueResult.queued &&
                    enqueueResult.jobId &&
                    enqueueResult.studentHomeworkIds?.length
                ) {
                    autoGradingQueued = true;
                    jobId = enqueueResult.jobId;
                    await dispatchGradingJobToQueue({
                        jobId: enqueueResult.jobId,
                        hubId: Number(enqueueResult.hubId),
                        classId: Number(enqueueResult.classId),
                        classHomeworkId,
                        triggeredByUserId: Number(enqueueResult.triggeredByUserId),
                        triggerSource: "threshold_rule",
                        studentHomeworkIds: enqueueResult.studentHomeworkIds,
                    });
                }
            }
        } catch (agentErr) {
            console.error("Error in Agent auto-grading hook:", agentErr);
        }

        return NextResponse.json(
            { message: "Success", autoGradingQueued, jobId },
            { status: 200 }
        );

    } catch (error: any) {
        console.error("Save Submission Error:", error);
        if (connection) await connection.rollback();
        return NextResponse.json({ message: "Error", error: error.message }, { status: 500 });
    } finally {
        if (connection) connection.release();
    }
}