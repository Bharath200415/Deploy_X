import { Router } from "express";
import {
    clearSessionCookie,
    consumeOAuthState,
    createOAuthState,
    createSession,
    deleteSession,
    getAuthConfig,
    getSessionFromRequest,
    githubApiFetch,
    setSessionCookie,
    type RedisClient,
} from "../auth";

interface GitHubTokenResponse {
    access_token?: string;
    error?: string;
    error_description?: string;
}

interface GitHubUserResponse {
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
}

export function createAuthRouter(redis: RedisClient): Router {
    const router = Router();

    router.get("/github", async (req, res) => {
        const { clientId, clientSecret, backendUrl, frontendUrl } = getAuthConfig();
        if (!clientId || !clientSecret) {
            res.status(503).json({
                error: "GitHub OAuth is not configured on the server (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).",
            });
            return;
        }

        const requestedReturn =
            typeof req.query.returnTo === "string" && req.query.returnTo.startsWith("/")
                ? req.query.returnTo
                : "/deploy";

        try {
            const state = await createOAuthState(redis, requestedReturn);
            const params = new URLSearchParams({
                client_id: clientId,
                redirect_uri: `${backendUrl}/auth/github/callback`,
                scope: "read:user repo",
                state,
            });
            res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
        } catch (err) {
            console.error("Failed to initialize GitHub OAuth:", err);
            res.redirect(`${frontendUrl}/login?error=oauth_init_failed`);
        }
    });

    router.get("/github/callback", async (req, res) => {
        const { clientId, clientSecret, backendUrl, frontendUrl } = getAuthConfig();
        const code = typeof req.query.code === "string" ? req.query.code : "";
        const state = typeof req.query.state === "string" ? req.query.state : "";
        const oauthError = typeof req.query.error === "string" ? req.query.error : "";

        if (oauthError) {
            res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(oauthError)}`);
            return;
        }

        if (!code || !state) {
            res.redirect(`${frontendUrl}/login?error=missing_code_or_state`);
            return;
        }

        try {
            const returnTo = await consumeOAuthState(redis, state);
            if (!returnTo) {
                res.redirect(`${frontendUrl}/login?error=invalid_state`);
                return;
            }

            const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    client_id: clientId,
                    client_secret: clientSecret,
                    code,
                    redirect_uri: `${backendUrl}/auth/github/callback`,
                }),
            });

            const tokenData = (await tokenRes.json()) as GitHubTokenResponse;
            if (!tokenRes.ok || !tokenData.access_token) {
                console.error("GitHub token exchange failed:", tokenData);
                res.redirect(`${frontendUrl}/login?error=token_exchange_failed`);
                return;
            }

            const ghUser = await githubApiFetch<GitHubUserResponse>(tokenData.access_token, "/user");

            const sessionId = await createSession(
                redis,
                {
                    id: ghUser.id,
                    login: ghUser.login,
                    name: ghUser.name,
                    avatarUrl: ghUser.avatar_url,
                },
                tokenData.access_token
            );

            setSessionCookie(res, sessionId);
            res.redirect(`${frontendUrl}${returnTo}`);
        } catch (err) {
            console.error("GitHub OAuth callback error:", err);
            res.redirect(`${frontendUrl}/login?error=oauth_callback_failed`);
        }
    });

    router.get("/me", async (req, res) => {
        try {
            const session = await getSessionFromRequest(redis, req);
            if (!session) {
                res.status(401).json({ authenticated: false, user: null });
                return;
            }
            res.json({
                authenticated: true,
                user: session.user,
            });
        } catch (err) {
            console.error("Error reading current user session:", err);
            res.status(500).json({ error: "Failed to check authentication status" });
        }
    });

    router.post("/logout", async (req, res) => {
        try {
            const session = await getSessionFromRequest(redis, req);
            if (session) {
                await deleteSession(redis, session.sessionId);
            }
            clearSessionCookie(res);
            res.json({ ok: true });
        } catch (err) {
            console.error("Logout error:", err);
            res.status(500).json({ error: "Failed to sign out" });
        }
    });

    return router;
}
