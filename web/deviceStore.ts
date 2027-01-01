import {
  type Buyer,
  type Data,
  type Part,
  type Quote,
  type Row,
  num,
  title,
} from "./domain";

export type LocalQuote = Quote & {
  seller: Data["seller"];
  request: string;
  key: string;
};
export type Store = Omit<Data, "docs"> & { docs: LocalQuote[]; sector: string };
export type Offer = {
  buyer_id: number;
  discount: number;
  items: { qty: number; sku: string; version: number; price: number }[];
  key: string;
};
const tehran = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const stamp = (time = Date.now()) =>
  tehran.format(time).replace(" ", "T") + "+03:30";
const today = (time = Date.now()) => stamp(time).slice(0, 10);
export function empty(name: string, sector: string): Store {
  return {
    seller: { name, phone: "" },
    database: crypto.randomUUID(),
    today: today(),
    buyers: [],
    parts: [],
    docs: [],
    sector,
    sample: false,
    example: "",
    voice: false,
  };
}
export function check(value: unknown, msg: string): asserts value {
  if (!value) throw Error(msg);
}
function product(db: Store, sku: string) {
  const p = db.parts.find((i) => i.sku === sku);
  check(p, "کالا در انبار پیدا نشد.");
  return p;
}
function customer(db: Store, id: number) {
  const b = db.buyers.find((i) => i.id === id);
  check(b, "مشتری پیدا نشد.");
  return b;
}
export function issue(db: Store, request: Offer): LocalQuote {
  const seen = db.docs.find((q) => q.key === request.key);
  if (seen) {
    check(
      seen.request === JSON.stringify(request),
      "اطلاعات درخواست تکراری تغییر کرده.",
    );
    return seen;
  }
  const buyer = customer(db, request.buyer_id);
  check(buyer.discount === request.discount, "تخفیف تغییر کرده است.");
  check(
    request.items.length > 0 &&
      request.items.length <= 60 &&
      new Set(request.items.map((i) => i.sku)).size === request.items.length,
    "ردیف تکراری یا تعداد اقلام نامعتبر.",
  );
  let subtotal = 0;
  const lines = request.items.map((i) => {
    const p = product(db, i.sku);
    check(
      i.version === p.version && i.price === p.price,
      "قیمت یا موجودی تغییر کرده. اطلاعات را تازه کنید.",
    );
    check(
      Number.isInteger(i.qty) &&
        i.qty >= 1 &&
        i.qty <= 9999 &&
        i.qty <= p.stock,
      "موجودی یا تعداد نامعتبر است.",
    );
    subtotal += p.price * i.qty;
    const { name, brand, sku, unit, kind, price, option1, option2 } = p;
    return {
      name,
      brand,
      sku,
      unit,
      kind,
      price,
      option1,
      option2,
      qty: i.qty,
    };
  });
  const discount = Math.floor((subtotal * buyer.discount) / 100);
  const now = Date.now();
  const q: LocalQuote = {
    id: (db.docs[0]?.id ?? 0) + 1,
    buyer_id: buyer.id,
    buyer: { ...buyer },
    seller: { ...db.seller },
    subtotal,
    total: subtotal - discount,
    discount,
    lines,
    status: "open",
    sold_at: null,
    created: stamp(now),
    due: today(now + 86400000),
    expires: stamp(now + 172800000),
    request: JSON.stringify(request),
    key: request.key,
  };
  db.docs.unshift(q);
  return q;
}
export function change(db: Store, id: number, action: "sold" | "void") {
  const q = db.docs.find((i) => i.id === id);
  check(q, "پیش‌فاکتور پیدا نشد.");
  if (q.status === action) return q;
  check(q.status === "open", "این سند بسته شده است.");
  if (action === "sold") {
    check(Date.now() < Date.parse(q.expires), "اعتبار قیمت تمام شده است.");
    const updates = q.lines.map((i) => {
      const p = product(db, i.sku);
      check(p.stock >= i.qty, "موجودی " + p.name + " کافی نیست.");
      check(
        (
          ["name", "price", "unit", "brand", "option1", "option2"] as const
        ).every((k) => p[k] === i[k]),
        "مشخصات یا قیمت کالا تغییر کرده است.",
      );
      return { p, qty: i.qty };
    });
    for (const { p, qty } of updates) {
      p.stock -= qty;
      p.version++;
    }
    q.sold_at = stamp();
  }
  q.status = action;
  return q;
}

type Engine = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  prepare: (n: number) => number;
  output: () => number;
  run: () => number;
};
const normalize = (s: string) =>
  num(s)
    .toLowerCase()
    .replace(/ك/g, "ک")
    .replace(/[يى]/g, "ی")
    .replace(/[^\p{L}\p{N}_]+/gu, " ")
    .trim();
