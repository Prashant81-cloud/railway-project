import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response } from "express";
import { z } from "zod";
import { getDatabaseStatus } from "../config/db";
import { env } from "../config/env";
import { USER_ROLES, User } from "../models/User";
import { recordAudit } from "../services/auditService";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(128),
  role: z.enum(USER_ROLES),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
});

const updateMyStationSchema = z.object({
  stationName: z.string().trim().max(120).optional().default(""),
  stationCode: z.string().trim().max(20).optional().default(""),
  railwayZone: z.string().trim().max(120).optional().default(""),
  railwayDivision: z.string().trim().max(120).optional().default(""),
});

function ensureDb(res: Response): boolean {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return false;
  }
  return true;
}

export async function login(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Valid email and password are required." });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = await User.findOne({ email }).select("+passwordHash");

  if (!user || !user.isActive) {
    await recordAudit({
      req,
      actorEmail: email,
      action: "USER_LOGIN",
      entityType: "User",
      result: "FAILURE",
      reason: "Invalid credentials or inactive account.",
    });
    res.status(401).json({ success: false, message: "Invalid email or password." });
    return;
  }

  const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!valid) {
    await recordAudit({
      req,
      actorId: String(user._id),
      actorEmail: user.email,
      actorRole: user.role,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: String(user._id),
      result: "FAILURE",
      reason: "Invalid password.",
    });
    res.status(401).json({ success: false, message: "Invalid email or password." });
    return;
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = jwt.sign(
    {
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"] }
  );

  await recordAudit({
    req,
    actorId: String(user._id),
    actorEmail: user.email,
    actorRole: user.role,
    action: "USER_LOGIN",
    entityType: "User",
    entityId: String(user._id),
    result: "SUCCESS",
  });

  res.status(200).json({
    success: true,
    data: {
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        stationName: user.stationName ?? null,
        stationCode: user.stationCode ?? null,
        railwayZone: user.railwayZone ?? null,
        railwayDivision: user.railwayDivision ?? null,
      },
    },
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  await recordAudit({
    req,
    action: "USER_LOGOUT",
    entityType: "User",
    entityId: req.user?.id ?? null,
    result: "SUCCESS",
  });
  res.status(200).json({ success: true, message: "Logged out." });
}

export async function getCurrentUser(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  if (getDatabaseStatus().connected) {
    const dbUser = await User.findById(req.user.id);
    if (dbUser) {
      res.status(200).json({
        success: true,
        data: {
          id: String(dbUser._id),
          name: dbUser.name,
          email: dbUser.email,
          role: dbUser.role,
          stationName: dbUser.stationName ?? null,
          stationCode: dbUser.stationCode ?? null,
          railwayZone: dbUser.railwayZone ?? null,
          railwayDivision: dbUser.railwayDivision ?? null,
        },
      });
      return;
    }
  }

  res.status(200).json({ success: true, data: req.user });
}

export async function updateMyStation(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;
  if (!req.user) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  const parsed = updateMyStationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid station details.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const stationName = parsed.data.stationName.trim();
  const stationCode = parsed.data.stationCode.trim().toUpperCase();
  const railwayZone = parsed.data.railwayZone.trim();
  const railwayDivision = parsed.data.railwayDivision.trim();

  if (!stationName && !stationCode) {
    res.status(400).json({
      success: false,
      message: "Please provide at least a station name or station code.",
    });
    return;
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found." });
    return;
  }

  const previous = {
    stationName: user.stationName ?? null,
    stationCode: user.stationCode ?? null,
    railwayZone: user.railwayZone ?? null,
    railwayDivision: user.railwayDivision ?? null,
  };
  user.stationName = stationName || null;
  user.stationCode = stationCode || null;
  user.railwayZone = railwayZone || null;
  user.railwayDivision = railwayDivision || null;
  await user.save();

  await recordAudit({
    req,
    action: "USER_UPDATED",
    entityType: "User",
    entityId: String(user._id),
    previousValue: previous,
    updatedValue: {
      stationName: user.stationName,
      stationCode: user.stationCode,
      railwayZone: user.railwayZone,
      railwayDivision: user.railwayDivision,
    },
    reason: "User updated default station profile.",
  });

  res.status(200).json({
    success: true,
    data: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      stationName: user.stationName ?? null,
      stationCode: user.stationCode ?? null,
      railwayZone: user.railwayZone ?? null,
      railwayDivision: user.railwayDivision ?? null,
    },
  });
}

export async function listUsers(_req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;
  const users = await User.find().sort({ createdAt: -1 });
  res.status(200).json({ success: true, data: users });
}

export async function createUser(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid user payload.",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const exists = await User.findOne({ email });
  if (exists) {
    res.status(409).json({ success: false, message: "Email is already registered." });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await User.create({
    name: parsed.data.name,
    email,
    passwordHash,
    role: parsed.data.role,
    isActive: true,
  });

  await recordAudit({
    req,
    action: "USER_CREATED",
    entityType: "User",
    entityId: String(created._id),
    updatedValue: { name: created.name, email: created.email, role: created.role },
  });

  res.status(201).json({ success: true, data: created });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid user update payload." });
    return;
  }

  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found." });
    return;
  }

  const previous = { name: user.name, role: user.role, isActive: user.isActive };
  if (parsed.data.name !== undefined) user.name = parsed.data.name;
  if (parsed.data.role !== undefined) user.role = parsed.data.role;
  if (parsed.data.isActive !== undefined) user.isActive = parsed.data.isActive;
  await user.save();

  await recordAudit({
    req,
    action: "USER_UPDATED",
    entityType: "User",
    entityId: String(user._id),
    previousValue: previous,
    updatedValue: { name: user.name, role: user.role, isActive: user.isActive },
  });

  res.status(200).json({ success: true, data: user });
}
