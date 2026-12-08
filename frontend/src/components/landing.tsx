import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import axios from "axios";
import { motion, AnimatePresence } from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderUp,
  GitBranch,
  Globe,
  Lock,
  LogOut,
  RotateCcw,
  Search,
} from "lucide-react";
import "./landing/landingmain.css";
import LandingNav from "./landing/LandingNav";
import { RailLine, RailContainer, FadeUp, SectionLabel, CornerBracket } from "./landing/LandingHelpers";
import {
  api,
  BACKEND_UPLOAD_URL,
  fetchCurrentUser,
  fetchGithubRepos,
  fetchRepoBranches,
  fetchRepoTree,
  getDeployedUrl,
  logoutSession,
  type GitHubRepo,
  type GitHubUser,
  type RepoTreeResponse,
} from "../lib/api";

type SourceMode = "github" | "manual";

function getErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError<{ error?: string }>(err)) {
    return err.response?.data?.error || err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export function Landing() {
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [mode, setMode] = useState<SourceMode>("github");
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [repoSearch, setRepoSearch] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);

  const [branches, setBranches] = useState<string[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("");
  const [repoDropdownOpen, setRepoDropdownOpen] = useState(false);
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);

  const [tree, setTree] = useState<RepoTreeResponse | null>(null);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState<string | null>(null);
  const [rootDir, setRootDir] = useState("");

  const [manualRepoUrl, setManualRepoUrl] = useState("");
  const [manualRootDir, setManualRootDir] = useState("");

  const [uploadId, setUploadId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deployed, setDeployed] = useState(false);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [status, setStatus] = useState<string>("");

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const repoDropdownRef = useRef<HTMLDivElement>(null);
  const branchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (repoDropdownRef.current && !repoDropdownRef.current.contains(target)) {
        setRepoDropdownOpen(false);
      }
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(target)) {
        setBranchDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setRepoDropdownOpen(false);
        setBranchDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const loadTreeFor = useCallback(async (repo: GitHubRepo, branch: string, dirPath: string) => {
    setTreeLoading(true);
    setTreeError(null);
    try {
      const data = await fetchRepoTree(repo.owner, repo.name, branch, dirPath);
      setTree(data);
    } catch (err) {
      setTreeError(getErrorMessage(err, "Unable to read directory contents"));
      setTree(null);
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const handleSelectRepo = useCallback(
    async (repo: GitHubRepo) => {
      setSelectedRepo(repo);
      setSelectedBranch(repo.defaultBranch);
      setRootDir("");
      setBranches([repo.defaultBranch]);

      void loadTreeFor(repo, repo.defaultBranch, "");
      try {
        const branchList = await fetchRepoBranches(repo.owner, repo.name);
        if (branchList.length > 0) {
          setBranches(branchList);
        }
      } catch {
        setBranches([repo.defaultBranch]);
      }
    },
    [loadTreeFor]
  );

  const handleSelectBranch = (branch: string) => {
    setSelectedBranch(branch);
    setRootDir("");
    if (selectedRepo) {
      void loadTreeFor(selectedRepo, branch, "");
    }
  };

  const handleNavigateDir = (dirPath: string) => {
    setRootDir(dirPath);
    if (selectedRepo && selectedBranch) {
      void loadTreeFor(selectedRepo, selectedBranch, dirPath);
    }
  };

  useEffect(() => {
    document.body.classList.add("landing-main-active");

    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href =
      "https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400;1,500&family=IBM+Plex+Mono:wght@300;400;500;600&family=Sora:wght@300;400;500;600&display=swap";
    document.head.appendChild(fontLink);

    let cancelled = false;
    (async () => {
      const current = await fetchCurrentUser();
      if (cancelled) return;
      setUser(current);
      setAuthLoading(false);

      if (!current) return;
      setReposLoading(true);
      setReposError(null);
      try {
        const list = await fetchGithubRepos();
        if (cancelled) return;
        setRepos(list);
        if (list.length > 0) {
          await handleSelectRepo(list[0]);
        }
      } catch (err) {
        if (!cancelled) {
          setReposError(getErrorMessage(err, "Failed to load repositories"));
        }
      } finally {
        if (!cancelled) setReposLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      document.body.classList.remove("landing-main-active");
      document.head.removeChild(fontLink);
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [handleSelectRepo]);

  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q))
    );
  }, [repos, repoSearch]);

  const activeRepoUrl = mode === "github" ? selectedRepo?.cloneUrl || "" : manualRepoUrl.trim();
  const activeRootDir = mode === "github" ? rootDir : manualRootDir.trim();
  const activeBranch = mode === "github" ? selectedBranch : "";

  const isDeployLocked = uploading || (uploadId !== "" && status !== "failed" && !deployed);

  const resetDeploymentState = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setUploadId("");
    setUploading(false);
    setDeployed(false);
    setDeployError(null);
    setLogs([]);
    setStatus("");
  };

  const handleLogout = async () => {
    await logoutSession();
    setUser(null);
    setRepos([]);
    setSelectedRepo(null);
    setBranches([]);
    setTree(null);
    setRootDir("");
    resetDeploymentState();
  };

  const handleDeploy = async () => {
    if (!activeRepoUrl) return;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setUploading(true);
    setDeployed(false);
    setDeployError(null);
    setUploadId("");
    setLogs([]);
    setStatus("");

    try {
      const res = await api.post<{ id: string }>("/deploy", {
        repoUrl: activeRepoUrl,
        branch: activeBranch || undefined,
        rootDir: activeRootDir || undefined,
      });
      const id = res.data.id;
      setUploadId(id);

      const interval = setInterval(async () => {
        try {
          const response = await api.get<{ status: string }>(`/status?id=${encodeURIComponent(id)}`);
          const currentStatus = response.data.status;
          setStatus(currentStatus);

          try {
            const logsResponse = await api.get<{ logs: string[] }>(`/logs?id=${encodeURIComponent(id)}`);
            if (logsResponse.data && logsResponse.data.logs) {
              setLogs(logsResponse.data.logs);
            }
          } catch (logErr) {
            console.error("Error checking logs:", logErr);
          }

          if (currentStatus === "deployed") {
            clearInterval(interval);
            intervalRef.current = null;
            setDeployed(true);
            setUploading(false);
          } else if (currentStatus === "failed") {
            clearInterval(interval);
            intervalRef.current = null;
            setUploading(false);
          }
        } catch (err) {
          console.error("Error checking status:", err);
        }
      }, 3000);
      intervalRef.current = interval;
    } catch (err: unknown) {
      console.error("Deployment request failed:", err);
      setDeployError(getErrorMessage(err, "Deployment request failed"));
      setUploading(false);
    }
  };

  const breadcrumbs = rootDir ? rootDir.split("/").filter(Boolean) : [];

  const navigateUp = () => {
    if (breadcrumbs.length <= 1) {
      handleNavigateDir("");
    } else {
      handleNavigateDir(breadcrumbs.slice(0, -1).join("/"));
    }
  };

  return (
    <div
      className="landingmain-container"
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        color: "var(--text-primary)",
        display: "flex",
        flexDirection: "column",
        backgroundImage:
          "radial-gradient(circle at 1px 1px, rgba(206, 159, 253, 0.49) 0.62px, transparent 0)",
        backgroundSize: "25px 25px",
        backgroundRepeat: "repeat",
      }}
    >
      <LandingNav />

      <div style={{ opacity: 0.72, filter: "blur(14px)", transform: "translateY(18px)" }}>
        <RailLine />
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "clamp(24px, 6vw, 60px) clamp(12px, 3vw, 20px)",
        }}
      >
        <RailContainer
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            width: "100%",
            padding: "40px 0",
          }}
        >
          <div style={{ width: "100%", maxWidth: "min(620px, 100%)", margin: "0 auto", position: "relative", zIndex: 1 }}>
            <FadeUp>
              <div style={{ textAlign: "center", marginBottom: 32 }}>
                <SectionLabel text="// Pipeline" />
                <h1
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: "clamp(22px, 5vw, 28px)",
                    fontWeight: 500,
                    letterSpacing: "-0.02em",
                    color: "var(--text-primary)",
                  }}
                >
                  Deploy repository
                </h1>
              </div>

              {/* Deployment Card */}
              <div
                style={{
                  position: "relative",
                  borderRadius: 20,
                  border: "1px solid var(--border)",
                  background: "var(--bg-card)",
                  padding: 8,
                  backdropFilter: "blur(12px)",
                }}
              >
                <CornerBracket style={{ top: -6, left: -6 }} rotate={0} />
                <CornerBracket style={{ top: -6, right: -6 }} rotate={90} />
                <CornerBracket style={{ bottom: -6, left: -6 }} rotate={-90} />
                <CornerBracket style={{ bottom: -6, right: -6 }} rotate={180} />

                <div
                  style={{
                    borderRadius: 14,
                    border: "1px solid var(--border-card)",
                    background: "var(--bg-card-inner)",
                    padding: "clamp(16px, 4vw, 28px) clamp(14px, 3vw, 24px)",
                  }}
                >
                  {authLoading ? (
                    <p
                      style={{
                        textAlign: "center",
                        fontFamily: "var(--font-mono)",
                        fontSize: 12,
                        color: "var(--text-muted)",
                        padding: "24px 0",
                      }}
                    >
                      Verifying GitHub session...
                    </p>
                  ) : !user ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 18, textAlign: "center" }}>
                      <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.65 }}>
                        Sign in with your GitHub account to pick any repository, browse subdirectories, and deploy.
                      </p>
                      <motion.a
                        href={`${BACKEND_UPLOAD_URL}/auth/github?returnTo=/deploy`}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 10,
                          background: "var(--primary)",
                          color: "#000",
                          borderRadius: 8,
                          padding: "14px 16px",
                          fontSize: 14,
                          fontWeight: 600,
                          fontFamily: "var(--font-body)",
                          textDecoration: "none",
                        }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
                        </svg>
                        Continue with GitHub
                      </motion.a>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                      {/* Connected User Header */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          paddingBottom: 14,
                          borderBottom: "1px solid var(--border)",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <img
                            src={user.avatarUrl}
                            alt={user.login}
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: "50%",
                              border: "1px solid var(--primary-dim)",
                            }}
                          />
                          <div>
                            <span
                              style={{
                                fontFamily: "var(--font-mono)",
                                fontSize: 12,
                                color: "var(--text-primary)",
                              }}
                            >
                              @{user.login}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleLogout}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            background: "rgba(0,0,0,0.35)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "5px 10px",
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            color: "var(--text-muted)",
                            cursor: "pointer",
                          }}
                        >
                          <LogOut size={12} />
                          Sign out
                        </button>
                      </div>

                      {/* Source Mode Switch */}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: 6,
                          padding: 4,
                          borderRadius: 8,
                          background: "rgba(0,0,0,0.4)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        {(
                          [
                            { key: "github", label: "GitHub Repository" },
                            { key: "manual", label: "Manual URL" },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            disabled={isDeployLocked}
                            onClick={() => {
                              setMode(tab.key);
                              setDeployError(null);
                            }}
                            style={{
                              padding: "8px 10px",
                              borderRadius: 6,
                              border: "none",
                              background: mode === tab.key ? "var(--primary-subtle)" : "transparent",
                              color: mode === tab.key ? "var(--primary)" : "var(--text-muted)",
                              fontFamily: "var(--font-mono)",
                              fontSize: 11,
                              cursor: isDeployLocked ? "not-allowed" : "pointer",
                              transition: "all 0.15s",
                            }}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      {mode === "github" ? (
                        <>
                          {/* Repository Picker Dropdown */}
                          <div
                            ref={repoDropdownRef}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 8,
                              position: "relative",
                              zIndex: repoDropdownOpen ? 30 : 2,
                            }}
                          >
                            <label
                              style={{
                                fontFamily: "var(--font-mono)",
                                fontSize: 11,
                                letterSpacing: "0.1em",
                                textTransform: "uppercase",
                                color: "var(--text-secondary)",
                              }}
                            >
                              1. Select Repository
                            </label>

                            <button
                              type="button"
                              disabled={isDeployLocked || reposLoading}
                              onClick={() => {
                                setRepoDropdownOpen((prev) => !prev);
                                setBranchDropdownOpen(false);
                              }}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 10,
                                width: "100%",
                                background: "rgba(0, 0, 0, 0.45)",
                                border: repoDropdownOpen
                                  ? "1px solid var(--primary-dim)"
                                  : "1px solid var(--border)",
                                boxShadow: repoDropdownOpen
                                  ? "0 0 0 1px rgba(192,132,252,0.18)"
                                  : "none",
                                borderRadius: 8,
                                padding: "10px 12px",
                                color: "var(--text-primary)",
                                fontFamily: "var(--font-mono)",
                                fontSize: 12,
                                cursor: isDeployLocked || reposLoading ? "not-allowed" : "pointer",
                                transition: "border-color 0.15s, box-shadow 0.15s",
                              }}
                            >
                              <span
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  minWidth: 0,
                                  flex: 1,
                                }}
                              >
                                {reposLoading ? (
                                  <span style={{ color: "var(--text-muted)" }}>Loading repositories...</span>
                                ) : selectedRepo ? (
                                  <>
                                    {selectedRepo.private ? (
                                      <Lock size={13} color="var(--primary)" style={{ flexShrink: 0 }} />
                                    ) : (
                                      <Globe size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                                    )}
                                    <span
                                      style={{
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {selectedRepo.fullName}
                                    </span>
                                  </>
                                ) : (
                                  <span style={{ color: "var(--text-muted)" }}>Choose a repository...</span>
                                )}
                              </span>

                              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                                {selectedRepo && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      padding: "2px 6px",
                                      borderRadius: 4,
                                      background: "rgba(255,255,255,0.06)",
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    {selectedRepo.private ? "private" : "public"}
                                  </span>
                                )}
                                <ChevronDown
                                  size={14}
                                  style={{
                                    color: repoDropdownOpen ? "var(--primary)" : "var(--text-muted)",
                                    transform: repoDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                                    transition: "transform 0.18s ease, color 0.18s ease",
                                  }}
                                />
                              </span>
                            </button>

                            {reposError && (
                              <p style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#fca5a5" }}>
                                {reposError}
                              </p>
                            )}

                            <AnimatePresence>
                              {repoDropdownOpen && (
                                <motion.div
                                  initial={{ opacity: 0, y: -4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -4 }}
                                  transition={{ duration: 0.14 }}
                                  style={{
                                    position: "absolute",
                                    top: "calc(100% + 6px)",
                                    left: 0,
                                    right: 0,
                                    zIndex: 40,
                                    borderRadius: 10,
                                    border: "1px solid var(--border-hover)",
                                    background: "rgba(13, 13, 17, 0.98)",
                                    backdropFilter: "blur(16px)",
                                    boxShadow: "0 18px 40px rgba(0, 0, 0, 0.72)",
                                    overflow: "hidden",
                                  }}
                                >
                                  <div
                                    style={{
                                      position: "relative",
                                      borderBottom: "1px solid var(--border)",
                                      background: "rgba(0, 0, 0, 0.35)",
                                    }}
                                  >
                                    <Search
                                      size={13}
                                      style={{
                                        position: "absolute",
                                        left: 12,
                                        top: "50%",
                                        transform: "translateY(-50%)",
                                        color: "var(--text-muted)",
                                        pointerEvents: "none",
                                      }}
                                    />
                                    <input
                                      type="text"
                                      autoFocus
                                      value={repoSearch}
                                      onChange={(e) => setRepoSearch(e.target.value)}
                                      placeholder="Search repositories..."
                                      style={{
                                        width: "100%",
                                        background: "transparent",
                                        border: "none",
                                        padding: "10px 12px 10px 34px",
                                        color: "var(--text-primary)",
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 12,
                                        outline: "none",
                                      }}
                                    />
                                  </div>

                                  <div style={{ maxHeight: 220, overflowY: "auto" }}>
                                    {filteredRepos.length === 0 ? (
                                      <p
                                        style={{
                                          padding: 16,
                                          textAlign: "center",
                                          fontFamily: "var(--font-mono)",
                                          fontSize: 11,
                                          color: "var(--text-muted)",
                                        }}
                                      >
                                        No matching repositories found.
                                      </p>
                                    ) : (
                                      filteredRepos.map((repo) => {
                                        const isSelected = selectedRepo?.id === repo.id;
                                        return (
                                          <button
                                            key={repo.id}
                                            type="button"
                                            onClick={() => {
                                              setRepoDropdownOpen(false);
                                              void handleSelectRepo(repo);
                                            }}
                                            style={{
                                              display: "flex",
                                              alignItems: "center",
                                              justifyContent: "space-between",
                                              gap: 10,
                                              width: "100%",
                                              textAlign: "left",
                                              padding: "10px 12px",
                                              border: "none",
                                              borderBottom: "1px solid rgba(255,255,255,0.04)",
                                              background: isSelected ? "var(--primary-subtle)" : "transparent",
                                              color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                                              cursor: "pointer",
                                              transition: "background 0.12s ease",
                                            }}
                                            onMouseEnter={(e) => {
                                              if (!isSelected) e.currentTarget.style.background = "rgba(255,255,255,0.04)";
                                            }}
                                            onMouseLeave={(e) => {
                                              if (!isSelected) e.currentTarget.style.background = "transparent";
                                            }}
                                          >
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                                              {repo.private ? (
                                                <Lock size={12} color="var(--primary)" style={{ flexShrink: 0 }} />
                                              ) : (
                                                <Globe size={12} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                                              )}
                                              <span
                                                style={{
                                                  fontFamily: "var(--font-mono)",
                                                  fontSize: 12,
                                                  fontWeight: isSelected ? 600 : 400,
                                                  overflow: "hidden",
                                                  textOverflow: "ellipsis",
                                                  whiteSpace: "nowrap",
                                                }}
                                              >
                                                {repo.fullName}
                                              </span>
                                            </div>

                                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                                              {repo.language && (
                                                <span
                                                  style={{
                                                    fontFamily: "var(--font-mono)",
                                                    fontSize: 10,
                                                    color: "var(--text-muted)",
                                                  }}
                                                >
                                                  {repo.language}
                                                </span>
                                              )}
                                              <span
                                                style={{
                                                  fontFamily: "var(--font-mono)",
                                                  fontSize: 10,
                                                  padding: "2px 6px",
                                                  borderRadius: 4,
                                                  background: "rgba(255,255,255,0.05)",
                                                  color: isSelected ? "var(--primary)" : "var(--text-muted)",
                                                }}
                                              >
                                                {repo.private ? "private" : "public"}
                                              </span>
                                              {isSelected && <Check size={13} color="var(--primary)" />}
                                            </div>
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Branch & Directory Picker */}
                          {selectedRepo && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                              <div
                                ref={branchDropdownRef}
                                style={{
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 6,
                                  position: "relative",
                                  zIndex: branchDropdownOpen ? 25 : 1,
                                }}
                              >
                                <label
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    fontFamily: "var(--font-mono)",
                                    fontSize: 11,
                                    letterSpacing: "0.1em",
                                    textTransform: "uppercase",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  <GitBranch size={12} />
                                  2. Branch
                                </label>

                                <button
                                  type="button"
                                  disabled={isDeployLocked}
                                  onClick={() => {
                                    setBranchDropdownOpen((prev) => !prev);
                                    setRepoDropdownOpen(false);
                                  }}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 10,
                                    width: "100%",
                                    background: "rgba(0, 0, 0, 0.45)",
                                    border: branchDropdownOpen
                                      ? "1px solid var(--primary-dim)"
                                      : "1px solid var(--border)",
                                    boxShadow: branchDropdownOpen
                                      ? "0 0 0 1px rgba(192,132,252,0.18)"
                                      : "none",
                                    borderRadius: 8,
                                    padding: "10px 12px",
                                    color: "var(--text-primary)",
                                    fontFamily: "var(--font-mono)",
                                    fontSize: 12,
                                    cursor: isDeployLocked ? "not-allowed" : "pointer",
                                    transition: "border-color 0.15s, box-shadow 0.15s",
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 8,
                                      minWidth: 0,
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    <GitBranch size={13} color="var(--primary)" style={{ flexShrink: 0 }} />
                                    <span
                                      style={{
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {selectedBranch || selectedRepo.defaultBranch}
                                    </span>
                                  </span>

                                  <ChevronDown
                                    size={14}
                                    style={{
                                      flexShrink: 0,
                                      color: branchDropdownOpen ? "var(--primary)" : "var(--text-muted)",
                                      transform: branchDropdownOpen ? "rotate(180deg)" : "rotate(0deg)",
                                      transition: "transform 0.18s ease, color 0.18s ease",
                                    }}
                                  />
                                </button>

                                <AnimatePresence>
                                  {branchDropdownOpen && (
                                    <motion.div
                                      initial={{ opacity: 0, y: -4 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      exit={{ opacity: 0, y: -4 }}
                                      transition={{ duration: 0.14 }}
                                      style={{
                                        position: "absolute",
                                        top: "calc(100% + 6px)",
                                        left: 0,
                                        right: 0,
                                        zIndex: 40,
                                        maxHeight: 200,
                                        overflowY: "auto",
                                        borderRadius: 10,
                                        border: "1px solid var(--border-hover)",
                                        background: "rgba(13, 13, 17, 0.98)",
                                        backdropFilter: "blur(16px)",
                                        boxShadow: "0 18px 40px rgba(0, 0, 0, 0.72)",
                                      }}
                                    >
                                      {(branches.length > 0 ? branches : [selectedRepo.defaultBranch]).map((b) => {
                                        const isSelected = b === selectedBranch;
                                        return (
                                          <button
                                            key={b}
                                            type="button"
                                            onClick={() => {
                                              setBranchDropdownOpen(false);
                                              handleSelectBranch(b);
                                            }}
                                            style={{
                                              display: "flex",
                                              alignItems: "center",
                                              justifyContent: "space-between",
                                              gap: 10,
                                              width: "100%",
                                              padding: "10px 12px",
                                              border: "none",
                                              borderBottom: "1px solid rgba(255,255,255,0.04)",
                                              background: isSelected ? "var(--primary-subtle)" : "transparent",
                                              color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                                              fontFamily: "var(--font-mono)",
                                              fontSize: 12,
                                              textAlign: "left",
                                              cursor: "pointer",
                                              transition: "background 0.12s ease",
                                            }}
                                            onMouseEnter={(e) => {
                                              if (!isSelected) e.currentTarget.style.background = "rgba(255,255,255,0.04)";
                                            }}
                                            onMouseLeave={(e) => {
                                              if (!isSelected) e.currentTarget.style.background = "transparent";
                                            }}
                                          >
                                            <span
                                              style={{
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 8,
                                                minWidth: 0,
                                                overflow: "hidden",
                                                textOverflow: "ellipsis",
                                                whiteSpace: "nowrap",
                                              }}
                                            >
                                              <GitBranch
                                                size={12}
                                                color={isSelected ? "var(--primary)" : "var(--text-muted)"}
                                                style={{ flexShrink: 0 }}
                                              />
                                              <span
                                                style={{
                                                  overflow: "hidden",
                                                  textOverflow: "ellipsis",
                                                  whiteSpace: "nowrap",
                                                }}
                                              >
                                                {b}
                                              </span>
                                            </span>
                                            {isSelected && <Check size={13} color="var(--primary)" style={{ flexShrink: 0 }} />}
                                          </button>
                                        );
                                      })}
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>

                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <label
                                    style={{
                                      fontFamily: "var(--font-mono)",
                                      fontSize: 11,
                                      letterSpacing: "0.1em",
                                      textTransform: "uppercase",
                                      color: "var(--text-secondary)",
                                    }}
                                  >
                                    3. Root Directory
                                  </label>

                                  {tree && (
                                    <span
                                      style={{
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 10,
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        background: tree.hasPackageJson
                                          ? "var(--primary-subtle)"
                                          : tree.hasIndexHtml
                                            ? "rgba(74, 222, 128, 0.12)"
                                            : "rgba(255,255,255,0.05)",
                                        color: tree.hasPackageJson
                                          ? "var(--primary)"
                                          : tree.hasIndexHtml
                                            ? "var(--green)"
                                            : "var(--text-muted)",
                                      }}
                                    >
                                      {tree.hasPackageJson
                                        ? "package.json detected · npm build"
                                        : tree.hasIndexHtml
                                          ? "index.html detected · static site"
                                          : "browse into a project folder"}
                                    </span>
                                  )}
                                </div>

                                {/* Breadcrumb */}
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                    gap: 4,
                                    padding: "8px 10px",
                                    borderRadius: 8,
                                    border: "1px solid var(--border)",
                                    background: "rgba(0,0,0,0.45)",
                                    fontFamily: "var(--font-mono)",
                                    fontSize: 11,
                                  }}
                                >
                                  <button
                                    type="button"
                                    disabled={isDeployLocked}
                                    onClick={() => handleNavigateDir("")}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      padding: "2px 4px",
                                      color: rootDir === "" ? "var(--primary)" : "var(--text-secondary)",
                                      cursor: isDeployLocked ? "not-allowed" : "pointer",
                                      fontFamily: "inherit",
                                      fontSize: "inherit",
                                    }}
                                  >
                                    ./
                                  </button>

                                  {breadcrumbs.map((segment, idx) => {
                                    const fullPath = breadcrumbs.slice(0, idx + 1).join("/");
                                    const isLast = idx === breadcrumbs.length - 1;
                                    return (
                                      <span key={fullPath} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                        <ChevronRight size={12} color="var(--text-faint)" />
                                        <button
                                          type="button"
                                          disabled={isDeployLocked}
                                          onClick={() => handleNavigateDir(fullPath)}
                                          style={{
                                            background: "none",
                                            border: "none",
                                            padding: "2px 4px",
                                            color: isLast ? "var(--primary)" : "var(--text-secondary)",
                                            cursor: isDeployLocked ? "not-allowed" : "pointer",
                                            fontFamily: "inherit",
                                            fontSize: "inherit",
                                          }}
                                        >
                                          {segment}
                                        </button>
                                      </span>
                                    );
                                  })}
                                </div>

                                {/* Directory List */}
                                <div
                                  style={{
                                    maxHeight: 155,
                                    overflowY: "auto",
                                    borderRadius: 8,
                                    border: "1px solid var(--border)",
                                    background: "rgba(0,0,0,0.32)",
                                  }}
                                >
                                  {rootDir !== "" && (
                                    <button
                                      type="button"
                                      disabled={isDeployLocked}
                                      onClick={navigateUp}
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        width: "100%",
                                        padding: "8px 12px",
                                        border: "none",
                                        borderBottom: "1px solid rgba(255,255,255,0.04)",
                                        background: "transparent",
                                        color: "var(--text-muted)",
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 12,
                                        cursor: isDeployLocked ? "not-allowed" : "pointer",
                                        textAlign: "left",
                                      }}
                                    >
                                      <FolderUp size={14} />
                                      <span>.. (parent directory)</span>
                                    </button>
                                  )}

                                  {treeLoading ? (
                                    <p
                                      style={{
                                        padding: 12,
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 11,
                                        color: "var(--text-muted)",
                                      }}
                                    >
                                      Loading directories...
                                    </p>
                                  ) : treeError ? (
                                    <p
                                      style={{
                                        padding: 12,
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 11,
                                        color: "#fca5a5",
                                      }}
                                    >
                                      {treeError}
                                    </p>
                                  ) : tree && tree.directories.length === 0 ? (
                                    <p
                                      style={{
                                        padding: 12,
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 11,
                                        color: "var(--text-faint)",
                                      }}
                                    >
                                      No subdirectories inside {rootDir || "./"}
                                    </p>
                                  ) : (
                                    tree?.directories.map((dir) => (
                                      <button
                                        key={dir.path}
                                        type="button"
                                        disabled={isDeployLocked}
                                        onClick={() => handleNavigateDir(dir.path)}
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          justifyContent: "space-between",
                                          width: "100%",
                                          padding: "8px 12px",
                                          border: "none",
                                          borderBottom: "1px solid rgba(255,255,255,0.04)",
                                          background: "transparent",
                                          color: "var(--text-secondary)",
                                          fontFamily: "var(--font-mono)",
                                          fontSize: 12,
                                          cursor: isDeployLocked ? "not-allowed" : "pointer",
                                          textAlign: "left",
                                        }}
                                      >
                                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                          <Folder size={14} color="var(--primary)" />
                                          {dir.name}
                                        </span>
                                        <ChevronRight size={13} color="var(--text-faint)" />
                                      </button>
                                    ))
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          {/* Manual URL Mode */}
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <label
                              style={{
                                fontFamily: "var(--font-mono)",
                                fontSize: 11,
                                letterSpacing: "0.1em",
                                textTransform: "uppercase",
                                color: "var(--text-secondary)",
                              }}
                            >
                              GitHub Repository URL
                            </label>
                            <input
                              type="url"
                              onChange={(e) => setManualRepoUrl(e.target.value)}
                              value={manualRepoUrl}
                              disabled={isDeployLocked}
                              placeholder="https://github.com/username/repo"
                              style={{
                                background: "rgba(0, 0, 0, 0.4)",
                                border: "1px solid var(--border)",
                                borderRadius: 8,
                                padding: "12px 14px",
                                color: "var(--text-primary)",
                                fontFamily: "var(--font-mono)",
                                fontSize: 13,
                                outline: "none",
                              }}
                            />
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <label
                              style={{
                                fontFamily: "var(--font-mono)",
                                fontSize: 11,
                                letterSpacing: "0.1em",
                                textTransform: "uppercase",
                                color: "var(--text-secondary)",
                              }}
                            >
                              Root Directory (Optional)
                            </label>
                            <input
                              type="text"
                              onChange={(e) => setManualRootDir(e.target.value)}
                              value={manualRootDir}
                              disabled={isDeployLocked}
                              placeholder="e.g. apps/frontend (leave blank for repo root)"
                              style={{
                                background: "rgba(0, 0, 0, 0.4)",
                                border: "1px solid var(--border)",
                                borderRadius: 8,
                                padding: "12px 14px",
                                color: "var(--text-primary)",
                                fontFamily: "var(--font-mono)",
                                fontSize: 13,
                                outline: "none",
                              }}
                            />
                          </div>
                        </>
                      )}

                      {deployError && (
                        <div
                          style={{
                            borderRadius: 8,
                            border: "1px solid rgba(248, 113, 113, 0.35)",
                            background: "rgba(248, 113, 113, 0.08)",
                            padding: "10px 12px",
                            fontFamily: "var(--font-mono)",
                            fontSize: 12,
                            color: "#fca5a5",
                          }}
                        >
                          {deployError}
                        </div>
                      )}

                      <motion.button
                        whileHover={isDeployLocked || !activeRepoUrl ? {} : { scale: 1.02 }}
                        whileTap={isDeployLocked || !activeRepoUrl ? {} : { scale: 0.98 }}
                        onClick={handleDeploy}
                        disabled={isDeployLocked || !activeRepoUrl}
                        style={{
                          background: isDeployLocked || !activeRepoUrl ? "rgba(255,255,255,0.04)" : "var(--primary)",
                          color: isDeployLocked || !activeRepoUrl ? "var(--text-muted)" : "#000",
                          border: "none",
                          borderRadius: 8,
                          padding: "14px",
                          fontSize: 14,
                          fontWeight: 600,
                          fontFamily: "var(--font-body)",
                          cursor: isDeployLocked || !activeRepoUrl ? "not-allowed" : "pointer",
                          transition: "background 0.2s, color 0.2s",
                        }}
                      >
                        {uploading && !uploadId
                          ? "Cloning & uploading code..."
                          : uploadId && status === "failed"
                            ? "Deployment Failed (Try Again)"
                            : uploadId && !deployed
                              ? "Deploying app..."
                              : deployed
                                ? "Deploy Again"
                                : `Deploy ${activeRootDir ? `/${activeRootDir}` : "Root"}`}
                      </motion.button>
                    </div>
                  )}
                </div>
              </div>
            </FadeUp>

            {/* Console output while building */}
            <AnimatePresence>
              {(uploading || uploadId !== "") && (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  transition={{ duration: 0.5 }}
                  style={{ marginTop: 24 }}
                >
                  <div
                    style={{
                      position: "relative",
                      borderRadius: 16,
                      border: "1px solid var(--border)",
                      background: "var(--bg-card)",
                      padding: 6,
                    }}
                  >
                    <div
                      style={{
                        borderRadius: 10,
                        border: "1px solid var(--border-card)",
                        background: "var(--bg-card-inner)",
                        overflow: "hidden",
                      }}
                    >
                      {/* Terminal header */}
                      <div
                        style={{
                          borderBottom: "1px solid rgba(255,255,255,0.05)",
                          background: "rgba(255,255,255,0.015)",
                          padding: "10px 14px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--primary-dim)" }} />
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--text-faint)" }} />
                          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "rgba(255,255,255,0.08)" }} />
                        </div>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.15em", color: "var(--text-faint)", textTransform: "uppercase" }}>
                          status log
                        </span>
                      </div>

                      {/* Terminal lines */}
                      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, maxHeight: "280px", overflowY: "auto" }}>
                        <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "var(--text-secondary)", wordBreak: "break-all" }}>
                          $ deployx deploy --repo {activeRepoUrl} {activeBranch ? `--branch ${activeBranch} ` : ""}--dir {activeRootDir || "."}
                        </p>
                        {uploading && !uploadId && (
                          <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "var(--primary-dim)" }}>
                            ✦ Cloning repository & uploading source files...
                          </p>
                        )}
                        {uploadId && (
                          <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "var(--primary-dim)" }}>
                            ✦ Code uploaded. Build Job ID: <span style={{ color: "var(--primary)" }}>{uploadId}</span>
                          </p>
                        )}

                        {logs.map((log, index) => {
                          let color = "var(--text-secondary)";
                          if (log.includes("✖") || log.toLowerCase().includes("failed") || log.toLowerCase().includes("err")) {
                            color = "#f87171";
                          } else if (log.includes("✓") || log.toLowerCase().includes("successfully") || log.toLowerCase().includes("live")) {
                            color = "var(--green)";
                          } else if (log.includes("✦")) {
                            color = "var(--primary-dim)";
                          }
                          return (
                            <p key={index} style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color, wordBreak: "break-all", whiteSpace: "pre-wrap" }}>
                              {log}
                            </p>
                          );
                        })}

                        {uploadId && !deployed && status !== "failed" && logs.length === 0 && (
                          <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "#a78bfa" }}>
                            ✦ Enqueued in Redis. Waiting for worker build...
                          </p>
                        )}
                        {deployed && (
                          <>
                            <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "var(--green)" }}>
                              ✓ Build finished. Deployed successfully to production!
                            </p>
                            <p style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(10px, 2.5vw, 12px)", color: "var(--green)" }}>
                              ↗ URL: {getDeployedUrl(uploadId)}
                            </p>
                          </>
                        )}
                        <div ref={logsEndRef} />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Success Card */}
            <AnimatePresence>
              {deployed && (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  transition={{ duration: 0.5 }}
                  style={{ marginTop: 24 }}
                >
                  <div
                    style={{
                      position: "relative",
                      borderRadius: 20,
                      border: "1px solid var(--primary-dim)",
                      background: "rgba(192,132,252,0.02)",
                      padding: 8,
                      backdropFilter: "blur(12px)",
                    }}
                  >
                    <CornerBracket style={{ top: -6, left: -6 }} rotate={0} />
                    <CornerBracket style={{ top: -6, right: -6 }} rotate={90} />
                    <CornerBracket style={{ bottom: -6, left: -6 }} rotate={-90} />
                    <CornerBracket style={{ bottom: -6, right: -6 }} rotate={180} />

                    <div
                      style={{
                        borderRadius: 14,
                        border: "1px solid rgba(192,132,252,0.15)",
                        background: "var(--bg-card-inner)",
                        padding: "24px",
                      }}
                    >
                      <h2
                        style={{
                          fontSize: 18,
                          fontWeight: 500,
                          color: "var(--text-primary)",
                          marginBottom: 8,
                          fontFamily: "var(--font-body)",
                        }}
                      >
                        Deployment Success
                      </h2>
                      <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 20 }}>
                        Your website has been deployed successfully to the cloud.
                      </p>

                      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          <label
                            style={{
                              fontFamily: "var(--font-mono)",
                              fontSize: 10,
                              color: "var(--text-muted)",
                            }}
                          >
                            Dev Sandbox URL
                          </label>
                          <input
                            readOnly
                            type="url"
                            value={getDeployedUrl(uploadId)}
                            onClick={(e) => e.currentTarget.select()}
                            style={{
                              background: "rgba(0, 0, 0, 0.4)",
                              border: "1px solid var(--border)",
                              borderRadius: 6,
                              padding: "10px",
                              color: "var(--text-secondary)",
                              fontFamily: "var(--font-mono)",
                              fontSize: "clamp(10px, 2.5vw, 12px)",
                              outline: "none",
                              cursor: "pointer",
                              width: "100%",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          />
                        </div>

                        <motion.a
                          href={getDeployedUrl(uploadId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                          style={{
                            display: "block",
                            textAlign: "center",
                            background: "var(--primary)",
                            color: "#000",
                            border: "none",
                            borderRadius: 8,
                            padding: "12px",
                            fontSize: 13,
                            fontWeight: 600,
                            fontFamily: "var(--font-body)",
                            textDecoration: "none",
                            transition: "background 0.2s",
                          }}
                        >
                          Visit Production Website →
                        </motion.a>

                        <button
                          type="button"
                          onClick={resetDeploymentState}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            background: "transparent",
                            color: "var(--text-secondary)",
                            border: "1px solid var(--border)",
                            borderRadius: 8,
                            padding: "10px",
                            fontSize: 12,
                            fontFamily: "var(--font-mono)",
                            cursor: "pointer",
                          }}
                        >
                          <RotateCcw size={13} />
                          Deploy another project
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </RailContainer>
      </div>
    </div>
  );
}
