import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  Cloud,
  Store as StoreIcon,
  Download,
  FileUp,
} from "lucide-react";
import { App } from "./app";
import { Brand, Feedback, useTask } from "./Portal";
import { Shopfront } from "./Shopfront";
import { bindDevice, fa, code, date, labels, title } from "./domain";
import {
  storage,
  empty,
  localAPI,
  check,
  type Store,
  type LocalQuote,
} from "./deviceStore";
import { Modal } from "./tools";

declare const __SECTORS__: Record<string, string[]>;
declare global {
  interface Window {
    VeyraNative?: {
      printInvoice: () => void;
      saveFile: (json: string) => void;
    };
  }
}

async function start() {
  const r = await fetch("/static/match.wasm");
  const { instance } = await WebAssembly.instantiate(await r.arrayBuffer());
  bindDevice(
    localAPI(instance.exports as Parameters<typeof localAPI>[0]),
    async (q) => {
      const doc = await storage(false, (db) => ({
        result: db?.docs.find((i) => i.id === q.id),
      }));
      check(doc, "سند پیدا نشد.");
      window.dispatchEvent(new CustomEvent("invoice", { detail: doc }));
    },
  );
  return storage(false, (db) => ({ result: db }));
}
function Receipt({ q, close }: { q: LocalQuote; close: () => void }) {
  function print() {
    if (window.VeyraNative) window.VeyraNative.printInvoice();
    else window.print();
  }
  return (
    <div className="printPage" dir="rtl">
      <div className="printActions">
        <button className="outline" onClick={close}>
          بازگشت
        </button>
        <button className="dark" onClick={print}>
          چاپ یا ذخیره PDF
        </button>
      </div>
      <div className="between">
        <h1>{q.status === "open" ? "پیش‌فاکتور" : labels[q.status]}</h1>
        <bdi dir="ltr">{code(q)}</bdi>
      </div>
      <p>{date(q.created, true)} · مبالغ به تومان</p>
      <p>
        فروشنده　{q.seller.name} <bdi>{q.seller.phone}</bdi>
      </p>
      <p>
        خریدار　{q.buyer.name} <bdi>{q.buyer.phone}</bdi>
      </p>
      <table>
        <thead>
          <tr>
            <th>کالا</th>
            <th>تعداد</th>
            <th>فی</th>
            <th>جمع</th>
          </tr>
        </thead>
        <tbody>
          {q.lines.map((i) => (
            <tr key={i.sku}>
              <td>
                {title(i)} · {i.brand}
                <br />
                <bdi>{i.sku}</bdi>
              </td>
              <td>
                {fa(i.qty)} {i.unit}
              </td>
              <td>{fa(i.price)}</td>
              <td>{fa(i.qty * i.price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>جمع کالاها　{fa(q.subtotal)}</p>
      <p>تخفیف　{fa(q.discount)}</p>
      <h2>مبلغ نهایی　{fa(q.total)} تومان</h2>
      {q.status === "open" && (
        <p>
          اعتبار تا {date(q.expires, true)}، ساعت{" "}
          {new Date(q.expires).toLocaleTimeString("fa-IR", {
            timeZone: "Asia/Tehran",
          })}
        </p>
      )}
      <small>این سند فاکتور رسمی مالیاتی نیست.</small>
    </div>
  );
}
function backup(db: Store) {
  const json = JSON.stringify({ format: "veyra-local-1", db });
  if (window.VeyraNative) {
    window.VeyraNative.saveFile(json);
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = "veyra-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function restore(raw: string): Store {
  const v = JSON.parse(raw);
  const db = v?.db as Store;
  const bad = "فایل پشتیبان ویرا معتبر نیست.";
  check(
    v?.format === "veyra-local-1" &&
      db &&
      Object.hasOwn(__SECTORS__, db.sector) &&
      typeof db.seller?.name === "string" &&
      typeof db.seller?.phone === "string",
    bad,
  );
  const text = (s: unknown) => typeof s === "string" && s.length < 500;
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const base = (p: Store["parts"][number] | LocalQuote["lines"][number]) =>
    typeof p?.sku === "string" &&
    /^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(p.sku) &&
    [p.name, p.brand, p.unit, p.kind, p.option1 ?? "", p.option2 ?? ""].every(
      text,
    ) &&
    valid(p.price) &&
    p.price >= 1 &&
    p.price <= 1e9;
  check(
    Array.isArray(db.parts) &&
      Array.isArray(db.buyers) &&
      Array.isArray(db.docs),
    bad,
  );
  check(
    db.parts.every(
      (p) =>
        base(p) &&
        valid(p.version) &&
        valid(p.stock) &&
        p.stock <= 1e6 &&
        Array.isArray(p.aliases) &&
        p.aliases.every(text),
    ),
    bad,
  );
  const keys = new Set(db.parts.map((p) => p.sku));
  check(
    keys.size === db.parts.length &&
      db.buyers.every(
        (b, i) =>
          b.id === i + 1 &&
          text(b.name) &&
          text(b.phone) &&
          ({ retail: 0, bulk: 10, shop: 5 } as Record<string, number>)[
            b.tier
          ] === b.discount &&
          valid(b.discount),
      ),
    bad,
  );
  check(
    db.docs.every(
      (q, i) =>
        q.id === db.docs.length - i &&
        db.buyers[q.buyer_id - 1] &&
        text(q.buyer.name) &&
        text(q.buyer.phone) &&
        text(q.seller.name) &&
        text(q.seller.phone) &&
        ["sold", "open", "void"].includes(q.status) &&
        [q.created, q.expires, q.due, q.sold_at ?? q.created].every(
          (d) => text(d) && Number.isFinite(Date.parse(d)),
        ) &&
        [q.total, q.subtotal, q.discount].every(valid) &&
        Array.isArray(q.lines) &&
        q.lines.length > 0 &&
        new Set(q.lines.map((p) => p.sku)).size === q.lines.length &&
        q.lines.every(
          (p) =>
            base(p) &&
            keys.has(p.sku) &&
            valid(p.qty) &&
            p.qty > 0 &&
            p.qty <= 9999,
        ) &&
        q.subtotal === q.lines.reduce((a, b) => a + b.price * b.qty, 0) &&
        q.total === q.subtotal - q.discount,
    ),
    bad,
  );
  return {
    ...db,
    database: crypto.randomUUID(),
    sample: false,
    voice: false,
    example: "",
  };
}

function Device() {
  const task = useTask();
  const [shop, setShop] = useState<Store>();
  const [ready, setReady] = useState(false),
    [active, show] = useState(false),
    [online, choose] = useState(false);
  const [receipt, view] = useState<LocalQuote>();
  const [imported, preview] = useState<Store>();
  useEffect(() => {
    void task.run(async () => {
      const db = await start();
      setShop(db);
      setReady(true);
      show(!!db);
    });
    function invoice(e: Event) {
      view((e as CustomEvent<LocalQuote>).detail);
      window.scrollTo(0, 0);
    }
    function back() {
      if (document.querySelector("dialog[open]")) {
        document
          .querySelector("dialog[open]")
          ?.dispatchEvent(new Event("cancel", { cancelable: true }));
        return;
      }
      if (document.body.classList.contains("printing")) {
        view(undefined);
        return;
      }
      if (document.body.classList.contains("onlineForm")) {
        choose(false);
        return;
      }
      show(false);
    }
    window.addEventListener("invoice", invoice);
    window.addEventListener("device-back", back);
    return () => {
      window.removeEventListener("invoice", invoice);
      window.removeEventListener("device-back", back);
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("inDesk", active);
    document.body.classList.toggle("printing", !!receipt);
    document.body.classList.toggle("onlineForm", online);
  }, [active, receipt, online]);
  // The seller can rename the shop while the desk is open.
  useEffect(() => {
    if (!active && ready && shop) {
      void task.run(async () => {
        setShop(await storage(false, (db) => ({ result: db })));
      });
    }
  }, [active]);
  async function apply(db: Store) {
    await storage(true, (existing) => {
      check(!existing, "در این دستگاه قبلاً فروشگاه ساخته شده.");
      return { save: db, result: true };
    });
    setShop(db);
    preview(undefined);
    show(true);
  }
  if (!ready)
    return (
      <div className="start">
        <Feedback {...task} />
        {task.error && (
          <button className="outline" onClick={() => location.reload()}>
            تلاش دوباره
          </button>
        )}
      </div>
    );
  if (receipt) return <Receipt q={receipt} close={() => view(undefined)} />;
  if (active && shop)
    return (
      <App
        device={{ sector: __SECTORS__[shop.sector], home: () => show(false) }}
      />
    );
  return (
    <div className="entryPage device">
      <main className="entryForm">
        <div className="entryTop">
          <Brand />
          <span>{online ? "حساب سازمانی" : "نسخهٔ دستگاه"}</span>
        </div>
        <div className="signin">
          <div className="switcher">
            <button
              onClick={() => {
                choose(false);
                task.setError("");
              }}
              aria-pressed={!online}
            >
              <StoreIcon />
              روی این دستگاه
            </button>
            <button
              onClick={() => {
                choose(true);
                task.setError("");
              }}
              aria-pressed={online}
            >
              <Cloud />
              اتصال به سرور
            </button>
          </div>
          {online ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void task.run(async () => {
                  const url = new URL(
                    String(new FormData(e.currentTarget).get("server")),
                  );
                  check(
                    url.protocol === "https:" &&
                      !url.username &&
                      !url.password &&
                      url.pathname === "/" &&
                      !url.search &&
                      !url.hash,
                    "فقط نشانی اصلی HTTPS سرور را وارد کنید.",
                  );
                  localStorage.setItem("server", url.origin);
                  location.assign(url.origin);
                });
              }}
            >
              <h1>فروشگاه آنلاین</h1>
              <p>
                برای ورود، خرید اشتراک و فروش تیمی آدرس سرور ویرا را وارد کنید.
                حساب در مرورگر امن دستگاه باز می‌شود. داده‌های محلی جدا
                می‌مانند.
              </p>
              <label>
                نشانی سرور HTTPS
                <input
                  name="server"
                  type="url"
                  required
                  dir="ltr"
                  defaultValue={localStorage.getItem("server") || ""}
                  placeholder="https://shop.example.com"
                />
              </label>
              <button className="primary block">
                باز کردن فروشگاه <ArrowLeft />
              </button>
            </form>
          ) : shop ? (
            <>
              <h1>{shop.seller.name}</h1>
              <p>فروشگاه محلی این دستگاه · {__SECTORS__[shop.sector][0]}</p>
              <button className="primary block" onClick={() => show(true)}>
                ورود به میز فروش
                <ArrowLeft />
              </button>
              <button
                className="join"
                onClick={() =>
                  task.run(async () => {
                    const current = await storage(false, (db) => ({
                      result: db,
                    }));
                    if (current) backup(current);
                  })
                }
              >
                <Download />
                ذخیرهٔ پشتیبان
              </button>
              <p className="hint">
                پشتیبان شامل اطلاعات مشتری‌ها و فروش است. آن را در محل امن نگه
                دارید.
              </p>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void task.run(async () => {
                  const name = String(f.get("name")).trim();
                  check(name, "نام فروشگاه را وارد کنید.");
                  await apply(empty(name, String(f.get("sector"))));
                });
              }}
            >
              <h1>فروشگاه من</h1>
              <p>
                فروش، موجودی و پیش‌فاکتور بدون اینترنت. داده‌ها فقط روی همین
                دستگاه ذخیره می‌شوند.
              </p>
              <label>
                نام فروشگاه
                <input
                  name="name"
                  required
                  maxLength={96}
                  placeholder="مثلاً گالری نیلوفر"
                />
              </label>
              <label>
                زمینهٔ فعالیت
                <select name="sector" required defaultValue="">
                  <option disabled value="">
                    انتخاب صنف
                  </option>
                  {Object.entries(__SECTORS__).map(([k, s]) => (
                    <option key={k} value={k}>
                      {s[0]}
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary block" disabled={task.busy}>
                ساخت فروشگاه
                <ArrowLeft />
              </button>
              <label className="join">
                <FileUp />
                بازیابی از پشتیبان
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file)
                      void task.run(async () => {
                        check(
                          file.size <= 32 * 1024 * 1024,
                          "حجم پشتیبان بیش از حد مجاز است.",
                        );
                        preview(restore(await file.text()));
                      });
                  }}
                />
              </label>
            </form>
          )}
          <Feedback {...task} />
        </div>
        <small>پیش از حذف برنامه از اطلاعات خود پشتیبان بگیرید.</small>
      </main>
      <aside className="poster">
        <div className="posterLabel">
          دفتر فروش ویرا<span dir="ltr">V / 01</span>
        </div>
        <Shopfront />
        <div className="caption">
          <strong>از سفارش تا تحویل</strong>
          <span>فروش، پیش‌فاکتور و موجودی در یک دفتر</span>
        </div>
      </aside>
      {imported && (
        <Modal
          title="بازیابی اطلاعات"
          busy={task.busy}
          error={task.error}
          close={() => preview(undefined)}
        >
          <p>
            {imported.seller.name} · {fa(imported.parts.length)} کالا ·{" "}
            {fa(imported.docs.length)} سند
          </p>
          <button
            className="primary"
            onClick={() => task.run(() => apply(imported))}
          >
            تأیید بازیابی
          </button>
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Device />);
