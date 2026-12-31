import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Clock3,
  CreditCard,
  Download,
  FileText,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { api, date, fa, downloadFile } from "./domain";
import { Feedback, type Session, useTask } from "./Portal";
import { Modal } from "./tools";
type Payment = {
  id: string;
  product: string;
  days: number;
  amount: number;
  gateway: string;
  state: "paid" | "cancelled" | "failed" | "starting" | "pending";
  created: string;
  paid_at: string | null;
  starts: string | null;
  ends: string | null;
  reference: string | null;
  url: string;
};
const statuses = {
  paid: "پرداخت موفق",
  cancelled: "لغو شده",
  failed: "ناموفق",
  pending: "در انتظار تأیید",
  starting: "در حال اتصال",
};
const day = 86400000;
function short(value: string) {
  return new Date(value).toLocaleDateString("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
function clock(value: string) {
  return new Date(value).toLocaleTimeString("fa-IR", {
    timeZone: "Asia/Tehran",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function Billing({
  session: s,
  name,
}: {
  session: Session;
  name: string;
}) {
  const u = s.account;
  const [plan, select] = useState(s.plans[0]);
  const [orders, setOrders] = useState<Payment[]>([]);
  const [popup, open] = useState<Payment>(),
    [agree, setAgree] = useState(false);
  const task = useTask();
  const key = useRef(crypto.randomUUID());
  const simulated = s.gateway === "test";
  const active = !u.expired;
  const start = Math.max(Date.parse(u.until_at), Date.parse(s.clock));
  const end = new Date(start + plan.days * day).toISOString();
  const left = Math.max(
    0,
    Math.ceil((Date.parse(u.until_at) - Date.parse(s.clock)) / day),
  );
  const monthly = s.plans[0].price;
  const [, quarter, year] = s.plans;
  const term = (id: string) => s.plans.find((p) => p.id === id)!.label;
  const reduction = (id: string) =>
    Math.max(
      0,
      id === "quarter"
        ? monthly * 3 - quarter.price
        : id === "year"
          ? monthly * 12 - year.price
          : 0,
    );
  async function load() {
    const items = await api<Payment[]>("billing");
    setOrders(items);
    return items;
  }
  useEffect(() => {
    void task.run(async () => {
      const items = await load();
      const id = location.hash.split("/")[1];
      if (id) open(items.find((p) => p.id === id));
    });
  }, []);
  function pick(id: string) {
    const next = s.plans.find((p) => p.id === id);
    if (next) {
      select(next);
      key.current = crypto.randomUUID();
      setAgree(false);
      task.setError("");
    }
  }
  async function startPayment() {
    const order = await api<Payment>("billing", {
      product: plan.id,
      key: key.current,
      expected: plan.price,
    });
    key.current = crypto.randomUUID();
    setAgree(false);
    if (order.url) {
      location.assign(order.url);
      return;
    }
    open(order);
    await load();
  }
  async function finish(action: string) {
    if (!popup) return;
    const p = await api<Payment>("billing/" + popup.id + "/" + action, {});
    open(p);
    await s.reload();
    await load();
  }
  function dismiss() {
    open(undefined);
    task.setError("");
    history.replaceState(null, "", "#billing");
  }
  function download(p: Payment) {
    void task.run(() =>
      downloadFile(
        "billing/" + p.id + "/pdf",
        "Veyra-" + p.id.slice(0, 12) + ".pdf",
      ),
    );
  }
  return (
    <div className="billing">
      {!popup && <Feedback {...task} />}
      <fieldset className="invoiceGrid" disabled={task.busy}>
        <div className="terms">
          <div className="subTop">
            <div>
              <span className={"signal " + (!active ? "stopped" : "")} />
              {!active
                ? "پایان اعتبار"
                : u.paid
                  ? "اشتراک فعال"
                  : "دورهٔ آزمایشی"}{" "}
              <i /> {name}
            </div>
            <strong>
              {active ? fa(left) + " روز باقی‌مانده" : "فقط خواندنی"}
            </strong>
          </div>
          <div className="termsBody">
            <h2>{u.paid ? "تمدید اشتراک ویرا" : "انتخاب دورهٔ اشتراک"}</h2>
            <p>
              یک فروشگاه، مدیر و پنج فروشنده. همهٔ دوره‌ها شامل فروش، مدیریت
              موجودی، گزارش‌ها و پیش‌فاکتور هستند.
            </p>
            <fieldset className="durations" aria-label="مدت اشتراک">
              {s.plans.map((t) => (
                <label
                  key={t.id}
                  className={plan.id === t.id ? "selected" : ""}
                >
                  <input
                    type="radio"
                    name="term"
                    value={t.id}
                    checked={plan.id === t.id}
                    onChange={() => pick(t.id)}
                  />
                  <span>
                    <strong>{t.label}</strong>
                    <small>{fa(t.days)} روز</small>
                  </span>
                  <span className="saving">
                    {reduction(t.id) > 0 &&
                      fa(reduction(t.id)) + " تومان صرفه‌جویی"}
                  </span>
                  <span className="termPrice">
                    <strong>{fa(t.price)}</strong> تومان
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="infoLine">
              <Clock3 />
              {active
                ? "اعتبار فعلی تا " +
                  short(u.until_at) +
                  " حفظ می‌شود. دورهٔ تازه از پایان آن شروع خواهد شد."
                : "اعتبار جدید بلافاصله بعد از تأیید پرداخت آغاز می‌شود."}
            </p>
          </div>
        </div>
        <section className="voucher">
          <div className="voucherHead">
            <FileText />
            <h2>خلاصهٔ خرید</h2>
            <span dir="ltr">V / PAY</span>
          </div>
          <div className="voucherBody">
            <div className="vrow">
              <span>دورهٔ {plan.label}</span>
              <b>{fa(plan.price + reduction(plan.id))}</b>
            </div>
            <div className="vrow">
              <span>تخفیف دوره</span>
              <b className="ok" dir="ltr">
                {reduction(plan.id) > 0 ? "−" : ""}
                {fa(reduction(plan.id))}
              </b>
            </div>
            <div className="vrow">
              <span>اعتبار تا</span>
              <b>{short(end)}</b>
            </div>
            <div className="vrow vtotal">
              <b>قابل پرداخت</b>
              <strong>
                {fa(plan.price)} <small>تومان</small>
              </strong>
            </div>
            {s.gateway === "off" ? (
              <p className="warning">
                درگاه پرداخت این سرویس فعال نشده است. با پشتیبانی فروشگاه تماس
                بگیرید.
              </p>
            ) : (
              <>
                <label className="accept">
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(e) => setAgree(e.target.checked)}
                  />
                  مبلغ و مدت اعتبار را بررسی کردم. تمدید خودکار نیست.
                </label>
                <button
                  className="primary block"
                  disabled={!agree}
                  onClick={() => task.run(startPayment)}
                >
                  <CreditCard />
                  {simulated ? "پرداخت آزمایشی" : "پرداخت با زرین‌پال"}
                  <ArrowLeft />
                </button>
                <small className="secure">
                  {simulated ? (
                    <>
                      <ShieldCheck />
                      شبیه‌ساز محلی · بدون انتقال وجه
                    </>
                  ) : (
                    <>
                      <LockKeyhole />
                      اطلاعات کارت فقط در درگاه وارد می‌شود
                    </>
                  )}
                </small>
              </>
            )}
          </div>
        </section>
      </fieldset>
      <section className="card ledger">
        <div className="cardtitle">
          <Wallet />
          <h2>سوابق پرداخت</h2>
          <div className="spacer" />
          <button
            className="link"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await s.reload();
                await load();
              })
            }
          >
            <RefreshCw />
            به‌روزرسانی
          </button>
        </div>
        {orders.length === 0 ? (
          <p className="noPayments">
            هنوز پرداختی ثبت نشده است. رسید هر خرید اینجا در دسترس خواهد بود.
          </p>
        ) : (
          orders.map((o) => (
            <div className="paymentRow" key={o.id}>
              <div>
                <b>{term(o.product)}</b>
                <small>
                  {date(o.created, true)} · {clock(o.created)}
                </small>
              </div>
              <b>{fa(o.amount)} ت</b>
              <span className={o.state === "paid" ? "ok" : ""}>
                {statuses[o.state]}
                {o.gateway === "test" && " · آزمایشی"}
              </span>
              <bdi dir="ltr">
                {o.reference ?? o.id.slice(0, 12).toUpperCase()}
              </bdi>
              <button
                className="link"
                onClick={() => {
                  task.setError("");
                  open(o);
                }}
              >
                جزئیات
              </button>
            </div>
          ))
        )}
      </section>
      {popup && (
        <Modal
          title={
            popup.state === "paid"
              ? "رسید خرید"
              : popup.gateway === "test"
                ? "درگاه آزمایشی ویرا"
                : "وضعیت پرداخت"
          }
          close={dismiss}
          busy={task.busy}
          error={task.error}
        >
          {popup.state === "paid" ? (
            <div className="paid">
              <CircleCheck />
              <h2>اشتراک با موفقیت فعال شد</h2>
            </div>
          ) : (
            <h3>{statuses[popup.state]}</h3>
          )}
          <div className="vrow">
            <span>دورهٔ {term(popup.product)}</span>
            <b>{fa(popup.amount)} تومان</b>
          </div>
          <div className="vrow">
            <span>شماره سفارش</span>
            <bdi dir="ltr">{popup.id.slice(0, 12).toUpperCase()}</bdi>
          </div>
          {popup.ends && (
            <div className="vrow">
              <span>پایان دوره</span>
              <b>
                {short(popup.ends)} · {clock(popup.ends)}
              </b>
            </div>
          )}
          {popup.reference && (
            <div className="vrow">
              <span>کد پیگیری</span>
              <bdi dir="ltr">{popup.reference}</bdi>
            </div>
          )}
          {simulated && (
            <p className="hint">
              این محیط جداگانه است. پولی از حساب بانکی شما کسر نمی‌شود.
            </p>
          )}
          {popup.state === "paid" ? (
            <button className="dark block" onClick={() => download(popup)}>
              <Download />
              دریافت رسید PDF
            </button>
          ) : popup.state === "pending" && simulated ? (
            <div className="actions">
              <button
                className="primary"
                onClick={() => task.run(() => finish("simulate/paid"))}
              >
                <Check />
                تأیید پرداخت
              </button>
              <button
                className="outline"
                onClick={() => task.run(() => finish("simulate/cancelled"))}
              >
                انصراف
              </button>
              <button
                className="outline"
                onClick={() => task.run(() => finish("simulate/failed"))}
              >
                شبیه‌سازی خطا
              </button>
            </div>
          ) : !simulated && ["pending", "cancelled"].includes(popup.state) ? (
            <>
              <p>
                اگر مبلغ کسر شده، قبل از پرداخت مجدد وضعیت را از بانک بررسی
                کنید.
              </p>
              <div className="actions">
                <button
                  className="dark"
                  onClick={() => task.run(() => finish("verify"))}
                >
                  بررسی وضعیت
                </button>
                {popup.url && (
                  <button
                    className="outline"
                    onClick={() => location.assign(popup.url)}
                  >
                    بازگشت به درگاه
                  </button>
                )}
              </div>
            </>
          ) : (
            <button
              className="outline"
              onClick={() => {
                pick(popup.product);
                dismiss();
              }}
            >
              بازگشت به خرید
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
