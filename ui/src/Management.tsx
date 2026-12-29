import { photoLabels, photos } from "./MenuGrid";
import { useState } from "react";
const money = (n) => (n == null ? "Inconnu" : (n / 100).toFixed(2) + " DH");
function List({ items, set, blank, render }: any) {
  function move(i, j) {
    let a = items.slice();
    a.splice(j, 0, ...a.splice(i, 1));
    set(a);
  }
  return (
    <>
      {items.map((v, i) => (
        <article key={i}>
          {render(v, (next) => set(items.map((x, j) => (i === j ? next : x))))}
          <div className="row">
            <button disabled={!i} onClick={() => move(i, i - 1)}>
              ↑
            </button>
            <button
              disabled={i === items.length - 1}
              onClick={() => move(i, i + 1)}
            >
              ↓
            </button>
            <button onClick={() => set(items.filter((_, j) => i !== j))}>
              Archiver
            </button>
            {typeof v === "object" && (
              <button
                onClick={() =>
                  set(
                    items.map((x, j) =>
                      i === j ? { ...v, paused: !v.paused } : x,
                    ),
                  )
                }
              >
                {v.paused ? "Activer" : "Pause"}
              </button>
            )}
          </div>
        </article>
      ))}
      <button onClick={() => set([...items, structuredClone(blank)])}>
        + Ajouter
      </button>
    </>
  );
}
function Recipe({ stock, value, set }: any) {
  return (
    <details>
      <summary className="py-3 cursor-pointer">
        Ingrédients ({Object.keys(value).length})
      </summary>
      {stock.map((a) => (
        <label className="between" key={a.id}>
          {a.name} ({a.unit})
          <input
            className="w-28"
            type="number"
            step="any"
            value={value[a.id] ?? ""}
            onChange={(e) => {
              let r = { ...value };
              if (e.target.value) r[a.id] = +e.target.value;
              else delete r[a.id];
              set(r);
            }}
          />
        </label>
      ))}
    </details>
  );
}
function Editor({ value: v, set, stock, menu, choice = false }: any) {
  function field(k, title, numeric = false) {
    return (
      <label>
        {title}
        <input
          type={numeric ? "number" : "text"}
          value={v[k] ?? ""}
          onChange={(e) =>
            set({ ...v, [k]: numeric ? +e.target.value : e.target.value })
          }
        />
      </label>
    );
  }
  return (
    <div className="space-y-2">
      {field("name", "Nom")}
      {!choice && (
        <>
          {field("id", "Code unique et stable")}
          {field("category", "Catégorie")}
          {(v.category === "Boissons" || v.size) &&
            field("size", "Format (ex. 33 cl)")}
          <fieldset>
            <legend className="text-sm font-bold">Photo du produit</legend>
            <div className="row">
              {Array.from(photos).map((key) => (
                <button
                  key={key}
                  aria-pressed={(v.photo || v.id) === key}
                  title={photoLabels[key]}
                  className="overflow-hidden p-0 size-16 aria-pressed:ring-3 aria-pressed:ring-lime-600"
                  onClick={() => set({ ...v, photo: key })}
                >
                  <img
                    className="object-cover w-full h-full"
                    src={"/food/" + key + ".jpg"}
                    alt={photoLabels[key]}
                  />
                </button>
              ))}
              <button onClick={() => set({ ...v, photo: "" })}>
                Par défaut
              </button>
            </div>
          </fieldset>
        </>
      )}
      {field("price", "Prix en centimes", true)}
      <div className="row">
        {["Chaud", "Comptoir"].map((k) => (
          <button
            key={k}
            className={v.stations?.includes(k) ? "primary" : ""}
            onClick={() =>
              set({
                ...v,
                stations: v.stations?.includes(k)
                  ? v.stations.filter((x) => x !== k)
                  : [...(v.stations || []), k],
              })
            }
          >
            {k}
          </button>
        ))}
      </div>
      <Recipe
        stock={stock}
        value={v.recipe || {}}
        set={(recipe) => set({ ...v, recipe })}
      />
      {!choice && (
        <>
          <button
            className={v.untracked ? "primary" : ""}
            onClick={() => set({ ...v, untracked: !v.untracked })}
          >
            Sans suivi {v.untracked ? "✓" : ""}
          </button>
          <details>
            <summary className="py-3">Composants du menu</summary>
            <List
              items={v.components || []}
              set={(components) => set({ ...v, components })}
              blank=""
              render={(id, update) => (
                <select value={id} onChange={(e) => update(e.target.value)}>
                  <option value="">Sélectionner</option>
                  {menu
                    .filter(
                      (x) =>
                        x.id !== v.id &&
                        !x.components?.length &&
                        !x.groups?.length,
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              )}
            />
          </details>
          <details>
            <summary className="py-3">Groupes de choix</summary>
            <List
              items={v.groups || []}
              blank={{ name: "", min: 0, max: 1, choices: [] }}
              set={(groups) => set({ ...v, groups })}
              render={(g, update) => (
                <>
                  {["name", "min", "max"].map((k, i) => (
                    <label key={k}>
                      {["Groupe", "Minimum", "Maximum"][i]}
                      <input
                        value={g[k]}
                        onChange={(e) =>
                          update({
                            ...g,
                            [k]: i ? +e.target.value : e.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Choix par défaut
                    <select
                      value={g.defaultChoice || ""}
                      onChange={(e) =>
                        update({
                          ...g,
                          defaultChoice: e.target.value || undefined,
                        })
                      }
                    >
                      <option value="">Aucun</option>
                      {g.choices
                        .filter((c) => !c.paused && c.price === 0)
                        .map((c) => (
                          <option key={c.name}>{c.name}</option>
                        ))}
                    </select>
                  </label>
                  <h2>Options</h2>
                  <List
                    items={g.choices}
                    blank={{ name: "", recipe: {}, price: 0, stations: [] }}
                    set={(choices) =>
                      update({
                        ...g,
                        choices,
                        defaultChoice: choices.some(
                          (c) =>
                            c.name === g.defaultChoice &&
                            !c.paused &&
                            c.price === 0,
                        )
                          ? g.defaultChoice
                          : undefined,
                      })
                    }
                    render={(c, edit) => (
                      <Editor choice value={c} set={edit} stock={stock} />
                    )}
                  />
                </>
              )}
            />
          </details>
        </>
      )}
    </div>
  );
}
export function Catalog({ s, act }: any) {
  const [shop, set] = useState<any>(() =>
    JSON.parse(
      JSON.stringify(s.shop, (k, v) =>
        ["left", "cost"].includes(k) ? undefined : v,
      ),
    ),
  );
  const menu = shop.menu,
    save = (menu) => set({ ...shop, menu });
  return (
    <div className="space-y-3">
      <div className="between sticky top-0 bg-white p-3 z-10">
        <h1>Carte</h1>
        <button
          className="primary"
          onClick={() => act("catalog", shop, () => location.reload())}
        >
          Publier les modifications
        </button>
      </div>
      <article>
        <label>
          Enseigne
          <input
            value={shop.name}
            onChange={(e) => set({ ...shop, name: e.target.value })}
          />
        </label>
        <label>
          Alerte cuisine (min)
          <input
            type="number"
            value={shop.delay}
            onChange={(e) => set({ ...shop, delay: +e.target.value })}
          />
        </label>
      </article>
      {Array.from(new Set<string>(menu.map((x) => x.category))).map((c) => (
        <article key={c} className="row">
          <b>{c}</b>
          <button
            onClick={() => {
              const category = prompt("Catégorie", c);
              if (category)
                save(
                  menu.map((x) => (x.category === c ? { ...x, category } : x)),
                );
            }}
          >
            Renommer
          </button>
          <button
            onClick={() =>
              save([
                ...menu.filter((x) => x.category === c),
                ...menu.filter((x) => x.category !== c),
              ])
            }
          >
            En premier
          </button>
          <button
            onClick={() =>
              save(
                menu.map((x) =>
                  x.category === c
                    ? {
                        ...x,
                        paused: menu.some((y) => y.category === c && !y.paused),
                      }
                    : x,
                ),
              )
            }
          >
            Pause / reprise
          </button>
          <button onClick={() => save(menu.filter((x) => x.category !== c))}>
            Archiver
          </button>
        </article>
      ))}
      <List
        items={menu}
        set={save}
        blank={{
          name: "",
          category: "",
          id: "",
          price: 0,
          recipe: {},
          stations: ["Comptoir"],
        }}
        render={(p, edit) => {
          let a = s.shop.menu.find((x) => x.id === p.id);
          return (
            <details>
              <summary className="cursor-pointer py-3">
                <b>{p.name || "Nouvelle variante"}</b> · {money(p.price)} · Coût{" "}
                {money(a?.cost)} · Marge{" "}
                {money(a?.cost == null ? null : p.price - a.cost)}
              </summary>
              <Editor value={p} set={edit} stock={s.stock} menu={menu} />
            </details>
          );
        }}
      />
    </div>
  );
}
const actions = {
  receive: "Réception",
  transfer: "Transfert",
  count: "Inventaire",
  waste: "Perte",
  adjustStock: "Correction",
  batch: "Production",
  ingredient: "Fiche",
};
export function Stock({ s, act }: any) {
  const [a, pick] = useState<any>(),
    [op, choose] = useState("receive"),
    [inputs, set] = useState({});
  function edit(item) {
    pick(item);
    choose(item.id ? "receive" : "ingredient");
    set({});
  }
  return (
    <div className="space-y-4">
      <div className="between">
        <h1>Stock</h1>
        <button className="primary" onClick={() => edit({})}>
          + Ingrédient
        </button>
      </div>
      {a && (
        <article key={a.id}>
          <div className="between">
            <h2>{a.name || "Nouvelle fiche"}</h2>
            <button onClick={() => pick(null)}>Fermer</button>
          </div>
          {a.id && (
            <select value={op} onChange={(e) => choose(e.target.value)}>
              {Object.entries(actions).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
          <form
            key={op}
            onSubmit={(e) => {
              e.preventDefault();
              const v: any = Object.fromEntries(new FormData(e.currentTarget));
              act(
                op,
                {
                  ...v,
                  id: a.id || v.id,
                  unit: v.unit || a.unit,
                  low: +v.low,
                  version: a.version,
                  qty: +v.qty,
                  amount: Math.round(+v.amount * 100),
                  reserve: v.reserve === "yes",
                  inputs,
                },
                () => pick(null),
              );
            }}
          >
            {op === "ingredient" ? (
              <>
                {!a.id && (
                  <input required placeholder="Code (a-z, 0-9)" name="id" />
                )}
                <input
                  required
                  name="name"
                  placeholder="Nom"
                  defaultValue={a.name}
                />
                <label>
                  Seuil
                  <input
                    type="number"
                    required
                    name="low"
                    step="any"
                    defaultValue={a.low}
                  />
                </label>
              </>
            ) : (
              <>
                {op === "batch" && (
                  <Recipe
                    value={inputs}
                    set={set}
                    stock={s.stock.filter((x) => x.id !== a.id)}
                  />
                )}
                {!["batch", "receive"].includes(op) && (
                  <label>
                    Emplacement de départ
                    <select name="reserve">
                      <option value="yes">Réserve</option>
                      <option>Cuisine</option>
                    </select>
                  </label>
                )}
                <label>
                  {op === "batch" ? "Rendement réel" : "Quantité"} ({a.unit})
                  <input name="qty" required type="number" step="any" />
                </label>
                {op === "receive" && (
                  <label>
                    Coût total (DH)
                    <input name="amount" required type="number" step=".01" />
                  </label>
                )}
              </>
            )}
            {(op === "receive" || !a.id) && (
              <select name="unit" defaultValue={a.unit}>
                {(a.id ? ["g", "kg", "ml", "L", "pc"] : ["g", "ml", "pc"]).map(
                  (x) => (
                    <option key={x}>{x}</option>
                  ),
                )}
              </select>
            )}
            <input
              required
              name="reason"
              placeholder={op === "receive" ? "Fournisseur" : "Motif / lot"}
            />
            <button className="primary">Enregistrer</button>
          </form>
          {s.moves
            .filter((m) => m.target === a.id)
            .map((m) => (
              <p key={m.seq}>
                {new Date(m.at).toLocaleString("fr-FR")} ·{" "}
                {actions[m.action] || m.action} · Cuisine{" "}
                {m.body.kitchen ?? m.body.qty} · Réserve {m.body.reserve} ·{" "}
                {m.body.reason}
              </p>
            ))}
        </article>
      )}
      <div className="gridcards">
        {s.stock.map((x) => (
          <article key={x.id}>
            <h2>{x.name}</h2>
            <p className={x.kitchen <= x.low ? "warn" : ""}>
              Cuisine {x.kitchen} {x.unit} · Réserve {x.reserve}
            </p>
            <small>
              Seuil {x.low} · Coût {x.cost == null ? "?" : x.cost / 100 + " DH"}
              <br />
              Dernière réception {x.last_receipt?.slice(0, 10) || "—"}
            </small>
            <button
              className="w-full"
              onClick={() => {
                edit(x);
                window.scrollTo(0, 0);
              }}
            >
              Mouvements
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
