import Link from "next/link";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/holdings", label: "Holdings" },
  { href: "/ask", label: "Ask" },
] as const;

export type NavPage = "/" | "/holdings" | "/ask";

/** Simple navigation between Overview and Holdings. */
export default function Nav({ current }: { current: NavPage }) {
  return (
    <nav aria-label="Dashboard" className="mt-4 flex gap-2">
      {LINKS.map((l) => {
        const active = l.href === current;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
