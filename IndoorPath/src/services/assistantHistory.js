import { scopedKey, currentSnapshotId } from "../data/catalogSnapshot.js";
import { destinationFor, getFloor, roomsByKey } from "../data/building.js";

const indexKey = scopedKey("indoorpath-assistant-history-v1");
const threadKey = (id) => scopedKey(`indoorpath-assistant-thread-v1:${id}`);
const resumeWindow = 8 * 60 * 60 * 1000;
const roomKey = (room) => `${room.floor}:${room.id}`;

function resolveRooms(keys) {
  if (!Array.isArray(keys)) return [];
  return keys
    .map((key) =>
      key === "1:@main-entry"
        ? destinationFor(getFloor(1), "@main-entry")
        : roomsByKey.get(key),
    )
    .filter(Boolean);
}

function saveTurn(turn, now) {
  const reasoning = turn.reasoning && {
    text: turn.reasoning.text,
    startedAt: turn.reasoning.startedAt,
    endedAt: turn.reasoning.endedAt ?? now,
    interrupted:
      turn.reasoning.interrupted || (turn.pending && turn.phase === "thinking"),
  };

  return {
    id: turn.id,
    meta: turn.meta,
    clientSnapshot: turn.meta?.clientSnapshot || currentSnapshotId,
    sentAt: turn.sentAt,
    question: turn.question,
    // Temporary photo paths no longer reliably resolve after a page reload.
    hasPhoto: Boolean(turn.hasPhoto || turn.photo),
    sample: turn.sample === true,
    inventory: turn.inventory,
    effort: turn.effort,
    reply: turn.reply,
    source: turn.source,
    phase: turn.pending ? "stopped" : turn.phase,
    error: turn.pending ? "上次回答中断了，可以重试。" : turn.error,
    startedAt: turn.startedAt,
    reasoning,
    rooms: turn.rooms.map(roomKey),
    candidates: turn.candidateRooms.map(roomKey),
  };
}

function restoreTurn(saved) {
  const {
    id,
    sentAt,
    question,
    hasPhoto,
    effort,
    reply,
    source,
    phase,
    error,
    startedAt,
  } = saved;
  const reasoning = saved.reasoning;
  const rooms = resolveRooms(saved.rooms);
  return {
    id,
    sentAt,
    question,
    hasPhoto,
    effort,
    meta: saved.meta && {
      ...saved.meta,
      clientSnapshot: saved.clientSnapshot,
      checkedSnapshot:
        saved.clientSnapshot !== currentSnapshotId ? currentSnapshotId : undefined,
    },
    reply: reply || "",
    source: source || "",
    phase: phase || "done",
    error: error || "",
    startedAt: startedAt ?? null,
    reasoning: typeof reasoning?.text === "string" ? reasoning : null,
    rooms,
    candidateRooms: Array.isArray(saved.candidates)
      ? resolveRooms(saved.candidates)
      : rooms,
    sample: saved.sample === true,
    inventory: saved.inventory,
    photo: saved.sample ? { sample: true } : null,
    pending: false,
    expanded: false,
  };
}

export function createAssistantHistory(storage, clock = Date.now) {
  function readIndex() {
    const stored = storage.getStorageSync(indexKey);
    const entries = Array.isArray(stored?.entries)
      ? stored.entries.filter((entry) => entry?.id && Number.isFinite(entry.updatedAt))
      : [];
    return { entries, active: stored?.active || null };
  }

  return {
    clear() {
      try {
        const { entries } = readIndex();
        for (const { id } of entries) storage.removeStorageSync(threadKey(id));
        storage.removeStorageSync(indexKey);
        return true;
      } catch {
        return false;
      }
    },
    resumeId() {
      try {
        const { active } = readIndex();
        const age = clock() - active?.usedAt;
        return age >= 0 && age < resumeWindow ? active.id : null;
      } catch {
        return null;
      }
    },
    list() {
      try {
        return readIndex().entries.sort((a, b) => b.updatedAt - a.updatedAt);
      } catch {
        return null;
      }
    },
    read(id) {
      if (!id) return null;
      try {
        const saved = storage.getStorageSync(threadKey(id));
        const turns = Array.isArray(saved)
          ? saved
              .filter(
                (turn) => Number.isInteger(turn?.id) && typeof turn.question === "string",
              )
              .map(restoreTurn)
          : [];
        return turns.length ? { id, turns } : null;
      } catch {
        return null;
      }
    },
    activate(id) {
      try {
        const index = readIndex();
        index.active = id ? { id, usedAt: clock() } : null;
        storage.setStorageSync(indexKey, index);
        return true;
      } catch {
        return false;
      }
    },
    save(id, turns, { activate = false } = {}) {
      if (!id || !turns.length) return true;
      try {
        const now = clock();
        const index = readIndex();
        const title = turns[0].question.replace(/\s+/g, " ").trim();
        const entry = { id, title, updatedAt: now };
        index.entries = [entry, ...index.entries.filter((item) => item.id !== id)];
        if (activate || index.active?.id === id) index.active = { id, usedAt: now };
        // Commit the transcript before making it discoverable in history.
        storage.setStorageSync(
          threadKey(id),
          turns.map((turn) => saveTurn(turn, now)),
        );
        storage.setStorageSync(indexKey, index);
        return true;
      } catch {
        return false;
      }
    },
  };
}

// One expiring transcript, never a thread index or an archive. The same
// serialization rules as member conversations exclude temporary photo paths.
const guestKey = scopedKey("indoorpath-guest-active-v1");
export function createGuestConversation(storage, clock = Date.now, onExpiry = () => {}) {
  function clear() {
    try {
      storage.removeStorageSync(guestKey);
      onExpiry(0);
      return true;
    } catch {
      return false;
    }
  }

  function current() {
    try {
      const saved = storage.getStorageSync(guestKey);
      if (!saved) return null;
      const age = clock() - saved.usedAt;
      if (
        !(age >= 0 && age < resumeWindow) ||
        !Array.isArray(saved.turns) ||
        !saved.turns.length ||
        saved.turns.some(
          (turn) => !Number.isInteger(turn?.id) || typeof turn.question !== "string",
        )
      ) {
        clear();
        return null;
      }
      onExpiry(saved.usedAt + resumeWindow);
      return saved;
    } catch {
      return null;
    }
  }

  function write(turns) {
    try {
      const usedAt = clock();
      storage.setStorageSync(guestKey, { usedAt, turns });
      onExpiry(usedAt + resumeWindow);
      return true;
    } catch {
      return false;
    }
  }

  return {
    clear,
    list: () => [],
    resumeId: () => (current() ? "guest" : null),
    activate(id) {
      const saved = id === "guest" && current();
      return !!saved && write(saved.turns);
    },
    read(id) {
      const saved = id === "guest" && current();
      return saved ? { id, turns: saved.turns.map(restoreTurn) } : null;
    },
    save(id, turns) {
      if (id !== "guest" || !turns.length) return false;
      const now = clock();
      return write(turns.map((turn) => saveTurn(turn, now)));
    },
  };
}
