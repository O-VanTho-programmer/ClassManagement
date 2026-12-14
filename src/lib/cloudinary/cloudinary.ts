import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME!,
    api_key: process.env.CLOUDINARY_API_KEY!,
    api_secret: process.env.CLOUDINARY_API_SECRET!,
});

export default cloudinary;

export async function deleteCloudImage(publicId: string) {
    try {
        const res = cloudinary.uploader.destroy(publicId);
        console.log("Delete Image +", publicId);
        return res;
    } catch (error) {
        console.error("Failed to delete Cloudinary file:", publicId, error);
        return null;
    }
}

export async function deleteCloudVideo(publicId: string) {
    try {
        const res = await cloudinary.uploader.destroy(publicId, { resource_type: "video" });
        console.log("Delete Video +", publicId);
        return res;
    } catch (error) {
        console.error("Failed to delete Cloudinary video:", publicId, error);
        return null;
    }
}

export function createSignedVideoUploadParams(folder = "class_recordings") {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error(
            "Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured."
        );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = cloudinary.utils.api_sign_request(
        { timestamp, folder },
        apiSecret
    );

    return {
        cloudName,
        apiKey,
        timestamp,
        folder,
        signature,
    };
}
