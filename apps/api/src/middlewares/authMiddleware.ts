import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import type { UserRole } from "../models/User";
import { recordAudit } from "../services/auditService";

export interface AuthUserPayload {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
      requestId?: string;
    }
  }
}

export function attachRequestId(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const id = (req.headers["x-request-id"] as string | undefined) || crypto.randomUUID();
  req.requestId = id;
  res.setHeader("X-Request-Id", id);
  next();
}

function extractToken(req: Request, allowQueryToken: boolean): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  if (allowQueryToken && typeof req.query.token === "string" && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function makeAuthenticate(options?: { allowQueryToken?: boolean }) {
  const allowQuery = Boolean(options?.allowQueryToken);
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractToken(req, allowQuery);
    if (!token) {
      res.status(401).json({
        success: false,
        message: "Authentication required. Please sign in.",
      });
      return;
    }

    try {
      const decoded = jwt.verify(token, env.jwtSecret) as AuthUserPayload;
      req.user = {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
        role: decoded.role,
      };
      next();
    } catch {
      res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token.",
      });
    }
  };
}

export const authenticate = makeAuthenticate();
export const authenticateAudio = makeAuthenticate({ allowQueryToken: true });

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      void recordAudit({
        req,
        action: "AUTHORIZATION_DENIED",
        entityType: "Route",
        entityId: `${req.method} ${req.originalUrl}`,
        result: "DENIED",
        reason: `Role ${req.user.role} lacks required role(s): ${allowedRoles.join(", ")}`,
      });
      res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(" or ")}.`,
      });
      return;
    }

    next();
  };
}
