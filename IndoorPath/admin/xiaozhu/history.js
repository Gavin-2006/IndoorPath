const key = "indoorpath-xiaozhu-conversations-v1";
export function forgetChats() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Tab storage is optional. */
  }
}
export function restoreChats(user) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (
      saved?.username === user.username &&
      saved.role === user.role &&
      Array.isArray(saved.chats)
    )
      return saved.chats.filter((chat) => Array.isArray(chat?.turns)).slice(0, 15);
  } catch {
    /* Use a new conversation. */
  }
  forgetChats();
  return [];
}
export function saveChats(user, chats) {
  try {
    // Omit files, pending commands, execution permits, in-progress forms and navigation snapshots.
    const safe = chats.slice(0, 15).map((chat) => ({
      id: chat.id,
      turns: chat.turns
        .filter((t) => !t.private || t.receipt)
        .slice(-24)
        .map((turn) => {
          const { question, text, items, file, receipt, context, building, kind } = turn;
          return {
            question: turn.private ? "附件比对" : question,
            text,
            items: turn.private ? undefined : items,
            shortcuts: turn.shortcuts,
            appendix: turn.appendix,
            file: turn.private ? undefined : file,
            receipt,
            context,
            building,
            kind,
            private: turn.private,
          };
        }),
    }));
    sessionStorage.setItem(
      key,
      JSON.stringify({ username: user.username, role: user.role, chats: safe }),
    );
    return true;
  } catch {
    return false;
  }
}
