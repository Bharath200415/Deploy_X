import 'dotenv/config';
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import simpleGit from "simple-git";
import { createClient } from "redis";
import { generate } from "./utils";
import { getAllFiles } from "./file";
import { uploadFile } from "./aws";
import {
    getAuthConfig,
    requireAuth,
    type AuthenticatedRequest,
} from "./auth";
import { createAuthRouter } from "./routes/auth";
import { createGithubRouter, sanitizeRepoPath } from "./routes/github";

const redURL = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";

const subscriber = createClient({ url: redURL });
const publisher = createClient({ url: redURL });

subscriber.on("error", (err) =>
    console.error("Redis Subscriber Error:", err)
);

publisher.on("error", (err) =>
    console.error("Redis Publisher Error:", err)
);

const app = express();

const { frontendUrl } = getAuthConfig();
const allowedOrigins = new Set(
    [
        frontendUrl,
        "http://localhost:5173",
        "https://deployx.bharathships.me",
    ].filter(Boolean)
);

app.use(
    cors({
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.has(origin)) {
                callback(null, true);
                return;
            }
            callback(new Error("Not allowed by CORS"));
        },
        credentials: true,
    })
);
app.use(express.json());

app.use("/auth", createAuthRouter(publisher));
app.use("/github", createGithubRouter(publisher));

function parseValidGitUrl(rawUrl: string): URL | null {
    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol !== "https:") return null;
        if (!parsed.hostname) return null;
        return parsed;
    } catch {
        return null;
    }
}

function buildAuthenticatedCloneUrl(parsedUrl: URL, token?: string): string {
    if (token && parsedUrl.hostname === "github.com") {
        const authed = new URL(parsedUrl.toString());
        authed.username = "x-access-token";
        authed.password = token;
        return authed.toString();
    }
    return parsedUrl.toString();
}

app.post("/deploy", requireAuth(publisher), async (req: AuthenticatedRequest, res) => {
    const rawRepoUrl = req.body.repoURL || req.body.repoUrl;
    const rawBranch = typeof req.body.branch === "string" ? req.body.branch.trim() : "";
    const rawRootDir = typeof req.body.rootDir === "string" ? req.body.rootDir : "";

    if (typeof rawRepoUrl !== "string" || !rawRepoUrl.trim()) {
        res.status(400).json({ error: "Repository URL is required" });
        return;
    }

    const parsedUrl = parseValidGitUrl(rawRepoUrl);
    if (!parsedUrl) {
        res.status(400).json({ error: "Please provide a valid HTTPS Git repository URL" });
        return;
    }

    if (rawBranch && (rawBranch.startsWith("-") || /[\s\\]/.test(rawBranch))) {
        res.status(400).json({ error: "Invalid branch name" });
        return;
    }

    const rootDir = sanitizeRepoPath(rawRootDir);
    if (rootDir === null) {
        res.status(400).json({ error: "Invalid root directory" });
        return;
    }

    const id = generate();
    const outputRoot = path.join(__dirname, "output");
    const repoRoot = path.join(outputRoot, id);

    try {
        const cloneArgs = ["--depth", "1"];
        if (rawBranch) {
            cloneArgs.push("--branch", rawBranch);
        }

        const cloneUrl = buildAuthenticatedCloneUrl(parsedUrl, req.session?.githubToken);

        try {
            await simpleGit().clone(cloneUrl, repoRoot, cloneArgs);
        } catch (err) {
            console.error(`Cloning failed for ${parsedUrl.toString()} (id: ${id})`);
            res.status(500).json({ error: "cloning failed" });
            return;
        }

        const targetRoot = rootDir ? path.join(repoRoot, rootDir) : repoRoot;
        if (!fs.existsSync(targetRoot) || !fs.statSync(targetRoot).isDirectory()) {
            res.status(400).json({ error: `Directory "${rootDir}" does not exist in repository` });
            return;
        }

        const files = getAllFiles(repoRoot).filter(
            (file) =>
                !file.includes(`${path.sep}.git${path.sep}`) &&
                !file.endsWith(`${path.sep}.git`) &&
                !file.includes(`${path.sep}node_modules${path.sep}`)
        );

        await Promise.all(
            files.map(async (file) => {
                const relativePath = path.relative(outputRoot, file).split(path.sep).join("/");
                await uploadFile(`output/${relativePath}`, file);
            })
        );

        await publisher.hSet("status", id, "uploaded");
        await publisher.lPush("build-queue", JSON.stringify({ id, rootDir }));

        console.log(`Queued deployment ${id} for ${parsedUrl.toString()} (rootDir: "${rootDir || "."}")`);

        res.json({
            id,
            rootDir: rootDir || ".",
            message: `repo url logged with id: ${id}`,
        });
    } catch (err) {
        console.error(`Deployment queuing failed for id ${id}:`, err);
        res.status(500).json({ error: "Failed to queue deployment" });
    } finally {
        fs.rmSync(repoRoot, { recursive: true, force: true });
    }
});

app.get("/health", (_req, res) => {
    res.json({ message: "the backend is up!" });
});

app.get("/status", async (req, res) => {
    const id = req.query.id;
    const response = await subscriber.hGet("status", id as string);
    res.json({ status: response });
});

app.get("/logs", async (req, res) => {
    const id = req.query.id;
    if (!id) {
        res.status(400).json({ error: "Missing deployment id" });
        return;
    }
    try {
        const logs = await subscriber.lRange(`logs:${id}`, 0, -1);
        res.json({ logs });
    } catch (err) {
        console.error("Error reading logs from Redis", err);
        res.status(500).json({ error: "Internal server error reading logs" });
    }
});

async function start() {
    try {
        if (!publisher.isOpen) {
            await publisher.connect();
        }
        if (!subscriber.isOpen) {
            await subscriber.connect();
        }
        app.listen(3000, () => console.log("Server listening on port 3000"));
    } catch (err) {
        console.error("Startup error:", err);
        process.exit(1);
    }
}

start();
