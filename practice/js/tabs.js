// Shows one tab of the page at a time. The tab that is left is told so first, and can stop what it is doing.
// The address remembers the tab (#pitch), so it can be opened directly.
export class Tabs {
  // tabs: [{ id, button, panel, tab: { enter(), leave() } }], the first one is where the page opens
  constructor(tabs, { loc = location, hist = history, onChange = () => {} } = {}) {
    this.tabs = tabs;
    this.loc = loc;
    this.hist = hist;
    this.onChange = onChange;
    this.current = null;
    for (const each of tabs) {
      each.button.addEventListener('click', () => this.show(each.id));
      each.button.addEventListener('keydown', (e) => this.#moveWith(e));
    }
    this.show(this.#fromAddress());
  }

  #fromAddress() {
    const id = this.loc.hash.slice(1);
    return this.tabs.some((each) => each.id === id) ? id : this.tabs[0].id;
  }

  show(id) {
    if (id === this.current?.id) return;
    this.current?.tab.leave();
    this.current = this.tabs.find((each) => each.id === id);
    for (const each of this.tabs) {
      const chosen = each === this.current;
      each.panel.hidden = !chosen;
      each.button.setAttribute('aria-selected', String(chosen));
      each.button.tabIndex = chosen ? 0 : -1;
    }
    const address = this.current === this.tabs[0] ? this.loc.pathname : `#${id}`;
    this.hist.replaceState(null, '', address);
    this.onChange(id);
    this.current.tab.enter();
  }

  #moveWith(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = this.tabs[(this.tabs.indexOf(this.current) + step + this.tabs.length) % this.tabs.length];
    this.show(next.id);
    next.button.focus();
  }
}