const counts =
  "صفر یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده بیست".split(
    " ",
  );
const numbers: Record<string, number> = Object.fromEntries(
  counts.map((w, i) => [w, i]),
);
const tens = "بیست سی چهل پنجاه شصت هفتاد هشتاد نود".split(" ");
tens.forEach((word, n) => (numbers[word] = 20 + n * 10));
numbers["یه"] = 1;
const unit =
  "تا|عدد|دستگاه|دست|جفت|بسته|کارتن|کیسه|کیلو|گرم|متر|لیتر|رول|قوطی|شاخه|تن|جعبه|بطری|سری|طاقه|پالت";
const quantity = "[+-]?\\d+(?:[./٫]\\d+)?|" + Object.keys(numbers).join("|");
const count = `(${quantity})\\s*(${unit})(?=\\s|$)`;
const countRegex = () => new RegExp("(?<!\\S)" + count, "g");
// Non-capturing groups keep the numbers and units out of String.split's output.
const split = new RegExp(
  `[\\n،,؛;]+|[ \\t]+و[ \\t]+(?=(?:${quantity})\\s*(?:${unit})(?=\\s|$))`,
);
function fragments(text: string) {
  const compound = new RegExp(
    "(?<!\\S)(" +
      tens.join("|") +
      ") +و +(" +
      counts.slice(1, 10).join("|") +
      ")(?=\\s|$)",
    "g",
  );
  return num(text)
    .replace(/\u200c/g, " ")
    .replace(compound, (_, a: string, b: string) =>
      String(numbers[a] + numbers[b]),
    )
    .split(split)
    .filter((s) => s?.trim())
    .flatMap((s) => {
      const t = s.trim(),
        markers = [...t.matchAll(countRegex())];
      if (
        markers.length < 2 ||
        markers[0].index !== 0 ||
        markers
          .slice(1)
          .some(
            (m, i) =>
              !t
                .slice(markers[i].index! + markers[i][0].length, m.index)
                .trim(),
          )
      )
        return [t];
      return markers.map((m, i) =>
        t.slice(m.index, markers[i + 1]?.index).trim(),
      );
    });
}
function parse(source: string) {
  const previous = /(?:^|\s)(?:قبلی|دفعه قبل|سری قبل|همیشگی|مثل قبل)(?=\s|$)/;
  const before = previous.test(source);
  let term = source
    .replace(previous, " ")
    .replace(
      /(?:^|\s)(?:از|مدل|هم|همون|همان|اون|آن|لطفا|سلام|ممنون|میخوام|میخواهم|بده|برام|بفرست|رو)(?=\s|$)/g,
      " ",
    )
    .trim();
  let qty: number | null = null,
    u = "";
  const found = [...term.matchAll(countRegex())];
  if (found.length === 1) {
    const n = numbers[found[0][1]] ?? Number(found[0][1]);
    if (Number.isInteger(n) && n > 0 && n <= 9999) qty = n;
    u = found[0][2];
    term = term.replace(countRegex(), " ");
  } else if (!found.length) {
    const [first, ...rest] = term.split(/\s+/),
      n = numbers[first] ?? (/^\d{1,2}$/.test(first) ? Number(first) : 0);
    if (n && rest.length) {
      qty = n;
      term = rest.join(" ");
    }
  }
  return { source, term: normalize(term), qty, u, before };
}
export function match(
  db: Store,
  text: string,
  buyer_id: number,
  engine: Engine,
): Row[] {
  customer(db, buyer_id);
  const rows = fragments(text).map(parse);
  check(rows.length && rows.length <= 60, "بین یک تا ۶۰ ردیف وارد کنید.");
  const items = db.parts.map((p) =>
    [
      "+",
      p.sku,
      ...[
        p.sku,
        p.name,
        title(p),
        p.name + " " + p.brand,
        title(p) + " " + p.brand,
        ...p.aliases,
      ].map(normalize),
    ].join("\t"),
  );
  const payload = new TextEncoder().encode(
    [...rows.map((r) => "?\t" + r.term), ...items].join("\n") + "\n",
  );
  const ptr = engine.prepare(payload.length);
  check(ptr, "فهرست کالا برای جست‌وجوی آفلاین بزرگ است.");
  new Uint8Array(engine.memory.buffer, ptr, payload.length).set(payload);
  const size = engine.run();
  check(size, "جست‌وجوی کالا انجام نشد.");
  const results = new TextDecoder()
    .decode(new Uint8Array(engine.memory.buffer, engine.output(), size))
    .split("\n");
  const prev =
    db.docs
      .filter((q) => q.status === "sold" && q.buyer_id === buyer_id)
      .sort((a, b) => Date.parse(b.sold_at!) - Date.parse(a.sold_at!))[0]
      ?.lines || [];
  return rows.map(({ source, term, qty, u, before }, i) => {
    const pairs = results[i]
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((hit) => hit.split(":"));
    const exact = pairs.filter((h) => h[1] === "100").map((h) => h[0]);
    let options = exact.length ? exact : pairs.map((h) => h[0]);
    if (before)
      options = prev
        .filter(
          (p) =>
            !term ||
            normalize(title(p)).includes(term) ||
            options.includes(p.sku),
        )
        .map((p) => p.sku);
    let sku: string | null = !before && exact.length === 1 ? exact[0] : null;
    let issue = !options.length
      ? "کالا پیدا نشد"
      : before
        ? "از آخرین خرید"
        : sku
          ? ""
          : exact.length
            ? "انتخاب مدل"
            : "بررسی پیشنهاد";
    if (sku && u && u !== "تا" && product(db, sku).unit !== u) {
      sku = null;
      issue = "واحد متفاوت است";
    }
    return { source, qty, sku, issue, options };
  });
}

