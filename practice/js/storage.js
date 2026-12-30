// Small values kept in this browser between visits. Storage can be unavailable (private windows, blocked cookies);
// then nothing is kept and everything still works for this visit.

export function loadSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* not kept, still works for this visit */
  }
}
