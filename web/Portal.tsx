import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  Check,
  LockKeyhole,
  Store,
  UserPlus,
  LogOut,
  Users,
} from "lucide-react";
import { api, fa, date, bindAccount } from "./domain";
import { Shopfront } from "./Shopfront";

export type Plan = { id: string; price: number; days: number; label: string };
export type User = {
  username: string;
  role: "owner" | "sales";
  shop: string;
  sector: string;
  expired: boolean;
  until_at: string;
  paid: number;
};
export type PortalData = {
  mode: "business";
  account: User | null;
  sectors: Record<string, string[]>;
  gateway: "test" | "off" | "zarinpal";
  plans: Plan[];
  trial: number;
  clock: string;
};
export type Session = PortalData & {
  account: User;
  reload: () => Promise<void>;
};
const reasons = (e: unknown) =>
  e instanceof TypeError
    ? "اتصال به سرور برقرار نشد. دوباره تلاش کنید."
    : e instanceof Error
      ? e.message
      : "خطایی رخ داد.";
export function useTask() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(reasons(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, error, busy, setError };
}
export function Feedback({ error, busy }: { error: string; busy: boolean }) {
  return error ? (
    <p role="alert" className="warning">
      {error}
    </p>
  ) : busy ? (
    <span className="waiting" role="status">
      در حال پردازش…
    </span>
  ) : null;
}
export function Brand() {
  return (
    <div className="logo" dir="ltr">
      <img src="/static/mark.svg" alt="" />
      VEYRA
    </div>
  );
}
export function Portal({ children }: { children: (s?: Session) => ReactNode }) {
  const [info, set] = useState<PortalData | { mode: "local" }>();
  const task = useTask();
  async function reload() {
    const p = await api<PortalData | { mode: "local" }>("session");
    if (p.mode === "business")
      bindAccount(p.account ? p.account.shop + "/" + p.account.username : "");
    set(p);
  }
  useEffect(() => {
    void task.run(reload);
  }, []);
  if (!info)
    return (
      <main className="start">
        <Feedback {...task} />
        {task.error && (
          <button className="outline" onClick={() => task.run(reload)}>
            تلاش دوباره
          </button>
        )}
      </main>
    );
  if (info.mode === "local") return children();
  if (!info.account) return <Entry info={info} reload={reload} />;
  return children({ ...info, account: info.account, reload });
}

