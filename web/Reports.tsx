import { useState } from "react";
import { BarChart3, Package, ClipboardList } from "lucide-react";
import { type Data, fa, date } from "./domain";
import { Product } from "./tools";
export function Reports({
  data,
  inventory,
  orders,
}: {
  data: Data;
  inventory: () => void;
  orders: () => void;
}) {
  const [days, range] = useState(7);
  const series = Array.from({ length: days }, (_, n) => ({
    day: new Date(Date.parse(data.today) - (days - n - 1) * 86400000)
      .toISOString()
      .slice(0, 10),
    sum: 0,
    count: 0,
  }));
  let amount = 0,
    discount = 0,
    count = 0;
  const top = new Map<string, number>();
  for (const q of data.docs) {
    if (!q.sold_at || q.status !== "sold") continue;
    const target = series.find((s) => s.day === q.sold_at!.slice(0, 10));
    if (!target) continue;
    target.sum += q.total;
    target.count++;
    amount += q.total;
    discount += q.discount;
    count++;
    for (const p of q.lines) top.set(p.sku, (top.get(p.sku) || 0) + p.qty);
  }
  const max = Math.max(1, ...series.map((s) => s.sum));
  const low = data.parts
    .filter((p) => p.stock <= 5)
    .sort((a, b) => a.stock - b.stock);
  const hot = [...top].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <div className="reports">
      <section className="card panel">
        <div className="between">
          <h2>
            <BarChart3 />
            فروش قطعی
          </h2>
          <select
            aria-label="دورهٔ گزارش"
            value={days}
            onChange={(e) => range(+e.target.value)}
          >
            <option value="7">۷ روز اخیر</option>
            <option value="30">۳۰ روز اخیر</option>
          </select>
        </div>
        <div className="stats">
          <div>
            مبلغ فروش{" "}
            <strong>
              {fa(amount)} <small>تومان</small>
            </strong>
          </div>
          <div>
            سفارش <strong>{fa(count)}</strong>
          </div>
          <div>
            تخفیف{" "}
            <strong>
              {fa(discount)} <small>تومان</small>
            </strong>
          </div>
        </div>
        <svg
          className="salesplot"
          role="img"
          aria-label="روند فروش روزانه"
          viewBox="0 0 900 126"
          preserveAspectRatio="none"
        >
          {[0, 1, 2, 3].map((i) => (
            <path
              key={i}
              d={`M0 ${120 - i * 38}H900`}
              stroke="#dde4e3"
              strokeDasharray="3 4"
            />
          ))}
          {series.map((s, i) => (
            <rect
              key={s.day}
              x={((i + 0.19) * 900) / days}
              y={119 - (110 * s.sum) / max}
              width={558 / days}
              height={1 + (110 * s.sum) / max}
              fill={i === days - 1 ? "#d9501e" : "#2d6368"}
            >
              <title>
                {date(s.day)} · {fa(s.sum)} تومان
              </title>
            </rect>
          ))}
        </svg>
        <div className="between" dir="ltr">
          <small>{date(series[0].day)}</small>
          <small>امروز</small>
        </div>
        <details>
          <summary>جزئیات روزانه</summary>
          {[...series].reverse().map((s) => (
            <div key={s.day} className="person">
              <span>{date(s.day)}</span>
              <small>{fa(s.count)} سفارش</small>
              <b>{fa(s.sum)} تومان</b>
            </div>
          ))}
        </details>
      </section>
      <div className="preferences">
        <section className="card panel">
          <h2>
            <ClipboardList />
            پرفروش‌ها
          </h2>
          {hot.map(([sku, n]) => {
            const p = data.parts.find((p) => p.sku === sku);
            return (
              p && (
                <div key={sku} className="person">
                  <Product p={p} />
                  <b>
                    {fa(n)} {p.unit}
                  </b>
                </div>
              )
            );
          })}
          {!hot.length && (
            <p className="hint">در این بازه فروش قطعی ثبت نشده است.</p>
          )}
          <button className="link" onClick={orders}>
            سوابق سفارش‌ها
          </button>
        </section>
        <section className="card panel">
          <h2>
            <Package />
            موجودی پنج واحد یا کمتر
          </h2>
          {low.slice(0, 6).map((p) => (
            <div key={p.sku} className="person">
              <Product p={p} />
              <b>
                {fa(p.stock)} {p.unit}
              </b>
            </div>
          ))}
          {!low.length && <p className="hint">کالایی با موجودی کم پیدا نشد.</p>}
          <button className="link" onClick={inventory}>
            مشاهدهٔ انبار
          </button>
        </section>
      </div>
    </div>
  );
}
