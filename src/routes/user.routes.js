import { Router } from "express";
import { verifyToken } from "../middleware/verifyToken.js";
import { getMe, updateProfile } from "../controllers/user.controller.js";

export const userRouter = Router();

// verifyToken is applied per-route (not with `router.use`) so it only runs
// for paths this router actually owns.
userRouter.get("/me", verifyToken, getMe);
userRouter.patch("/profile", verifyToken, updateProfile);
