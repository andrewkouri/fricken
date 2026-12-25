import { createRoot } from "react-dom/client";
import { useRef, useState, useEffect, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Keyboard,
  ArrowRight,
  ArrowRightLeft,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CirclePlus,
  Copy,
  CreditCard,
  FilePlus2,
  FolderOpen,
  Landmark,
  Layers,
  PanelsTopLeft,
  Plus,
  Tags,
  Wallet,
  HardDrive,
  X,
  CheckCircle2,
  LogOut,
  TriangleAlert,
} from "lucide-react";
import {
  type Ledger,
  type Change,
  type Commit,
  money,
  register,
  sample,
} from "./model";
import { useCommands, useKeyboard, hint, keysFor, focusAt } from "./keyboard";
import { Register } from "./Register";
import { AddAccount, Manage, Reconcile, Dialog, Shortcuts } from "./ui";
import { Import } from "./Import";
import { Reports } from "./Reports";

type FileAction = "new" | "open" | "sample" | "backup" | "close" | "current";
function Brand() {
  return (
    <div className="brand">
      <i />
      Fricken
    </div>
  );
}
function Welcome({ open }: { open: (action: FileAction) => void }) {
  useCommands({ newFile: () => open("new"), openFile: () => open("open") });
  return (
    <div className="welcome">
      <div className="intro">
        <Brand />
        <div>
          <h1>
            Every property.
            <br />
            One clear view.
          </h1>
          <p>
            Track rent, expenses, and balances
            <br />
            across your portfolio.
          </p>
        </div>
        <svg viewBox="0 0 520 300" aria-hidden="true">
          <g
            stroke="#a4dec8"
            strokeWidth="1.6"
            fill="none"
            strokeLinejoin="round"
          >
            <path d="M0 220V106l99-62 97 62v114m-196-98 99-63 97 63M83 219v-67h33v67M15 151h32v39H15zm135 0h26v39h-26zM84 93h30v27H84zM0 220h520" />
            <path fill="#125949" d="M212 220V66l84-55 89 55v154z" />
            <path d="M204 72l92-61 97 61m-164-17v-31h18v18m-14 46h31v37h-31zm100 0h31v37h-31zm-50 0h31v37h-31zm-50 68h31v37h-31zm100 0h31v37h-31zm-49 64v-64h29v64" />
            <path d="M404 220v-86l80-56 66 45m-146 26 80-56 60 41m-116 25h27v35h-27zm49 61v-60h25v60M0 238h315m40 0h165m-490 18h450" />
          </g>
        </svg>
      </div>
      <div className="choices">
        <div>
          <h1>Welcome to Fricken</h1>
          <p>Start fresh or open a local portfolio.</p>
          <button
            autoFocus
            className="primary"
            {...hint("newFile")}
            onClick={() => open("new")}
          >
            <FilePlus2 />
            Create a new file
            <ArrowRight />
          </button>
          <button {...hint("openFile")} onClick={() => open("open")}>
            <FolderOpen />
            Open a .fricken file
            <ChevronRight />
          </button>
          <button onClick={() => open("sample")}>
            <PanelsTopLeft />
            Explore sample portfolio
            <ChevronRight />
          </button>
          <small>
            <HardDrive />
            Files stay on this computer.
          </small>
        </div>
      </div>
    </div>
  );
}
type Modal =
  | "shortcuts"
  | "account"
  | "categories"
  | "properties"
  | "import"
  | "reconcile"
  | "files"
  | null;
