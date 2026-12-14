import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";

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
    const currentUserId = Number(user.userId);

    const [roleRows]: any[] = await pool.query(
      `SELECT Role, IsOwner FROM hub_role WHERE UserId = ? AND HubId = ?`,
      [currentUserId, hubIdNum]
    );

    const isOwner = roleRows.some(
      (r: any) => r.IsOwner === 1 || r.Role === "Owner" || r.Role === "Master"
    );
    const canEditMember = await hasPermission(
      String(currentUserId),
      String(hubIdNum),
      PERMISSIONS.EDIT_MEMBER
    );
    const canViewTeacher = await hasPermission(
      String(currentUserId),
      String(hubIdNum),
      PERMISSIONS.VIEW_TEACHER
    );
    const canManageAll = isOwner || canEditMember;

    const whereSql =
      canManageAll || canViewTeacher
        ? "WHERE hr.HubId = ?"
        : "WHERE hr.HubId = ? AND u.UserId = ?";
    const queryParams =
      canManageAll || canViewTeacher ? [hubIdNum] : [hubIdNum, currentUserId];

    const [rows]: any[] = await pool.query(
      `SELECT 
          u.UserId AS id,
          u.Name AS name,
          u.Email AS email,
          hr.Role AS role_hub,
          hr.IsOwner AS is_owner,
          u.FaceDescriptor AS face_descriptor,
          u.FaceImageUrl AS face_img_url
       FROM hub_role hr
       INNER JOIN user u ON hr.UserId = u.UserId
       ${whereSql}
       ORDER BY hr.IsOwner DESC, u.Name ASC`,
      queryParams
    );

    const teachers = rows.map((r: any) => ({
      id: Number(r.id),
      name: r.name,
      email: r.email,
      role_hub: r.role_hub,
      is_owner: Boolean(r.is_owner),
      is_registered: Boolean(r.face_descriptor),
      face_img_url: r.face_img_url || null,
    }));

    return NextResponse.json({
      status: "success",
      currentUserId,
      canManageAll,
      teachers,
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET teachers face-registry error:", error);
    return NextResponse.json({ message: "Internal Server Error", error: error.message }, { status: 500 });
  }
}
