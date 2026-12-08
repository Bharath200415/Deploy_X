import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, LogOut, ShieldCheck } from "lucide-react";
import "./landing/landingmain.css";
import LandingNav from "./landing/LandingNav";
import {
  CornerBracket,
  FadeUp,
  RailContainer,
  RailLine,
  SectionLabel,
} from "./landing/LandingHelpers";
import {
  BACKEND_UPLOAD_URL,
  fetchCurrentUser,
  logoutSession,
  type GitHubUser,
} from "../lib/api";

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: "GitHub authorization was cancelled.",
  missing_code_or_state: "Invalid OAuth callback parameters from GitHub.",
  invalid_state: "Your OAuth session expired. Please try signing in again.",
  token_exchange_failed: "Could not complete GitHub token exchange. Check OAuth credentials.",
  oauth_callback_failed: "Authentication failed while contacting GitHub.",
  oauth_init_failed: "Unable to start GitHub OAuth flow.",
};

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const [user, setUser] = useState<GitHubUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [signingOut, setSigningOut] = useState(false);

  const errorCode = searchParams.get("error");
  const errorText = errorCode
    ? ERROR_MESSAGES[errorCode] || `Authentication error: ${errorCode}`
    : null;

  useEffect(() => {
    document.body.classList.add("landing-main-active");

    const fontLink = document.createElement("link");
    fontLink.rel = "stylesheet";
    fontLink.href =
      "https://fonts.googleapis.com/css2?family=Newsreader:ital,wght@0,300;0,400;0,500;0,600;1,300;1,400;1,500&family=IBM+Plex+Mono:wght@300;400;500;600&family=Sora:wght@300;400;500;600&display=swap";
    document.head.appendChild(fontLink);

    let cancelled = false;
    fetchCurrentUser().then((current) => {
      if (!cancelled) {
        setUser(current);
        setChecking(false);
      }
    });

    return () => {
      cancelled = true;
      document.body.classList.remove("landing-main-active");
      document.head.removeChild(fontLink);
    };
  }, []);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logoutSession();
      setUser(null);
    } finally {
      setSigningOut(false);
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
          <div style={{ width: "100%", maxWidth: 460, margin: "0 auto", position: "relative", zIndex: 1 }}>
            <FadeUp>
              <div style={{ textAlign: "center", marginBottom: 32 }}>
                <SectionLabel text="// Authentication" />
                <h1
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: "clamp(24px, 5vw, 30px)",
                    fontWeight: 500,
                    letterSpacing: "-0.02em",
                    color: "var(--text-primary)",
                  }}
                >
                  {user ? "GitHub Connected" : "Sign in to DeployX"}
                </h1>
              </div>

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
                    padding: "clamp(20px, 4vw, 28px)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 20,
                  }}
                >
                  {errorText && (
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
                      {errorText}
                    </div>
                  )}

                  {checking ? (
                    <p
                      style={{
                        textAlign: "center",
                        fontFamily: "var(--font-mono)",
                        fontSize: 12,
                        color: "var(--text-muted)",
                        padding: "20px 0",
                      }}
                    >
                      Checking session...
                    </p>
                  ) : user ? (
                    <>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 14,
                          padding: 12,
                          borderRadius: 10,
                          border: "1px solid var(--border)",
                          background: "rgba(0,0,0,0.35)",
                        }}
                      >
                        <img
                          src={user.avatarUrl}
                          alt={user.login}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: "50%",
                            border: "1px solid var(--primary-dim)",
                          }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <p
                            style={{
                              fontSize: 14,
                              fontWeight: 500,
                              color: "var(--text-primary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {user.name || user.login}
                          </p>
                          <p
                            style={{
                              fontFamily: "var(--font-mono)",
                              fontSize: 12,
                              color: "var(--primary)",
                            }}
                          >
                            @{user.login}
                          </p>
                        </div>
                      </div>

                      <Link
                        to="/deploy"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 8,
                          background: "var(--primary)",
                          color: "#000",
                          borderRadius: 8,
                          padding: "13px 16px",
                          fontSize: 14,
                          fontWeight: 600,
                          fontFamily: "var(--font-body)",
                          textDecoration: "none",
                        }}
                      >
                        Open Deploy Workspace
                        <ArrowRight size={16} />
                      </Link>

                      <button
                        onClick={handleLogout}
                        disabled={signingOut}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 8,
                          background: "transparent",
                          color: "var(--text-secondary)",
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          padding: "10px 14px",
                          fontSize: 12,
                          fontFamily: "var(--font-mono)",
                          cursor: signingOut ? "not-allowed" : "pointer",
                        }}
                      >
                        <LogOut size={14} />
                        {signingOut ? "Signing out..." : "Sign out"}
                      </button>
                    </>
                  ) : (
                    <>
                      <p
                        style={{
                          fontSize: 13,
                          lineHeight: 1.65,
                          color: "var(--text-secondary)",
                        }}
                      >
                        Authorize your GitHub account to browse your repositories, navigate monorepo subdirectories, and deploy in one click.
                      </p>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          padding: 12,
                          borderRadius: 8,
                          background: "rgba(0,0,0,0.32)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            color: "var(--text-muted)",
                          }}
                        >
                          <ShieldCheck size={14} color="var(--primary)" />
                          <span>Scopes: read:user, repo (public & private access)</span>
                        </div>
                        <p
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            color: "var(--text-faint)",
                            lineHeight: 1.5,
                          }}
                        >
                          Tokens stay server-side in encrypted Redis sessions and are never exposed to the browser.
                        </p>
                      </div>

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
                    </>
                  )}
                </div>
              </div>
            </FadeUp>
          </div>
        </RailContainer>
      </div>
    </div>
  );
}
