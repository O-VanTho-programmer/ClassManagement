import cloudinary, { deleteCloudImage } from "@/lib/cloudinary/cloudinary";
import pool from "@/lib/db";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/curentUser";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { UploadApiResponse } from "cloudinary";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { image, descriptor, user_id, hub_id } = await req.json();

    if (!descriptor) {
      return NextResponse.json({ message: "Missing face descriptor" }, { status: 400 });
    }

    const currentUserId = Number(user.userId);
    const targetUserId = user_id ? Number(user_id) : currentUserId;

    // Authorization: self-registration is always allowed; registering another user requires Owner/EDIT_MEMBER in the hub
    if (targetUserId !== currentUserId) {
      if (!hub_id) {
        return NextResponse.json({ message: "Forbidden: hub_id is required to register another teacher" }, { status: 403 });
      }
      const canManage = await hasPermission(
        String(currentUserId),
        String(hub_id),
        PERMISSIONS.EDIT_MEMBER
      );
      if (!canManage) {
        return NextResponse.json(
          { message: "Forbidden: You can only register your own Face ID." },
          { status: 403 }
        );
      }
    }

    // Validate 128-dimension descriptor
    let descriptorArray: number[];
    if (typeof descriptor === "string") {
      try {
        descriptorArray = JSON.parse(descriptor);
      } catch {
        return NextResponse.json({ message: "Invalid descriptor JSON format" }, { status: 400 });
      }
    } else if (Array.isArray(descriptor)) {
      descriptorArray = descriptor;
    } else {
      return NextResponse.json({ message: "Invalid descriptor format" }, { status: 400 });
    }

    if (!Array.isArray(descriptorArray) || descriptorArray.length !== 128) {
      return NextResponse.json(
        { message: "Invalid descriptor: must be a 128-dimensional vector." },
        { status: 400 }
      );
    }

    const descriptorJson = JSON.stringify(descriptorArray);

    const [userRows]: any[] = await pool.query(
      `SELECT UserId, FaceImagePublicId, FaceImageUrl FROM user WHERE UserId = ?`,
      [targetUserId]
    );
    if (userRows.length === 0) {
      return NextResponse.json({ message: "Teacher user not found" }, { status: 404 });
    }

    const oldPublicId = userRows[0].FaceImagePublicId;
    let faceImageUrl: string | null = userRows[0].FaceImageUrl || null;
    let faceImagePublicId: string | null = null;

    if (image && typeof image === "string" && image.startsWith("data:image/")) {
      const hasCloudinary =
        Boolean(process.env.CLOUDINARY_API_KEY?.trim()) &&
        Boolean(process.env.CLOUDINARY_API_SECRET?.trim()) &&
        Boolean(process.env.CLOUDINARY_CLOUD_NAME?.trim());

      if (hasCloudinary) {
        const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64Data, "base64");

        const uploadResult: UploadApiResponse = await new Promise((resolve, reject) => {
          cloudinary.uploader
            .upload_stream(
              { folder: "face_registry_teachers", resource_type: "image" },
              (error, result) => {
                if (error) reject(error);
                else resolve(result as UploadApiResponse);
              }
            )
            .end(buffer);
        });

        faceImageUrl = uploadResult.secure_url;
        faceImagePublicId = uploadResult.public_id;
      } else {
        // Local dev fallback when Cloudinary credentials are not configured
        faceImageUrl = image.length <= 480 ? image : null;
      }
    }

    await pool.query(
      `UPDATE user SET FaceDescriptor = ?, FaceImageUrl = ?, FaceImagePublicId = ? WHERE UserId = ?`,
      [descriptorJson, faceImageUrl, faceImagePublicId, targetUserId]
    );

    if (oldPublicId && faceImagePublicId && oldPublicId !== faceImagePublicId) {
      try {
        await deleteCloudImage(oldPublicId);
      } catch (delErr) {
        console.error("Failed to delete old teacher face image:", delErr);
      }
    }

    return NextResponse.json({
      status: "success",
      message: "Teacher Face ID registered successfully.",
      faceImageUrl,
    }, { status: 200 });
  } catch (error: any) {
    console.error("Error registering teacher face:", error);
    return NextResponse.json({ message: "Internal Server Error", error: error.message }, { status: 500 });
  }
}
