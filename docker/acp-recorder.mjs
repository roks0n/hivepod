#!/usr/bin/env node
// Transparent ACP (Agent Client Protocol) JSON-RPC stdio wrapper.
// Sits between `buzz-acp` and the underlying ACP agent binary, passing raw
// stdin/stdout bytes through untouched while persisting structured Buzz
// Desktop Transcript records into BUZZ_ACP_TRANSCRIPT_DIR.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_TURNS_PER_CONVERSATION = 50;
const MAX_CONVERSATIONS = 50;
const MAX_FIELD_CHARS = 64 * 1024;
const FLUSH_INTERVAL_MS = 250;

const BUZZ_MESSAGE_TOOLS = new Set([
  "send",
  "reply",
  "post",
  "send_message",
  "post_message",
]);

const DEBUG =
  process.env.BUZZ_ACP_RECORDER_DEBUG === "1" ||
  process.env.BUZZ_ACP_RECORDER_DEBUG === "true";

function debugLog(msg) {
  if (DEBUG) {
    process.stderr.write(`[buzz-acp-recorder] ${msg}\n`);
  }
}

function asObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value
    : undefined;
}

function asString(value) {
  return typeof value === "string" ? value : "";
}

function asNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function truncateText(text, maxChars = MAX_FIELD_CHARS) {
  const s = asString(text);
  if (s.length <= maxChars) return { text: s, truncated: false };
  return { text: `${s.slice(0, maxChars)}\n… [truncated]`, truncated: true };
}

