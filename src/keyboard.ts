import { isTauri } from "@tauri-apps/api/core";
import { Menu, MenuItem, Submenu } from "@tauri-apps/api/menu";
import { useLayoutEffect } from "react";

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const shortcuts = {
  newFile: ["Shift+N", "Create a file"],
  openFile: ["O", "Open a file"],
  jump: ["G", "Focus the table"],
  register: ["1", "All Transactions"],
  reports: ["2", "Reports"],
  previous: ["[", "Previous account"],
  next: ["]", "Next account"],
  newEntry: ["N", "New transaction"],
  find: ["F", "Find transactions"],
  edit: ["E", "Edit selected transaction"],
  split: ["Alt+S", "Split a transaction"],
  import: ["I", "Import a statement"],
  reconcile: ["Shift+R", "Reconcile an account"],
  save: ["S", "Save transaction or report"],
  export: ["Shift+E", "Export report"],
  print: ["P", "Print report"],
  help: ["/", "Keyboard shortcuts"],
} as const;
export type Command = keyof typeof shortcuts;
type Commands = Partial<Record<Command, () => void>>;
export function keysFor(cmd: Command) {
  const combo = shortcuts[cmd][0];
  if (!mac) return "Ctrl+" + combo;
  return (
    (combo.startsWith("Shift+") ? "⇧" : combo.startsWith("Alt+") ? "⌥" : "") +
    "⌘" +
    combo.split("+").at(-1)
  );
}
export function hint(cmd: Command) {
  return {
    title: shortcuts[cmd][1] + " (" + keysFor(cmd) + ")",
    "aria-keyshortcuts": (mac ? "Meta+" : "Control+") + shortcuts[cmd][0],
  };
}
export function modified(e: KeyboardEvent) {
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
function command(e: KeyboardEvent): Command | undefined {
  if (!e.ctrlKey && !e.metaKey && !e.altKey) {
    if (
      e.key === "F1" ||
      ((e.key === "?" || (e.shiftKey && e.key === "/")) &&
        !(e.target as Element)?.closest?.(
          "input,textarea,select,[contenteditable]",
        ))
    )
      return "help";
    return;
  }
  if (!modified(e) || (!mac && e.getModifierState("AltGraph"))) return;
  // Option changes the printable character on a Mac (Option-S produces ß).
  const key = e.altKey && e.code === "KeyS" ? "S" : e.key.toUpperCase();
  const combo = (e.shiftKey ? "Shift+" : "") + (e.altKey ? "Alt+" : "") + key;
  return (Object.keys(shortcuts) as Command[]).find(
    (k) => shortcuts[k][0] === combo,
  );
}

// Native menu items and webview key events share one set of live handlers.
type Scope = "workspace" | "editor";
const layers = new Map<Commands, Scope>();
const items = new Map<Command, { item: MenuItem; enabled: boolean }>();
function activeCommands() {
  const result: Commands = {};
  if (document.querySelector('[role="dialog"]')) return result;
  const active: Scope = document.querySelector(".editor")
    ? "editor"
    : "workspace";
  for (const [bindings, scope] of layers) {
    if (active === scope) Object.assign(result, bindings);
    if (bindings.help) result.help = bindings.help;
  }
  return result;
}
let syncPending = false;
export function updateCommands() {
  if (syncPending || !items.size) return;
  syncPending = true;
  queueMicrotask(() => {
    syncPending = false;
    const active = activeCommands();
    for (const [id, state] of items) {
      const enabled = !!active[id];
      if (enabled !== state.enabled) {
        state.enabled = enabled;
        state.item.setEnabled(enabled).catch(console.error);
      }
    }
  });
}
export function useCommands(commands: Commands, scope: Scope = "workspace") {
  useLayoutEffect(() => {
    layers.set(commands, scope);
    updateCommands();
    return () => {
      layers.delete(commands);
      updateCommands();
    };
  });
}
async function installMacMenu() {
  const menu = await Menu.default();
  const builtins = (await menu.items()).filter(
    (item): item is Submenu => item instanceof Submenu,
  );
  const names = await Promise.all(builtins.map((item) => item.text()));
  const create = async (id: Command) => {
    const [key, text] = shortcuts[id];
    const item = await MenuItem.new({
      id: "fricken-" + id,
      text,
      enabled: false,
      accelerator: "Cmd+" + key,
      action: () => activeCommands()[id]?.(),
    });
    items.set(id, { item, enabled: false });
    return item;
  };
  async function add(name: string, ids: Command[]) {
    const entries = await Promise.all(ids.map(create));
    const existing = builtins[names.indexOf(name)];
    if (existing) {
      await existing.prepend([...entries, { item: "Separator" }]);
    } else {
      await menu.insert(
        await Submenu.new({ text: name, items: entries }),
        names.indexOf("Window"),
      );
    }
  }
  await add("File", [
    "newFile",
    "openFile",
    "import",
    "save",
    "export",
    "print",
  ]);
  await add("View", ["register", "reports", "previous", "next", "jump"]);
  await add("Transactions", ["newEntry", "edit", "split", "find", "reconcile"]);
  await add("Help", ["help"]);
  await menu.setAsAppMenu();
  updateCommands();
}
let installed = false;
export function useKeyboard() {
  useLayoutEffect(() => {
    if (mac && isTauri() && !installed) {
      installed = true;
      installMacMenu().catch((error) =>
        console.error("Could not add Fricken menu items", error),
      );
    }
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const id = command(e);
      if (!id) return;
      const run = activeCommands()[id];
      if (!run) return;
      e.preventDefault();
      if (!e.repeat) run();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  useTabNavigation();
}

export function focusAt(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
}

const controls = "button,input,select,textarea,a[href],[tabindex]";
export function tabStops(root: ParentNode) {
  return Array.from(root.querySelectorAll<HTMLElement>(controls)).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(":disabled") &&
      !el.closest("[inert]") &&
      el.getClientRects().length > 0,
  );
}
function useTabNavigation() {
  // WKWebView may otherwise skip buttons and selects based on the system Tab setting.
  const webkit =
    /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrom(e|ium)/.test(navigator.userAgent);
  useLayoutEffect(() => {
    function tab(e: KeyboardEvent) {
      if (
        e.key !== "Tab" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      const modal = document.querySelector<HTMLElement>('[role="dialog"]');
      const editor = document.querySelector<HTMLElement>(".editor");
      const scope = modal || editor;
      if (!scope && !webkit) return;
      const controls = tabStops(scope || document);
      if (!controls.length) return;
      const current = controls.indexOf(document.activeElement as HTMLElement);
      const delta = e.shiftKey ? -1 : 1;
      if (
        !webkit &&
        current !== -1 &&
        current + delta >= 0 &&
        current + delta < controls.length
      )
        return;
      const next =
        current < 0
          ? e.shiftKey
            ? controls.length - 1
            : 0
          : (current + delta + controls.length) % controls.length;
      e.preventDefault();
      focusAt(controls[next]);
    }
    window.addEventListener("keydown", tab, true);
    return () => window.removeEventListener("keydown", tab, true);
  }, [webkit]);
}

// Lists with hundreds of checkboxes should still take a single Tab stop.
export function moveCheck(e: React.KeyboardEvent<HTMLElement>) {
  if (
    !(e.target instanceof HTMLInputElement) ||
    e.target.type !== "checkbox" ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.shiftKey
  )
    return;
  const items = Array.from(
    e.currentTarget.querySelectorAll<HTMLInputElement>("input[type=checkbox]"),
  );
  const index = items.indexOf(e.target);
  const next = (
    {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: items.length - 1,
    } as Record<string, number>
  )[e.key];
  if (next === undefined) return;
  e.preventDefault();
  focusAt(items[next]);
}
export function checkFocus(e: React.FocusEvent<HTMLElement>) {
  if (!(e.target instanceof HTMLInputElement) || e.target.type !== "checkbox")
    return;
  for (const box of e.currentTarget.querySelectorAll<HTMLInputElement>(
    "input[type=checkbox]",
  ))
    box.tabIndex = box === e.target ? 0 : -1;
}
