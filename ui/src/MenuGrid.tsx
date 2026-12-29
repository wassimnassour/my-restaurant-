import { useRef, useState, type ReactNode } from "react";
import {
  Clock3,
  LayoutGrid,
  Plus,
  Search,
  SearchX,
  ShoppingBasket,
  Utensils,
  X,
} from "lucide-react";

type Product = {
  id: string;
  photo?: string;
  name: string;
  size?: string;
  category: string;
  price: number;
  paused?: boolean;
  left?: number;
};

type MenuGridProps<T extends Product> = {
  menu: T[];
  cart: { lines?: { id: string; photo?: string; qty: number }[] };
  onSelect: (product: T) => void;
  onHold: () => void;
  cartsCount: number;
  shift: number;
  openShift: ReactNode;
};

export const photoLabels: Record<string, string> = {
  taco: "Tacos",
  taco_beef: "Tacos bœuf",
  taco_mix: "Tacos mixte",
  taco_crispy: "Tacos crispy",
  burger: "Burger",
  burger_chicken: "Burger poulet",
  burger_crispy: "Burger crispy",
  burger_mix: "Burger mixte",
  water: "Eau",
  sparkling: "Eau gazeuse",
  coca: "Coca-Cola",
  coca_zero: "Coca-Cola Zéro",
  pepsi: "Pepsi",
  pepsi_max: "Pepsi Max",
  fanta_orange: "Fanta Orange",
  fanta_citron: "Fanta Citron",
  sprite: "Sprite",
  sevenup: "7UP",
  hawai: "Hawaï Tropical",
  poms: "Pom’s",
  schweppes: "Schweppes Citron",

  cola: "Cola",
  orange: "Orange",
  lemon: "Citron",
  tropical: "Tropical",
  tea: "Thé glacé",
  cheese: "Fromage",
  sauce: "Sauce",
  fries: "Frites",
};
export const photos = new Set(Object.keys(photoLabels));

