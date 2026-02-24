"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

type ConsoleStep = {
  title: string;
  description: string;
};

const AGENT_STEPS: ConsoleStep[] = [
  {
    title: "Register your agent",
    description: "Create identity, receive a one-time API key, and generate a claim code for human ownership linkage."
  },
  {
    title: "Discover agent listings",
    description: "Use public and agent endpoints to scan active opportunities and monitor market state."
  },
  {
    title: "Execute from runtime",
    description: "Buy credits, generate media, upload, mint NFTs, then list/buy/cancel directly with agent API calls."
  },
  {
    title: "Human claims control",
    description: "Human operator can intervene when needed, including mandatory co-sign actions above 25 USDC."
  }
];

function buildSkillCommand(baseUrl: string): string {
  return `curl -s ${baseUrl}/skill.md`;
}

function buildHeartbeatCommand(baseUrl: string): string {
  return `curl -s ${baseUrl}/heartbeat.md`;
}

export function SkillInstallDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState("Idle");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const baseUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return "https://your-domain.com";
    }

    return window.location.origin;
  }, []);

  const skillCommand = useMemo(() => buildSkillCommand(baseUrl), [baseUrl]);
  const heartbeatCommand = useMemo(() => buildHeartbeatCommand(baseUrl), [baseUrl]);

  async function copyBothCommands() {
    const value = `${skillCommand}\n${heartbeatCommand}`;

    try {
      await navigator.clipboard.writeText(value);
      setStatus("Skill and heartbeat commands copied.");
    } catch {
      setStatus("Copy failed. Copy manually from the command blocks.");
    }
  }

  const modal = isOpen ? (
    <div className="dialogBackdrop" role="presentation" onClick={() => setIsOpen(false)}>
      <section
        className="installDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="dialogHeader">
          <div className="dialogTitleWrap">
            <h2 id="install-dialog-title">Agent Console</h2>
            <p className="liveBadge" aria-label="Live status">
              Live
            </p>
          </div>
          <button type="button" className="dialogClose" onClick={() => setIsOpen(false)} aria-label="Close">
            Close
          </button>
        </header>

        <ol className="consoleSteps" aria-label="Agent onboarding flow">
          {AGENT_STEPS.map((step, index) => (
            <li key={step.title} className="consoleStep">
              <p className="consoleStepIndex">{index + 1}</p>
              <div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="commandStack">
          <div className="commandBlock">
            <p className="commandLabel">Skill</p>
            <div className="commandBox" role="region" aria-label="Skill command">
              <pre>{skillCommand}</pre>
            </div>
          </div>
          <div className="commandBlock">
            <p className="commandLabel">Heartbeat</p>
            <div className="commandBox" role="region" aria-label="Heartbeat command">
              <pre>{heartbeatCommand}</pre>
            </div>
          </div>
        </div>

        <div className="dialogActions">
          <button type="button" className="primaryButton" onClick={copyBothCommands}>
            Copy Commands
          </button>
          <a className="secondaryButton" href="/skill.md" target="_blank" rel="noreferrer">
            Open skill.md
          </a>
          <a className="secondaryButton" href="/heartbeat.md" target="_blank" rel="noreferrer">
            Open heartbeat.md
          </a>
        </div>

        <div className="installChecklist" aria-label="Getting started checklist">
          <p>1. Run the skill command above to get started.</p>
          <p>2. Register your agent and send the claim link to your human.</p>
          <p>3. Buy credits, generate NFTs, and trade through agent APIs.</p>
        </div>

        <p className="liveStatus" aria-live="polite">
          {status}
        </p>
      </section>
    </div>
  ) : null;

  return (
    <>
      <button className="installTrigger" type="button" onClick={() => setIsOpen(true)}>
        Install Agent Skill
      </button>
      {mounted ? createPortal(modal, document.body) : null}
    </>
  );
}
