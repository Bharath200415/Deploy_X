import 'dotenv/config';
import { S3 } from "aws-sdk";
import fs from 'fs';
import path from "path";

const accessKeyId = process.env.ACCESS;
const secretAccessKey = process.env.SECRET;
const endpoint = process.env.ENDPOINT;
const bucketEnv = process.env.BUCKET;

if (!accessKeyId || !secretAccessKey || !endpoint || !bucketEnv) {
    throw new Error("Missing required environment variables");
}

const bucket: string = bucketEnv;

const s3 = new S3({ accessKeyId, secretAccessKey, endpoint });

export async function downloadS3Folder(prefix: string) {
    let continuationToken: string | undefined;

    do {
        const allFiles = await s3.listObjectsV2({
            Bucket: bucket,
            Prefix: prefix,
            ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
        }).promise();

        const allPromises = allFiles.Contents?.map(({ Key }) => {
            return new Promise<void>((resolve, reject) => {
                if (!Key) {
                    resolve();
                    return;
                }
                const finalOutputPath = path.join(__dirname, Key);
                const dirName = path.dirname(finalOutputPath);
                if (!fs.existsSync(dirName)) {
                    fs.mkdirSync(dirName, { recursive: true });
                }
                const outputFile = fs.createWriteStream(finalOutputPath);
                s3.getObject({
                    Bucket: bucket!,
                    Key,
                })
                    .createReadStream()
                    .on("error", reject)
                    .pipe(outputFile)
                    .on("finish", () => resolve())
                    .on("error", reject);
            });
        }) || [];

        await Promise.all(allPromises);
        continuationToken = allFiles.IsTruncated ? allFiles.NextContinuationToken : undefined;
    } while (continuationToken);
}

function resolveBuildOutputFolder(targetDir: string): string {
    for (const candidate of ["dist", "build", "out"]) {
        const candidatePath = path.join(targetDir, candidate);
        if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isDirectory()) {
            return candidatePath;
        }
    }
    throw new Error("No build output directory found (expected dist/, build/, or out/)");
}

export async function copyFinalDist(id: string, rootDir = "") {
    const targetDir = rootDir
        ? path.join(__dirname, "output", id, rootDir)
        : path.join(__dirname, "output", id);
    const folderPath = resolveBuildOutputFolder(targetDir);

    const allFiles = getAllFiles(folderPath);

    await Promise.all(
        allFiles.map(async (file) => {
            const relativePath = path.relative(folderPath, file).replace(/\\/g, "/");
            await uploadFile(`dist/${id}/${relativePath}`, file);
        })
    );
}

export async function copyStaticFiles(id: string, rootDir = "") {
    const folderPath = rootDir
        ? path.join(__dirname, "output", id, rootDir)
        : path.join(__dirname, "output", id);

    const allFiles = getAllFiles(folderPath);

    await Promise.all(
        allFiles.map(async (file) => {
            const relativePath = path.relative(folderPath, file).replace(/\\/g, "/");
            await uploadFile(`dist/${id}/${relativePath}`, file);
        })
    );
}

const getAllFiles = (folderPath: string): string[] => {
    let response: string[] = [];

    const allFilesAndFolders = fs.readdirSync(folderPath);
    allFilesAndFolders.forEach((file) => {
        const fullFilePath = path.join(folderPath, file);
        if (fs.statSync(fullFilePath).isDirectory()) {
            response = response.concat(getAllFiles(fullFilePath));
        } else {
            response.push(fullFilePath);
        }
    });
    return response;
};

const uploadFile = async (fileName: string, localFilePath: string) => {
    const fileContent = fs.readFileSync(localFilePath);
    await s3.upload({
        Body: fileContent,
        Bucket: bucket!,
        Key: fileName,
    }).promise();
};
