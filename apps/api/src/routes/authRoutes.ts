import { Router } from "express";
import {
  createUser,
  getCurrentUser,
  listUsers,
  login,
  logout,
  updateMyStation,
  updateUser,
} from "../controllers/authController";
import { authenticate, authorize } from "../middlewares/authMiddleware";

export const authRouter = Router();

authRouter.post("/login", login);
authRouter.post("/logout", authenticate, logout);
authRouter.get("/me", authenticate, getCurrentUser);
authRouter.patch("/me/station", authenticate, updateMyStation);
authRouter.get("/users", authenticate, authorize("ADMIN"), listUsers);
authRouter.post("/users", authenticate, authorize("ADMIN"), createUser);
authRouter.patch("/users/:id", authenticate, authorize("ADMIN"), updateUser);
