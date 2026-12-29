import { foodImage } from "./MenuGrid";
import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Snowflake,
  Thermometer,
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
  exclusive?: boolean;
  requiresSauce?: boolean;
  photo?: string;
  left?: number;
  paused?: boolean;
};
type Group = {
  name: string;
  min: number;
  max: number;
  paused?: boolean;
  choices: Choice[];
  defaultChoice?: string;
};
type Product = Choice & {
  id: string;
  category: string;
  size?: string;
  groups?: Group[];
};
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
  if (choice.photo) return foodImage({ id: choice.photo });
  if (/sans /i.test(choice.name)) return;
  if (/fromage|cheddar|mozzarella/i.test(choice.name))
    return "/food/cheese.jpg";
  if (/sauce/i.test(choice.name)) return "/food/sauce.jpg";
  if (/frites/i.test(choice.name)) return "/food/fries.jpg";
}

function sauceColor(name: string) {
  if (/ketchup/i.test(name)) return "#d3310f";
  if (/harissa/i.test(name)) return "#912719";
  if (/barbecue|bbq/i.test(name)) return "#743421";
  if (/mayo|ail/i.test(name)) return "#fff1c2";
  if (/blanche/i.test(name)) return "#faf8ea";
  if (/moutarde|curry/i.test(name)) return "#f7bd24";
  if (/algérienne|algerienne/i.test(name)) return "#f88b3d";
  if (/samouraï|samourai/i.test(name)) return "#e45624";
  if (/andalouse/i.test(name)) return "#f7ab65";
  if (/biggy|burger/i.test(name)) return "#e6a245";
  if (/poivre/i.test(name)) return "#b99c7a";
  if (/verte|pesto/i.test(name)) return "#587b2e";
  return "#fad49c";
}

function ChoiceIcon({ group, choice }: { group: Group; choice: Choice }) {
  if (group.name === "Service") {
    if (choice.name === "Fraîche")
      return (
        <Snowflake aria-hidden size={18} className="shrink-0 text-sky-600" />
      );
    if (choice.name === "Température ambiante")
      return (
        <Thermometer
          aria-hidden
          size={18}
          className="shrink-0 text-amber-700"
        />
      );
  }
  if (choice.exclusive || /^sans /i.test(choice.name))
    return <Ban aria-hidden size={18} className="shrink-0 text-gray-500" />;
  if (/^sauces?$/i.test(group.name))
    return (
      <span
        aria-hidden
        className="size-[18px] shrink-0 rounded-full border border-black/15 shadow-[inset_0_2px_3px_#0002,inset_0_-2px_3px_#fff7]"
        style={{ backgroundColor: sauceColor(choice.name) }}
      />
    );
  const photo = choicePhoto(choice);
  return photo ? (
    <img
      alt=""
      className="size-9 shrink-0 rounded-lg object-cover"
      src={photo}
    />
  ) : null;
}

function initialOptions(product: Product, line: Line) {
  if (line.options !== undefined) return line.options;
  return (product.groups ?? []).flatMap((g) => {
    if (g.paused || !g.defaultChoice || g.max === 0) return [];
    const choice = g.choices.find((c) => c.name === g.defaultChoice);
    return choice && !unavailable(choice, line.qty) ? [choice.name] : [];
  });
}

