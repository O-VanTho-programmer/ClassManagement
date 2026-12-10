import pool from "@/lib/db";
import { getCurrentUser } from "./curentUser";
import { NextResponse } from "next/server";
import { checkPermissions } from "./permission/checkPermissions";

import { PERMISSIONS, type PermissionCode } from "./permissionConstants";
export { PERMISSIONS, type PermissionCode };

/**
 * Check if user is owner/master of a hub (has all permissions)
 */
async function isHubOwnerOrMaster(userId: string, hubId: string): Promise<boolean> {
  try {
    const [result]: any[] = await pool.query(`
      SELECT 1 FROM hub_role
      WHERE UserId = ? AND HubId = ? AND (Role = 'Master' OR IsOwner = 1)
      LIMIT 1
    `, [userId, hubId]);
    
    return result.length > 0;
  } catch (error) {
    console.error('Error checking hub owner/master:', error);
    return false;
  }
}

export async function getUserHubPermissions(userId: string, hubId: string): Promise<string[]> {
  try {
    if (await isHubOwnerOrMaster(userId, hubId)) {
      return ["Owner"]; // Special permission that grants all access
    }

    const [permissions]: any[] = await pool.query(`
      SELECT p.Code
      FROM hub_role hr
      JOIN hub_permissions hp ON hr.HubRoleId = hp.HubRoleId
      JOIN permissions p ON hp.PermissionId = p.PermissionId
      WHERE hr.UserId = ? AND hr.HubId = ?
    `, [userId, hubId]);

    return permissions.map((p: any) => p.Code);
  } catch (error) {
    console.error('Error getting user hub permissions:', error);
    return [];
  }
}

export async function hasPermission(
  userId: string,
  hubId: string,
  requiredPermission: PermissionCode | PermissionCode[]
): Promise<boolean> {
  const permissions = await getUserHubPermissions(userId, hubId);
  return checkPermissions(permissions, requiredPermission);
}

/**
 * Middleware function to check permissions in API routes
 * Returns user and hubId if permission check passes, or NextResponse with error if it fails
 * 
 * @param req - The request object
 * @param requiredPermission - Single permission or array of permissions (user needs at least one)
 * @param hubId - Optional hubId. If not provided, will try to extract from request
 * @param requestBody - Optional pre-parsed request body to avoid reading twice
 */
export async function checkPermission(
  req: Request,
  requiredPermission: PermissionCode | PermissionCode[],
  hubId?: string | null,
  requestBody?: any
): Promise<{ user: any; hubId: string } | NextResponse> {
  try {
    // Get current user
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { message: "Unauthorized: Please log in" },
        { status: 401 }
      );
    }

    // Extract hubId from request if not provided
    let finalHubId = hubId;
    if (!finalHubId) {
      if (requestBody) {
        finalHubId = requestBody.hubId || requestBody.hub_id;
      }
      
      if (!finalHubId) {
        const searchParams = new URL(req.url).searchParams;
        finalHubId = searchParams.get("hubId") || searchParams.get("hub_id");
      }
    }

    if (!finalHubId) {
      return NextResponse.json(
        { message: "Bad Request: hubId is required" },
        { status: 400 }
      );
    }

    // Check permission
    const hasAccess = await hasPermission(user.userId, finalHubId, requiredPermission);
    
    if (!hasAccess) {
      return NextResponse.json(
        { 
          message: "Forbidden: You don't have permission to perform this action",
          requiredPermission: Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission]
        },
        { status: 403 }
      );
    }

    return { user, hubId: finalHubId };
  } catch (error) {
    console.error('Error in permission check:', error);
    return NextResponse.json(
      { message: "Internal Server Error" },
      { status: 500 }
    );
  }
}

/**
 * Helper to extract hubId from classId
 */
export async function getHubIdFromClassId(classId: string): Promise<string | null> {
  try {
    const [result]: any[] = await pool.query(`
      SELECT HubId FROM class WHERE ClassId = ?
    `, [classId]);
    
    return result.length > 0 ? result[0].HubId : null;
  } catch (error) {
    console.error('Error getting hubId from classId:', error);
    return null;
  }
}

/**
 * Helper to extract hubId from homeworkId
 */
export async function getHubIdFromHomeworkId(homeworkId: string): Promise<string | null> {
  try {
    const [result]: any[] = await pool.query(`
      SELECT HubId FROM homework WHERE HomeworkId = ?
    `, [homeworkId]);
    
    return result.length > 0 ? result[0].HubId : null;
  } catch (error) {
    console.error('Error getting hubId from homeworkId:', error);
    return null;
  }
}

/**
 * Helper to extract hubId from studentId
 */
export async function getHubIdFromStudentId(studentId: string): Promise<string | null> {
  try {
    const [result]: any[] = await pool.query(`
      SELECT HubId FROM student WHERE StudentId = ?
    `, [studentId]);
    
    return result.length > 0 ? result[0].HubId : null;
  } catch (error) {
    console.error('Error getting hubId from studentId:', error);
    return null;
  }
}

