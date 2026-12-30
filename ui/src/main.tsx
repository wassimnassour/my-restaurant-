import { MenuGrid, foodImage } from "./MenuGrid";
import { Customize } from "./Customize";
import { QRCodeSVG } from "qrcode.react";
import { Catalog, Stock } from "./Management";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  ShoppingBasket,
  ChefHat,
  ReceiptText,
  LogOut,
  Plus,
  Minus,
  X,
  Pause,
  Menu,
  Utensils,
  Package,
  Wallet,
  Users,
  ChartColumn,
  ScrollText,
  Settings,
  Printer,
} from "lucide-react";
import "./style.css";
type Data = Record<string, any>;
const fr = {
  cash: "Caisse",
  kitchen: "Cuisine",
  tickets: "Tickets",
  menu: "Carte",
  stock: "Stock",
  members: "Fidélité",
  close: "Clôture",
  reports: "Rapports",
  audit: "Journal",
  settings: "Équipe",
};
const icons = [
  ShoppingBasket,
  ChefHat,
  ReceiptText,
  Utensils,
  Package,
  Users,
  Wallet,
  ChartColumn,
  ScrollText,
  Settings,
];
const money = (n: number) => (n / 100).toFixed(2).replace(".", ",") + " DH",
  cents = (v: any) => Math.round(Number(v) * 100),
  ticket = (n) => "#" + String(n).padStart(3, "0"),
  date = (v) =>
    new Date(v).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" }),
  uuid = () =>
    crypto.randomUUID?.() ||
    [4, 2, 2, 2, 6]
      .map((n) =>
        Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join(""),
      )
      .join("-");
const blank = () => ({
  id: uuid(),
  version: 0,
  lines: [],
  channel: "À emporter",
  table: "",
  name: "",
});
let busy = false,
  state: Data = {},
  range = { from: "", to: "", shift: "0" },
  serial = 0;
