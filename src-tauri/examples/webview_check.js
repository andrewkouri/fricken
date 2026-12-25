// Run only in the hidden integration fixture with an in-memory sample.
// This checks the real command bridge and webview handlers, not OS key delivery.
(async () => {
  const step = (payload) =>
    window.__TAURI_INTERNALS__.invoke("plugin:event|emit", {
      event: "webview-step",
      payload,
    });
  await step("loaded");
  const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
  const checks = [];
  const log = console.error;
  console.error = (...args) => {
    void step(args.map(String).join(" "));
    log(...args);
  };
  const waitFor = async (selector, name) => {
    const start = Date.now();
    while (Date.now() - start < 3000) {
      const element = selector.endsWith(":focus")
        ? document.activeElement.matches(selector.slice(0, -6))
          ? document.activeElement
          : null
        : document.querySelector(selector);
      if (element) {
        checks.push(name);
        await step(name);
        return element;
      }
      await pause();
    }
    throw new Error(
      "Missing " +
        name +
        " " +
        (document.querySelector(".toast.error")?.textContent || ""),
    );
  };
  const key = async (key, command = false) => {
    const mod = /Mac/.test(navigator.platform) ? "metaKey" : "ctrlKey";
    document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        [mod]: command,
        bubbles: true,
        cancelable: true,
      }),
    );
    await pause();
  };
  let result;
  try {
    const sample = await waitFor(".choices button:nth-of-type(3)", "welcome");
    await pause();
    sample.click();
    await waitFor(".ledger tbody tr", "SQLite sample register");
    await key("f", true);
    await waitFor("input[type=search]:focus", "search focus");
    await key("ArrowDown");
    await key("ArrowDown");
    await waitFor(".ledger tbody tr:nth-child(2):focus", "row traversal");
    await key("Enter");
    await waitFor(".editor input[list=payees]:focus", "inline editor");
    await key("Escape");
    await waitFor(".ledger tbody tr:nth-child(2):focus", "return to row");
    await key("2", true);
    await waitFor(".report tbody", "reports");
    await key("g", true);
    const cell = await waitFor(
      ".report td.num button:focus",
      "report amount focus",
    );
    cell.click();
    await waitFor("[role=dialog] tbody", "transaction detail");
    await key("Escape");
    await waitFor(".report td.num button:focus", "return to amount");
    await pause();
    result = { passed: true, checks };
  } catch (e) {
    result = { passed: false, error: String(e), checks };
  }
  await window.__TAURI_INTERNALS__.invoke("plugin:event|emit", {
    event: "webview-check",
    payload: result,
  });
})();
