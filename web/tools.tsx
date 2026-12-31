import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  Search,
  Check,
  Mic,
  Paperclip,
  Square,
  AudioLines,
} from "lucide-react";
import {
  type Part,
  type Data,
  type Buyer,
  type Row,
  tiers,
  title,
  kinds,
  fa,
  num,
  search,
} from "./domain";
import { Art } from "./Art";

export function Modal({
  title,
  children,
  close,
  busy,
  error,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy: boolean;
  error: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="dialogHead">
        <h2 id="modal-heading">{title}</h2>
        <button
          className="icon"
          aria-label="بستن"
          disabled={busy}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <fieldset disabled={busy}>{children}</fieldset>
    </dialog>
  );
}

export function SearchBox({
  value,
  set,
}: {
  value: string;
  set: (v: string) => void;
}) {
  return (
    <label className="search">
      <Search />
      <input
        placeholder="جست‌وجو…"
        type="search"
        aria-label="جست‌وجو"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}

export function Product({
  p,
}: {
  p: Pick<Part, "name" | "kind" | "sku" | "brand" | "option1" | "option2">;
}) {
  return (
    <div className="product">
      <Art kind={p.kind} />
      <div>
        <strong>{title(p)}</strong>
        <small>
          {p.brand}
          <i /> <bdi dir="ltr">{p.sku}</bdi>
        </small>
      </div>
    </div>
  );
}

export function Picker({
  parts,
  row,
  choose,
}: {
  parts: Part[];
  row?: Row;
  choose: (p: Part) => void;
}) {
  const [query, set] = useState("");
  const suggestions = row?.options || [];
  const matches = search(parts, query);
  const best = !query
    ? matches
        .filter((p) => suggestions.includes(p.sku))
        .sort((a, b) => suggestions.indexOf(a.sku) - suggestions.indexOf(b.sku))
    : [];
  const others = matches.filter((p) => !best.includes(p));
  const render = (p: Part) => (
    <button
      className="listing"
      key={p.sku}
      onClick={() => choose(p)}
      disabled={!p.stock}
    >
      <Product p={p} />
      <small>
        {fa(p.stock)} {p.unit}
      </small>
      <b>{fa(p.price)} ت</b>
    </button>
  );
  return (
    <>
      {row && <p className="hint">درخواست مشتری «{row.source}»</p>}
      <SearchBox value={query} set={set} />
      {best.length > 0 && (
        <>
          <h3>گزینه‌های پیشنهادی</h3>
          {best.map(render)}
          <h3>سایر کالا</h3>
        </>
      )}
      {others.slice(0, 100).map(render)}
      {others.length > 100 && (
        <p>برای محدود کردن نتایج، نام یا کد را جست‌وجو کنید.</p>
      )}
      {!matches.length && (
        <p>نتیجه‌ای پیدا نشد. ابتدا کالا را در انبار بسازید.</p>
      )}
    </>
  );
}

export function Identity({
  data,
  save,
  seller,
}: {
  data: Data;
  save: (b: Omit<Buyer, "id" | "discount"> | Data["seller"]) => void;
  seller: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save({
          name: String(f.get("name")),
          phone: num(String(f.get("phone"))),
          ...(!seller ? { tier: String(f.get("tier")) } : {}),
        });
      }}
    >
      <label>
        {seller ? "نام فروشگاه" : "نام مشتری یا مجموعه"}
        <input
          name="name"
          required
          maxLength={96}
          defaultValue={seller ? data.seller.name : ""}
        />
      </label>
      <label>
        شماره تماس
        <input
          type="tel"
          dir="ltr"
          name="phone"
          maxLength={25}
          defaultValue={seller ? data.seller.phone : ""}
        />
      </label>
      {!seller && (
        <label>
          گروه مشتری
          <select name="tier">
            {Object.entries(tiers).map(([v, t], i) => (
              <option value={v} key={v}>
                {t} · {fa(i * 5)}٪ تخفیف
              </option>
            ))}
          </select>
        </label>
      )}
      {seller && (
        <p className="hint">
          اطلاعات فروشگاه روی پیش‌فاکتورهای جدید چاپ می‌شود.
        </p>
      )}
      <button type="submit" className="primary">
        <Check />
        ذخیره
      </button>
    </form>
  );
}

