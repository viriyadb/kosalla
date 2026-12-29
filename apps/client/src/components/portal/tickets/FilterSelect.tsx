/** Dropdown saringan daftar tiket; nilai "" = semua. */
export default function FilterSelect({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  all: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-11 min-w-[45%] flex-1 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm font-medium text-[var(--k-ink)] focus:border-[var(--k-petrol)] focus:outline-none sm:min-w-0 sm:flex-none"
    >
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
