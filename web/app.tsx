import { Account, type Session } from "./Portal";
import { Billing } from "./Billing";
import { Reports } from "./Reports";
import { title } from "./domain";
import { ChartNoAxesCombined, Wallet } from "lucide-react";
import { Bill } from "./Bill";
import { Records } from "./Records";
import { useEffect, useRef, useState } from "react";

import {
  LayoutGrid,
  ClipboardList,
  Package,
  Users,
  Store,
  CalendarDays,
  ChevronDown,
  Plus,
  UserPlus,
  ArrowLeft,
  History,
  Check,
  RotateCcw,
  RefreshCw,
  Download,
  Copy,
  Phone,
  MessageSquareText,
  ScanLine,
} from "lucide-react";
import {
  type Data,
  type Part,
  type Quote,
  type Row,
  api,
  code,
  tiers,
  fa,
  date,
  expired,
  due,
  line,
  download,
  labels,
} from "./domain";
import { Modal, Product, Picker, Identity, PartForm, Recorder } from "./tools";

const pages = [
  "میز فروش",
  "سفارش‌ها",
  "انبار",
  "مشتری‌ها",
  "گزارش‌ها",
  "خرید و تمدید اشتراک",
  "حساب فروشگاه",
];
const icons = [LayoutGrid, ClipboardList, Package, Users, ChartNoAxesCombined];
type Popup =
  | "buyer"
  | "seller"
  | "part"
  | "choose"
  | "quote"
  | "voice"
  | "transcript"
  | "clear"
  | "confirm"
  | "cancel"
  | "repeat";
const parse = (text: string, buyer_id: number) =>
  api<Row[]>("match", { text, buyer_id });

