export type Part = {
  sku: string;
  name: string;
  unit: string;
  brand: string;
  option1?: string | null;
  option2?: string | null;
  kind: string;
  price: number;
  stock: number;
  version: number;
  aliases: string[];
};
export type Buyer = {
  id: number;
  name: string;
  phone: string;
  tier: string;
  discount: number;
};
export type Row = {
  source: string;
  sku: string | null;
  qty: number | null;
  issue: string;
  options: string[];
};
export type Quote = {
  id: number;
  buyer_id: number;
  buyer: Omit<Buyer, "id" | "discount">;
  status: "open" | "void" | "sold";
  sold_at: string | null;
  created: string;
  expires: string;
  due: string;
  lines: (Omit<Part, "stock" | "version" | "aliases"> & { qty: number })[];
  subtotal: number;
  discount: number;
  total: number;
};
export type Data = {
  database: string;
  seller: { name: string; phone: string };
  today: string;
  sample: boolean;
  example: string;
  parts: Part[];
  buyers: Buyer[];
  docs: Quote[];
  voice: boolean;
};
export const tiers: Record<string, string> = {
  retail: "عادی",
  shop: "همکار",
  bulk: "عمده",
};
export const kinds: Record<string, string> = {
  other: "سایر کالاها",
  pad: "لنت",
  filter: "فیلتر",
  plug: "شمع",
  disc: "دیسک",
  belt: "تسمه",
};
export const labels = {
  open: "در انتظار تأیید",
  sold: "ثبت نهایی",
  void: "باطل‌شده",
};
export const fa = (v: number) => v.toLocaleString("fa-IR");
export const num = (v: string) =>
  v.replace(/[۰-۹٠-٩]/g, (s) => String(s.charCodeAt(0) % 16));
export const normalize = (v: string) =>
  num(v)
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\s‌\-]/g, "")
    .toLowerCase();
export const code = (q: Quote) => "V-" + String(q.id).padStart(5, "0");
export const date = (v: string, full = false) =>
  new Date(v).toLocaleDateString("fa-IR", {
    timeZone: "Asia/Tehran",
    day: "numeric",
    month: "long",
    ...(full ? { weekday: "long", year: "numeric" } : {}),
  });
export const expired = (q: Quote) =>
  q.status === "open" && Date.parse(q.expires) <= Date.now();
export const due = (q: Quote, data: Data) =>
  q.status === "open" && q.due <= data.today;
export const line = (p: Part, qty: number | null = 1): Row => ({
  source: p.name,
  sku: p.sku,
  qty,
  options: [p.sku],
  issue: "",
});
export function search(parts: Part[], query: string) {
  const key = normalize(query);
  return parts.filter((p) =>
    [title(p), p.brand, p.sku, ...p.aliases].some((s) =>
      normalize(s).includes(key),
    ),
  );
}
export function title(p: Pick<Part, "name" | "option1" | "option2">) {
  return [p.name, p.option1, p.option2].filter(Boolean).join(" ");
}
let deviceAPI: ((url: string, body?: unknown) => Promise<unknown>) | undefined;
let devicePrint: ((q: Quote) => Promise<void>) | undefined;
export function bindDevice(api: typeof deviceAPI, print: typeof devicePrint) {
  deviceAPI = api;
  devicePrint = print;
}
let identity = "";
export function bindAccount(user: string) {
  identity = user;
}
export async function api<T>(url: string, body?: unknown): Promise<T> {
  if (deviceAPI) return deviceAPI(url, body) as Promise<T>;
  const binary = body instanceof Blob;
  const r = await fetch("/api/" + url, {
    headers: {
      "X-Veyra": "desk",
      ...(identity ? { "X-Veyra-Context": identity } : {}),
      "Content-Type": binary ? "application/octet-stream" : "application/json",
    },
    method: body === undefined ? "GET" : "POST",
    body: binary ? body : JSON.stringify(body),
  });
  if (r.status === 401 && identity && !url.startsWith("auth/")) {
    location.hash = "login";
    location.reload();
  }
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).detail ||
        "عملیات انجام نشد. دوباره تلاش کنید.",
    );
  return (url.endsWith("/pdf") ? r.blob() : r.json()) as Promise<T>;
}
export async function download(q: Quote) {
  if (devicePrint) return devicePrint(q);
  return downloadFile("quotes/" + q.id + "/pdf", code(q) + ".pdf");
}
export async function downloadFile(endpoint: string, filename: string) {
  const url = URL.createObjectURL(await api<Blob>(endpoint));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
