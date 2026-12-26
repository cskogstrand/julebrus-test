import { cloneElement, useEffect, useId, useRef, useState } from "react";
import type {
  ButtonHTMLAttributes,
  CSSProperties,
  ReactElement,
  ReactNode,
} from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, History, Lock, Star, X } from "lucide-react";
import type { Entry, Reveal, SodaOptions } from "../shared/types";
import { points } from "./format";
import {
  avatarSrc,
  containerShape,
  faint,
  isSugarFree,
  productPhotos,
  revealOptions,
  ribbon,
  sodaPhotoSrc,
  splitName,
} from "./model";
import type { PhotoItem, SodaName } from "./model";
import { confirmDiscard, useUnsaved } from "./unsaved";
import type { Unsaved } from "./unsaved";

export const cls = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

// Runs one request at a time and keeps its busy and error state.
export function useRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Noe gikk galt. Prøv igjen.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

// `busy` is the label to show while working, e.g. busy={saving && 'Lagrer …'}.
export function Button({
  variant,
  compact,
  busy,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "secondary" | "quiet" | "danger";
  compact?: boolean;
  busy?: string | false;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={cls("button", variant, compact && "compact", className)}
      disabled={rest.disabled || !!busy}
      aria-busy={busy ? true : undefined}
    >
      {busy || children}
    </button>
  );
}

