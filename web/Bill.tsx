import { title } from "./domain";
import {
  FileText,
  TriangleAlert,
  ChevronLeft,
  Minus,
  Plus,
  Trash2,
  Package,
  Copy,
  Clock3,
  ArrowLeft,
} from "lucide-react";
import { type Part, type Row, fa, num } from "./domain";
import { Product } from "./tools";

function clarification(
  rows: Row[],
  bySku: Map<string, Part>,
  problems: string[],
) {
  const questions = rows.flatMap((row, i) => {
    if (!problems[i]) return [];
    const p = bySku.get(row.sku ?? "");
    if (p) {
      if (!row.qty) return [title(p) + " چند " + p.unit + " لازم دارید؟"];
      if (row.qty > p.stock)
        return [
          title(p) +
            " فقط " +
            fa(p.stock) +
            " " +
            p.unit +
            " موجود است. تعداد را تغییر می‌دهید؟",
        ];
      return ["تعداد نهایی " + title(p) + " را می‌فرمایید؟"];
    }
    const options = row.options
      .map((k) => bySku.get(k))
      .filter((p) => !!p)
      .map((p) => title(p) + " " + p.brand);
    return [
      "برای «" +
        row.source +
        "» " +
        (options.length
          ? "کدام مدل را می‌خواهید؟ " + options.join(" یا ")
          : "کد یا مشخصات دقیق را می‌فرستید؟"),
    ];
  });
  return ["سلام، برای تکمیل سفارش", ...questions].join("\n");
}
type Props = {
  rows: Row[];
  bySku: Map<string, Part>;
  percent: number;
  readOnly: boolean;
  dirty: boolean;
  buyer: boolean;
  savedQuote: boolean;
  picker: (i?: number) => void;
  update: (rows: Row[]) => void;
  issue: () => void;
  restore: () => void;
  copy: (message: string) => void;
};
export function Bill({
  rows,
  bySku,
  percent,
  readOnly,
  dirty,
  buyer,
  savedQuote,
  picker,
  update,
  issue,
  restore,
  copy,
}: Props) {
  const totals = rows.map(
    (r) => (bySku.get(r.sku ?? "")?.price || 0) * (r.qty || 0),
  );
  const total = totals.reduce((a, b) => a + b, 0);
  const discount = Math.floor((total * percent) / 100);
  const problems = rows.map((r) => {
    const p = bySku.get(r.sku ?? "");
    if (!p) return r.issue || "انتخاب کالا";
    if (!r.qty || r.qty < 1 || r.qty > 9999) return "تعداد لازم است";
    if (r.qty > p.stock) return "کسری موجودی";
    if (rows.some((o) => o !== r && r.sku === o.sku)) return "کد تکراری";
    return "";
  });
  const blocked = problems.some(Boolean);
  function qty(i: number, n: number) {
    update(rows.map((r, j) => (i === j ? { ...r, qty: n || null } : r)));
  }
  return (
    <section className="card paper">
      <div className="cardtitle">
        <FileText />
        <h2>پیش‌فاکتور</h2>
        <span className="count">{fa(rows.length)} قلم</span>
        <div className="spacer" />
        <span className="muted">مبالغ به تومان</span>
      </div>
      <div className="grid th">
        <span>شرح کالا</span>
        <span>موجودی</span>
        <span>تعداد</span>
        <span>فی واحد</span>
        <span>مبلغ کل</span>
        <span />
      </div>
      {rows.map((r, i) => {
        const p = bySku.get(r.sku ?? "");
        return (
          <div key={i} className={"grid item" + (problems[i] ? " issue" : "")}>
            <button
              className="part"
              onClick={() => picker(i)}
              title="تغییر کالا"
            >
              {p ? (
                <Product p={p} />
              ) : (
                <div className="unknown">
                  <TriangleAlert />
                  {r.source}
                </div>
              )}
              {problems[i] ? (
                <small className="bad">
                  {problems[i]} <ChevronLeft />
                </small>
              ) : null}
            </button>
            <span className={"stock" + (problems[i] ? " low" : "")}>
              {p ? (
                <>
                  <i />
                  {fa(p.stock)} {p.unit}
                </>
              ) : (
                "—"
              )}
            </span>
            <div className="qty" dir="ltr">
              <button
                aria-label={"کاهش " + (i + 1)}
                disabled={(r.qty ?? 0) < 2}
                onClick={() => qty(i, (r.qty || 0) - 1)}
              >
                <Minus />
              </button>
              <input
                aria-label={"تعداد ردیف " + (i + 1)}
                inputMode="numeric"
                placeholder="؟"
                value={r.qty ? fa(r.qty).replaceAll("٬", "") : ""}
                onChange={(e) => {
                  const s = num(e.target.value);
                  if (/^\d{0,4}$/.test(s)) qty(i, Number(s));
                }}
              />
              <button
                aria-label={"افزایش " + (i + 1)}
                disabled={r.qty === 9999}
                onClick={() => qty(i, (r.qty || 0) + 1)}
              >
                <Plus />
              </button>
            </div>
            <span className="unit">{p ? fa(p.price) : "—"}</span>
            <b className="amount">{totals[i] ? fa(totals[i]) : "—"}</b>
            <button
              className="icon remove"
              aria-label={"حذف ردیف " + (i + 1)}
              onClick={() => update(rows.filter((_, j) => i !== j))}
            >
              <Trash2 />
            </button>
          </div>
        );
      })}
      {!rows.length && (
        <div className="empty">
          <Package />
          درخواست مشتری را بررسی کنید یا کالا را از انبار اضافه کنید.
        </div>
      )}
      <button
        disabled={rows.length >= 60}
        className="add"
        onClick={() => picker()}
      >
        <Plus />
        افزودن کالا
      </button>
      <div className="bottom">
        {(dirty || blocked || (!buyer && rows.length > 0)) && (
          <p className="warning" role="status">
            {!buyer
              ? "ابتدا یک مشتری بسازید."
              : dirty
                ? "متن تغییر کرده. سفارش را دوباره بررسی کنید یا متن را برگردانید."
                : "پیش از صدور، ردیف‌های علامت‌دار را اصلاح کنید."}
            {dirty && (
              <button className="link" onClick={restore}>
                برگرداندن متن
              </button>
            )}
            {!dirty && blocked && (
              <button
                className="link"
                onClick={() => copy(clarification(rows, bySku, problems))}
              >
                <Copy />
                کپی پرسش برای مشتری
              </button>
            )}
          </p>
        )}
        <div className="sums">
          <div>
            <span>جمع اقلام</span>
            <b>{fa(total)}</b>
          </div>
          <div className="deduct">
            <span>تخفیف مشتری ({fa(percent)}٪)</span>
            <b dir="ltr">−{fa(discount)}</b>
          </div>
          <div className="pay">
            <strong>مبلغ نهایی</strong>
            <strong>
              {fa(total - discount)} <small>تومان</small>
            </strong>
          </div>
        </div>
        <div className="billActions">
          <div>
            <Clock3 />
            اعتبار قیمت ۴۸ ساعت
          </div>
          <button
            className="primary"
            disabled={readOnly || dirty || blocked || !buyer || !rows.length}
            onClick={issue}
          >
            {savedQuote ? "مشاهده پیش‌فاکتور" : "صدور پیش‌فاکتور"}
            <ArrowLeft />
          </button>
        </div>
      </div>
    </section>
  );
}
