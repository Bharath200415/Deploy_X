import 'dotenv/config';
import { createClient } from 'redis';
import { copyFinalDist, copyStaticFiles, downloadS3Folder } from './aws';
import { buildProject } from './utils';
import fs from 'fs';
import path from 'path';

const redURL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
const subscriber = createClient({ url: redURL });
const publisher = createClient({ url: redURL });

interface BuildJob {
    id: string;
    rootDir: string;
}

function parseBuildJob(rawElement: string): BuildJob {
    if (rawElement.startsWith("{")) {
        try {
            const parsed = JSON.parse(rawElement) as { id?: string; rootDir?: string };
            if (parsed.id) {
                return {
                    id: parsed.id,
                    rootDir: sanitizeRootDir(parsed.rootDir || ""),
                };
            }
        } catch {
            // Fall back to plain string ID
        }
    }
    return { id: rawElement, rootDir: "" };
}

function sanitizeRootDir(raw: string): string {
    const cleaned = raw.trim().replace(/^\/+|\/+$/g, "");
    if (!cleaned || cleaned === ".") return "";
    const parts = cleaned.split("/").filter(Boolean);
    if (parts.some((p) => p === "." || p === ".." || p.includes("\\"))) {
        throw new Error(`Invalid rootDir: ${raw}`);
    }
    return parts.join("/");
}

async function main() {
    await subscriber.connect();
    await publisher.connect();

    while (true) {
        const response = await subscriber.brPop('build-queue', 0);
        if (!response) continue;

        const { id, rootDir } = parseBuildJob(response.element);
        const projectRoot = path.join(__dirname, "output", id);
        const targetDir = rootDir ? path.join(projectRoot, rootDir) : projectRoot;

        try {
            await publisher.rPush(`logs:${id}`, "✦ Downloading source code from storage...");
            await downloadS3Folder(`output/${id}`);
            await publisher.rPush(`logs:${id}`, "✦ Source code downloaded.");

            if (rootDir) {
                await publisher.rPush(`logs:${id}`, `✦ Using root directory: ${rootDir}`);
            }

            const hasPackageJson = fs.existsSync(path.join(targetDir, "package.json"));

            if (hasPackageJson) {
                await publisher.rPush(`logs:${id}`, "✦ Starting build pipeline (npm install & build)...");
                await buildProject(id, async (log) => {
                    await publisher.rPush(`logs:${id}`, log);
                }, rootDir);
                await publisher.rPush(`logs:${id}`, "✦ Build completed successfully.");

                await publisher.rPush(`logs:${id}`, "✦ Copying build artifacts to production storage...");
                await copyFinalDist(id, rootDir);
            } else {
                await publisher.rPush(`logs:${id}`, "✦ No package.json found. Deploying as a static site...");
                await publisher.rPush(`logs:${id}`, "✦ Copying static files to production storage...");
                await copyStaticFiles(id, rootDir);
            }

            await publisher.rPush(`logs:${id}`, "✦ Artifacts uploaded. Deployment live!");
            await publisher.hSet("status", id, "deployed");
        } catch (error: any) {
            console.error(`Build failed for id: ${id}`, error);
            await publisher.rPush(`logs:${id}`, `✖ Deployment failed: ${error.message || error}`);
            await publisher.hSet("status", id, "failed");
        } finally {
            await publisher.expire(`logs:${id}`, 3600);
            fs.rmSync(projectRoot, { recursive: true, force: true });
        }
    }
}

main().catch(console.error);