export function App({
  portal,
  device,
}: {
  portal?: Session;
  device?: { sector: string[]; home: () => void };
}) {
  const owner = !portal || portal.account.role === "owner";
  const readOnly = !!portal?.account.expired;
  const sector = portal?.sectors[portal.account.sector] ?? device?.sector;
  const routes = [
    "sales",
    "orders",
    "stock",
    "customers",
    "reports",
    "billing",
    "account",
  ];
  function currentPage() {
    const n = routes.indexOf(location.hash.slice(1).split("/")[0]);
    if (n > 4 && (!portal || (!owner && n === 5))) return 0;
    return n < 0 ? 0 : n;
  }
  useEffect(() => {
    function route() {
      setPage(currentPage());
      close();
    }
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);

  const [data, setData] = useState<Data>();
  const [page, setPage] = useState(currentPage);
  const [modal, open] = useState<Popup>();
  const [error, setError] = useState("");
  const [message, tell] = useState("");
  const [busy, wait] = useState(false);
  const [buyerId, select] = useState(0);
  const [draft, setDraft] = useState("");
  const [recording, setRecording] = useState("");
  useEffect(
    () => () => {
      if (recording) URL.revokeObjectURL(recording);
    },
    [recording],
  );
  const [speech, setSpeech] = useState({ text: "", hints: "" });
  const [readText, mark] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [target, setTarget] = useState(-1);
  const [part, edit] = useState<Part>();
  const [quote, look] = useState<Quote>();
  const [saved, pin] = useState<number>();
  const requestKey = useRef(crypto.randomUUID());
  const [manual, setManual] = useState(false);
  const [ready, setReady] = useState(false);
  const lock = useRef(false);
  const notice = useRef<ReturnType<typeof setTimeout>>(undefined);
  function toast(s: string) {
    tell(s);
    clearTimeout(notice.current);
    notice.current = setTimeout(() => tell(""), 3200);
  }
  function close() {
    if (modal === "transcript") {
      setRecording("");
      setSpeech({ text: "", hints: "" });
    }
    open(undefined);
    setError("");
  }
  function go(n: number) {
    if (portal && location.hash !== "#" + routes[n])
      window.history.pushState(null, "", "#" + routes[n]);
    setPage(n);
    close();
    window.scrollTo(0, 0);
  }
  function resetKey() {
    requestKey.current = crypto.randomUUID();
    pin(undefined);
  }
  function update(next: Row[]) {
    resetKey();
    setManual(true);
    setRows(next);
  }
  function changeBuyer(id: number) {
    if (id === buyerId) return;
    select(id);
    resetKey();
    if (
      rows.some((r) => /قبلی|دفعه قبل|سری قبل|مثل قبل|همیشگی/.test(r.source))
    ) {
      setRows([]);
      mark("");
      setManual(false);
    }
  }
  function clear() {
    update([]);
    setDraft("");
    mark("");
    setManual(false);
    go(0);
  }
  function view(q: Quote) {
    tell("");
    look(q);
    open("quote");
  }
  function picker(i = -1) {
    setTarget(i);
    open("choose");
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "اتصال به ویرا برقرار نشد. سرویس محلی را بررسی کنید."
          : e instanceof Error
            ? e.message
            : "خطای ناشناخته",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function refresh() {
    const fresh = await api<Data>("workspace");
    setData(fresh);
    return fresh;
  }
  const session = "veyra-" + data?.database + (portal?.account.username ?? "");
  useEffect(() => {
    void run(async () => {
      const d = await refresh();
      const id = d.buyers[0]?.id || 0;
      select(id);
      const value = sessionStorage.getItem(
        "veyra-" + d.database + (portal?.account.username ?? ""),
      );
      if (value) {
        const draft = JSON.parse(value);
        if (d.buyers.some((b) => b.id === draft.buyerId)) {
          select(draft.buyerId);
          setDraft(draft.text);
          mark(draft.read);
          setRows(draft.rows);
          setManual(draft.manual);
          requestKey.current = draft.key;
          pin(draft.saved);
          setReady(true);
          return;
        }
      }
      if (d.example) {
        setDraft(d.example);
        setRows(await parse(d.example, id));
        mark(d.example);
      }
      setReady(true);
    });
  }, []);
  useEffect(() => {
    if (ready)
      sessionStorage.setItem(
        session,
        JSON.stringify({
          buyerId,
          text: draft,
          read: readText,
          rows,
          manual,
          key: requestKey.current,
          saved,
        }),
      );
  }, [ready, session, buyerId, draft, readText, rows, manual, saved]);
  if (!data)
    return (
      <main className="start">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="outline" onClick={() => location.reload()}>
              تلاش دوباره
            </button>
          </>
        ) : (
          "در حال باز کردن میز فروش…"
        )}
      </main>
    );

  const buyer = data.buyers.find((b) => b.id === buyerId);
  const history = data.docs
    .filter((q) => q.buyer_id === buyerId && q.status === "sold")
    .sort((a, b) => Date.parse(b.sold_at!) - Date.parse(a.sold_at!));
  const bySku = new Map(data.parts.map((p) => [p.sku, p]));
  const savedQuote = data.docs.find((q) => q.id === saved);
  const percent = buyer?.discount ?? 0;
  const pending = data.docs.filter((q) => due(q, data)).length;
  const dirty = draft.trim() !== readText.trim();
  function choose(p: Part) {
    if (target < 0) {
      const idx = rows.findIndex((r) => r.sku === p.sku);
      if (idx < 0) update([...rows, line(p)]);
      else
        update(
          rows.map((r, i) => (i === idx ? { ...r, qty: (r.qty ?? 0) + 1 } : r)),
        );
    } else
      update(
        rows.map((r, i) =>
          i === target ? { ...line(p, r.qty), source: r.source } : r,
        ),
      );
    close();
  }
  function analyze() {
    void run(async () => {
      const result = await parse(draft, buyerId);
      await refresh();
      resetKey();
      setManual(false);
      setRows(result);
      mark(draft);
      close();
      toast(
        result.some((r) => !r.sku)
          ? "ردیف‌های مشخص‌شده را بررسی کنید."
          : fa(result.length) + " ردیف بررسی شد.",
      );
    });
  }
  function issue() {
    if (savedQuote) return view(savedQuote);
    void run(async () => {
      const q = await api<Quote>("quotes", {
        buyer_id: buyerId,
        discount: percent,
        key: requestKey.current,
        items: rows.map((r) => {
          const p = bySku.get(r.sku!)!;
          return { sku: r.sku, qty: r.qty, version: p.version, price: p.price };
        }),
      });
      pin(q.id);
      view(q);
      await refresh();
    });
  }
  function change(action: "sold" | "void") {
    void run(async () => {
      const q = await api<Quote>("quotes/" + quote!.id + "/" + action, {});
      if (saved === q.id) {
        clear();
      }
      view(q);
      await refresh();
      toast(
        action === "sold"
          ? "سفارش ثبت و موجودی کسر شد."
          : "پیش‌فاکتور باطل شد.",
      );
    });
  }
  function repeat(q: Quote) {
    look(q);
    if (rows.length || draft.trim()) open("repeat");
    else loadQuote(q);
  }
  function loadQuote(q: Quote) {
    select(q.buyer_id);
    setDraft("");
    mark("");
    update(q.lines.map((p) => line(bySku.get(p.sku)!, p.qty)));
    go(0);
    toast("قیمت و موجودی روز اعمال شد.");
  }
  const titles = {
    seller: "مشخصات فروشگاه",
    buyer: "مشتری جدید",
    choose: target < 0 ? "افزودن از انبار" : "انتخاب کالا",
    part: part ? "ویرایش کالا" : "کالای جدید",
    quote: quote ? code(quote) : "",
    voice: "تبدیل صدای فارسی به متن",
    transcript: "بازبینی پیام صوتی",
    clear: "سفارش تازه",
    confirm: "تأیید نهایی فروش",
    cancel: "ابطال پیش‌فاکتور",
    repeat: "تکرار خرید",
  };
  return (
    <>
      <header className={portal || device ? "bar businessBar" : "bar"}>
        <div className="wrap">
          <div className="logo" dir="ltr">
            <img src="/static/mark.svg" alt="" />
            VEYRA
          </div>
          <nav aria-label="منوی اصلی">
            {pages.slice(0, 5).map((title, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={i}
                  aria-current={page === i ? "page" : undefined}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {title}
                  {i === 1 && pending > 0 && <em>{fa(pending)}</em>}
                </button>
              );
            })}
          </nav>
          <div className="spacer" />
          {device ? (
            <button className="membership" onClick={device.home}>
              <Store />
              خانه
            </button>
          ) : portal && owner ? (
            <button
              className="membership"
              aria-current={page === 5 ? "page" : undefined}
              onClick={() => go(5)}
            >
              <Wallet />
              {portal.account.expired
                ? "تمدید اشتراک"
                : portal.account.paid
                  ? "اشتراک من"
                  : "خرید اشتراک"}
            </button>
          ) : (
            <span className="calendar">
              <CalendarDays />
              {date(data.today, true)}
            </span>
          )}
          <button
            className="store"
            onClick={() => (portal ? go(6) : open("seller"))}
          >
            <Store />
            {data.seller.name}
            <ChevronDown />
          </button>
        </div>
      </header>
      <main className="wrap">
        {readOnly && page !== 5 && (
          <div className="warning banner">
            اعتبار فروشگاه تمام شده است. اطلاعات قبلی محفوظ است.
            {owner && (
              <button className="link" onClick={() => go(5)}>
                تمدید اشتراک
              </button>
            )}
          </div>
        )}
        <div className="pagehead">
          <h1>{page === 0 ? "سفارش جدید" : pages[page]}</h1>
          {data.sample && <span className="sample">دادهٔ نمونه</span>}
          <div className="spacer" />
          {page < 5 && (
            <button
              className="icon reload"
              title="تازه‌سازی اطلاعات"
              aria-label="تازه‌سازی اطلاعات"
              onClick={() =>
                void run(async () => {
                  await refresh();
                  await portal?.reload();
                  toast("اطلاعات به‌روز شد.");
                })
              }
            >
              <RefreshCw />
            </button>
          )}
          {page >= 5 && (
            <button className="outline" onClick={() => go(0)}>
              بازگشت به میز فروش
            </button>
          )}
          {page < 4 && (page !== 2 || owner) && (
            <button
              disabled={readOnly && page !== 0}
              className={page === 0 ? "outline" : "primary"}
              onClick={() => {
                if (page === 2) {
                  edit(undefined);
                  open("part");
                } else if (page === 3) open("buyer");
                else if (page === 1) go(0);
                else open("clear");
              }}
            >
              {page === 0 ? <RotateCcw /> : <Plus />}
              {["شروع دوباره", "سفارش جدید", "افزودن کالا", "مشتری جدید"][page]}
            </button>
          )}
        </div>
        {error && !modal && (
          <div className="warning banner" role="alert">
            {error}
            <button onClick={() => setError("")}>بستن</button>
          </div>
        )}
        <fieldset disabled={busy} aria-busy={busy}>
          {page === 6 && portal ? (
            <Account
              session={portal}
              name={data.seller.name}
              edit={() => open("seller")}
              bill={() => go(5)}
            />
          ) : page === 5 && portal ? (
            <Billing session={portal} name={data.seller.name} />
          ) : page === 4 ? (
            <Reports data={data} inventory={() => go(2)} orders={() => go(1)} />
          ) : page === 0 ? (
            <>
              {(portal || device) &&
                !readOnly &&
                (!data.buyers.length || !data.parts.length) && (
                  <div className="onboarding">
                    <strong>{sector?.[0]}</strong>
                    <span>
                      {!data.parts.length
                        ? owner
                          ? "اولین کالا را با قیمت و موجودی وارد کنید."
                          : "مدیر باید اولین کالا را در انبار بسازد."
                        : "برای صدور پیش‌فاکتور یک مشتری تعریف کنید."}
                    </span>
                    {(!data.parts.length ? owner : true) && (
                      <button
                        className="link"
                        onClick={() => {
                          if (!data.parts.length) {
                            edit(undefined);
                            open("part");
                          } else open("buyer");
                        }}
                      >
                        <Plus />
                        {!data.parts.length
                          ? "تعریف اولین کالا"
                          : "تعریف اولین مشتری"}
                      </button>
                    )}
                  </div>
                )}
              <div className="desk">
                <aside>
                  <section className="card entry">
                    <div className="cardtitle">
                      <MessageSquareText />
                      <h2>درخواست مشتری</h2>
                    </div>
                    <div className="inside">
                      <div className="between">
                        <label htmlFor="buyer">انتخاب مشتری</label>
                        <button
                          className="link"
                          disabled={readOnly}
                          onClick={() => open("buyer")}
                        >
                          <UserPlus />
                          مشتری جدید
                        </button>
                      </div>
                      <div className="selectbox">
                        <select
                          aria-label="انتخاب مشتری"
                          id="buyer"
                          value={buyerId}
                          onChange={(e) => changeBuyer(Number(e.target.value))}
                        >
                          {!buyer && <option value={0}>یک مشتری بسازید</option>}
                          {data.buyers.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown />
                      </div>
                      {buyer && (
                        <div className="between client">
                          <span>
                            <Phone />
                            <bdi dir="ltr">{buyer.phone || "بدون شماره"}</bdi>
                          </span>
                          <span>
                            {tiers[buyer.tier]} · {fa(percent)}٪ تخفیف
                          </span>
                        </div>
                      )}
                      <label htmlFor="draft">متن سفارش</label>
                      <div className="composer">
                        <textarea
                          id="draft"
                          rows={5}
                          maxLength={2000}
                          placeholder={
                            "هر کالا را در یک خط بنویسید\nمثلاً " +
                            (sector?.[1] ?? "۳ دست لنت جلو ۲۰۶")
                          }
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                        />
                        {!device && (
                          <Recorder
                            enabled={data.voice}
                            help={() => open("voice")}
                            fail={setError}
                            submit={(blob) =>
                              void run(async () => {
                                if (blob.size > 12 * 1024 * 1024)
                                  throw Error("حداکثر حجم صدا ۱۲ مگابایت است.");
                                const result = await api<typeof speech>(
                                  "voice",
                                  blob,
                                );
                                setRecording(URL.createObjectURL(blob));
                                setSpeech(result);
                                open("transcript");
                              })
                            }
                          />
                        )}
                      </div>
                      <button
                        className="dark block"
                        disabled={readOnly || !draft.trim() || !buyer}
                        onClick={analyze}
                      >
                        <ScanLine />
                        {manual ? "جایگزینی ردیف‌ها از متن" : "بررسی سفارش"}
                        <ArrowLeft />
                      </button>
                    </div>
                  </section>
                  <section className="card past">
                    <div className="cardtitle">
                      <History />
                      <h2>خریدهای اخیر</h2>
                    </div>
                    {history.length === 0 ? (
                      <p className="hint">هنوز خریدی ثبت نشده.</p>
                    ) : (
                      history.slice(0, 2).map((q) => (
                        <div key={q.id} className="pastrow">
                          <button onClick={() => view(q)}>
                            <b>
                              {date(q.sold_at!)}
                              <small> · {fa(q.lines.length)} قلم</small>
                            </b>
                            <small>
                              {q.lines.map((l) => title(l)).join("، ")}
                            </small>
                          </button>
                          <button className="link" onClick={() => repeat(q)}>
                            <RotateCcw />
                            تکرار
                          </button>
                        </div>
                      ))
                    )}
                  </section>
                </aside>
                <Bill
                  rows={rows}
                  bySku={bySku}
                  percent={percent}
                  readOnly={readOnly}
                  dirty={dirty}
                  buyer={!!buyer}
                  savedQuote={!!savedQuote}
                  picker={picker}
                  update={update}
                  issue={issue}
                  restore={() => setDraft(readText)}
                  copy={(message) =>
                    void run(async () => {
                      await navigator.clipboard.writeText(message);
                      toast("پرسش برای مشتری کپی شد.");
                    })
                  }
                />
              </div>
            </>
          ) : (
            <Records
              locked={!owner || readOnly}
              page={page}
              data={data}
              view={view}
              edit={(p) => {
                edit(p);
                open("part");
              }}
              choose={(id) => {
                changeBuyer(id);
                go(0);
              }}
              key={page}
            />
          )}
        </fieldset>
      </main>
      {modal && (
        <Modal
          key={modal}
          title={titles[modal]}
          close={close}
          error={error}
          busy={busy}
        >
          {(modal === "seller" || modal === "buyer") && (
            <Identity
              data={data}
              seller={modal === "seller"}
              save={(b) =>
                void run(async () => {
                  const result = await api<{ id?: number }>(
                    modal === "seller" ? "seller" : "buyers",
                    b,
                  );
                  await refresh();
                  if (result.id) changeBuyer(result.id);
                  close();
                  toast("ذخیره شد.");
                })
              }
            />
          )}
          {modal === "part" && (
            <PartForm
              sector={sector}
              p={part}
              save={(p) =>
                void run(async () => {
                  await api("parts", p);
                  await refresh();
                  close();
                  toast("کالا ذخیره شد.");
                })
              }
            />
          )}
          {modal === "choose" && (
            <Picker parts={data.parts} row={rows[target]} choose={choose} />
          )}
          {modal === "clear" && (
            <>
              <p>
                ردیف‌ها و متن فعلی پاک می‌شوند. پیش‌فاکتورهای صادرشده در
                سفارش‌ها می‌مانند.
              </p>
              <button className="primary" onClick={clear}>
                پاک کردن و شروع دوباره
              </button>
            </>
          )}
          {modal === "transcript" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDraft((v) =>
                  [v, speech.text.trim()].filter(Boolean).join("\n"),
                );
                close();
              }}
            >
              <audio
                className="playback"
                controls
                src={recording}
                aria-label="بازپخش صدای درخواست"
              />
              <p>
                نام کالا، مدل و تعداد را با صدا تطبیق دهید و هر قلم را در یک خط
                بنویسید.
              </p>
              <label>
                متن تشخیص داده‌شده
                <textarea
                  rows={5}
                  value={speech.text}
                  onChange={(e) =>
                    setSpeech({ ...speech, text: e.target.value })
                  }
                />
              </label>
              {speech.hints && (
                <p className="hint">
                  واژه‌های احتمالی از انبار　{speech.hints}
                </p>
              )}
              <button
                type="submit"
                className="primary"
                disabled={
                  !speech.text.trim() ||
                  draft.length + speech.text.length + (draft ? 1 : 0) > 2000
                }
              >
                افزودن به متن سفارش
              </button>
            </form>
          )}
          {modal === "voice" && (
            <p>
              برای خواندن صدا، Vosk و FFmpeg را نصب و مسیر مدل فارسی را با{" "}
              <bdi dir="ltr">--voice-model</bdi> مشخص کنید. مراحل در راهنمای نصب
              آمده است. فایل صوتی روی همین سیستم پردازش می‌شود.
            </p>
          )}
          {modal === "repeat" && quote && (
            <>
              <p>
                خرید {quote.buyer.name} با قیمت روز جایگزین ردیف‌های فعلی
                می‌شود.
              </p>
              <button className="primary" onClick={() => loadQuote(quote)}>
                جایگزینی و تکرار خرید
              </button>
            </>
          )}
          {message && modal === "quote" && (
            <p role="status" className="ok">
              {message}
            </p>
          )}
          {modal === "quote" && quote && (
            <>
              <div className="between">
                <strong>{quote.buyer.name}</strong>
                <b className={quote.status === "sold" ? "ok" : "bad"}>
                  {expired(quote) ? "منقضی" : labels[quote.status]}
                </b>
              </div>
              <div className="between hint">
                <bdi dir="ltr">{quote.buyer.phone}</bdi>
                {date(quote.created, true)}
              </div>
              {quote.lines.map((p) => (
                <div className="listing" key={p.sku}>
                  <Product p={p} />
                  <span>
                    {fa(p.qty)} {p.unit}
                  </span>
                  <b>{fa(p.price * p.qty)}</b>
                </div>
              ))}
              <div className="between hint">
                تخفیف مشتری <span>{fa(quote.discount)} ت</span>
              </div>
              <h3 className="between">
                مبلغ نهایی <b>{fa(quote.total)} تومان</b>
              </h3>
              {quote.status === "open" && (
                <p className="hint">
                  تا پیش از ثبت فروش، کالا رزرو نمی‌شود. تاریخ پیگیری{" "}
                  {date(quote.due)} است.
                </p>
              )}
              <div className="actions">
                <button
                  className="outline"
                  onClick={() => void run(() => download(quote))}
                >
                  <Download />
                  {device ? "چاپ و PDF" : "دریافت PDF"}
                </button>
                {quote.status === "open" && !expired(quote) && (
                  <button
                    className="outline"
                    onClick={() =>
                      void run(async () => {
                        await navigator.clipboard.writeText(
                          `سلام، پیش‌فاکتور ${code(quote)} برای ${quote.buyer.name}\n${quote.lines.map((p) => fa(p.qty) + " " + p.unit + " " + title(p) + " " + p.brand).join("\n")}\nمبلغ نهایی ${fa(quote.total)} تومان است. سفارش را تأیید می‌کنید؟`,
                        );
                        toast("متن پیگیری کپی شد.");
                      })
                    }
                  >
                    <Copy />
                    کپی پیام
                  </button>
                )}
                {quote.status === "open" && !expired(quote) ? (
                  <button
                    className="primary"
                    disabled={readOnly}
                    onClick={() => open("confirm")}
                  >
                    <Check />
                    ثبت فروش
                  </button>
                ) : (
                  <button className="dark" onClick={() => repeat(quote)}>
                    ساخت با قیمت روز
                  </button>
                )}
              </div>
              {quote.status === "open" && (
                <button
                  className="danger"
                  disabled={readOnly}
                  onClick={() => open("cancel")}
                >
                  ابطال پیش‌فاکتور
                </button>
              )}
            </>
          )}
          {(modal === "confirm" || modal === "cancel") && quote && (
            <>
              <p>
                {modal === "confirm"
                  ? `با تأیید فروش به ${quote.buyer.name} به مبلغ ${fa(quote.total)} تومان، ${fa(quote.lines.length)} قلم از موجودی کم می‌شود. ثبت قطعی است.`
                  : "این پیش‌فاکتور بدون تغییر موجودی باطل می‌شود."}
              </p>
              <div className="actions">
                <button className="outline" onClick={() => view(quote)}>
                  بازگشت
                </button>
                <button
                  className="primary"
                  onClick={() => change(modal === "confirm" ? "sold" : "void")}
                >
                  {modal === "confirm" ? "تأیید و کسر از انبار" : "تأیید ابطال"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
      {busy && (
        <div role="status" className="working">
          در حال پردازش…
        </div>
      )}
      {message && !modal && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
