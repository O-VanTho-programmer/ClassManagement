import { NextResponse } from "next/server";
import { checkPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import {
  getOrCreateAgentConfig,
  getTeacherScopedClasses,
  updateAgentConfig,
} from "@/lib/agent/config";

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
    const userIdNum = Number(user.userId);

    const [config, scoped, canGradeHomework] = await Promise.all([
      getOrCreateAgentConfig(hubIdNum, userIdNum),
      getTeacherScopedClasses(hubIdNum, userIdNum),
      hasPermission(String(userIdNum), String(hubIdNum), PERMISSIONS.GRADE_HOMEWORK),
    ]);

    return NextResponse.json({
      status: "success",
      config,
      classes: scoped.classes,
      canGradeHomework,
    }, { status: 200 });
  } catch (error: any) {
    console.error("GET agent config error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ hub_id: string }> }
) {
  try {
    const { hub_id } = await params;
    const perm = await checkPermission(req, PERMISSIONS.VIEW_HUB, hub_id);
    if (perm instanceof NextResponse) return perm;

    const { user } = perm;
    const hubIdNum = Number(hub_id);
    const userIdNum = Number(user.userId);
    const body = await req.json();

    const updated = await updateAgentConfig(hubIdNum, userIdNum, body);

    return NextResponse.json({
      status: "success",
      message: "Agent configuration updated.",
      config: updated,
    }, { status: 200 });
  } catch (error: any) {
    console.error("PUT agent config error:", error);
    return NextResponse.json({ message: "Server error", error: error.message }, { status: 500 });
  }
}
