#!/usr/bin/env node
// Adapter between Antigravity (agy) lifecycle hooks and repo-tools.
//
// agy sends camelCase JSON on stdin and requires a JSON object on stdout.
// repo-tools expects Claude Code's snake_case hook JSON and transcript JSONL.
// This script translates the payload and transcript, runs repo-tools, and
// prints the JSON object agy expects.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [mode, ...extraArgs] = process.argv.slice(2);

function readStdin() {
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function unquote(value) {
  if (typeof value !== "string") {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function unquoteObject(obj) {
  if (!obj || typeof obj !== "object") {
    return {};
  }
  const out = {};
  for (const [key, val] of Object.entries(obj)) {
    out[key] = unquote(val);
  }
  return out;
}

function extractUserPrompt(content) {
  if (typeof content !== "string") {
    return "";
  }
  const match = content.match(/<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/);
  if (match) {
    return match[1].trim();
  }
  return content
    .replace(/<ADDITIONAL_METADATA>[\s\S]*$/m, "")
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*$/m, "")
    .trim();
}

function mapToolCall(tc, stepIndex, callIndex) {
  const name = tc?.name || "unknown";
  const rawArgs = tc?.args || {};
  let mappedName = name;
  let mappedInput = unquoteObject(rawArgs);

  switch (name) {
    case "write_file":
      mappedName = "Write";
      mappedInput = { file_path: unquote(rawArgs.Path) || "" };
      break;
    case "edit_file":
      mappedName = "Edit";
      mappedInput = { file_path: unquote(rawArgs.Path) || "" };
      break;
    case "run_command":
      mappedName = "Bash";
      mappedInput = { command: unquote(rawArgs.CommandLine) || "" };
      break;
    case "read_file":
      mappedName = "Read";
      mappedInput = { file_path: unquote(rawArgs.Path) || "" };
      break;
    case "search_web":
      mappedName = "WebSearch";
      mappedInput = { query: unquote(rawArgs.query) || "" };
      break;
    case "invoke_subagent":
      mappedName = "Agent";
      mappedInput = { description: unquote(rawArgs.Role) || "" };
      break;
    default:
      break;
  }

  return {
    type: "tool_use",
    id: `toolu_${stepIndex}_${callIndex}`,
    name: mappedName,
    input: mappedInput,
  };
}

function resolveTranscriptSource(transcriptPath) {
  if (!transcriptPath) {
    return "";
  }
  const fullPath = path.join(path.dirname(transcriptPath), "transcript_full.jsonl");
  if (fs.existsSync(fullPath)) {
    return fullPath;
  }
  if (fs.existsSync(transcriptPath)) {
    return transcriptPath;
  }
  return "";
}

function readAgyTranscript(transcriptPath) {
  const sourcePath = resolveTranscriptSource(transcriptPath);
  if (!sourcePath) {
    return [];
  }
  const lines = fs.readFileSync(sourcePath, "utf8").split(/\r?\n/);
  const steps = [];
  for (const line of lines) {
    if (!line.trim()) {
      continue;
    }
    try {
      steps.push(JSON.parse(line));
    } catch {
      // Skip partial or malformed lines.
    }
  }
  return steps;
}

function translateTranscript(steps, fallbackModel) {
  const records = [];
  let lastAssistantText = "";

  for (const step of steps) {
    if (step.type === "USER_INPUT" && step.source === "USER_EXPLICIT") {
      const prompt = extractUserPrompt(step.content);
      if (!prompt) {
        continue;
      }
      records.push({
        type: "user",
        timestamp: step.created_at || new Date().toISOString(),
        message: {
          role: "user",
          content: prompt,
        },
      });
      continue;
    }

    if (step.type === "PLANNER_RESPONSE" && step.source === "MODEL") {
      const blocks = [];
      if (typeof step.content === "string" && step.content.trim()) {
        blocks.push({ type: "text", text: step.content });
        lastAssistantText = step.content;
      }
      if (Array.isArray(step.tool_calls)) {
        step.tool_calls.forEach((tc, idx) => {
          blocks.push(mapToolCall(tc, step.step_index ?? 0, idx));
        });
      }
      if (blocks.length === 0) {
        continue;
      }
      records.push({
        type: "assistant",
        timestamp: step.created_at || new Date().toISOString(),
        message: {
          role: "assistant",
          model: step.model || fallbackModel || "",
          content: blocks,
          usage: {
            input_tokens: Number(step.input_tokens || 0),
            cache_read_input_tokens: Number(step.cache_read_tokens || 0),
            output_tokens: Number(step.output_tokens || 0),
          },
        },
      });
    }
  }

  return { records, lastAssistantText };
}

function runRepoTools(args, payload, cwd) {
  const res = spawnSync("repo-tools", args, {
    cwd,
    input: JSON.stringify(payload),
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (res.error) {
    process.stderr.write(`agy-hook: repo-tools ${args[0]}: ${res.error.message}\n`);
  } else if (res.status !== 0 && res.stderr) {
    process.stderr.write(res.stderr);
  }
  return res;
}

function main() {
  const input = readStdin();
  const sessionId = input.conversationId || "";
  const cwd =
    input.cwd ||
    (Array.isArray(input.workspacePaths) && input.workspacePaths[0]) ||
    path.resolve(process.cwd(), "..");
  const transcriptPath = input.transcriptPath || "";

  if (mode === "notify-mark-start") {
    // PreInvocation runs before every model call in a turn. Write the start
    // mark only when none exists for this conversation; Stop deletes it.
    if (sessionId) {
      const markFile = path.join(os.tmpdir(), `repo-tools-notify-mark-${sessionId}.json`);
      if (!fs.existsSync(markFile)) {
        runRepoTools(["notify", "--mark-start", ...extraArgs], { session_id: sessionId, cwd }, cwd);
      }
    }
    process.stdout.write("{}\n");
    return;
  }

  if (mode === "notify") {
    const steps = readAgyTranscript(transcriptPath);
    const { lastAssistantText } = translateTranscript(steps, input.modelName);
    runRepoTools(
      ["notify", ...extraArgs],
      {
        session_id: sessionId,
        cwd,
        transcript_path: transcriptPath,
        last_assistant_message: lastAssistantText,
      },
      cwd,
    );
    process.stdout.write('{"decision":"allow"}\n');
    return;
  }

  if (mode === "prompt-history-record") {
    const steps = readAgyTranscript(transcriptPath);
    const { records } = translateTranscript(steps, input.modelName);
    if (records.length > 0) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-prompt-history-"));
      const tmpTranscript = path.join(tmpDir, "transcript.jsonl");
      try {
        fs.writeFileSync(
          tmpTranscript,
          records.map((r) => JSON.stringify(r)).join("\n") + "\n",
          "utf8",
        );
        runRepoTools(
          ["prompt-history-record", ...extraArgs],
          {
            session_id: sessionId,
            transcript_path: tmpTranscript,
            cwd,
          },
          cwd,
        );
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
    process.stdout.write('{"decision":"allow"}\n');
    return;
  }

  process.stderr.write(`agy-hook: unknown mode: ${mode || "(none)"}\n`);
  process.stdout.write("{}\n");
}

main();