function updateOptions(
  options: string[],
  group: Group,
  choice: Choice,
  replaceDefault: boolean,
) {
  if (options.includes(choice.name))
    return options.filter((name) => name !== choice.name);
  const replaceAll = replaceDefault || group.max === 1 || choice.exclusive;
  const retained = options.filter(
    (name) =>
      !group.choices.some(
        (c) => c.name === name && (replaceAll || c.exclusive),
      ),
  );
  return [...retained, choice.name];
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
  const [options, setOptions] = useState<string[]>(() =>
    initialOptions(product, line),
  );
  const [failed, setFailed] = useState(false);
  const sauceChanged = useRef(false);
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
  const sauces = groups.find((g) => g.name === "Sauces");
  const hasSauce = (names: string[]) =>
    sauces?.choices.some((c) => !c.exclusive && names.includes(c.name)) ??
    false;
  const extraAllowed = hasSauce(options);
  function toggle(group: Group, choice: Choice) {
    // A preselected house sauce is replaced on the first named selection only.
    const replaceDefault =
      group === sauces &&
      !sauceChanged.current &&
      group.defaultChoice === "Sauce maison" &&
      options.includes(group.defaultChoice) &&
      group.choices.filter(isSelected).length === 1;
    if (group === sauces) sauceChanged.current = true;
    const next = updateOptions(options, group, choice, replaceDefault);
    if (group === sauces && !hasSauce(next)) {
      const extras = selected.filter((c) => c.requiresSauce);
      setOptions(next.filter((name) => !extras.some((c) => c.name === name)));
    } else setOptions(next);
  }
  const missing = options.filter(
    (name) => !selected.some((c) => c.name === name),
  );
  const invalid = groups.find((g) => {
    const checked = g.choices.filter(isSelected);
    return (
      checked.length < g.min ||
      checked.length > g.max ||
      (checked.length > 1 && checked.some((c) => c.exclusive))
    );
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
      : !extraAllowed && selected.some((c) => c.requiresSauce)
        ? "Sélectionnez une sauce ou retirez le supplément."
        : selected.some((c) => unavailable(c, qty))
          ? "Retirez le choix indisponible ou réduisez la quantité."
          : missing.length
            ? "Certains choix ont été retirés de la carte."
            : invalid
              ? invalid.name + " · " + instructions(invalid)
              : "";
  const hero = !failed && foodImage(product);
  const compact =
    groups.length === 0 ||
    (groups.length === 1 && groups[0].choices.length <= 3);
  const noteField = (
    <label className="mt-auto block text-ink">
      <span className="mb-2 flex items-center gap-2 text-sm font-bold">
        <NotebookPen size={16} />
        Note cuisine
      </span>
      <textarea
        rows={2}
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          product.category === "Boissons"
            ? "Ex. sans glaçons…"
            : "Ex. sauce à part…"
        }
        className="block resize-none rounded-xl bg-white text-base font-normal focus:outline-lime-700 md:min-h-24"
      />
    </label>
  );
  return (
    <dialog
      ref={modal}
      aria-labelledby="customize-name"
      className={
        "fixed inset-0 m-auto max-w-[96vw] max-h-[96dvh] overflow-hidden rounded-3xl bg-white text-ink shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-xs " +
        (compact ? "w-[768px]" : "w-[960px]")
      }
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
          className="absolute z-10 top-2 right-2 size-12 rounded-full border-none bg-white shadow-md md:bg-gray-100 md:shadow-none"
        >
          <X size={22} />
        </button>
        <div className="min-h-0 overflow-y-auto overscroll-contain md:grid md:grid-cols-[32%_1fr]">
          <div className="flex min-w-0 flex-col border-gray-200 bg-gray-50 md:border-e">
            <div
              className={
                "relative grid shrink-0 place-items-center overflow-hidden bg-ink " +
                (compact ? "h-36 md:h-44" : "h-[clamp(136px,27dvh,238px)]")
              }
            >
              {hero ? (
                <img
                  alt=""
                  src={hero}
                  onError={() => setFailed(true)}
                  className="size-full object-cover absolute inset-0"
                />
              ) : (
                <Utensils size={82} className="text-white/45" />
              )}
            </div>
            <div className="flex grow flex-col gap-3 p-4 md:p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-lime-800">
                  {product.category}
                  {product.size && " · " + product.size}
                </p>
                <h2
                  id="customize-name"
                  className="mt-1 text-2xl font-extrabold leading-tight"
                >
                  {product.name}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <strong className="text-lg">{price(product.price)}</strong>
                  {unitPrice > product.price && (
                    <span className="rounded-lg bg-lime-100 px-2 py-1 text-sm font-semibold text-lime-950">
                      +{price(unitPrice - product.price)}
                    </span>
                  )}
                </div>
              </div>
              {!compact && noteField}
            </div>
          </div>
          <div className="min-w-0 space-y-4 p-4 md:p-5">
            {groups.length === 0 && (
              <h3 className="mt-1 font-bold text-lg">Choisissez la quantité</h3>
            )}
            {groups.map((group, index) => {
              const count = group.choices.filter(isSelected).length;
              return (
                <fieldset key={group.name + index} className="min-w-0">
                  <legend className="mb-2 w-full">
                    <span
                      className={
                        "flex flex-wrap items-center gap-2 " +
                        (index === 0 ? "md:pe-12" : "")
                      }
                    >
                      <strong className="text-lg">{group.name}</strong>
                      <span
                        className={
                          "rounded-full px-2.5 py-1 text-xs font-semibold " +
                          (count
                            ? "bg-lime-100 text-lime-950"
                            : "bg-gray-100 text-gray-600")
                        }
                      >
                        {count
                          ? count + " / " + group.max
                          : instructions(group)}
                      </span>
                    </span>
                  </legend>
                  <div
                    className={
                      "grid grid-cols-2 gap-2 " +
                      (group.choices.length > 2 &&
                      group.choices.length !== 4 &&
                      !compact
                        ? "min-[930px]:grid-cols-3"
                        : "")
                    }
                  >
                    {group.choices.map((choice) => {
                      const checked = isSelected(choice);
                      const soldOut = unavailable(choice, qty);
                      const needsSauce = choice.requiresSauce && !extraAllowed;
                      const blocked =
                        !checked &&
                        (soldOut ||
                          needsSauce ||
                          group.max === 0 ||
                          (!choice.exclusive &&
                            group.max > 1 &&
                            count >= group.max));
                      return (
                        <label
                          key={choice.name}
                          className={
                            "flex min-h-12 items-center gap-2 rounded-xl border px-2 py-1 text-sm text-ink transition-colors focus-within:ring-2 focus-within:ring-lime-700 " +
                            (checked
                              ? "border-lime-600 bg-lime-50 shadow-[inset_0_0_0_1px_#65a30d]"
                              : "border-gray-200") +
                            (blocked
                              ? " cursor-not-allowed opacity-50"
                              : " cursor-pointer")
                          }
                        >
                          <ChoiceIcon group={group} choice={choice} />
                          <span className="min-w-0 flex-1 leading-tight wrap-anywhere">
                            {choice.name}
                            {(soldOut || needsSauce || choice.price > 0) && (
                              <span
                                className={
                                  "mt-0.5 block text-xs " +
                                  (soldOut
                                    ? "text-orange-900"
                                    : "text-gray-600")
                                }
                              >
                                {soldOut
                                  ? "Indisponible"
                                  : needsSauce
                                    ? "Choisir une sauce"
                                    : (choice.requiresSauce
                                        ? "Maison · "
                                        : "") +
                                      "+" +
                                      price(choice.price)}
                              </span>
                            )}
                          </span>
                          <span
                            className={
                              "relative grid size-5 shrink-0 place-items-center rounded-md border " +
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
                                size={15}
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
            {compact && noteField}
            {missing.length > 0 && (
              <button onClick={() => setOptions(selected.map((c) => c.name))}>
                Retirer {missing.join(", ")} <X size={17} />
              </button>
            )}
          </div>
        </div>
        <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white px-4 py-3 md:px-5">
          {notice && (
            <p
              role="status"
              className="rounded-xl bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-950"
            >
              {notice}
            </p>
          )}
          {qty > 1 && (
            <p className="text-sm text-center text-gray-600 md:hidden">
              Mêmes choix pour les {qty} articles
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="hidden md:block md:w-[30%]">
              <p className="font-bold">
                {price(unitPrice)}{" "}
                <span className="font-normal text-gray-600">par article</span>
              </p>
              {qty > 1 && (
                <p className="text-sm text-gray-600">
                  Mêmes choix pour les {qty} articles
                </p>
              )}
            </div>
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
