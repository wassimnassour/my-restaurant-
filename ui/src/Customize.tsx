import { foodImage } from "./MenuGrid";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  Minus,
  Plus,
  X,
  NotebookPen,
  ShoppingBasket,
  Utensils,
} from "lucide-react";

type Choice = {
  name: string;
  price: number;
  left?: number;
  paused?: boolean;
};
type Group = {
  name: string;
  min: number;
  max: number;
  paused?: boolean;
  choices: Choice[];
};
type Product = Choice & { id: string; category: string; groups?: Group[] };
type Line = { id: string; qty: number; note?: string; options?: string[] };
type CustomizeProps = {
  product: Product;
  line: Line;
  editing?: boolean;
  onSave: (line: Line) => void;
  onClose: () => void;
};

const price = (value: number) =>
  (value / 100).toFixed(2).replace(".", ",") + " DH";
const unavailable = (item: Choice, qty: number) =>
  item.paused || (item.left != null && item.left < qty);

function choicePhoto(choice: Choice) {
  if (/fromage/i.test(choice.name)) return "/food/cheese.jpg";
  if (/sauce/i.test(choice.name)) return "/food/sauce.jpg";
  if (/frites/i.test(choice.name)) return "/food/fries.jpg";
}

function instructions({ min, max }: Group) {
  if (min === max)
    return min === 1 ? "1 choix obligatoire" : min + " choix obligatoires";
  return min
    ? "De " + min + " à " + max + " choix"
    : "Facultatif · " + max + " max.";
}

