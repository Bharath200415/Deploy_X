import { Router } from "express";
import {
    githubApiFetch,
    requireAuth,
    type AuthenticatedRequest,
    type RedisClient,
} from "../auth";

interface GitHubRepoApi {
    id: number;
    name: string;
    full_name: string;
    private: boolean;
    default_branch: string;
    html_url: string;
    clone_url: string;
    description: string | null;
    updated_at: string;
    language: string | null;
    owner: {
        login: string;
    };
}

interface GitHubBranchApi {
    name: string;
}

interface GitHubContentItem {
    name: string;
    path: string;
    type: "file" | "dir" | "symlink" | "submodule";
}

const VALID_SEGMENT = /^[a-zA-Z0-9._-]+$/;

export function sanitizeRepoPath(rawPath: string): string | null {
    const trimmed = rawPath.trim().replace(/^\/+|\/+$/g, "");
    if (!trimmed || trimmed === ".") return "";
    const parts = trimmed.split("/").filter(Boolean);
    if (parts.some((p) => p === "." || p === ".." || p.includes("\\") || p.includes("\0"))) {
        return null;
    }
    return parts.join("/");
}

export function createGithubRouter(redis: RedisClient): Router {
    const router = Router();
    router.use(requireAuth(redis));

    router.get("/repos", async (req: AuthenticatedRequest, res) => {
        try {
            const token = req.session!.githubToken;
            const query = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

            const repos = await githubApiFetch<GitHubRepoApi[]>(
                token,
                "/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member"
            );

            const filtered = query
                ? repos.filter(
                      (r) =>
                          r.full_name.toLowerCase().includes(query) ||
                          (r.description && r.description.toLowerCase().includes(query))
                  )
                : repos;

            res.json({
                repos: filtered.map((r) => ({
                    id: r.id,
                    name: r.name,
                    fullName: r.full_name,
                    owner: r.owner.login,
                    private: r.private,
                    defaultBranch: r.default_branch,
                    htmlUrl: r.html_url,
                    cloneUrl: r.clone_url,
                    description: r.description,
                    updatedAt: r.updated_at,
                    language: r.language,
                })),
            });
        } catch (err: any) {
            console.error("Failed to fetch GitHub repos:", err);
            res.status(err.status === 401 ? 401 : 500).json({
                error: "Failed to fetch repositories from GitHub",
            });
        }
    });

    router.get("/branches", async (req: AuthenticatedRequest, res) => {
        const owner = typeof req.query.owner === "string" ? req.query.owner.trim() : "";
        const repo = typeof req.query.repo === "string" ? req.query.repo.trim() : "";

        if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(repo)) {
            res.status(400).json({ error: "Invalid repository owner or name" });
            return;
        }

        try {
            const token = req.session!.githubToken;
            const branches = await githubApiFetch<GitHubBranchApi[]>(
                token,
                `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`
            );
            res.json({ branches: branches.map((b) => b.name) });
        } catch (err: any) {
            console.error("Failed to fetch branches:", err);
            res.status(err.status === 401 ? 401 : 500).json({
                error: "Failed to fetch branches from GitHub",
            });
        }
    });

    router.get("/tree", async (req: AuthenticatedRequest, res) => {
        const owner = typeof req.query.owner === "string" ? req.query.owner.trim() : "";
        const repo = typeof req.query.repo === "string" ? req.query.repo.trim() : "";
        const branch = typeof req.query.branch === "string" ? req.query.branch.trim() : "";
        const rawPath = typeof req.query.path === "string" ? req.query.path : "";

        if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(repo)) {
            res.status(400).json({ error: "Invalid repository owner or name" });
            return;
        }

        const cleanPath = sanitizeRepoPath(rawPath);
        if (cleanPath === null) {
            res.status(400).json({ error: "Invalid directory path" });
            return;
        }

        try {
            const token = req.session!.githubToken;
            const encodedPath = cleanPath
                ? "/" + cleanPath.split("/").map(encodeURIComponent).join("/")
                : "";
            const refQuery = branch ? `?ref=${encodeURIComponent(branch)}` : "";

            const contents = await githubApiFetch<GitHubContentItem[] | GitHubContentItem>(
                token,
                `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents${encodedPath}${refQuery}`
            );

            const items = Array.isArray(contents) ? contents : [contents];

            const directories = items
                .filter((item) => item.type === "dir")
                .map((item) => ({ name: item.name, path: item.path }))
                .sort((a, b) => a.name.localeCompare(b.name));

            const fileNames = new Set(
                items.filter((item) => item.type === "file").map((item) => item.name)
            );

            res.json({
                currentPath: cleanPath,
                directories,
                hasPackageJson: fileNames.has("package.json"),
                hasIndexHtml: fileNames.has("index.html"),
            });
        } catch (err: any) {
            console.error("Failed to browse repository tree:", err);
            const status = err.status === 404 ? 404 : err.status === 401 ? 401 : 500;
            res.status(status).json({
                error: status === 404 ? "Directory not found in repository" : "Failed to inspect repository contents",
            });
        }
    });

    return router;
}