let connection: Promise<IDBDatabase> | undefined;
function connect() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open("veyra-desk", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("stores");
      req.onerror = () => reject(Error("حافظهٔ دستگاه در دسترس نیست."));
      req.onsuccess = () => resolve(req.result);
    });
  return connection;
}
export async function storage<T>(
  write: boolean,
  action: (state: Store | undefined) => { result: T; save?: Store },
): Promise<T> {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("stores", write ? "readwrite" : "readonly");
    const table = tx.objectStore("stores"),
      read = table.get("local");
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(Error("ذخیره‌سازی انجام نشد. فضای آزاد دستگاه را بررسی کنید."));
    read.onsuccess = () => {
      try {
        const next = action(read.result);
        result = next.result;
        if (write && next.save) table.put(next.save, "local");
      } catch (e) {
        reject(e);
        tx.abort();
      }
    };
  });
}

export function localAPI(engine: Engine) {
  return async (url: string, body?: unknown): Promise<unknown> => {
    const write = !["workspace", "match"].includes(url);
    return storage<unknown>(write, (db) => {
      check(db, "فروشگاه در این دستگاه پیدا نشد.");
      let result: unknown;
      if (url === "workspace") {
        db.today = today();
        result = db;
      } else if (url === "seller" || url === "buyers") {
        const b = body as Buyer;
        check(
          b.name.trim() && /^[0-9 +()-]{0,25}$/.test(b.phone),
          "نام یا تلفن نامعتبر است.",
        );
        if (url === "seller")
          result = db.seller = { name: b.name.trim(), phone: b.phone };
        else {
          const id = db.buyers.length + 1,
            discount = (
              { retail: 0, shop: 5, bulk: 10 } as Record<string, number>
            )[b.tier];
          check(Number.isInteger(discount), "گروه مشتری معتبر نیست.");
          db.buyers.push({ ...b, id, discount });
          result = { id };
        }
      } else if (url === "parts") {
        const p = body as Part;
        check(
          /^[A-Z0-9][A-Z0-9._/-]{0,31}$/.test(p.sku) &&
            p.name &&
            p.brand &&
            Number.isInteger(p.price) &&
            p.price >= 1 &&
            p.price <= 1e9 &&
            Number.isInteger(p.stock) &&
            p.stock >= 0 &&
            p.stock <= 1e6 &&
            p.aliases.length <= 16 &&
            p.aliases.every((v) => v.length <= 96),
          "کد، تعداد، نام و قیمت را بررسی کنید.",
        );
        const pos = db.parts.findIndex((i) => i.sku === p.sku);
        check(
          p.version === (db.parts[pos]?.version ?? 0),
          "کد تکراری یا موجودی قدیمی است. صفحه را تازه کنید.",
        );
        const next = { ...p, version: p.version + 1 };
        if (pos < 0) db.parts.push(next);
        else db.parts[pos] = next;
        result = next;
      } else if (url === "match") {
        const m = body as { text: string; buyer_id: number };
        result = match(db, m.text, m.buyer_id, engine);
      } else if (url === "quotes") result = issue(db, body as Offer);
      else {
        const path = /^quotes\/(\d+)\/(sold|void)$/.exec(url);
        check(path, "این قابلیت فقط روی سرور ویرا در دسترس است.");
        result = change(db, +path[1], path[2] as "sold" | "void");
      }
      return { result, save: db };
    });
  };
}