function displayValue(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function unfence(text) {
  const match = /^```[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  return match ? match[1] : text;
}

function makeTurnId() {
  if (typeof crypto.randomUUID === "function") {
    return `turn-${crypto.randomUUID()}`;
  }
  return `turn-${Date.now().toString(36)}-${crypto.randomBytes(6).toString("hex")}`;
}

function convFileName(convKey) {
  const hash = crypto.createHash("sha256").update(String(convKey)).digest("hex").slice(0, 24);
  return `conv-${hash}.json`;
}

function extractBuzzToolName(rawNameOrTitle) {
  const text = asString(rawNameOrTitle).trim();
  if (!text) return undefined;
  const cleaned = text.replace(/^Run\s+/i, "").trim();
  const match =
    /^(?:mcp__)?buzz__([a-z0-9_]+)$/i.exec(cleaned) ||
    /^mcp_buzz_([a-z0-9_]+)$/i.exec(cleaned) ||
    /^buzz_([a-z0-9_]+)$/i.exec(cleaned) ||
    /^buzz\.([a-z0-9_]+)$/i.exec(cleaned);
  return match ? match[1].toLowerCase() : undefined;
}

function parseSentEventId(output) {
  const match = /\bsent ([0-9a-f]{64})\b/.exec(asString(output));
  return match ? match[1] : undefined;
}

function extractConfigLabels(configOptions) {
  if (!Array.isArray(configOptions)) return [];
  const labels = [];
  for (const raw of configOptions) {
    const opt = asObject(raw);
    const current = asString(opt?.currentValue);
    if (!current) continue;
    const options = Array.isArray(opt?.options) ? opt.options : [];
    const matched = options.map(asObject).find((entry) => entry?.value === current);
    const valueLabel = asString(matched?.name) || current;
    const optName = asString(opt?.name);
    labels.push(
      optName && !valueLabel.startsWith(optName)
        ? `${optName}: ${valueLabel}`
        : valueLabel,
    );
  }
  return labels;
}

function extractToolContent(update) {
  const content = Array.isArray(update?.content) ? update.content : [];
  const diffs = [];
  const texts = [];
  for (const raw of content) {
    const entry = asObject(raw);
    if (!entry) continue;
    if (entry.type === "diff" && typeof entry.newText === "string") {
      diffs.push({
        path: asString(entry.path),
        newText: entry.newText,
        ...(typeof entry.oldText === "string" ? { oldText: entry.oldText } : {}),
      });
      continue;
    }
    const block = asObject(entry.content) || entry;
    if (block.type === "text" && asString(block.text)) {
      texts.push(unfence(asString(block.text)));
    }
  }
  const output = texts.length ? texts.join("\n") : displayValue(update?.rawOutput);
  return { diffs, output };
}

function splitPromptSections(text) {
  const sections = [];
  const loose = [];
  const inlineTags = new Set(["owner-section", "plugin-section"]);
  let open = null;
  for (const line of asString(text).split("\n")) {
    if (open) {
      if (line === `</${open.tag}>`) {
        sections.push({ tag: open.tag, body: open.lines.join("\n") });
        open = null;
      } else {
        open.lines.push(line);
      }
      continue;
    }
    const start = /^<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/.exec(line);
    if (start && start[1] && !inlineTags.has(start[1])) {
      open = { tag: start[1], lines: [] };
    } else {
      loose.push(line);
    }
  }
  if (open) loose.push(`<${open.tag}>`, ...open.lines);
  const rest = loose.join("\n").trim();
  if (rest) sections.push({ tag: "text", body: rest });
  return sections;
}

function extractPromptText(promptParam) {
  if (typeof promptParam === "string") return promptParam;
  if (!Array.isArray(promptParam)) return "";
  const parts = [];
  for (const block of promptParam) {
    if (typeof block === "string") {
      parts.push(block);
      continue;
    }
    const obj = asObject(block);
    if (!obj) continue;
    if (obj.type === "text" && typeof obj.text === "string") {
      parts.push(obj.text);
    } else if (typeof obj.text === "string") {
      parts.push(obj.text);
    } else if (obj.type === "resource" && typeof obj.resource?.text === "string") {
      parts.push(obj.resource.text);
    }
  }
  return parts.join("\n");
}

function isHex64(val) {
  return typeof val === "string" && /^[0-9a-f]{64}$/i.test(val);
}

function parseBuzzEventKeyValues(body) {
  const out = {
    text: "",
    author: "",
    authorPubkey: "",
    channelId: "",
    threadRootId: "",
    where: "",
    eventId: "",
  };
  const lines = asString(body).split("\n");
  let inContent = false;
  const contentLines = [];

  for (const line of lines) {
    if (inContent) {
      if (/^(?:Tags|Parsed|Attachments|Reply|Thread):/i.test(line)) {
        inContent = false;
      } else {
        contentLines.push(line);
        continue;
      }
    }

    const evMatch = /^Event ID:\s*([0-9a-f]{64})\b/i.exec(line);
    if (evMatch) {
      out.eventId = evMatch[1].toLowerCase();
      continue;
    }

    const chMatch = /^Channel:\s*(.+)$/i.exec(line);
    if (chMatch) {
      const rawCh = chMatch[1].trim();
      const parenMatch = /^(.*?)\s*\(#?([0-9a-f-]{8,64})\)\s*$/i.exec(rawCh);
      if (parenMatch) {
        const chName = parenMatch[1].trim().replace(/^#/, "");
        out.channelId = parenMatch[2].trim();
        if (chName) out.where = `#${chName}`;
      } else if (/^#?[0-9a-f-]{8,64}$/i.test(rawCh)) {
        out.channelId = rawCh.replace(/^#/, "");
      } else {
        out.where = rawCh.startsWith("#") ? rawCh : `#${rawCh}`;
      }
      continue;
    }

    const fromMatch = /^From:\s*(.+)$/i.exec(line);
    if (fromMatch) {
      const rawFrom = fromMatch[1].trim();
      const nameMatch = /^([^(]+?)(?:\s*\(|$)/.exec(rawFrom);
      if (nameMatch && nameMatch[1].trim()) {
        out.author = nameMatch[1].trim();
      }
      const hexMatch = /\bhex:\s*([0-9a-f]{64})\b/i.exec(rawFrom);
      if (hexMatch) {
        out.authorPubkey = hexMatch[1].toLowerCase();
      }
      continue;
    }

    const contentMatch = /^Content:\s*(.*)$/i.exec(line);
    if (contentMatch) {
      inContent = true;
      contentLines.push(contentMatch[1]);
      continue;
    }

    const tagsMatch = /^Tags:\s*(\[.*\])$/.exec(line.trim());
    if (tagsMatch) {
      try {
        const tags = JSON.parse(tagsMatch[1]);
        if (Array.isArray(tags)) {
          let firstE = "";
          for (const tag of tags) {
            if (!Array.isArray(tag) || tag.length < 2) continue;
            if (tag[0] === "h" && typeof tag[1] === "string" && !out.channelId) {
              out.channelId = tag[1].trim();
            } else if (tag[0] === "e" && isHex64(tag[1])) {
              if (!firstE) firstE = tag[1].toLowerCase();
              if (tag[3] === "root") {
                out.threadRootId = tag[1].toLowerCase();
              }
            }
          }
          if (!out.threadRootId && firstE) {
            out.threadRootId = firstE;
          }
        }
      } catch {
        // Ignore malformed tags JSON.
      }
    }
  }

  if (contentLines.length) {
    out.text = contentLines.join("\n").trim();
  }
  return out;
}

function extractPromptMetadata(sections, fullText, metaObj) {
  let text = "";
  let author;
  let authorPubkey;
  let channelId = "";
  let threadRootId = "";
  let where = "";
  const triggeringEventIds = [];

  const meta = asObject(metaObj);
  if (meta) {
    channelId = asString(meta.channelId || meta.channel_id || meta.channel) || channelId;
    threadRootId =
      asString(meta.threadRootId || meta.thread_root_id || meta.rootId || meta.root) ||
      threadRootId;
    where = asString(meta.where || meta.channelName || meta.channel_name) || where;
  }

  const eventSection = sections.find(
    (s) => s.tag === "buzz-event" || s.tag === "buzz-events",
  );
  if (eventSection) {
    let parsedJson = false;
    const lines = eventSection.body.split("\n");
    const firstLine = lines[0] || "";
    for (const candidate of [firstLine, eventSection.body]) {
      try {
        const parsed = asObject(JSON.parse(candidate));
        if (!parsed) continue;
        parsedJson = true;
        if (typeof parsed.content === "string" && parsed.content.trim()) {
          text = parsed.content;
        } else if (candidate === firstLine && lines.length > 1) {
          text = lines.slice(1).join("\n").trim();
        }
        author = asString(parsed.author || parsed.sender || parsed.author_name) || author;
        const pk = asString(parsed.pubkey || parsed.author_pubkey);
        if (isHex64(pk)) authorPubkey = pk.toLowerCase();
        channelId =
          asString(parsed.channel_id || parsed.channelId || parsed.h || parsed.channel) ||
          channelId;
        threadRootId =
          asString(
            parsed.thread_root_id ||
              parsed.threadRootId ||
              parsed.root_id ||
              parsed.rootId ||
              parsed.root,
          ) || threadRootId;
        where =
          asString(parsed.channel_name || parsed.channelName || parsed.where) || where;
        const evId = asString(parsed.id || parsed.event_id || parsed.eventId);
        if (isHex64(evId) && !triggeringEventIds.includes(evId.toLowerCase())) {
          triggeringEventIds.push(evId.toLowerCase());
        }
        break;
      } catch {
        // Fall through to buzz-acp key-value format.
      }
    }

    if (!parsedJson) {
      const kv = parseBuzzEventKeyValues(eventSection.body);
      if (kv.text) text = kv.text;
      if (kv.author) author = kv.author;
      if (kv.authorPubkey) authorPubkey = kv.authorPubkey;
      if (kv.channelId) channelId = kv.channelId;
      if (kv.threadRootId) threadRootId = kv.threadRootId;
      if (kv.where) where = kv.where;
      if (kv.eventId && !triggeringEventIds.includes(kv.eventId)) {
        triggeringEventIds.push(kv.eventId);
      }
    }
  }

  // Fallback heuristics ONLY on event/text sections (never on <base> / <agent-instructions>)
  const searchBody =
    eventSection?.body ||
    sections.find((s) => s.tag === "text")?.body ||
    "";
  if (!channelId && searchBody) {
    const chMatch =
      /\bchannel(?:_id|Id)?[=:\s]+([0-9a-f]{64}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-zA-Z0-9][a-zA-Z0-9_-]{7,})\b/i.exec(
        searchBody,
      );
    if (chMatch && chMatch[1] && !chMatch[1].startsWith("-")) {
      channelId = chMatch[1];
    }
  }
  if (!threadRootId && searchBody) {
    const rootMatch =
      /\b(?:thread_root_id|threadRootId|thread_root|root_id|rootId)[=:\s]+([0-9a-f]{64})\b/i.exec(
        searchBody,
      );
    if (rootMatch && rootMatch[1]) threadRootId = rootMatch[1].toLowerCase();
  }
  if (!where && searchBody) {
    const nameMatch =
      /\bchannel[=:\s]+(#[a-zA-Z0-9._-]+)\b/i.exec(searchBody) ||
      /^\[(#?[a-zA-Z0-9._-]+)\]\s+/m.exec(searchBody);
    if (nameMatch && nameMatch[1]) where = nameMatch[1];
  }
  if (!author && searchBody) {
    const fromMatch =
      /\b(?:from|author|sender)[=:\s]+@?([a-zA-Z0-9._-]{1,48})\b/i.exec(searchBody);
    if (fromMatch && fromMatch[1]) author = fromMatch[1];
  }

  if (!text) {
    const textSection = sections.find((s) => s.tag === "text");
    text = (textSection && textSection.body) || eventSection?.body || fullText;
  }

  return {
    text,
    author,
    authorPubkey,
    channelId,
    threadRootId,
    where,
    triggeringEventIds,
  };
}

class TranscriptRecorder {
  constructor(dir) {
    this.dir = dir;
    this.sessionPolicy = (process.env.BUZZ_ACP_SESSION_POLICY || "channel").toLowerCase();
    this.pendingClientRequests = new Map(); // id -> { method, params }
    this.sessions = new Map(); // sessionId -> { convKey, channelId, root, where, configLabels, context, isNew, activeTurn }
    this.flushTimers = new Map(); // convKey -> timer
    try {
      fs.mkdirSync(this.dir, { recursive: true });
    } catch (err) {
      debugLog(`mkdir failed: ${err}`);
    }
  }

  getOrCreateSession(sessionId) {
    const sid = asString(sessionId) || "default";
    let sess = this.sessions.get(sid);
    if (!sess) {
      sess = {
        sessionId: sid,
        convKey: "",
        channelId: "",
        root: "",
        where: "",
        configLabels: [],
        context: undefined,
        isNew: true,
        activeTurn: null,
      };
      this.sessions.set(sid, sess);
    }
    return sess;
  }

  readConversationFromDisk(convKey) {
    const file = path.join(this.dir, convFileName(convKey));
    try {
      const raw = fs.readFileSync(file, "utf8");
      const parsed = asObject(JSON.parse(raw));
      if (parsed && Array.isArray(parsed.turns)) {
        return parsed;
      }
    } catch {
      // File may not exist yet.
    }
    return null;
  }

  writeConversationToDisk(session, turnState) {
    const convKey = session.convKey;
    if (!convKey || !turnState) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const existing = this.readConversationFromDisk(convKey);
      const record = existing
        ? {
            ...existing,
            channelId: session.channelId || existing.channelId || "",
            ...(session.root
              ? { root: session.root }
              : existing.root
                ? { root: existing.root }
                : {}),
            where: session.where || existing.where || convKey,
            sessionId: session.sessionId,
            working: turnState.draft.endedAt === undefined,
            at: Math.max(
              asNumber(existing.at) || 0,
              turnState.draft.endedAt || turnState.draft.startedAt || Date.now(),
            ),
            turns: Array.isArray(existing.turns) ? [...existing.turns] : [],
          }
        : {
            version: 1,
            key: convKey,
            channelId: session.channelId || "",
            ...(session.root ? { root: session.root } : {}),
            where: session.where || convKey,
            standalone: false,
            sessionId: session.sessionId,
            working: turnState.draft.endedAt === undefined,
            at: turnState.draft.endedAt || turnState.draft.startedAt || Date.now(),
            turns: [],
          };

      const snap = JSON.parse(JSON.stringify(turnState.draft));
      const idx = record.turns.findIndex((t) => t && t.turnId === snap.turnId);
      if (idx >= 0) {
        record.turns[idx] = snap;
      } else {
        record.turns.push(snap);
      }
      if (record.turns.length > MAX_TURNS_PER_CONVERSATION) {
        record.turns = record.turns.slice(-MAX_TURNS_PER_CONVERSATION);
      }

      const dest = path.join(this.dir, convFileName(convKey));
      const tmp = path.join(
        this.dir,
        `.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}.json`,
      );
      fs.writeFileSync(tmp, JSON.stringify(record), { mode: 0o600 });
      fs.renameSync(tmp, dest);
      this.pruneOldConversations();
    } catch (err) {
      debugLog(`write failed: ${err}`);
    }
  }

  pruneOldConversations() {
    try {
      const files = fs
        .readdirSync(this.dir)
        .filter((f) => f.startsWith("conv-") && f.endsWith(".json"));
      if (files.length <= MAX_CONVERSATIONS) return;
      const entries = files
        .map((f) => {
          const full = path.join(this.dir, f);
          try {
            const st = fs.statSync(full);
            return { full, mtimeMs: st.mtimeMs };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
      for (const stale of entries.slice(MAX_CONVERSATIONS)) {
        try {
          fs.unlinkSync(stale.full);
        } catch {
          // Ignore.
        }
      }
    } catch {
      // Ignore.
    }
  }

  scheduleFlush(session, immediate = false) {
    const convKey = session.convKey;
    const turnState = session.activeTurn;
    if (!convKey || !turnState) return;
    if (immediate) {
      const existing = this.flushTimers.get(convKey);
      if (existing) {
        clearTimeout(existing);
        this.flushTimers.delete(convKey);
      }
      this.writeConversationToDisk(session, turnState);
      return;
    }
    if (!this.flushTimers.has(convKey)) {
      const timer = setTimeout(() => {
        this.flushTimers.delete(convKey);
        this.writeConversationToDisk(session, turnState);
      }, FLUSH_INTERVAL_MS);
      this.flushTimers.set(convKey, timer);
    }
  }

  onClientMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    const method = asString(msg.method);
    const params = asObject(msg.params);

    if (method && msg.id !== undefined) {
      this.pendingClientRequests.set(String(msg.id), { method, params });
    }

    if (method === "session/prompt" && params) {
      const sid = asString(params.sessionId) || "default";
      const session = this.getOrCreateSession(sid);
      const promptText = extractPromptText(params.prompt);
      const sections = splitPromptSections(promptText);
      const info = extractPromptMetadata(sections, promptText, params._meta);

      if (info.channelId && !session.channelId) session.channelId = info.channelId;
      if (info.threadRootId && !session.root) session.root = info.threadRootId;
      if (info.where && !session.where) session.where = info.where;

      if (!session.convKey) {
        if (session.channelId) {
          session.convKey =
            this.sessionPolicy === "thread" && session.root
              ? `${session.channelId}/${session.root}`
              : session.channelId;
        } else {
          session.convKey = `session/${session.sessionId}`;
        }
      }
      if (!session.where) {
        session.where = session.channelId
          ? `Channel ${session.channelId.slice(0, 8)}`
          : `Session ${session.sessionId.slice(0, 8)}`;
      }

      const turnId = makeTurnId();
      const startedAt = Date.now();
      const promptTrunc = truncateText(info.text);
      const systemSections = sections.filter(
        (s) => s.tag === "base" || s.tag === "agent-instructions",
      );
      const turnSections = sections.filter(
        (s) => s.tag !== "base" && s.tag !== "agent-instructions",
      );

      const items = [];
      if (session.isNew && systemSections.length) {
        items.push({
          id: `${turnId}:system`,
          at: startedAt,
          type: "system",
          sections: systemSections,
        });
      }
      items.push({
        id: `${turnId}:prompt`,
        at: startedAt,
        type: "prompt",
        text: promptTrunc.text,
        ...(info.author ? { author: info.author } : {}),
        ...(info.authorPubkey ? { authorPubkey: info.authorPubkey } : {}),
        sections: turnSections.length ? turnSections : sections,
        steer: false,
      });

      const draft = {
        turnId,
        channelId: session.channelId || null,
        threadRootId: session.root || null,
        source: "mention",
        triggeringEventIds: [...info.triggeringEventIds],
        sessionId: session.sessionId,
        newSession: Boolean(session.isNew),
        config: [...session.configLabels],
        startedAt,
        endedAt: undefined,
        outcome: undefined,
        error: undefined,
        stopReason: undefined,
        ...(session.context ? { context: { ...session.context } } : {}),
        partial: false,
        items,
      };

      session.isNew = false;
      session.activeTurn = {
        requestId: msg.id !== undefined ? String(msg.id) : null,
        draft,
        toolMap: new Map(),
        buzzSendMap: new Map(),
        planItem: null,
        itemSeq: 0,
        cancelled: false,
      };
      this.scheduleFlush(session, true);
    } else if (method === "session/cancel" && params) {
      const sid = asString(params.sessionId);
      const session = this.sessions.get(sid);
      if (session?.activeTurn) {
        session.activeTurn.cancelled = true;
      }
    } else if ((method === "session/load" || method === "session/resume") && params) {
      const sid = asString(params.sessionId);
      if (sid) {
        const session = this.getOrCreateSession(sid);
        session.isNew = false;
      }
    } else if (method === "session/set_model" && params) {
      const sid = asString(params.sessionId);
      const modelId = asString(params.modelId);
      if (sid && modelId) {
        const session = this.getOrCreateSession(sid);
        if (!session.configLabels.includes(modelId)) {
          session.configLabels = [modelId];
        }
      }
    } else if (method === "session/set_config_option" && params) {
      const sid = asString(params.sessionId);
      const val = asString(params.value);
      const optId = asString(params.configId);
      if (sid && val && optId) {
        const session = this.getOrCreateSession(sid);
        const label = `${optId}: ${val}`;
        const filtered = session.configLabels.filter((l) => !l.startsWith(`${optId}:`));
        session.configLabels = [...filtered, label];
      }
    }
  }

  onAgentMessage(msg) {
    if (!msg || typeof msg !== "object") return;

    // 1. Response to a client request
    if (msg.id !== undefined && !msg.method) {
      const key = String(msg.id);
      const req = this.pendingClientRequests.get(key);
      if (!req) return;
      this.pendingClientRequests.delete(key);

      if (req.method === "session/new" && msg.result) {
        const result = asObject(msg.result);
        const sid = asString(result?.sessionId);
        if (sid) {
          const session = this.getOrCreateSession(sid);
          const labels = extractConfigLabels(result?.configOptions);
          if (labels.length) {
            session.configLabels = labels;
          } else if (asString(result?.models?.currentModelId)) {
            session.configLabels = [asString(result.models.currentModelId)];
          }
          const meta = asObject(req.params?._meta);
          if (meta) {
            const ch = asString(meta.channelId || meta.channel_id);
            const rt = asString(meta.threadRootId || meta.thread_root_id || meta.root);
            const wh = asString(meta.where || meta.channelName);
            if (ch) session.channelId = ch;
            if (rt) session.root = rt;
            if (wh) session.where = wh;
          }
        }
      } else if (req.method === "session/prompt") {
        const sid = asString(req.params?.sessionId) || "default";
        const session = this.sessions.get(sid);
        const turnState = session?.activeTurn;
        if (session && turnState) {
          const now = Date.now();
          turnState.draft.endedAt = now;
          if (msg.error) {
            const errMsg = asString(msg.error?.message) || displayValue(msg.error);
            turnState.draft.outcome = turnState.cancelled ? "stopped" : "error";
            if (turnState.draft.outcome === "error") {
              turnState.draft.error = errMsg.slice(0, 2000);
              turnState.draft.items.push({
                id: `${turnState.draft.turnId}:err:${turnState.itemSeq++}`,
                at: now,
                type: "status",
                text: errMsg.slice(0, 2000),
              });
            }
          } else {
            const stopReason = asString(msg.result?.stopReason);
            if (stopReason) turnState.draft.stopReason = stopReason;
            turnState.draft.outcome =
              turnState.cancelled || stopReason === "cancelled" ? "stopped" : "ok";
            // Mark last assistant message as posted if buzz-acp replies with it
            const hasPosted = turnState.draft.items.some(
              (item) => item.type === "message" && item.posted,
            );
            if (!hasPosted && turnState.draft.outcome === "ok") {
              for (let i = turnState.draft.items.length - 1; i >= 0; i -= 1) {
                if (turnState.draft.items[i].type === "message") {
                  turnState.draft.items[i].posted = true;
                  break;
                }
              }
            }
          }
          this.scheduleFlush(session, true);
          session.activeTurn = null;
        }
      }
      return;
    }

    // 2. Notification or request from agent
    const method = asString(msg.method);
    const params = asObject(msg.params);
    if (!params) return;
    const sid = asString(params.sessionId);
    const session = sid
      ? this.sessions.get(sid)
      : [...this.sessions.values()].find((s) => s.activeTurn);
    if (!session || !session.activeTurn) return;

    const turnState = session.activeTurn;
    const draft = turnState.draft;

    const appendChunk = (type, text, messageId) => {
      if (!text) return;
      const now = Date.now();
      const last = draft.items[draft.items.length - 1];
      let target = null;
      if (messageId) {
        target = draft.items.find(
          (item) => item.type === type && item.messageId === messageId,
        );
      } else if (last && last.type === type && !last.messageId && !last.posted) {
        target = last;
      }
      if (target) {
        if (target.text.length < MAX_FIELD_CHARS * 4) {
          target.text += text;
        }
      } else {
        draft.items.push({
          id: `${draft.turnId}:${type}:${turnState.itemSeq++}`,
          at: now,
          type,
          text,
          ...(messageId ? { messageId } : {}),
        });
      }
    };

    const upsertTool = (callId, update) => {
      const now = Date.now();
      const rawName = asString(update.name) || asString(update.title);
      const buzzTool = extractBuzzToolName(rawName);
      const rawInputObj = asObject(update.rawInput) || asObject(update.args);
      const msgText = asString(rawInputObj?.text || rawInputObj?.content);

      if (buzzTool && BUZZ_MESSAGE_TOOLS.has(buzzTool)) {
        let sent = turnState.buzzSendMap.get(callId);
        if (!sent && msgText.trim()) {
          const messageItem = {
            id: `${draft.turnId}:send:${turnState.itemSeq++}`,
            at: now,
            type: "message",
            text: msgText,
            posted: false,
          };
          draft.items.push(messageItem);
          sent = { messageItem, text: msgText };
          turnState.buzzSendMap.set(callId, sent);
        }
        const status = asString(update.status);
        const { output } = extractToolContent(update);
        const isErr = asObject(update.rawOutput)?.isError === true || status === "failed";
        if (status === "completed" && !isErr) {
          if (sent) {
            sent.messageItem.posted = true;
            const messageId = parseSentEventId(output);
            if (messageId) sent.messageItem.messageId = messageId;
          }
        } else if (isErr && sent && !sent.errored) {
          sent.errored = true;
          draft.items.push({
            id: `${draft.turnId}:senderr:${turnState.itemSeq++}`,
            at: now,
            type: "status",
            text: `Message was not posted: ${output || "tool failed"}`,
          });
        }
        return;
      }

      let item = turnState.toolMap.get(callId);
      if (!item) {
        const inputTrunc = truncateText(
          rawInputObj ? displayValue(rawInputObj) : displayValue(update.rawInput),
        );
        item = {
          id: `${draft.turnId}:tool:${turnState.itemSeq++}`,
          at: now,
          type: "tool",
          toolCallId: callId,
          title: buzzTool ? `buzz.${buzzTool}` : asString(update.title) || rawName || "Tool",
          kind: asString(update.kind) || "other",
          status: asString(update.status) || "in_progress",
          input: inputTrunc.text,
          output: "",
          diffs: [],
          paths: [],
          truncated: inputTrunc.truncated,
        };
        turnState.toolMap.set(callId, item);
        draft.items.push(item);
      } else {
        if (asString(update.title) && !buzzTool) item.title = asString(update.title);
        if (asString(update.kind)) item.kind = asString(update.kind);
        if (asString(update.status)) item.status = asString(update.status);
        if (update.rawInput !== undefined) {
          const inputTrunc = truncateText(displayValue(update.rawInput));
          item.input = inputTrunc.text;
          if (inputTrunc.truncated) item.truncated = true;
        } else if (update.args !== undefined && !item.input) {
          const inputTrunc = truncateText(displayValue(update.args));
          item.input = inputTrunc.text;
          if (inputTrunc.truncated) item.truncated = true;
        }
      }

      const { diffs, output } = extractToolContent(update);
      if (output) {
        const outTrunc = truncateText(output);
        item.output = outTrunc.text;
        if (outTrunc.truncated) item.truncated = true;
      }
      if (diffs.length) item.diffs = diffs;

      if (Array.isArray(update.locations)) {
        const paths = update.locations
          .map((loc) => asString(asObject(loc)?.path))
          .filter(Boolean);
        if (paths.length) item.paths = paths;
      } else if (asString(rawInputObj?.path)) {
        item.paths = [asString(rawInputObj.path)];
      }

      if (
        (item.status === "completed" || item.status === "failed") &&
        item.completedAt === undefined
      ) {
        item.completedAt = now;
      }
    };

    if (method === "session/request_permission") {
      const call = asObject(params.toolCall);
      const callId = asString(call?.toolCallId);
      if (callId) {
        upsertTool(callId, { ...call, status: "in_progress" });
        const item = turnState.toolMap.get(callId);
        if (item) {
          const options = Array.isArray(params.options)
            ? params.options.map(asObject).filter(Boolean)
            : [];
          item.permission = {
            options: options.map((o) => asString(o.name) || asString(o.kind)),
          };
        }
        this.scheduleFlush(session, false);
      }
      return;
    }

    if (method !== "session/update") return;
    const update = asObject(params.update);
    if (!update) return;
    const type = asString(update.sessionUpdate);

    if (type === "agent_thought_chunk") {
      const text = asString(asObject(update.content)?.text);
      if (text) {
        appendChunk("thought", text, asString(update.messageId));
        this.scheduleFlush(session, false);
      }
    } else if (type === "agent_message_chunk") {
      const text = asString(asObject(update.content)?.text);
      if (text) {
        appendChunk("message", text, asString(update.messageId));
        this.scheduleFlush(session, false);
      }
    } else if (type === "tool_call" || type === "tool_call_update") {
      const callId = asString(update.toolCallId);
      if (callId) {
        upsertTool(callId, update);
        const status = asString(update.status);
        this.scheduleFlush(session, status === "completed" || status === "failed");
      }
    } else if (type === "plan" && Array.isArray(update.entries)) {
      const entries = update.entries
        .map(asObject)
        .filter((e) => e && asString(e.content))
        .map((e) => ({ content: asString(e.content), status: asString(e.status) }));
      if (turnState.planItem) {
        turnState.planItem.entries = entries;
      } else {
        turnState.planItem = {
          id: `${draft.turnId}:plan:${turnState.itemSeq++}`,
          at: Date.now(),
          type: "plan",
          entries,
        };
        draft.items.push(turnState.planItem);
      }
      this.scheduleFlush(session, false);
    } else if (type === "config_option_update") {
      const labels = extractConfigLabels(update.configOptions);
      if (labels.length) {
        session.configLabels = labels;
        draft.config = labels;
        this.scheduleFlush(session, false);
      }
    } else if (type === "usage_update") {
      const used = asNumber(update.used);
      const size = asNumber(update.size);
      if (used !== undefined || size !== undefined) {
        session.context = {
          used: used ?? session.context?.used ?? 0,
          size: size ?? session.context?.size ?? 0,
        };
        draft.context = { ...session.context };
        this.scheduleFlush(session, false);
      }
    }
  }

  flushAllPartial() {
    for (const session of this.sessions.values()) {
      if (session.activeTurn) {
        session.activeTurn.draft.endedAt = Date.now();
        session.activeTurn.draft.partial = true;
        session.activeTurn.draft.outcome = session.activeTurn.cancelled
          ? "stopped"
          : "error";
        this.scheduleFlush(session, true);
        session.activeTurn = null;
      }
    }
  }
}

function createJsonLineTap(onJson) {
  let buf = "";
  return (chunk) => {
    try {
      buf += chunk.toString("utf8");
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line || line[0] !== "{") continue;
        try {
          onJson(JSON.parse(line));
        } catch {
          // Ignore non-JSON lines.
        }
      }
      if (buf.length > 4 * 1024 * 1024) {
        buf = "";
      }
    } catch {
      buf = "";
    }
  };
}

function main() {
  const realCmd = asString(process.env.BUZZ_SANDBOX_REAL_ACP_COMMAND).trim();
  if (!realCmd) {
    process.stderr.write(
      "[buzz-acp-recorder] ERROR: BUZZ_SANDBOX_REAL_ACP_COMMAND is not set\n",
    );
    process.exit(1);
  }

  const hasRealArgsEnv = Object.prototype.hasOwnProperty.call(
    process.env,
    "BUZZ_SANDBOX_REAL_ACP_ARGS",
  );
  const realArgsRaw = asString(process.env.BUZZ_SANDBOX_REAL_ACP_ARGS).trim();
  const realArgs = realArgsRaw
    ? realArgsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  // When BUZZ_SANDBOX_REAL_ACP_ARGS is set (even empty), treat it as authoritative
  // so buzz-acp's default fallback arg (`acp` for unknown agent binaries) is never
  // appended to the real ACP command.
  const fullArgs = hasRealArgsEnv ? realArgs : process.argv.slice(2);

  const transcriptDir =
    asString(process.env.BUZZ_ACP_TRANSCRIPT_DIR).trim() ||
    path.join(process.env.HOME || "/home/agent", ".local/share/buzz-sandbox/transcripts");
  const recorder = new TranscriptRecorder(transcriptDir);

  const childEnv = { ...process.env };
  delete childEnv.BUZZ_SANDBOX_REAL_ACP_COMMAND;
  delete childEnv.BUZZ_SANDBOX_REAL_ACP_ARGS;

  const child = spawn(realCmd, fullArgs, {
    stdio: ["pipe", "pipe", "inherit"],
    env: childEnv,
  });

  const tapClient = createJsonLineTap((msg) => recorder.onClientMessage(msg));
  const tapAgent = createJsonLineTap((msg) => recorder.onAgentMessage(msg));

  process.stdin.on("data", (chunk) => {
    if (!child.stdin.destroyed) {
      child.stdin.write(chunk);
    }
    tapClient(chunk);
  });
  process.stdin.on("end", () => {
    if (!child.stdin.destroyed) {
      child.stdin.end();
    }
  });
  child.stdin.on("error", () => {
    // Ignore EPIPE when child exits first.
  });

  child.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    tapAgent(chunk);
  });
  process.stdout.on("error", () => {
    // Ignore EPIPE when parent closes.
  });

  const forwardSignal = (sig) => {
    try {
      child.kill(sig);
    } catch {
      // Ignore.
    }
  };
  process.on("SIGTERM", () => forwardSignal("SIGTERM"));
  process.on("SIGINT", () => forwardSignal("SIGINT"));
  process.on("SIGHUP", () => forwardSignal("SIGHUP"));

  child.on("error", (err) => {
    process.stderr.write(
      `[buzz-acp-recorder] Failed to spawn '${realCmd}': ${err.message}\n`,
    );
    recorder.flushAllPartial();
    process.exit(127);
  });

  child.on("exit", (code, signal) => {
    recorder.flushAllPartial();
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

main();