export function Customize({
  product,
  line,
  onSave,
  onClose,
  editing = false,
}: CustomizeProps) {
  const modal = useRef<HTMLDialogElement>(null);
  const [qty, setQty] = useState(line.qty);
  const [note, setNote] = useState(line.note ?? "");
  const [options, setOptions] = useState<string[]>(line.options ?? []);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const dialog = modal.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);

  const groups = product.groups?.filter((g) => !g.paused) ?? [];
  const isSelected = (c: Choice) => options.includes(c.name);
  const selected = groups.flatMap((g) => g.choices.filter(isSelected));
  const missing = options.filter(
    (name) => !selected.some((c) => c.name === name),
  );
  const invalid = groups.find((g) => {
    const n = g.choices.filter(isSelected).length;
    return n < g.min || n > g.max;
  });
  const limit = Math.min(
    99,
    product.left ?? 99,
    ...selected.map((c) => c.left ?? 99),
  );
  const unitPrice = selected.reduce((sum, c) => sum + c.price, product.price);
  const notice =
    unavailable(product, qty) || qty > 99
      ? "Quantité indisponible pour ce produit."
      : selected.some((c) => unavailable(c, qty))
        ? "Retirez le choix indisponible ou réduisez la quantité."
        : missing.length
          ? "Certains choix ont été retirés de la carte."
          : invalid
            ? invalid.name + " · " + instructions(invalid)
            : "";
  function toggle(group: Group, choice: Choice) {
    if (isSelected(choice)) {
      setOptions(options.filter((name) => name !== choice.name));
    } else {
      const retained =
        group.max === 1
          ? options.filter(
              (name) => !group.choices.some((c) => c.name === name),
            )
          : options;
      setOptions([...retained, choice.name]);
    }
  }
  const hero = !failed && foodImage(product);
  return (
    <dialog
      ref={modal}
      aria-labelledby="customize-name"
      className="fixed inset-0 m-auto w-[580px] max-w-[96vw] max-h-[96dvh] overflow-hidden rounded-3xl bg-white text-ink shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-xs"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[96dvh] flex-col">
        <button
          aria-label="Fermer"
          onClick={onClose}
          className="absolute z-10 top-3 right-3 size-12 rounded-full border-none bg-white shadow-md"
        >
          <X size={22} />
        </button>
        <div className="relative min-h-0 overflow-y-auto overscroll-contain">
          <div
            className={
              "relative flex items-end overflow-hidden bg-ink " +
              (hero ? "h-[clamp(145px,26dvh,232px)]" : "h-36")
            }
          >
            {hero ? (
              <img
                alt=""
                src={hero}
                onError={() => setFailed(true)}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <Utensils
                size={120}
                className="absolute right-12 bottom-2 text-white/10"
              />
            )}
            <div className="absolute inset-0 bg-linear-to-t from-black/90 via-black/25 to-transparent" />
            <div className="relative flex w-full items-end justify-between gap-2 p-5 text-white sm:px-6">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-brand">
                  {product.category}
                </span>
                <h2
                  id="customize-name"
                  className="text-2xl font-extrabold leading-tight sm:text-3xl"
                >
                  {product.name}
                </h2>
              </div>
              <strong className="shrink-0 text-lg">
                {price(product.price)}
              </strong>
            </div>
          </div>
          <div className="space-y-5 p-5 sm:px-6">
            {groups.map((group, index) => {
              const count = group.choices.filter(isSelected).length;
              return (
                <fieldset key={group.name + index}>
                  <legend className="mb-2 w-full">
                    <span className="flex flex-wrap items-center justify-between gap-1">
                      <strong className="text-lg">{group.name}</strong>
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
                        {instructions(group)}
                      </span>
                    </span>
                  </legend>
                  <div className="grid gap-2">
                    {group.choices.map((choice) => {
                      const checked = isSelected(choice);
                      const photo = choicePhoto(choice);
                      const soldOut = unavailable(choice, qty);
                      const blocked =
                        !checked &&
                        (soldOut ||
                          group.max === 0 ||
                          (group.max > 1 && count >= group.max));
                      return (
                        <label
                          key={choice.name}
                          className={
                            "flex min-h-16 items-center gap-3 rounded-2xl border px-3 py-2 text-base text-ink transition-colors focus-within:ring-2 focus-within:ring-lime-700 " +
                            (checked
                              ? "border-lime-600 bg-lime-50"
                              : "border-gray-200") +
                            (blocked
                              ? " cursor-not-allowed opacity-60"
                              : " cursor-pointer")
                          }
                        >
                          {photo && (
                            <img
                              className="size-11 rounded-xl object-cover"
                              src={photo}
                              alt=""
                            />
                          )}
                          <span className="flex-1">{choice.name}</span>
                          <span
                            className={
                              "text-sm font-semibold " +
                              (soldOut ? "text-orange-900" : "text-gray-600")
                            }
                          >
                            {soldOut
                              ? "Indisponible"
                              : choice.price
                                ? "+" + price(choice.price)
                                : "Inclus"}
                          </span>
                          <span
                            className={
                              "relative grid size-6 shrink-0 place-items-center rounded-lg border " +
                              (checked
                                ? "border-lime-700 bg-brand"
                                : "border-gray-400 bg-white")
                            }
                          >
                            <input
                              type="checkbox"
                              className="absolute inset-0 size-full min-h-0 cursor-pointer opacity-0"
                              aria-label={choice.name}
                              checked={checked}
                              disabled={blocked}
                              onChange={() => toggle(group, choice)}
                            />
                            {checked && (
                              <Check
                                size={17}
                                strokeWidth={3}
                                className="pointer-events-none"
                              />
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
            {missing.length > 0 && (
              <button onClick={() => setOptions(selected.map((c) => c.name))}>
                Retirer {missing.join(", ")} <X size={17} />
              </button>
            )}
            <label className="block text-ink">
              <span className="mb-2 flex items-center gap-2 text-base font-bold">
                <NotebookPen size={18} />
                Note cuisine
              </span>
              <textarea
                rows={2}
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex. sans oignons, sauce à part…"
                className="block resize-none rounded-2xl bg-gray-50 text-base font-normal focus:outline-lime-700"
              />
            </label>
          </div>
        </div>
        <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white p-4 sm:px-6">
          {qty > 1 && (
            <p className="text-center text-sm text-gray-600">
              Les mêmes choix et la note s’appliquent aux {qty} articles.
            </p>
          )}
          <div role="status">
            {notice && (
              <p className="rounded-xl bg-amber-50 p-2 text-sm font-medium text-amber-950">
                {notice}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="flex items-center gap-1 rounded-2xl bg-gray-100 p-1">
              <button
                aria-label="Diminuer la quantité"
                className="size-12 border-0 bg-transparent"
                disabled={qty <= 1}
                onClick={() => setQty(qty - 1)}
              >
                <Minus size={20} />
              </button>
              <output
                aria-label="Quantité"
                className="min-w-6 text-center text-lg font-bold"
              >
                {qty}
              </output>
              <button
                aria-label="Augmenter la quantité"
                className="size-12 border-0 bg-transparent"
                disabled={qty >= limit}
                onClick={() => setQty(qty + 1)}
              >
                <Plus size={20} />
              </button>
            </div>
            <button
              className="primary min-h-14 min-w-[min(245px,100%)] flex-1 justify-between rounded-2xl px-4"
              disabled={!!notice}
              onClick={() =>
                onSave({
                  ...line,
                  qty,
                  note: note.trim(),
                  options: selected.map((c) => c.name),
                })
              }
            >
              <span className="flex items-center gap-2">
                {editing ? <Check size={19} /> : <ShoppingBasket size={19} />}
                {editing ? "Enregistrer" : "Ajouter au panier"}
              </span>
              <span aria-live="polite" className="whitespace-nowrap">
                {price(unitPrice * qty)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
