import { useState } from "react";
import { Clock3, ChevronLeft, Pencil, ArrowUpLeft } from "lucide-react";
import {
  type Data,
  type Part,
  type Quote,
  normalize,
  search,
  code,
  date,
  fa,
  due,
  expired,
  labels,
  tiers,
} from "./domain";
import { Product, SearchBox } from "./tools";
type Props = {
  locked: boolean;
  page: number;
  data: Data;
  view: (q: Quote) => void;
  edit: (p: Part) => void;
  choose: (id: number) => void;
};
export function Records({ page, data, view, edit, choose, locked }: Props) {
  const [filter, setFilter] = useState("");
  const [onlyDue, setDue] = useState(false);
  const pending = data.docs.filter((q) => due(q, data)).length;
  const visible = data.docs.filter(
    (q) =>
      (!onlyDue || due(q, data)) &&
      normalize(code(q) + q.buyer.name + q.buyer.phone).includes(
        normalize(filter),
      ),
  );
  const matches = search(data.parts, filter);
  const customers = data.buyers.filter((b) =>
    normalize(b.name + b.phone).includes(normalize(filter)),
  );
  return (
    <section className="card records">
      <div className="toolbar">
        <SearchBox value={filter} set={setFilter} />
        {page === 1 && (
          <button
            className={onlyDue ? "dark" : "outline"}
            aria-pressed={onlyDue}
            onClick={() => setDue(!onlyDue)}
          >
            <Clock3 />
            پیگیری امروز ({fa(pending)})
          </button>
        )}
      </div>
      {page === 1 &&
        visible.map((q) => (
          <button className="record" key={q.id} onClick={() => view(q)}>
            <b>
              <bdi dir="ltr">{code(q)}</bdi>
              <small>{date(q.created, true)}</small>
            </b>
            <span>{q.buyer.name}</span>
            <b>{fa(q.total)} ت</b>
            <span
              className={due(q, data) ? "bad" : q.status === "sold" ? "ok" : ""}
            >
              {expired(q)
                ? "منقضی"
                : due(q, data)
                  ? "نیاز به پیگیری"
                  : labels[q.status]}
            </span>
            <ChevronLeft />
          </button>
        ))}
      {page === 2 &&
        matches.map((p) => (
          <button
            className="record"
            key={p.sku}
            disabled={locked}
            onClick={() => edit(p)}
          >
            <Product p={p} />
            <span className={!p.stock ? "bad" : ""}>
              {fa(p.stock)} {p.unit}
            </span>
            <b>{fa(p.price)} ت</b>
            {!locked && <Pencil />}
          </button>
        ))}
      {page === 3 &&
        customers.map((b) => (
          <button className="record" key={b.id} onClick={() => choose(b.id)}>
            <b>
              {b.name}
              <small dir="ltr">{b.phone}</small>
            </b>
            <span>{tiers[b.tier]}</span>
            <span>{fa(b.discount)}٪ تخفیف</span>
            <span>انتخاب مشتری</span>
            <ArrowUpLeft />
          </button>
        ))}
      {![0, visible.length, matches.length, customers.length][page] && (
        <p className="empty">موردی پیدا نشد.</p>
      )}
    </section>
  );
}