function Workspace({
  db,
  commit,
  open,
}: {
  db: Ledger;
  commit: Commit;
  open: (a: FileAction) => void;
}) {
  const [account, choose] = useState(""),
    [reports, view] = useState(false),
    [modal, show] = useState<Modal>(null);
  const [collapsed, toggle] = useState<string[]>([]);
  const { balances, rows } = useMemo(() => register(db), [db]);
  const close = () => show(null);
  const props = { db, commit, close };
  function navigate(id: string) {
    if (document.querySelector(".editor")) return;
    choose(id);
    view(false);
    if (id) toggle([]);
    requestAnimationFrame(() => {
      if (!document.querySelector('[role="dialog"],.editor'))
        focusAt(
          document.querySelector<HTMLElement>(".ledger tr[tabindex='0']") ??
            document.querySelector<HTMLElement>(
              ".search input, main .empty button",
            ),
        );
    });
  }
  function showReports() {
    if (document.querySelector(".editor")) return;
    view(true);
    requestAnimationFrame(() => {
      if (!document.querySelector('[role="dialog"]'))
        focusAt(document.querySelector<HTMLElement>(".report-type"));
    });
  }
  const accounts = [
    "",
    ...db.accounts.filter((a) => a.kind !== "credit").map((a) => a.id),
    ...db.accounts.filter((a) => a.kind === "credit").map((a) => a.id),
  ];
  const step = (delta: number) =>
    navigate(
      accounts[
        (accounts.indexOf(account) + delta + accounts.length) % accounts.length
      ],
    );
  useCommands({
    register: () => navigate(""),
    reports: showReports,
    next: () => step(1),
    previous: () => step(-1),
    openFile: () => open("open"),
    newFile: () => open("new"),
    help: () => show("shortcuts"),
  });
  return (
    <div className="workspace">
      <aside>
        <Brand />
        <nav>
          <button
            {...hint("register")}
            className={!reports && !account ? "active" : ""}
            onClick={() => navigate("")}
          >
            <ArrowRightLeft />
            All Transactions
          </button>
          <button
            {...hint("reports")}
            className={reports ? "active" : ""}
            onClick={showReports}
          >
            <ChartNoAxesColumn />
            Reports
          </button>
        </nav>
        <div className="side-scroll">
          {["Banking", "Credit cards"].map((group, i) => {
            const accounts = db.accounts.filter(
              (a) => (a.kind === "credit") === !!i,
            );
            return !accounts.length ? null : (
              <div className="group" key={group}>
                <button
                  className="group-label"
                  aria-expanded={!collapsed.includes(group)}
                  onClick={() =>
                    toggle(
                      collapsed.includes(group)
                        ? collapsed.filter((v) => v !== group)
                        : [...collapsed, group],
                    )
                  }
                >
                  {collapsed.includes(group) ? (
                    <ChevronRight />
                  ) : (
                    <ChevronDown />
                  )}
                  {group}
                </button>
                {!collapsed.includes(group) &&
                  accounts.map((a) => (
                    <button
                      key={a.id}
                      className={account === a.id && !reports ? "active" : ""}
                      onClick={() => navigate(a.id)}
                    >
                      {i ? (
                        <CreditCard />
                      ) : a.kind === "checking" ? (
                        <Landmark />
                      ) : (
                        <Wallet />
                      )}
                      <span title={a.name}>{a.name}</span>
                      <b>{money(balances.get(a.id)!)}</b>
                    </button>
                  ))}
              </div>
            );
          })}
          <button className="add" onClick={() => show("account")}>
            <CirclePlus />
            Add account
          </button>
        </div>
        <div className="manage-links">
          <button {...hint("help")} onClick={() => show("shortcuts")}>
            <Keyboard />
            Keyboard shortcuts <kbd>{keysFor("help")}</kbd>
          </button>
          <button onClick={() => show("properties")}>
            <Tags />
            Property tags
          </button>
          <button onClick={() => show("categories")}>
            <Layers />
            Categories & tax lines
          </button>
        </div>
        <button className="file" onClick={() => show("files")}>
          <span className="file-icon">
            <FolderOpen />
          </span>
          <span>
            <strong>{db.name}</strong>
            <small>{db.sample ? "Temporary sample" : "Saved locally"}</small>
          </span>
          <ChevronsUpDown />
        </button>
      </aside>
      <main>
        {reports ? (
          <Reports db={db} commit={commit} manage={() => show("categories")} />
        ) : (
          <Register
            key={account}
            db={db}
            commit={commit}
            account={account}
            show={show}
          />
        )}
      </main>
      {modal === "shortcuts" && <Shortcuts close={close} />}
      {modal === "account" && <AddAccount {...props} created={navigate} />}
      {(modal === "properties" || modal === "categories") && (
        <Manage {...props} properties={modal === "properties"} />
      )}
      {modal === "reconcile" && (
        <Reconcile
          {...props}
          account={account}
          rows={rows.filter((r) => r.account === account)}
        />
      )}
      {modal === "import" && (
        <Import {...props} initial={account || db.accounts[0].id} />
      )}
      {modal === "files" && (
        <Dialog title={db.name} close={close}>
          <div className="pad stack">
            <small>
              {db.sample
                ? "This sample lives in memory. Save a copy to keep your changes before closing."
                : "Changes are saved to this file on your computer."}
            </small>
            <button onClick={() => open("backup")}>
              <Copy />
              Save a copy…
            </button>
            <button onClick={() => open("new")}>
              <Plus />
              New file…
            </button>
            <button {...hint("openFile")} onClick={() => open("open")}>
              <FolderOpen />
              Open file…
            </button>
            <button onClick={() => open("close")}>
              <LogOut />
              Close file
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function App() {
  useKeyboard();
  const [db, update] = useState<Ledger | null>(null),
    [notice, notify] = useState(""),
    [error, fail] = useState("");
  const busy = useRef(false);
  function flash(message: string) {
    notify(message);
    setTimeout(
      () => notify((current) => (current === message ? "" : current)),
      3200,
    );
  }
  const apply = (snapshot: Ledger, changes: Change[]) =>
    invoke<Ledger>("apply", {
      id: snapshot.id,
      revision: snapshot.revision,
      changes,
    });
  async function open(action: FileAction) {
    if (busy.current) return;
    busy.current = true;
    fail("");
    try {
      let data = await invoke<Ledger | null>("file", { action });
      if (action === "sample" && data) data = await apply(data, sample());
      if (data || action === "close") update(data);
      if (data && action === "backup") flash("Copy saved");
    } catch (e) {
      fail(String(e));
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    void open("current");
  }, []);
  const commit: Commit = async (changes, notice) => {
    if (!db || busy.current) return false;
    busy.current = true;
    fail("");
    try {
      update(await apply(db, changes));
      if (notice) flash(notice);
      return true;
    } catch (e) {
      fail(String(e));
      return false;
    } finally {
      busy.current = false;
    }
  };
  return (
    <>
      {db ? (
        <Workspace key={db.id} {...{ db, commit, open }} />
      ) : (
        <Welcome open={open} />
      )}
      {(notice || error) && (
        <div role="status" className={"toast " + (error ? "error" : "")}>
          {error ? <TriangleAlert /> : <CheckCircle2 />}
          {error || notice}
          <button
            aria-label="Dismiss"
            className="icon"
            onClick={() => {
              notify("");
              fail("");
            }}
          >
            <X />
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