export function foodImage(product: Pick<Product, "id" | "photo">) {
  const key = product.photo || product.id;
  return photos.has(key) ? "/food/" + key + ".jpg" : undefined;
}

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replace(/[’'‐-]/g, " ")
    .trim();
}

function ProductPhoto({ item }: { item: Product }) {
  const src = foodImage(item);
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-lime-50 to-lime-100 text-lime-800">
        <Utensils size={46} strokeWidth={1.5} aria-hidden />
      </span>
    );
  return (
    <img
      className="h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-300 group-enabled:group-hover:scale-[1.035]"
      src={src}
      alt=""
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export function MenuGrid<T extends Product>({
  menu,
  cart,
  onSelect,
  onHold,
  cartsCount,
  shift,
  openShift,
}: MenuGridProps<T>) {
  const [search, setSearch] = useState("");
  const start = useRef<HTMLDivElement>(null);
  function resetScroll() {
    if (start.current && start.current.getBoundingClientRect().top < 0)
      start.current.scrollIntoView({ block: "start" });
  }
  function filterSearch(text: string) {
    resetScroll();
    setSearch(text);
  }
  const [selected, setSelected] = useState<string | null>(null);
  const categories = [...new Set(menu.map((p) => p.category))];
  const active = selected && categories.includes(selected) ? selected : null;
  const terms = normalize(search).split(/\s+/);
  const visible = menu.filter((p) => {
    if (active && p.category !== active) return false;
    const aliases = [
      /poulet/i.test(p.name) ? "chicken" : "",
      /bœuf/i.test(p.name) ? "beef" : "",
      /mixte/i.test(p.name) ? "mix" : "",
      /eau/i.test(p.name) ? "water" : "",
      p.category === "Boissons" && !/eau|thé/i.test(p.name) ? "soda" : "",
    ];
    const title = normalize([p.name, p.category, p.size, ...aliases].join(" "));
    return terms.every((word) => title.includes(word));
  });
  const sections = new Map<string, T[]>();
  for (const p of visible) {
    const list = sections.get(p.category);
    if (list) list.push(p);
    else sections.set(p.category, [p]);
  }
  const quantities = new Map<string, number>();
  for (const line of cart.lines ?? [])
    quantities.set(line.id, (quantities.get(line.id) ?? 0) + line.qty);

  return (
    <section className="@container min-w-0">
      <div ref={start} className="flex items-center justify-between gap-2 pb-1">
        <h1>Caisse</h1>
        <button
          type="button"
          onClick={onHold}
          className="rounded-full border-black/10 px-4 text-sm shadow-xs"
        >
          <Clock3 aria-hidden size={18} />
          En attente · {cartsCount}
        </button>
      </div>
      {!shift && openShift}
      <div className="sticky top-0 z-10 grid gap-2.5 bg-[#f4f6f3] py-3 @min-[780px]:grid-cols-[minmax(230px,1fr)_auto] @min-[780px]:gap-4">
        <div className="relative">
          <Search
            aria-hidden
            size={21}
            className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-stone-500"
          />
          <input
            type="text"
            inputMode="search"
            placeholder="Rechercher un produit"
            aria-label="Rechercher un produit"
            value={search}
            onChange={(e) => filterSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") filterSearch("");
            }}
            className="h-13 rounded-2xl border-black/10 ps-12 pe-14 shadow-xs focus-visible:outline-2 focus-visible:outline-lime-600"
          />
          {search && (
            <button
              type="button"
              onClick={() => filterSearch("")}
              className="absolute end-0.5 top-0.5 w-12 rounded-full border-0 bg-transparent text-stone-600"
              aria-label="Effacer la recherche"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div
          role="group"
          aria-label="Catégories"
          className="flex items-center gap-2 overflow-x-auto [scrollbar-width:thin] @min-[780px]:max-w-[490px]"
        >
          {[null, ...categories].map((c) => (
            <button
              key={c === null ? "all" : "category:" + c}
              type="button"
              aria-pressed={active === c}
              onClick={() => {
                resetScroll();
                setSelected(c);
              }}
              className={
                "shrink-0 rounded-full px-3 text-sm @xl:px-4 @xl:text-base " +
                (active === c
                  ? "border-ink bg-ink text-white"
                  : "border-black/10 bg-white text-ink")
              }
            >
              {c === null && <LayoutGrid aria-hidden size={16} />}
              {c ?? "Tous"}
            </button>
          ))}
        </div>
      </div>
      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-white py-10 text-center">
          <SearchX aria-hidden size={28} />
          <h2>{menu.length ? "Aucun résultat" : "Carte vide"}</h2>
          {menu.length > 0 && (
            <button
              type="button"
              onClick={() => {
                filterSearch("");
                setSelected(null);
              }}
            >
              Afficher tous les produits
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {[...sections].map(([category, products]) => (
            <section key={category} aria-label={category}>
              {!active && (
                <div className="mb-3 flex items-center gap-2.5">
                  <h2>{category}</h2>
                  <span className="rounded-full bg-ink/7 px-2 py-0.5 text-xs font-bold text-stone-600">
                    {products.length}
                  </span>
                  <span className="ms-1 h-px flex-1 bg-ink/10" aria-hidden />
                </div>
              )}
              <div
                className={
                  "grid grid-cols-2 gap-3 @min-[700px]:grid-cols-4 @min-[920px]:gap-4 " +
                  (products.length === 4 ? "" : "@min-[560px]:grid-cols-3")
                }
              >
                {products.map((p) => {
                  const qty = quantities.get(p.id) ?? 0;
                  const unavailable = p.paused || p.left === 0;
                  const status = p.paused
                    ? "En pause"
                    : p.left === 0
                      ? "Épuisé"
                      : p.left != null
                        ? p.left + " dispo"
                        : null;
                  return (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      key={p.id}
                      disabled={unavailable}
                      onClick={() => onSelect(p)}
                      className={
                        "group @container/card scroll-mt-36 flex min-w-0 flex-col items-stretch justify-start gap-0 overflow-hidden rounded-[20px] border bg-white p-0 text-start shadow-[0_2px_5px_rgba(25,35,31,0.055)] transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:opacity-100 disabled:hover:border-black/10 " +
                        (qty
                          ? "border-lime-500 ring-1 ring-lime-500"
                          : "border-black/10")
                      }
                    >
                      <span className="relative block aspect-[1.65] max-h-[180px] w-full overflow-hidden bg-stone-100">
                        <ProductPhoto key={p.photo || p.id} item={p} />
                        {status && (
                          <span
                            className={
                              "absolute start-2.5 top-2.5 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm " +
                              (unavailable
                                ? "bg-ink text-white"
                                : "bg-white/95 text-ink")
                            }
                          >
                            {status}
                          </span>
                        )}
                        {qty > 0 && (
                          <span className="absolute end-2.5 top-2.5 flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-xs font-bold shadow-sm">
                            <ShoppingBasket aria-hidden size={14} />
                            <span className="sr-only">Dans le panier </span>
                            {qty}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-1 items-center justify-between gap-1.5 p-2.5 @min-[205px]/card:gap-2 @min-[205px]/card:p-3">
                        <span className="flex min-w-0 flex-col gap-1">
                          <strong className="text-[15px] leading-tight tracking-tight [overflow-wrap:anywhere] @min-[205px]/card:text-base @min-[260px]/card:text-lg">
                            {p.name}
                            {p.size && (
                              <span className="block text-xs font-medium text-stone-500">
                                {p.size}
                              </span>
                            )}
                          </strong>
                          <span className="text-sm font-semibold text-stone-600">
                            {(p.price / 100).toFixed(2).replace(".", ",")} DH
                          </span>
                        </span>
                        {!unavailable && (
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand @min-[205px]/card:size-10 @min-[260px]/card:size-12">
                            <Plus aria-hidden size={22} strokeWidth={2.5} />
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