// Label above one control. Wires id, hint and error to the control.
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactElement<{
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }>;
}) {
  const id = useId();
  const note = error || hint ? id + "-note" : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        "aria-describedby": note,
        "aria-invalid": error ? true : undefined,
      })}
      {error ? (
        <p className="field-error" id={note}>
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      ) : (
        hint && (
          <p className="field-hint" id={note}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function ErrorNote({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="error-note" role="alert">
      <CircleAlert size={16} aria-hidden="true" />
      {children}
    </p>
  );
}

type Container = SodaOptions["containers"][number]["shape"];

// The shape the container has in the admin's list. Containers that are not listed still get one: anything
// that is not a can or plastic is drawn as a glass bottle.
export function containerKind(container = ""): Container {
  const shape = containerShape(container);
  if (shape) return shape;
  const text = container.toLocaleLowerCase("nb");
  if (/boks|can/.test(text)) return "can";
  if (/plast|pet/.test(text)) return "plastic";
  return "glass";
}

// One silhouette per container on a shared 30 × 56 canvas; `label` is where the face sits.
const shapes: Record<
  Container,
  { body: string; label: [number, number, number]; eyes: number }
> = {
  glass: {
    body: "M11 6h8v9c0 5 8 6 8 14v20a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V29c0-8 8-9 8-14z",
    label: [5.5, 30, 19],
    eyes: 37,
  },
  plastic: {
    body: "M11 9.5h8c0 5 7 6 7 13V26c0 1.6-1.4 1.9-1.4 3.5S26 31.4 26 33v17a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V33c0-1.6 1.4-1.9 1.4-3.5S4 27.6 4 26v-3.5c0-7 7-8 7-13z",
    label: [5.5, 35, 19],
    eyes: 41.5,
  },
  can: {
    body: "M7 17h16l2.5 4v29a4.5 4.5 0 0 1-4.5 4.5H9A4.5 4.5 0 0 1 4.5 50V21z",
    label: [6, 28, 18],
    eyes: 35,
  },
};

export function ContainerShape({ kind }: { kind: Container }) {
  return (
    <>
      {kind === "glass" && <rect x="10" width="10" height="5" rx="2" />}
      {kind === "plastic" && (
        <>
          <rect x="10.5" width="9" height="5.5" rx="1.5" />
          <rect x="9.5" y="6.5" width="11" height="2" rx="1" />
        </>
      )}
      {kind === "can" && (
        <g fill="var(--metal)">
          <rect x="12" y="10.5" width="6" height="2.5" rx="1.25" />
          <rect x="6" y="13.5" width="18" height="3" rx="1.5" />
        </g>
      )}
      <path d={shapes[kind].body} />
    </>
  );
}

// A drop in the ribbon colour of the nearest `data-ribbon`.
// A wrapped candy on the diagonal, filled like the drop and the container so the three facts match.
// Sugar-free fades the candy and strikes it through the other way.
export function SugarIcon({ free }: { free?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <g transform="rotate(45 10 10)" opacity={free ? 0.45 : undefined}>
        <ellipse cx="10" cy="10" rx="4.5" ry="4" />
        <path d="M5.5 10 1 6.5v7zM14.5 10l4.5-3.5v7z" />
      </g>
      {free && <path d="M3 17 17 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

export function Drop() {
  return (
    <svg className="drop" viewBox="0 0 16 20" aria-hidden="true">
      <path
        fill="var(--ribbon)"
        d="M8 1c3 4.5 6 7.6 6 11.2A6 6 0 0 1 2 12.2C2 8.6 5 5.5 8 1z"
      />
    </svg>
  );
}

// The soda's portrait: its own photo, else its product photo, else the mascot drawn as the soda's container
// (glass bottle, plastic bottle or can) in the soda's ribbon colour. Sizes: s 28, m 44, l 96px.
export function Bottle({
  entry,
  testId,
  size = "m",
  hex,
  shape,
  zoom,
}: {
  entry: Pick<Entry, "color" | "photoId"> &
    Partial<Pick<Entry, "id" | "productId" | "container" | "name">>;
  testId?: string;
  size?: "s" | "m" | "l";
  // Draw this colour or shape instead of the entry's: previews of options that are not saved yet.
  hex?: string;
  shape?: Container;
  // A photo opens full screen on click, with all the product's photos to browse. Not for a bottle inside a
  // link.
  zoom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const own = sodaPhotoSrc(entry, testId);
  const history = entry.productId ? productPhotos(entry.productId) : [];
  const src = own ?? history[0]?.src;
  if (src) {
    // The soda shows its own photo while its product has a newer one.
    const older = !!own && !!history[0] && history[0].id !== entry.photoId;
    const note = older ? "Eget bilde for luken. Produktbildet er nyere." : undefined;
    const img = (
      <img className={"bottle bottle-" + size} src={src} alt="" loading="lazy" />
    );
    if (!zoom) return img;
    const title = entry.name ?? "Bilde av brusen";
    const photos = history.some((photo) => photo.src === src)
      ? history
      : [{ id: entry.photoId ?? "", src, caption: "Denne luken", entryId: entry.id }, ...history];
    return (
      <>
        <button
          type="button"
          className="bottle-zoom"
          aria-label={"Vis bildet i fullskjerm: " + title + (note ? ". " + note : "")}
          title={note}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        >
          {img}
          {older && size !== "s" && (
            <span className="photo-older" aria-hidden="true">
              <History size={14} />
            </span>
          )}
        </button>
        {open && (
          <PhotoView
            title={title}
            photos={photos}
            start={Math.max(0, photos.findIndex((photo) => photo.src === src))}
            entryId={entry.id}
            onClose={() => setOpen(false)}
          />
        )}
      </>
    );
  }
  const kind = shape ?? containerKind(entry.container);
  const { label, eyes } = shapes[kind];
  return (
    <svg
      className={"bottle bottle-" + size}
      data-ribbon={ribbon(entry.color)}
      style={
        hex
          ? ({
              "--ribbon": hex,
              "--ribbon-edge": faint(hex) ? "var(--numeral)" : "none",
            } as CSSProperties)
          : undefined
      }
      viewBox="0 0 30 56"
      fill="var(--ribbon)"
      aria-hidden="true"
    >
      <ContainerShape kind={kind} />
      <rect
        x={label[0]}
        y={label[1]}
        width={label[2]}
        height="14"
        rx="3"
        fill="var(--bottle-label)"
        stroke="none"
      />
      <circle
        cx="11.5"
        cy={eyes}
        r="1.7"
        fill="var(--bottle-face)"
        stroke="none"
      />
      <circle
        cx="18.5"
        cy={eyes}
        r="1.7"
        fill="var(--bottle-face)"
        stroke="none"
      />
    </svg>
  );
}

// A soda's photo full screen, with the product's other photos to browse: buttons, arrow keys, or a click on the
// photo to close. The first is the product photo.
function PhotoView({
  title,
  photos,
  start,
  entryId,
  onClose,
}: {
  title: string;
  photos: PhotoItem[];
  start: number;
  // The soda the photos were opened from, to mark its own photo.
  entryId?: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const photo = photos[index];
  const many = photos.length > 1;
  const step = (by: number) =>
    setIndex((current) => (current + by + photos.length) % photos.length);
  useEffect(() => {
    if (!many) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const tags = [
    index === 0 && "Produktbilde",
    entryId && photo.entryId === entryId && "Bildet til denne luken",
  ].filter(Boolean);
  return (
    <Dialog title={title} className="photo-view" onClose={onClose}>
      <img src={photo.src} alt={title + ", " + photo.caption} onClick={onClose} />
      <div className="photo-strip">
        {many && (
          <button
            type="button"
            className="icon-button"
            aria-label="Forrige bilde"
            onClick={() => step(-1)}
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
        )}
        <p aria-live="polite">
          <b>{photo.caption}</b>
          <span>
            {[...tags, many && `${index + 1} av ${photos.length}`].filter(Boolean).join(" · ")}
          </span>
        </p>
        {many && (
          <button
            type="button"
            className="icon-button"
            aria-label="Neste bilde"
            data-autofocus
            onClick={() => step(1)}
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        )}
      </div>
    </Dialog>
  );
}

// Colour, container and sugar as icons only (names for screen readers and hover): a drop in the soda's colour,
// the container's outline, a candy with or without a strike.
export function SodaMeta({
  entry,
}: {
  entry: Pick<Entry, "color" | "container" | "sugar">;
}) {
  const sugarFree = isSugarFree(entry.sugar);
  if (!entry.color && !entry.container && !entry.sugar) return null;
  return (
    <span className="soda-meta">
      {entry.color && (
        <span className="soda-fact" data-ribbon={ribbon(entry.color)} title={entry.color + " brus"}>
          <Drop />
          <span className="sr-only">{entry.color} brus</span>
        </span>
      )}
      {entry.container && (
        <span className="soda-fact" title={entry.container}>
          <svg viewBox="0 0 30 56" fill="currentColor" aria-hidden="true">
            <ContainerShape kind={containerKind(entry.container)} />
          </svg>
          <span className="sr-only">{entry.container}</span>
        </span>
      )}
      {sugarFree ? (
        <span className="soda-fact sugar-free" title="Sukkerfri">
          <SugarIcon free />
          <span className="sr-only">Sukkerfri</span>
        </span>
      ) : (
        entry.sugar && (
          <span className="soda-fact" title="Med sukker">
            <SugarIcon />
            <span className="sr-only">Med sukker</span>
          </span>
        )
      )}
    </span>
  );
}

export function NamePlate({ name }: { name: string | SodaName }) {
  const [main, rest] = splitName(name);
  return (
    <span className="plate">
      <b>{main}</b> {rest && <span>{rest}</span>}
    </span>
  );
}

// A soda's name as brand and product name: the brand carries the weight, the product name is muted.
// `stack` puts the product name on its own line under the brand, for headings and narrow cells.
export function SodaTitle({
  soda,
  stack,
}: {
  soda: string | SodaName;
  stack?: boolean;
}) {
  const [brand, rest] = splitName(soda);
  return (
    <span className={cls("soda-title-name", stack && "stack")}>
      <span className="soda-brand">{brand}</span>
      {rest && <span className="soda-product">{" " + rest}</span>}
    </span>
  );
}

export function DoorTab({ n }: { n: number }) {
  return (
    <span className="door-tab" title={"Luke " + n}>
      <span className="sr-only">Luke </span>
      {n}
    </span>
  );
}

// Round medal: 1 gold, 2 silver, 3 bronze, the rest plain. Without a rank it shows a dash.
export function RankMedal({ rank }: { rank?: number }) {
  return (
    <span className={cls("medal", !!rank && rank <= 3 && "medal-" + rank)}>
      {rank ?? "–"}
      <span className="sr-only">{rank ? ". plass" : " uten plassering"}</span>
    </span>
  );
}

// Points on the soda's ribbon colour; a dash until there is a score, a lock while the scores are sealed.
export function ScoreBadge({
  value,
  color = "",
  small,
  star,
  sealed,
}: {
  value?: number | null;
  color?: string;
  small?: boolean;
  star?: boolean;
  sealed?: boolean;
}) {
  if (sealed && value == null)
    return (
      <span className={cls("score", small && "small")} title={sealedTitle}>
        <Lock size={small ? 12 : 16} strokeWidth={2.5} aria-hidden="true" />
        <span className="sr-only">Skjult til alle har gitt poeng</span>
      </span>
    );
  return (
    <span
      className={cls("score", small && "small", star && "starred")}
      data-ribbon={value == null ? undefined : ribbon(color)}
      title={star ? "Snittpoeng" : undefined}
    >
      {star && <Star size="0.8em" fill="currentColor" strokeWidth={0} aria-hidden="true" />}
      {value == null ? "–" : points(value)}
    </span>
  );
}

const sealedTitle = "Poengene vises når alle rundt bordet har gitt poeng";

// Someone else's score while the soda is sealed: given, but not shown. `lock` is a sealed average;
// `short` keeps only the tick for tight chips.
export function Sealed({ lock, short }: { lock?: boolean; short?: boolean }) {
  return (
    <span className="sealed" title={sealedTitle}>
      {lock ? (
        <>
          <Lock size={14} strokeWidth={2.5} aria-hidden="true" />
          <span className="sr-only">skjult til alle har gitt poeng</span>
        </>
      ) : (
        <>
          <Check size={14} strokeWidth={3} aria-hidden="true" />
          <span className={short ? "sr-only" : undefined}>avgitt</span>
        </>
      )}
    </span>
  );
}

// A person's round badge: the picture of the account `userId` when it has one, otherwise the initial.
// `picture` is an unsaved choice to show instead: a new JPEG, or null for no picture.
export function Avatar({
  name,
  userId,
  picture,
}: {
  name: string;
  userId?: string | null;
  picture?: string | null;
}) {
  const src = picture === undefined ? avatarSrc(userId) : picture;
  // A picture that was replaced since the state was loaded no longer exists.
  const [missing, setMissing] = useState("");
  if (src && src !== missing)
    return (
      <img
        className="avatar"
        src={src}
        alt=""
        onError={() => setMissing(src)}
      />
    );
  return (
    <span className="avatar" aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// A participant with a value. Without a value the chip shows the waiting state.
export function PersonChip({
  name,
  userId,
  value,
}: {
  name: string;
  userId?: string | null;
  value?: ReactNode;
}) {
  const waiting = value == null;
  return (
    <span className={cls("person", waiting && "waiting")}>
      <Avatar name={name} userId={userId} />
      <span>{name}</span>
      <b>
        {waiting ? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">venter</span>
          </>
        ) : (
          value
        )}
      </b>
    </span>
  );
}

export function EmptyState({
  title,
  children,
  action,
  color = "Rød",
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  color?: string;
}) {
  return (
    <div className="empty">
      <Bottle entry={{ color }} size="l" />
      <p className="empty-title">{title}</p>
      {children && <div className="empty-text">{children}</div>}
      {action}
    </div>
  );
}

// Modal dialog for tasks that need protected focus. Escape, the close button and the backdrop call onClose.
// With `unsaved` set they ask before the changes are lost, and so does leaving the page.
// Focus starts on the element marked data-autofocus, otherwise on the close button.
export function Dialog({
  title,
  onClose,
  children,
  className,
  unsaved,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  unsaved?: Unsaved;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useUnsaved(unsaved);
  const close = () => confirmDiscard(unsaved, onClose);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={cls("dialog", className)}
      aria-labelledby={id}
      onCancel={(event) => {
        if (event.target !== event.currentTarget || !event.cancelable) return;
        event.preventDefault();
        close();
      }}
      // Chrome lets a repeated Escape close the dialog without a cancel to stop. Open it again, so the page
      // and the dialog agree, and close it the usual way.
      onClose={(event) => {
        const dialog = event.currentTarget;
        if (event.target !== dialog || dialog.open || !dialog.isConnected) return;
        dialog.showModal();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Lukk"
            onClick={close}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

// A closed part of a page, for what is rarely needed. `open` is how it starts.
export function Fold({
  title,
  open,
  className,
  children,
}: {
  title: ReactNode;
  open?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(!!open);
  return (
    <details
      className={cls("card fold", className)}
      open={shown}
      onToggle={(event) =>
        event.target === event.currentTarget && setShown(event.currentTarget.open)
      }
    >
      <summary>
        <h2>{title}</h2>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}

export interface TabItem {
  key: string;
  label: string;
  // With an href the tab is a link to a route; without, a button that calls onChange.
  href?: string;
}

export function SubTabs({
  label,
  items,
  current,
  onChange,
}: {
  label: string;
  items: TabItem[];
  current: string;
  onChange?: (key: string) => void;
}) {
  const Tag = items.some((item) => item.href) ? "nav" : "div";
  return (
    <Tag
      className="segmented"
      aria-label={label}
      role={Tag === "div" ? "group" : undefined}
    >
      {items.map((item) =>
        item.href ? (
          <a
            key={item.key}
            href={item.href}
            aria-current={item.key === current ? "page" : undefined}
          >
            {item.label}
          </a>
        ) : (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === current}
            onClick={() => onChange?.(item.key)}
          >
            {item.label}
          </button>
        ),
      )}
    </Tag>
  );
}

// The peek rule as a radio group, for the new-calendar form and the test settings.
export function RevealField({
  value,
  onChange,
}: {
  value: Reveal;
  onChange: (value: Reveal) => void;
}) {
  return (
    <fieldset className="choices">
      <legend>Hva kan deltakerne se før dagen?</legend>
      {revealOptions.map((option) => (
        <label className="choice" key={option.value}>
          <input
            type="radio"
            name="reveal"
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>
            <b>{option.label}</b>
            <small>{option.help}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
