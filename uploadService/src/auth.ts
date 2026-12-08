import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import type { createClient } from "redis";

export type RedisClient = ReturnType<typeof createClient>;

export interface GitHubUser {
    id: number;
    login: string;
    name: string | null;
    avatarUrl: string;
}

export interface SessionData {
    sessionId: string;
    user: GitHubUser;
    githubToken: string;
}

export interface AuthenticatedRequest extends Request {
    session?: SessionData;
}

export const SESSION_COOKIE_NAME = "deployx_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

export function getAuthConfig() {
    return {
        clientId: process.env.GITHUB_CLIENT_ID || "",
        clientSecret: process.env.GITHUB_CLIENT_SECRET || "",
        frontendUrl: (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, ""),
        backendUrl: (process.env.BACKEND_URL || "http://localhost:3000").replace(/\/+$/, ""),
        cookieDomain: process.env.COOKIE_DOMAIN || undefined,
    };
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
    if (!cookieHeader) return {};
    const cookies: Record<string, string> = {};
    for (const part of cookieHeader.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) {
            cookies[key] = decodeURIComponent(val);
        }
    }
    return cookies;
}

export async function createOAuthState(redis: RedisClient, returnTo: string): Promise<string> {
    const state = crypto.randomBytes(24).toString("hex");
    await redis.set(`oauth:state:${state}`, returnTo, { EX: OAUTH_STATE_TTL_SECONDS });
    return state;
}

export async function consumeOAuthState(redis: RedisClient, state: string): Promise<string | null> {
    const key = `oauth:state:${state}`;
    const returnTo = await redis.get(key);
    if (returnTo !== null) {
        await redis.del(key);
    }
    return returnTo;
}

export async function createSession(
    redis: RedisClient,
    user: GitHubUser,
    githubToken: string
): Promise<string> {
    const sessionId = crypto.randomBytes(32).toString("hex");
    const payload = JSON.stringify({ user, githubToken });
    await redis.set(`session:${sessionId}`, payload, { EX: SESSION_TTL_SECONDS });
    return sessionId;
}

export async function getSessionFromRequest(
    redis: RedisClient,
    req: Request
): Promise<SessionData | null> {
    const cookies = parseCookies(req.headers.cookie);
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const sessionId = cookies[SESSION_COOKIE_NAME] || bearer;

    if (!sessionId || !/^[a-f0-9]{64}$/.test(sessionId)) {
        return null;
    }

    const raw = await redis.get(`session:${sessionId}`);
    if (!raw) return null;

    try {
        const parsed = JSON.parse(raw) as { user: GitHubUser; githubToken: string };
        return {
            sessionId,
            user: parsed.user,
            githubToken: parsed.githubToken,
        };
    } catch {
        return null;
    }
}

export async function deleteSession(redis: RedisClient, sessionId: string): Promise<void> {
    await redis.del(`session:${sessionId}`);
}

export function setSessionCookie(res: Response, sessionId: string): void {
    const { frontendUrl, cookieDomain } = getAuthConfig();
    const isHttps = frontendUrl.startsWith("https://");

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
        httpOnly: true,
        sameSite: isHttps ? "none" : "lax",
        secure: isHttps,
        maxAge: SESSION_TTL_SECONDS * 1000,
        path: "/",
        ...(cookieDomain ? { domain: cookieDomain } : {}),
    });
}

export function clearSessionCookie(res: Response): void {
    const { frontendUrl, cookieDomain } = getAuthConfig();
    const isHttps = frontendUrl.startsWith("https://");

    res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: isHttps ? "none" : "lax",
        secure: isHttps,
        path: "/",
        ...(cookieDomain ? { domain: cookieDomain } : {}),
    });
}

export function requireAuth(redis: RedisClient) {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
        try {
            const session = await getSessionFromRequest(redis, req);
            if (!session) {
                res.status(401).json({ error: "Authentication required" });
                return;
            }
            req.session = session;
            next();
        } catch (err) {
            console.error("Auth middleware error:", err);
            res.status(500).json({ error: "Failed to verify session" });
        }
    };
}

export async function githubApiFetch<T>(token: string, apiPath: string): Promise<T> {
    const url = apiPath.startsWith("https://")
        ? apiPath
        : `https://api.github.com${apiPath.startsWith("/") ? "" : "/"}${apiPath}`;

    const response = await fetch(url, {
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "DeployX-OAuth",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    });

    if (!response.ok) {
        const text = await response.text();
        const error = new Error(`GitHub API error (${response.status}): ${text}`) as Error & {
            status?: number;
        };
        error.status = response.status;
        throw error;
    }

    return (await response.json()) as T;
}
