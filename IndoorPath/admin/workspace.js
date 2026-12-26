// A tab can remember where to look. Login, access rights, map data and edits
// always come from the server, including on a browser reload.
const key = "indoorpath-admin-workspace-v1";
const text = (value) => (typeof value === "string" ? value.slice(0, 500) : "");
const number = (value) =>
  Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : 1;
const choice = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);

function location(state) {
  const { filters = {}, panel = {} } = state;
  const tab = text(state.tab);
  const view = choice(state.view, ["live", "draft", "past"]);
  const result = {
    tab,
    building: text(state.building),
    floor: number(state.floor),
    view,
    snapshot:
      view === "past" && /^[\w-][\w.-]*$/.test(text(state.snapshot))
        ? text(state.snapshot)
        : "",
    page: number(state.page),
    labels: state.labels === true,
    selected: text(state.selected),
    term: text(state.term),
    survey: choice(state.survey, ["", "visit", "purpose"]),
    filters: {
      term: text(filters.term),
      group: choice(filters.group, ["", "floor", "lift", "stairs", "exit", "edge"]),
      floor: filters.floor ? number(filters.floor) : "",
      condition: choice(filters.condition, ["", "closed", "open", "emergency"]),
    },
    panel: {},
  };
  if (tab === "person") {
    result.panel = {
      kind: choice(panel.kind, ["", "STUDENT", "STAFF", "UNKNOWN"]),
      query: text(panel.query).slice(0, 32),
      status: choice(panel.status, ["", "NEW", "ACTIVE", "RESET", "LOCKED"]),
      page: number(panel.page),
    };
  } else if (tab === "go") {
    result.panel = {
      floor: number(panel.floor),
      selected: text(panel.selected),
      query: text(panel.query),
      filter: choice(panel.filter, ["all", "unmarked", "paired", "review", "edited"]),
      point: text(panel.point),
    };
  } else if (tab === "plan") {
    if (state.focus?.key) {
      result.focus = {
        key: text(state.focus.key),
        floor: number(state.focus.floor),
        labels: state.focus.labels === true,
      };
    } else if (view === "draft") {
      result.panel = {
        selected: text(panel.selected ?? state.selected),
        query: text(panel.query),
        objects: panel.objects === true,
        codes: panel.codes === true,
        preview: panel.preview === true,
      };
    }
  }
  return result;
}

export function clearWorkspace() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage can be disabled by the browser.
  }
}

export function readWorkspace(user) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    if (value === null) return null;
    if (
      user.username &&
      user.role &&
      value.username === user.username &&
      value.role === user.role
    )
      return location(value);
  } catch {
    // Corrupt or blocked storage must not prevent login.
  }
  clearWorkspace();
  return null;
}

export function saveWorkspace({ username, role }, state) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ username, role, ...location(state) }));
  } catch {
    // Stay usable when this tab cannot persist its place.
  }
}

export function lastPage(data, requested) {
  if (
    !Number.isSafeInteger(data.size) ||
    data.size < 1 ||
    !Number.isSafeInteger(data.total)
  )
    return 1;
  return Math.min(Math.max(1, Math.ceil(data.total / data.size)), number(requested));
}