export function PartForm({
  p,
  save,
  sector,
}: {
  sector?: string[];
  p?: Part;
  save: (v: Part) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = (key: string) => String(f.get(key)).trim();
        save({
          sku: v("sku").toUpperCase(),
          name: v("name"),
          brand: v("brand"),
          unit: v("unit"),
          kind: v("kind"),
          option1: v("option1") || null,
          option2: v("option2") || null,
          version: p?.version ?? 0,
          price: Number(num(v("price"))),
          stock: Number(num(v("stock"))),
          aliases: v("aliases")
            .split(/[,،\n]/)
            .map((s) => s.trim())
            .filter(Boolean),
        });
      }}
    >
      <label>
        نام کالا
        <input name="name" required maxLength={96} defaultValue={p?.name} />
      </label>
      <div className="pair">
        <label>
          کد یکتا
          <input
            name="sku"
            dir="ltr"
            placeholder="SKU-012"
            pattern="[a-zA-Z0-9][a-zA-Z0-9._\/\-]{0,31}"
            required
            readOnly={!!p}
            defaultValue={p?.sku}
          />
        </label>
        <label>
          برند
          <input name="brand" required maxLength={96} defaultValue={p?.brand} />
        </label>
      </div>
      <div className="pair">
        {!sector || sector[3] === "خودرو" ? (
          <label>
            دسته
            <select name="kind" defaultValue={p?.kind}>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            گروه کالا
            <input readOnly value={sector[0]} />
            <input type="hidden" name="kind" value="other" />
          </label>
        )}
        <label>
          واحد
          <select name="unit" defaultValue={p?.unit ?? sector?.[2]}>
            {[
              "عدد",
              "دست",
              "جفت",
              "بسته",
              "کارتن",
              "کیسه",
              "کیلو",
              "گرم",
              "متر",
              "لیتر",
              "رول",
              "قوطی",
              "شاخه",
              "تن",
              "جعبه",
              "دستگاه",
              "بطری",
              "سری",
              "طاقه",
              "پالت",
            ].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="pair">
        <label>
          {sector?.[3] ?? "مدل"}
          <input
            name="option1"
            maxLength={96}
            defaultValue={p?.option1 ?? ""}
          />
        </label>
        <label>
          {sector?.[4] ?? "مشخصه"}
          <input
            name="option2"
            maxLength={96}
            defaultValue={p?.option2 ?? ""}
          />
        </label>
      </div>
      <div className="pair">
        {(["price", "stock"] as const).map((k) => (
          <label key={k}>
            {k === "price" ? "فی واحد (تومان)" : "موجودی"}
            <input
              inputMode="numeric"
              name={k}
              dir="ltr"
              pattern="[0-9۰-۹٠-٩]+"
              required
              defaultValue={p?.[k]}
            />
          </label>
        ))}
      </div>
      <label>
        نام‌های رایج (با ویرگول جدا کنید)
        <textarea
          name="aliases"
          rows={3}
          defaultValue={p?.aliases.join("، ")}
        />
      </label>
      <button className="primary" type="submit">
        <Check />
        ذخیره کالا
      </button>
    </form>
  );
}

export function Recorder({
  enabled,
  submit,
  fail,
  help,
}: {
  enabled: boolean;
  submit: (v: Blob) => void;
  fail: (msg: string) => void;
  help: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const capture = useRef<MediaRecorder | null>(null);
  const [live, set] = useState(false);
  const active = useRef(true);
  const [waiting, setWaiting] = useState(false);
  useEffect(
    () => () => {
      active.current = false;
      const c = capture.current;
      if (c) {
        c.onstop = null;
        c.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );
  async function start() {
    if (live) {
      capture.current?.stop();
      return;
    }
    if (!enabled) return help();
    let stream: MediaStream | undefined;
    setWaiting(true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const c = new MediaRecorder(stream);
      capture.current = c;
      const chunks: Blob[] = [];
      c.ondataavailable = (e) => chunks.push(e.data);
      const timer = setTimeout(() => {
        if (c.state === "recording") c.stop();
      }, 89000);
      c.onstop = () => {
        clearTimeout(timer);
        c.stream.getTracks().forEach((t) => t.stop());
        set(false);
        if (active.current) submit(new Blob(chunks, { type: c.mimeType }));
      };
      c.start();
      set(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      fail("به میکروفون دسترسی ندارم. فایل صوتی را انتخاب کنید.");
    } finally {
      setWaiting(false);
    }
  }
  return (
    <div className="recorder">
      <input
        hidden
        type="file"
        accept="audio/*,.ogg,.webm"
        ref={file}
        onChange={(e) => {
          const blob = e.target.files?.[0];
          if (blob) submit(blob);
          e.target.value = "";
        }}
      />
      <button
        disabled={live || waiting}
        onClick={() => (enabled ? file.current?.click() : help())}
      >
        <Paperclip />
        فایل صوتی
      </button>
      <button
        disabled={waiting}
        className={live ? "recording" : ""}
        onClick={start}
      >
        {live ? (
          <>
            <Square />
            پایان ضبط
            <AudioLines />
          </>
        ) : (
          <>
            <Mic />
            ضبط صدا
          </>
        )}
      </button>
    </div>
  );
}