function Password({
  name = "password",
  label = "رمز عبور",
  old = false,
}: {
  name?: string;
  label?: string;
  old?: boolean;
}) {
  const [visible, show] = useState(false);
  return (
    <label>
      {label}
      <span className="passbox">
        <input
          dir="ltr"
          type={visible ? "text" : "password"}
          name={name}
          required
          autoComplete={old ? "current-password" : "new-password"}
          minLength={10}
          maxLength={128}
          placeholder={old ? "" : "حداقل ۱۰ نویسه"}
        />
        <button
          type="button"
          aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  );
}
export function Secret({ value }: { value: string }) {
  const [copied, mark] = useState(false);
  return (
    <div className="secret">
      <code dir="ltr">{value}</code>
      <button
        className="icon"
        title="کپی کد"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            mark(true);
          } catch {
            const s = window.getSelection();
            const node = Array.from(document.querySelectorAll("code")).find(
              (el) => el.textContent === value,
            );
            if (node) s?.selectAllChildren(node);
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  );
}
function Recovery({ value, next }: { value: string; next: () => void }) {
  return (
    <section className="recovery">
      <KeyRound />
      <h2>کد بازیابی را نگه دارید</h2>
      <p>
        اگر رمز را فراموش کنید با این کد می‌توانید وارد شوید. این کد فقط همین‌جا
        نمایش داده می‌شود. آن را در جای امنی ذخیره کنید.
      </p>
      <Secret value={value} />
      <button className="dark block" onClick={next}>
        کد را ذخیره کردم
        <ArrowLeft />
      </button>
    </section>
  );
}
type Mode = "register" | "login" | "recover" | "join";
function Entry({
  info,
  reload,
}: {
  info: PortalData;
  reload: () => Promise<void>;
}) {
  const [mode, set] = useState<Mode>(
    location.hash.startsWith("#billing") || location.hash === "#login"
      ? "login"
      : "register",
  );
  const task = useTask();
  const [recovery, keep] = useState("");
  const [fees, list] = useState(false);
  const register = mode === "register";
  const login = mode === "login";
  function swap(m: Mode) {
    set(m);
    task.setError("");
    list(false);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    void task.run(async () => {
      const result = await api<{ recovery?: string }>("auth/" + mode, body);
      if (result.recovery) keep(result.recovery);
      else await reload();
    });
  }
  return (
    <div className="entryPage">
      <main className="entryForm">
        <div className="entryTop">
          <Brand />
          <button className="link" onClick={() => list(!fees)}>
            {fees ? "بازگشت" : "تعرفهٔ اشتراک"}
          </button>
        </div>
        <div className="signin">
          {fees ? (
            <>
              <h1>اشتراک ویرا</h1>
              <p>
                همهٔ امکانات برای یک فروشگاه با مدیر و پنج فروشنده. پرداخت هر
                دوره یک‌باره است.
              </p>
              {info.plans.map((t) => (
                <div className="person" key={t.id}>
                  <b>
                    {t.label} · {fa(t.days)} روز
                  </b>
                  <span>{fa(t.price)} تومان</span>
                </div>
              ))}
              <button className="dark block" onClick={() => list(false)}>
                ادامهٔ ثبت‌نام یا ورود
                <ArrowLeft />
              </button>
            </>
          ) : recovery ? (
            <>
              <Recovery value={recovery} next={() => task.run(reload)} />
              <Feedback {...task} />
            </>
          ) : (
            <>
              <div className="switcher">
                {(["register", "login"] as const).map((m) => (
                  <button
                    key={m}
                    aria-pressed={mode === m}
                    onClick={() => swap(m)}
                  >
                    {m === "login" ? "ورود" : "ثبت‌نام"}
                  </button>
                ))}
              </div>
              <h1>
                {
                  {
                    register: "فروشگاه‌تان را بسازید",
                    login: "ورود به فروشگاه",
                    recover: "بازیابی حساب",
                    join: "پیوستن به فروشگاه",
                  }[mode]
                }
              </h1>
              <p>
                {register
                  ? fa(info.trial) +
                    " روز با همهٔ امکانات کار کنید. شروع رایگان است."
                  : login
                    ? "با نام کاربری خودتان وارد شوید."
                    : mode === "join"
                      ? "با کد دعوت مدیر، حساب فروشندگی بسازید."
                      : "کد بازیابی ذخیره‌شده و یک رمز تازه وارد کنید."}
              </p>
              <form onSubmit={submit} key={mode}>
                <fieldset disabled={task.busy}>
                  {register && (
                    <div className="pair">
                      <label>
                        نام فروشگاه
                        <input
                          name="name"
                          autoComplete="organization"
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
                          {Object.entries(info.sectors).map(([v, d]) => (
                            <option key={v} value={v}>
                              {d[0]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <label>
                    نام کاربری
                    <input
                      dir="ltr"
                      name="username"
                      placeholder="حروف انگلیسی و عدد"
                      required
                      minLength={3}
                      maxLength={40}
                      pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,39}"
                      autoComplete="username"
                      autoCapitalize="none"
                    />
                  </label>
                  {!register && !login && (
                    <label>
                      {mode === "join" ? "کد دعوت" : "کد بازیابی"}
                      <input
                        name="code"
                        dir="ltr"
                        required
                        autoComplete="off"
                        minLength={16}
                      />
                    </label>
                  )}
                  <Password
                    old={login}
                    label={login ? "رمز عبور" : "رمز عبور جدید"}
                  />
                  {login && (
                    <button
                      type="button"
                      className="link recoverLink"
                      onClick={() => swap("recover")}
                    >
                      رمزم را فراموش کردم
                    </button>
                  )}
                  <Feedback {...task} />
                  <button className="primary block" type="submit">
                    {
                      {
                        register: "ساخت فروشگاه",
                        login: "ورود به حساب",
                        recover: "تغییر رمز",
                        join: "پیوستن به تیم",
                      }[mode]
                    }{" "}
                    <ArrowLeft />
                  </button>
                </fieldset>
              </form>
              <button
                className="join"
                onClick={() =>
                  swap(mode === "join" || mode === "recover" ? "login" : "join")
                }
              >
                <Users />
                {mode === "join" || mode === "recover"
                  ? "بازگشت به ورود"
                  : "از مدیر فروشگاه کد دعوت دارم"}
              </button>
            </>
          )}
        </div>
        <small className="entryFoot">
          <LockKeyhole />
          {info.gateway === "test"
            ? "محیط آزمایشی · پرداخت واقعی انجام نمی‌شود"
            : "ویرا · مدیریت فروش و موجودی"}
        </small>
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
    </div>
  );
}
type Team = {
  people: { username: string; role: string; enabled: number }[];
  pending: boolean;
};
export function Account({
  session,
  edit,
  bill,
  name,
}: {
  session: Session;
  edit: () => void;
  bill: () => void;
  name: string;
}) {
  const { account: u } = session,
    owner = u.role === "owner";
  const [team, setTeam] = useState<Team>(),
    [invite, setInvite] = useState(""),
    [recovery, keep] = useState("");
  const task = useTask();
  async function load() {
    setTeam(await api<Team>("account/team"));
  }
  useEffect(() => {
    if (owner) void task.run(load);
  }, []);
  function code(action: string) {
    void task.run(async () => {
      const r = await api<{ code: string }>("account/invite/" + action, {});
      setInvite(r.code);
      await load();
    });
  }
  return (
    <>
      <Feedback {...task} />
      <fieldset className="preferences" disabled={task.busy}>
        <div>
          <section className="card panel">
            <h2>
              <Store />
              {name}
            </h2>
            <div className="person">
              <span>زمینهٔ فعالیت</span>
              <strong>{session.sectors[u.sector][0]}</strong>
            </div>
            <div className="person">
              <span>کاربر {owner ? "مدیر" : "فروشنده"}</span>
              <bdi>{u.username}</bdi>
            </div>
            {owner && (
              <div className="person">
                <span>اعتبار تا {date(u.until_at, true)}</span>
                <button className="link" onClick={bill}>
                  مدیریت اشتراک
                </button>
              </div>
            )}
            <div className="actions">
              {owner && (
                <button className="outline" onClick={edit} disabled={u.expired}>
                  ویرایش فروشگاه
                </button>
              )}
              <button
                className="outline"
                onClick={() =>
                  task.run(async () => {
                    await api("auth/logout", {});
                    Object.keys(sessionStorage)
                      .filter((k) => k.startsWith("veyra-"))
                      .forEach((k) => sessionStorage.removeItem(k));
                    bindAccount("");
                    location.hash = "login";
                    location.reload();
                  })
                }
              >
                <LogOut />
                خروج از حساب
              </button>
            </div>
          </section>
          <section className="card panel">
            <h2>
              <KeyRound />
              امنیت حساب
            </h2>
            {recovery ? (
              <Recovery value={recovery} next={() => keep("")} />
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const body = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  void task.run(async () => {
                    keep(
                      (
                        await api<{ recovery: string }>(
                          "account/password",
                          body,
                        )
                      ).recovery,
                    );
                  });
                }}
              >
                <Password name="current" label="رمز فعلی" old />
                <Password name="new" label="رمز جدید" />
                <p className="hint">
                  با تغییر رمز، نشست‌های دیگر بسته و کد بازیابی جایگزین می‌شود.
                </p>
                <button className="dark">تغییر رمز عبور</button>
              </form>
            )}
          </section>
        </div>
        {owner && (
          <section className="card panel">
            <h2>
              <Users />
              همکاران فروشگاه
            </h2>
            <p className="hint">
              تا پنج فروشنده می‌توانند مشتری بسازند، موجودی را ببینند و فروش ثبت
              کنند. تعریف کالا، قیمت‌گذاری و خرید اشتراک در اختیار مدیر است.
            </p>
            {team?.people.map((p) => (
              <div key={p.username} className="person">
                <bdi>{p.username}</bdi>
                <span>
                  {p.role === "owner"
                    ? "مدیر"
                    : p.enabled
                      ? "فروشنده"
                      : "غیرفعال"}
                </span>
                {p.role !== "owner" && (
                  <button
                    className="link"
                    onClick={() =>
                      task.run(async () => {
                        await api(
                          "account/team/" +
                            p.username +
                            "/" +
                            (p.enabled ? "disable" : "enable"),
                          {},
                        );
                        await load();
                      })
                    }
                  >
                    {p.enabled ? "قطع دسترسی" : "فعال‌سازی"}
                  </button>
                )}
              </div>
            ))}
            <button
              className="dark"
              disabled={u.expired}
              onClick={() => code("create")}
            >
              <UserPlus />
              {team?.pending ? "جایگزینی کد دعوت" : "ساخت کد دعوت"}
            </button>
            {team?.pending && (
              <>
                <p className="hint">
                  کد یک‌بارمصرف تا ۲۴ ساعت معتبر است. همکار شما می‌تواند از صفحهٔ
                  ورود به تیم بپیوندد.
                </p>
                {invite && <Secret value={invite} />}
                <button className="danger" onClick={() => code("revoke")}>
                  لغو دعوت
                </button>
              </>
            )}
          </section>
        )}
      </fieldset>
    </>
  );
}
