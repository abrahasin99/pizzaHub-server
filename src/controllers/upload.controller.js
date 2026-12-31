import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";

/**
 * POST /api/upload - Upload image through ImgBB
 * Keeps the ImgBB API key server-side only.
 */
export const uploadImage = asyncHandler(async (req, res, next) => {
  const user = req.user;

  if (!user) {
    throw new AppError("Authentication required", 401);
  }

  // Check for uploaded file
  if (!req.file) {
    throw new AppError("No image file provided", 400);
  }

  const { originalname, mimetype, buffer, size } = req.file;

  // Validate file type (only images)
  const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
  if (!allowedTypes.includes(mimetype)) {
    throw new AppError("Invalid file type. Only JPEG, PNG, GIF, WebP are allowed", 400);
  }

  // Validate file size (max 10MB)
  const MAX_SIZE = 10 * 1024 * 1024; // 10MB
  if (size > MAX_SIZE) {
    throw new AppError("File too large. Maximum size is 10MB", 400);
  }

  const IMGBB_API_KEY = process.env.IMGBB_API_KEY;

  if (!IMGBB_API_KEY) {
    throw new AppError("ImgBB API key not configured", 500);
  }

  // Upload to ImgBB
  const imgbbUrl = `https://api.imgbb.com/1/upload`;

  try {
    const formData = new URLSearchParams();
    formData.append("image", buffer.toString("base64"));
    formData.append("key", IMGBB_API_KEY);

    const imgbbResponse = await fetch(imgbbUrl, {
      method: "POST",
      body: formData,
    });

    const result = await imgbbResponse.json();

    if (!result.success) {
      throw new AppError(`ImgBB upload failed: ${result.error?.message || "Unknown error"}`, 500);
    }

    const imageUrl = result.data.url;

    // Save the URL to MongoDB for this user's profile
    const usersCollection = await getCollection("users");

    await usersCollection.updateOne(
      { _id: user.id },
      {
        $set: {
          image: imageUrl,
          updatedAt: new Date(),
        },
      }
    );

    res.json({
      success: true,
      url: imageUrl,
      message: "Image uploaded successfully",
    });
  } catch (error) {
    console.error("[upload] ImgBB upload error:", error);
    throw new AppError("Image upload failed. Please try again.", 500);
  }
});