function Field({
  name,
  label,
  type = "text",
  value = "",
  required = true,
}: any) {
  return (
    <label>
      {label}
      <input {...{ name, type, required }} step="any" defaultValue={value} />
    </label>
  );
}
function RewardEditor({ shop, submit }) {
  const [percentage, setPercentage] = useState(!!shop.percent);
  const [threshold, setThreshold] = useState(String(shop.threshold));
  const [percent, setPercent] = useState(String(shop.percent || 50));
  return (
    <article>
      <h2>Récompense</h2>
      <button
        onClick={() => {
          setPercentage(true);
          setThreshold("500");
          setPercent("50");
        }}
      >
        500 pts → 50 %
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          submit({
            version: shop.version,
            rate: Number(data.get("rate")),
            threshold: +threshold,
            minimum: cents(data.get("minimum")),
            percent: percentage ? +percent : 0,
            discount: percentage ? shop.discount : cents(data.get("discount")),
          });
        }}
      >
        <Field
          name="rate"
          type="number"
          label="Points par DH"
          value={shop.rate}
        />
        <label>
          Seuil en points
          <input
            required
            min="1"
            type="number"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
        <label>
          Type de remise
          <select
            value={percentage ? "percent" : "fixed"}
            onChange={(e) => setPercentage(e.target.value === "percent")}
          >
            <option value="fixed">Montant fixe en DH</option>
            <option value="percent">Pourcentage du panier</option>
          </select>
        </label>
        {percentage ? (
          <label>
            Remise (%)
            <input
              required
              type="number"
              min="1"
              max="100"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
          </label>
        ) : (
          <Field
            name="discount"
            type="number"
            label="Remise (DH)"
            value={shop.discount / 100}
          />
        )}
        <Field
          name="minimum"
          type="number"
          label="Minimum (DH)"
          value={shop.minimum / 100}
        />
        <button className="primary">Enregistrer</button>
      </form>
    </article>
  );
}
const locale = document.documentElement.lang;
document.documentElement.dir = locale.startsWith("ar") ? "rtl" : "ltr";
function App() {
  const [s, set] = useState<Data>({}),
    [error, err] = useState(""),
    [offline, off] = useState(false),
    [page, go] = useState("cash"),
    [modal, show] = useState<any>(null),
    [cart, update] = useState<Data>(blank),
    [received, receive] = useState(""),
    [paper, print] = useState<any>(),
    [filter, filterBy] = useState<Data>({}),
    [drawer, toggle] = useState(false);
  const owner = s.role === "OWNER",
    cook = s.role === "COOK",
    shop = s.shop,
    menu = shop?.menu || [],
    pending = localStorage.pending && JSON.parse(localStorage.pending);
  function save(c) {
    localStorage["cart." + state.login] = JSON.stringify(c);
    update(c);
  }
  async function refresh() {
    const seq = ++serial;
    try {
      const res = await fetch("/api?" + new URLSearchParams(range), {
        signal: AbortSignal.timeout(6000),
      });
      const data = await res.json();
      if (seq !== serial) return;
      if (!res.ok) throw Error();
      if (data.login !== state.login) {
        print(null);
        err("");
        filterBy({});
        range = { from: "", to: "", shift: "0" };
        show(null);
        go(data.role === "COOK" ? "kitchen" : "cash");
        update(
          JSON.parse(localStorage["cart." + data.login] || "null") || blank(),
        );
      }
      state = data;
      set(data);
      off(false);
    } catch {
      off(true);
    }
  }
  useEffect(() => {
    refresh();
    let timer = setInterval(() => {
      if (!busy) refresh();
    }, 2000);
    return () => clearInterval(timer);
  }, []);
  async function post(
    op: string,
    body: Data = {},
    retry = false,
  ): Promise<any> {
    const durable = ![
      "login",
      "setup",
      "logout",
      "staff",
      "lookup",
      "quote",
      "recover",
    ].includes(op);
    if (offline && durable)
      throw Error("Serveur déconnecté. Réessayez après reconnexion.");
    if (durable && !retry && localStorage.pending)
      throw Error("Vérifiez la dernière opération.");
    if (durable)
      localStorage.pending = JSON.stringify({ op, body, actor: state.login });
    let res;
    try {
      res = await fetch("/api/" + op, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": state.csrf,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      off(true);
      throw Error("Connexion interrompue. Vérifiez le résultat.");
    }
    const data = await res.json().catch(() => ({}));
    if (
      durable &&
      res.status < 500 &&
      (res.status !== 403 || data.error) &&
      (data.error || Object.keys(data).length)
    )
      delete localStorage.pending;
    if (op === "pay" && !res.ok) show(null);
    if (
      !res.ok ||
      (!Object.keys(data).length &&
        !["recover", "logout", "login", "setup"].includes(op))
    )
      throw Error(
        data.error || "Session expirée ou accès refusé. Reconnectez-vous.",
      );
    return data;
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    err("");
    try {
      await fn();
    } catch (e: any) {
      err(e.message);
    } finally {
      busy = false;
      await refresh();
    }
  }
  function act(op, b: Data = {}, done = (r: any) => show(null)) {
    return run(async () => done(await post(op, { ...b, key: uuid() })));
  }
  function form(fn, children) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fn(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        {children}
      </form>
    );
  }
  function finish(q) {
    save(blank());
    show({ receipt: q, original: true });
  }
  function reconcile() {
    run(async () => {
      const { op, body } = pending;
      let r = await post("recover", { key: body.key });
      if (!Object.keys(r).length) {
        if (
          !confirm(
            "Aucun résultat trouvé. Renvoyer la même opération au serveur sans refaire le débit carte ?",
          )
        )
          return;
        r = await post(op, body, true);
      }
      delete localStorage.pending;
      if (op === "pay") finish(r);
      else if (op === "draft") {
        save({ ...body, version: body.version + 1 });
        show(null);
      } else show(null);
    });
  }
  function draft(hold = "") {
    run(async () => {
      const body = { ...cart, name: hold, key: uuid() };
      await post("draft", body);
      const next = { ...cart, version: cart.version + 1, name: hold };
      save(hold ? blank() : next);
      if (hold) {
        show(null);
        return;
      }
      receive("");
      show({ quote: await post("quote", next) });
    });
  }
  function change(i, patch) {
    save({
      ...cart,
      lines: cart.lines
        .map((l, j) => (j === i ? { ...l, ...patch } : l))
        .filter((l) => l.qty > 0),
    });
  }
  function configure(next) {
    if (modal.index != null) change(modal.index, next);
    else save({ ...cart, lines: [...cart.lines, next] });
    show(null);
  }
  const product = (l) => menu.find((p) => p.id === l.id),
    cost = (l) =>
      ((product(l)?.price || 0) +
        (product(l)?.groups || [])
          .flatMap((g) => g.choices)
          .reduce(
            (a, c) => a + (l.options?.includes(c.name) ? c.price : 0),
            0,
          )) *
      l.qty;
  const reward = shop?.percent
    ? shop.percent + " %"
    : money(shop?.discount || 0);
  function findMember(value) {
    const query = value.trim();
    return run(async () => {
      try {
        const person = await post("lookup", { query });
        show({ person });
      } catch (e: any) {
        if (e.message !== "Membre introuvable" || /^s/i.test(query)) throw e;
        show({ loyalty: true, phone: query });
      }
    });
  }
  function cash() {
    return (
      <div className="grid lg:grid-cols-[1fr_355px] xl:grid-cols-[1fr_400px] gap-5">
        <MenuGrid
          menu={menu}
          cart={cart}
          onSelect={(p) => show({ configure: p.id })}
          onHold={() => show({ held: true })}
          cartsCount={s.carts.length}
          shift={s.shift}
          openShift={
            <article>
              <h2>Ouvrir la caisse</h2>
              {form(
                (v) => act("open", { amount: cents(v.amount) }),
                <>
                  <Field
                    label="Fond de caisse (DH)"
                    name="amount"
                    type="number"
                  />
                  <button className="primary">Ouvrir</button>
                </>,
              )}
            </article>
          }
        />
        <article className="flex flex-col lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)] xl:h-[calc(100dvh-3rem)]">
          <div className="between">
            <h2>
              Commande{" "}
              <span className="text-sm rounded-full px-2 py-1 bg-lime-100">
                {cart.lines.reduce((n, l) => n + l.qty, 0)}
              </span>
            </h2>
            <button
              disabled={!cart.lines.length}
              onClick={() => show({ hold: true })}
            >
              <Pause size={16} />
              Garder
            </button>
          </div>
          <div className="row">
            {["À emporter", "Terrasse"].map((channel) => (
              <button
                className={"flex-1 " + (cart.channel === channel ? "dark" : "")}
                key={channel}
                onClick={() => save({ ...cart, channel, table: "" })}
              >
                {channel}
              </button>
            ))}
          </div>
          {cart.channel === "Terrasse" && (
            <input
              placeholder="N° de table"
              value={cart.table}
              onChange={(e) => save({ ...cart, table: e.target.value })}
            />
          )}
          <div className="flex-1 overflow-auto min-h-0">
            {!cart.lines.length && (
              <div className="text-center py-10 text-gray-500">
                <ShoppingBasket className="mx-auto mb-3" size={36} />
                Touchez un produit pour commencer
              </div>
            )}
            {cart.lines.map((l, i) => {
              const item = product(l),
                photo = item && foodImage(item);
              return (
                <div
                  key={i}
                  className="border-b border-stone-200 py-3 space-y-2"
                >
                  <button
                    disabled={!item}
                    onClick={() => show({ configure: l.id, index: i })}
                    aria-label={"Modifier " + (item?.name || "Retiré")}
                    className="w-full items-start justify-start text-left p-0 border-none gap-3"
                  >
                    {photo && (
                      <img
                        src={photo}
                        alt=""
                        className="size-14 rounded-xl object-cover"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-1 font-bold">
                        <span>{item?.name || "Retiré"}</span>
                        <span className="whitespace-nowrap">
                          {money(cost(l))}
                        </span>
                      </span>
                      {l.options?.length > 0 && (
                        <span className="block text-sm text-stone-600">
                          {l.options.join(" · ")}
                        </span>
                      )}
                      {l.note && (
                        <span className="block text-sm text-amber-900 break-words">
                          {l.note}
                        </span>
                      )}
                      <span className="text-xs font-bold text-green-800 underline underline-offset-2">
                        Modifier
                      </span>
                    </span>
                  </button>
                  <div className="between">
                    <div className="flex items-center bg-stone-100 rounded-full">
                      <button
                        className="rounded-full size-12 border-none bg-transparent"
                        aria-label="Moins"
                        onClick={() => change(i, { qty: l.qty - 1 })}
                      >
                        <Minus size={18} />
                      </button>
                      <b className="min-w-7 text-center">{l.qty}</b>
                      <button
                        className="rounded-full size-12 border-none bg-transparent"
                        aria-label="Plus"
                        disabled={
                          !item || l.qty >= Math.min(99, item.left ?? 99)
                        }
                        onClick={() => change(i, { qty: l.qty + 1 })}
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                    <button
                      aria-label="Retirer"
                      className="size-12 border-none rounded-full bg-stone-50"
                      onClick={() => change(i, { qty: 0 })}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {cart.member ? (
            <button onClick={() => show({ loyalty: true })}>
              <Users />
              {cart.label + (cart.redeem ? " · −" + reward : "")}
            </button>
          ) : (
            <form
              key={cart.id}
              className="flex gap-1 space-y-0"
              onSubmit={(e) => {
                e.preventDefault();
                findMember(new FormData(e.currentTarget).get("query"));
              }}
            >
              <button
                type="button"
                aria-label="Associer un membre"
                title="Carte ou inscription"
                onClick={() => show({ loyalty: true })}
              >
                <Users />
              </button>
              <input
                type="tel"
                name="query"
                aria-label="Téléphone fidélité"
                placeholder="Téléphone fidélité"
                required
                autoComplete="off"
              />
              <button className="dark" aria-label="Chercher le numéro">
                <Search />
              </button>
            </form>
          )}
          <div className="between">
            <button
              onClick={() => {
                if (confirm("Vider le panier actuel ?")) save(blank());
              }}
            >
              Vider
            </button>
            <h2>{money(cart.lines.reduce((v, l) => v + cost(l), 0))}</h2>
          </div>
          <button
            className="primary text-xl min-h-16"
            disabled={!s.shift || offline || !cart.lines.length || !!pending}
            onClick={() => draft()}
          >
            Encaisser
          </button>
        </article>
      </div>
    );
  }
  function items(q, kitchen = false, station = "") {
    return q.lines
      .filter((l) => !station || l.stations.includes(station))
      .map((l, i) => (
        <div key={i} className="my-2">
          <div className="between">
            <strong>
              {l.qty} × {l.name}
            </strong>
            {!kitchen && money(l.qty * l.price)}
          </div>
          {l.options?.join(", ")} {l.parts?.join(", ")}
          {l.note && <div className="warn font-bold">{l.note}</div>}
        </div>
      ));
  }
  function kitchen() {
    return (
      <>
        <h1>Cuisine · {s.board.length}</h1>
        <div className="gridcards mt-4">
          {s.board.map((q) => {
            const w = q.work,
              min = Math.floor((Date.now() - Date.parse(q.at)) / 60000);
            return (
              <article key={q.id}>
                <div className="between">
                  <h1>{ticket(q.num)}</h1>
                  <b className={min >= s.delay ? "warn" : ""}>
                    {min >= s.delay ? "En retard · " : ""}
                    {min} min
                  </b>
                </div>
                {q.channel} {q.table}
                {["Chaud", "Comptoir"]
                  .filter((k) => k in w)
                  .map((k) => (
                    <section
                      key={k}
                      className="border-t border-gray-200 pt-3 text-lg"
                    >
                      <b>{k}</b>
                      {items(q, true, k)}
                      <button
                        className={
                          "w-full " + (w[k] === 2 ? "primary" : "dark")
                        }
                        disabled={w[k] === 2 || (cook && k !== "Chaud")}
                        onClick={() =>
                          act("station", {
                            id: q.id,
                            version: w.version,
                            station: k,
                          })
                        }
                      >
                        {
                          ["À faire → Démarrer", "En cours → Prêt", "✓ Prêt"][
                            w[k]
                          ]
                        }
                      </button>
                    </section>
                  ))}
                {w.ready && !cook && (
                  <button
                    className="primary w-full"
                    onClick={() =>
                      act("handover", { id: q.id, version: w.version })
                    }
                  >
                    Remis
                  </button>
                )}
              </article>
            );
          })}
        </div>
        {!s.board.length && <p>Aucune commande en attente</p>}
      </>
    );
  }
  function dates() {
    return (
      <div className="row my-4">
        {["from", "to"].map((k, i) => (
          <label key={k}>
            {i ? "Au" : "Du"}
            <input
              type="date"
              value={range[k] || s.today}
              onChange={(e) => {
                range[k] = e.target.value;
                refresh();
              }}
            />
          </label>
        ))}
      </div>
    );
  }
  function tickets() {
    return (
      <>
        <h1>Tickets</h1>
        {dates()}
        <div className="row mb-4">
          <input
            className="max-w-40"
            placeholder="N° ticket"
            onChange={(e) => filterBy({ ...filter, num: e.target.value })}
          />
          {[
            ["payment", "Espèces", "Carte", "Remboursé"],
            ["prep", "À faire", "En cours", "Prêt", "Remis", "Annulé"],
          ].map(([k, ...a]) => (
            <select
              key={k}
              className="max-w-44"
              onChange={(e) => filterBy({ ...filter, [k]: e.target.value })}
            >
              <option value="">Tous</option>
              {a.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ))}
        </div>
        {s.tickets
          .slice()
          .reverse()
          .map(({ sale: q, work: w, refund: r }) => {
            const payment = r
                ? "Remboursé"
                : q.tender === "cash"
                  ? "Espèces"
                  : "Carte",
              prep = w.cancel
                ? "Annulé"
                : w.done
                  ? "Remis"
                  : w.ready
                    ? "Prêt"
                    : w.version
                      ? "En cours"
                      : "À faire";
            if (
              (filter.payment && filter.payment !== payment) ||
              (filter.prep && filter.prep !== prep) ||
              (filter.num && +filter.num !== q.num)
            )
              return null;
            return (
              <button
                className="between w-full mb-2"
                key={q.id}
                onClick={() => show({ receipt: q, w, r })}
              >
                {ticket(q.num)} <small>{date(q.at)}</small> {payment} · {prep}{" "}
                <b>{money(q.total)}</b>
              </button>
            );
          })}
      </>
    );
  }
  function receipt(q, k = false, copy = false) {
    return (
      <div>
        <h2>
          {q.shop} {ticket(q.num)}
        </h2>
        {copy && <b>DUPLICATA</b>}
        <p>
          {date(q.at)} · {q.channel} {q.table}
        </p>
        {items(q, k)}
        {!k && (
          <>
            <hr />
            Remise {money(q.discount)}
            <h2>Total {money(q.total)}</h2>
            {q.tender === "cash" ? "Espèces" : "Carte"} {money(q.received)} ·
            Rendu {money(q.change)}
            {q.member && (
              <p>
                Points +{q.earn} / −{q.spend} · Solde {q.balance}
              </p>
            )}
          </>
        )}
      </div>
    );
  }
  function output(content) {
    print(content);
    setTimeout(() => window.print(), 100);
  }
  function dialog(m) {
    const q = m.quote,
      r = m.receipt;
    if (m.hold)
      return form(
        (v) => draft(v.name),
        <>
          <Field name="name" label="Nom du panier" />
          <button className="primary">Mettre en attente</button>
        </>,
      );
    if (m.held)
      return (
        <>
          {s.carts.map((c) => (
            <div className="between" key={c.id}>
              <button
                onClick={() => {
                  if (
                    cart.lines.length &&
                    !confirm("Remplacer le panier actuel ?")
                  )
                    return;
                  save(c);
                  show(null);
                  act("quote", c);
                }}
              >
                {c.name} · {c.lines.length} lignes
              </button>
              <button
                onClick={() =>
                  confirm("Supprimer ce panier ?") &&
                  act("draft", { ...c, name: "", lines: [] })
                }
              >
                Supprimer
              </button>
            </div>
          ))}
        </>
      );
    if (q) {
      const pay = (tender) =>
        act(
          "pay",
          {
            id: q.id,
            version: q.version,
            token: q.token,
            received: cents(received),
            tender,
            confirmed: tender === "card",
          },
          finish,
        );
      return (
        <>
          <h2>Encaisser</h2>
          {items(q)}
          <p>
            Sous-total {money(q.subtotal)} · Remise {money(q.discount)}
          </p>
          <h1>À payer {money(q.total)}</h1>
          {q.member && (
            <p>
              +{q.earn} points · Solde {q.balance}
            </p>
          )}
          <input
            type="number"
            value={received}
            placeholder="Espèces reçues (DH)"
            onChange={(e) => receive(e.target.value)}
          />
          <div className="row">
            {[20, 50, 100, 200].map((v) => (
              <button key={v} onClick={() => receive(String(v))}>
                {v}
              </button>
            ))}
            <button onClick={() => receive(String(q.total / 100))}>
              Exact
            </button>
          </div>
          <h2>À rendre {money(Math.max(0, cents(received) - q.total))}</h2>
          <button
            className="primary w-full"
            disabled={offline || cents(received) < q.total}
            onClick={() => pay("cash")}
          >
            Valider espèces
          </button>
          <button
            className="w-full"
            disabled={offline}
            onClick={() =>
              confirm("Débit déjà confirmé sur le terminal ?") && pay("card")
            }
          >
            Carte · confirmer le débit externe
          </button>
        </>
      );
    }
    if (r)
      return (
        <>
          {receipt(r, false, !m.original)}
          <div className="row">
            <button
              onClick={() => {
                output(receipt(r, false, !m.original));
                show({ ...m, original: false, printed: true });
              }}
            >
              <Printer />
              Ticket
            </button>
            <button onClick={() => output(receipt(r, true))}>
              Bon cuisine
            </button>
          </div>
          {m.r ? (
            <p>Remboursé · {m.r.reason}</p>
          ) : (
            owner &&
            !m.original &&
            !m.printed &&
            form(
              (v) =>
                act("refund", {
                  id: r.id,
                  reason: v.reason,
                  returns: Object.fromEntries(
                    Object.keys(r.use).map((k) => [k, +v["return_" + k]]),
                  ),
                  confirmed:
                    r.tender === "cash" ||
                    confirm("Annulation carte effectuée ?"),
                }),
              <>
                <h2>Quantités inutilisées à restituer</h2>
                {Object.entries<any>(r.use).map(([k, a]) => (
                  <Field
                    key={k}
                    name={"return_" + k}
                    type="number"
                    label={a.name + " / " + a.qty + " " + a.unit}
                    value={m.w.version ? 0 : a.qty}
                  />
                ))}
                <Field name="reason" label="Motif du remboursement intégral" />
                <button>Rembourser</button>
              </>,
            )
          )}
        </>
      );
    if (m.loyalty) return members();
    if (m.person) {
      let a = m.person;
      function link(redeem, proof = a.code) {
        save({
          ...cart,
          member: a.id,
          proof: redeem ? proof : "",
          redeem,
          label: (a.name || "Membre") + " · " + a.balance + " pts",
        });
        show(null);
        go("cash");
      }
      return (
        <>
          <h2>
            {a.name} {a.phone} · {a.balance} pts
          </h2>
          {a.code && (
            <>
              <p>{a.code}</p>
              <button
                onClick={() =>
                  output(
                    <>
                      <h2>{shop.name}</h2>
                      <QRCodeSVG value={a.code} />
                      {a.code}
                    </>,
                  )
                }
              >
                Imprimer carte QR
              </button>
            </>
          )}
          <div className="row">
            <button className="primary" onClick={() => link(false)}>
              Associer au panier
            </button>
          </div>
          <article>
            <b>
              {shop.threshold} pts → {reward} de remise
            </b>
            <p>Dès {money(shop.minimum)} d’achat</p>
            {a.balance < shop.threshold ? (
              <p>
                Encore {shop.threshold - a.balance} pts pour cette récompense
              </p>
            ) : (
              form(
                (v) =>
                  run(async () => {
                    const proof = a.code || v.proof.trim().toUpperCase();
                    if (!a.code) {
                      if (!proof.startsWith("S"))
                        throw Error("Code de la carte requis");
                      const checked = await post("lookup", { query: proof });
                      if (checked.id !== a.id) throw Error("Carte différente");
                    }
                    link(true, proof);
                  }),
                <>
                  {!a.code && (
                    <Field
                      name="proof"
                      label="Code de la carte pour la remise"
                    />
                  )}
                  <button>
                    Utiliser {shop.threshold} pts · −{reward}
                  </button>
                </>,
              )
            )}
          </article>
          {owner &&
            form(
              (v) => act("adjust", { ...v, id: a.id, delta: +v.delta }),
              <>
                <Field name="delta" type="number" label="Correction (+/−)" />
                <Field name="reason" label="Motif" />
                <button>Corriger</button>
              </>,
            )}
          {a.ledger.map((l) => (
            <p key={l.seq}>
              {date(l.at)} · {l.kind} · {l.delta} pts · {l.reason}
            </p>
          ))}
        </>
      );
    }
    // dialogs
  }
  const pages = cook
    ? ["kitchen"]
    : owner
      ? Object.keys(fr)
      : ["cash", "kitchen", "tickets", "members", "close"];
  function members() {
    const display = (person) => show({ person });
    return (
      <div className="space-y-3 max-w-xl">
        <h2>Fidélité</h2>
        {cart.member && (
          <button
            onClick={() => {
              save({ ...cart, member: "", redeem: false, proof: "" });
              show(null);
            }}
          >
            Retirer le membre
          </button>
        )}
        {form(
          (v) => findMember(v.query),
          <>
            <input
              name="query"
              required
              autoFocus
              placeholder="Code ou téléphone"
            />
            <button className="dark">Rechercher</button>
          </>,
        )}
        <article>
          <h2>
            {modal?.phone ? "Numéro inconnu · Inscription" : "Inscription"}
          </h2>
          {form(
            (v) => act("enroll", { ...v, consent: true }, display),
            <>
              <Field name="name" required={false} label="Nom facultatif" />
              <Field
                key={modal?.phone}
                value={modal?.phone || ""}
                name="phone"
                required={false}
                label="Téléphone facultatif"
              />
              <label className="row">
                <input className="w-6" type="checkbox" required />
                Accord du client
              </label>
              <button className="primary">Inscrire</button>
            </>,
          )}
        </article>
        {owner && !modal && (
          <RewardEditor
            key={shop.version}
            shop={shop}
            submit={(v) => act("rules", v)}
          />
        )}
      </div>
    );
  }
  function content() {
    switch (page) {
      case "cash":
        return cash();
      case "kitchen":
        return kitchen();
      case "tickets":
        return tickets();
      case "menu":
        return <Catalog s={s} act={act} />;
      case "stock":
        return <Stock s={s} act={act} />;
      case "members":
        return members();
      case "settings":
        return (
          <article>
            <h1>Équipe</h1>
            {s.staff.map((a) => (
              <div className="between" key={a.login}>
                {a.login} · {a.role}{" "}
                {a.active && a.login !== s.login ? (
                  <button
                    onClick={() =>
                      confirm("Désactiver ce compte ?") &&
                      act("disable", { login: a.login })
                    }
                  >
                    Désactiver
                  </button>
                ) : !a.active ? (
                  "Désactivé"
                ) : (
                  ""
                )}
              </div>
            ))}
            {form(
              (v) => act("staff", v, () => location.reload()),
              <>
                <Field name="login" label="Identifiant" />
                <Field
                  name="password"
                  label="Mot de passe (10 caractères minimum)"
                  type="password"
                />
                <select name="role">
                  <option value="CASH">Caisse</option>
                  <option value="COOK">Cuisine</option>
                  <option value="OWNER">Propriétaire</option>
                </select>
                <button className="primary">Créer le compte</button>
              </>,
            )}
          </article>
        );
      case "close": {
        let d = s.drawer;
        if (!d) return <article>Caisse fermée</article>;
        return (
          <div className="space-y-4">
            <h1>Clôture · {s.shift}</h1>
            <div className="gridcards">
              <article>
                {Object.entries({
                  floatcash: "Ouverture",
                  orderscash: "Espèces",
                  refundscash: "Remboursements espèces",
                  in: "Entrées",
                  out: "Sorties",
                  orderscard: "Carte",
                  refundscard: "Remboursements carte",
                }).map(([k, v]) => (
                  <div className="between" key={k}>
                    {v}
                    <b>{money(d[k])}</b>
                  </div>
                ))}
                <h2>Attendu {money(d.expected)}</h2>
              </article>
              <article>
                <h2>Mouvement</h2>
                {form(
                  (v) =>
                    act(
                      "cash",
                      {
                        shift: s.shift,
                        amount: cents(v.amount),
                        reason: v.reason,
                      },
                      () => location.reload(),
                    ),
                  <>
                    <Field
                      type="number"
                      name="amount"
                      label="Entrée (+) ou sortie (−) en DH"
                    />
                    <Field name="reason" label="Motif" />
                    <button>Enregistrer</button>
                  </>,
                )}
                {d.movements.map((m, i) => (
                  <p key={i}>
                    {m.reason} · {money(m.amount)}
                  </p>
                ))}
              </article>
              <article>
                <h2>Comptage</h2>
                {form(
                  (v) =>
                    confirm("Clôturer définitivement ?") &&
                    act("close", {
                      shift: s.shift,
                      expected: d.expected,
                      amount: cents(v.amount),
                      reason: v.reason,
                    }),
                  <>
                    <input
                      name="amount"
                      type="number"
                      step=".01"
                      required
                      placeholder="Compté en DH"
                      onChange={(e) =>
                        filterBy({ ...filter, count: e.target.value })
                      }
                    />
                    <p>Écart {money(cents(filter.count || 0) - d.expected)}</p>
                    <Field
                      name="reason"
                      label="Motif de l’écart"
                      required={false}
                    />
                    <button className="primary">Clôturer</button>
                  </>,
                )}
              </article>
            </div>
          </div>
        );
      }
      case "audit":
        return (
          <>
            <h1>Journal</h1>
            {dates()}
            {s.audit.map((a) => (
              <article key={a.seq}>
                <details>
                  <summary className="py-3 cursor-pointer">
                    {date(a.at)} · {a.actor} · {a.action} · {a.target}{" "}
                    {a.body.reason}
                  </summary>
                  <pre className="whitespace-pre-wrap break-all">
                    {JSON.stringify(a.body, null, 2)}
                  </pre>
                </details>
              </article>
            ))}
          </>
        );
      case "reports": {
        const r = s.report,
          rows = Object.entries({
            gross: "Valeur carte",
            discount: "Remises",
            paid: "Paiements",
            refund: "Remboursements",
            net: "Ventes nettes",
            average: "Ticket moyen avant remboursements",
            margin: "Marge brute estimée",
            waste: "Autres pertes",
            count: "Tickets payés",
            seconds: "Préparation (s)",
            points: "Points en circulation",
          }).map(([k, v], i) => [
            v,
            r[k] == null ? "Coûts incomplets" : i < 8 ? money(r[k]) : r[k],
          ]);
        const extra = ["products", "hours"].flatMap((k) =>
          Object.entries<number>(r[k])
            .sort((a, b) => b[1] - a[1])
            .map(([v, n]) => [
              (k === "products" ? "Produit · " : "Heure · ") + v,
              n,
            ]),
        );
        const low = s.stock
          .filter((a) => a.kitchen <= a.low)
          .map((a) => ["Stock bas · " + a.name, a.kitchen + " " + a.unit]);
        function csv() {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob(
              [
                "\ufeff" +
                  [...rows, ...extra, ...low]
                    .map((row) =>
                      row
                        .map((x) => '"' + String(x).replaceAll('"', '""') + '"')
                        .join(";"),
                    )
                    .join("\r\n"),
              ],
              { type: "text/csv" },
            ),
          );
          a.download = "snak.csv";
          a.click();
          URL.revokeObjectURL(a.href);
        }
        return (
          <>
            <div className="between">
              <h1>Rapports</h1>
              <button onClick={csv}>Exporter CSV</button>
            </div>
            {dates()}
            <select
              className="mb-4"
              value={range.shift}
              onChange={(e) => {
                range.shift = e.target.value;
                refresh();
              }}
            >
              <option value="0">Tous les services</option>
              {s.shifts.map((a) => (
                <option value={a.id} key={a.id}>
                  Service {a.id} · {date(a.opened)}{" "}
                  {a.closed
                    ? "· Écart " + money(a.summary.difference)
                    : "· Ouvert"}
                </option>
              ))}
            </select>
            <div className="gridcards">
              {[...rows, ...extra, ...low].map(([v, n], i) => (
                <article key={i}>
                  <small>{v}</small>
                  <h2>{n}</h2>
                </article>
              ))}
            </div>
          </>
        );
      }
    }
  }
  return (
    <>
      {offline && (
        <div className="fixed top-0 w-full bg-red-800 p-4 text-white z-50">
          Serveur déconnecté · Ventes bloquées · Panier conservé
        </div>
      )}
      {error && (
        <button
          className="fixed z-50 bottom-4 left-4 max-w-sm bg-red-900 text-white"
          onClick={() => err("")}
        >
          {error}
          <X />
        </button>
      )}
      {!s.role ? (
        <main className="min-h-screen grid place-items-center bg-ink">
          <article className="w-96 max-w-full p-7">
            <h1 className="italic">
              SNAK<span className="text-lime-600">.</span>
            </h1>
            {s.csrf &&
              form(
                (v) => act(s.setup ? "setup" : "login", v),
                <>
                  <h2>
                    {s.setup ? "Créer le compte propriétaire" : "Connexion"}
                  </h2>
                  <Field name="login" label="Identifiant" />
                  <Field type="password" name="password" label="Mot de passe" />
                  <button className="primary w-full">Continuer</button>
                  {s.demo && <small>Démo · patron / Demo-patron1</small>}
                </>,
              )}
          </article>
        </main>
      ) : (
        <>
          <header className="lg:hidden flex justify-between items-center p-3">
            <button onClick={() => toggle(!drawer)}>
              <Menu /> SNAK
            </button>
            {s.login}
          </header>
          <aside
            className={
              (drawer ? "flex" : "hidden") +
              " lg:flex fixed left-0 top-0 z-20 flex-col w-44 h-dvh bg-ink text-white p-3 overflow-auto gap-1"
            }
          >
            <button
              className="bg-transparent text-brand border-0 text-3xl font-black italic tracking-tight mb-3"
              onClick={() => toggle(false)}
            >
              SNAK.
            </button>
            {pages.map((k) => {
              let Icon = icons[Object.keys(fr).indexOf(k)];
              return (
                <button
                  key={k}
                  className={
                    "justify-start " +
                    (page === k ? "primary" : "bg-transparent border-0")
                  }
                  onClick={() => {
                    toggle(false);
                    go(k);
                  }}
                >
                  <Icon size={19} />
                  {fr[k]}
                  {k === "kitchen" &&
                    s.board.length > 0 &&
                    " " + s.board.length}
                </button>
              );
            })}
            <button className="mt-auto dark" onClick={() => act("logout")}>
              <LogOut size={18} />
              {s.login}
            </button>
          </aside>
          <main className="lg:ml-44 p-4 xl:p-6">
            {pending && (
              <button
                className="warn w-full mb-3"
                disabled={pending.actor !== s.login || offline}
                onClick={reconcile}
              >
                Vérifier l’opération de {pending.actor} · Ne pas débiter à
                nouveau
              </button>
            )}
            {content()}
          </main>
          {modal?.configure && (
            <Customize
              product={
                menu.find((p) => p.id === modal.configure) || {
                  id: modal.configure,
                  name: "Produit retiré",
                  price: 0,
                  paused: true,
                  category: "",
                }
              }
              line={cart.lines[modal.index] || { id: modal.configure, qty: 1 }}
              editing={modal.index != null}
              onClose={() => show(null)}
              onSave={configure}
            />
          )}
          {modal && !modal.configure && (
            <div className="fixed inset-0 z-30 bg-black/50 grid place-items-center p-4">
              <article className="w-[480px] max-w-full max-h-[92dvh] overflow-auto">
                <div className="between">
                  <b>SNAK.</b>
                  <button aria-label="Fermer" onClick={() => show(null)}>
                    <X />
                  </button>
                </div>
                {dialog(modal)}
              </article>
            </div>
          )}
        </>
      )}
      <div id="paper">{paper}</div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
