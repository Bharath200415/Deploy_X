import axios from "axios";

const IS_PROD =
  typeof window !== "undefined" && window.location.hostname.endsWith("bharathships.me");

export const BACKEND_UPLOAD_URL =
  import.meta.env.VITE_BACKEND_UPLOAD_URL ||
  (IS_PROD ? "https://api.deployx.bharathships.me" : "http://localhost:3000");

export const getDeployedUrl = (id: string) =>
  IS_PROD ? `https://${id}.bharathships.me/` : `http://${id}.localhost:3001/`;

export const api = axios.create({
  baseURL: BACKEND_UPLOAD_URL,
  withCredentials: true,
});

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
  cloneUrl: string;
  description: string | null;
  updatedAt: string;
  language: string | null;
}

export interface RepoDirectory {
  name: string;
  path: string;
}

export interface RepoTreeResponse {
  currentPath: string;
  directories: RepoDirectory[];
  hasPackageJson: boolean;
  hasIndexHtml: boolean;
}

export async function fetchCurrentUser(): Promise<GitHubUser | null> {
  try {
    const res = await api.get<{ authenticated: boolean; user: GitHubUser | null }>("/auth/me");
    return res.data.authenticated ? res.data.user : null;
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  await api.post("/auth/logout");
}

export async function fetchGithubRepos(): Promise<GitHubRepo[]> {
  const res = await api.get<{ repos: GitHubRepo[] }>("/github/repos");
  return res.data.repos;
}

export async function fetchRepoBranches(owner: string, repo: string): Promise<string[]> {
  const res = await api.get<{ branches: string[] }>("/github/branches", {
    params: { owner, repo },
  });
  return res.data.branches;
}

export async function fetchRepoTree(
  owner: string,
  repo: string,
  branch: string,
  dirPath = ""
): Promise<RepoTreeResponse> {
  const res = await api.get<RepoTreeResponse>("/github/tree", {
    params: { owner, repo, branch, path: dirPath },
  });
  return res.data;
}
