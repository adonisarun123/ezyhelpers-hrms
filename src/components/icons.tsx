type P = { className?: string };
const base = (d: string | string[]) =>
  function Icon({ className = "h-5 w-5" }: P) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {(Array.isArray(d) ? d : [d]).map((p, i) => <path key={i} d={p} />)}
      </svg>
    );
  };

export const HomeIcon = base(["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M9.5 21v-6h5v6"]);
export const UsersIcon = base(["M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19", "M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z", "M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35", "M15.5 3.6a3.5 3.5 0 0 1 0 6.8"]);
export const CalendarIcon = base(["M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12Z", "M4 10h16", "M8 3v4", "M16 3v4", "m9 15 2 2 4-4"]);
export const PlaneIcon = base(["M21 4 3 11l7 2.5L12.5 21 21 4Z", "m10 13.5 4.5-4.5"]);
export const WalletIcon = base(["M4 7.5A2.5 2.5 0 0 1 6.5 5H18v4", "M4 7.5V17a2 2 0 0 0 2 2h14v-6h-4a2 2 0 0 0 0 4h4", "M4 7.5A2.5 2.5 0 0 0 6.5 10H20v3"]);
export const CogIcon = base(["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6h.01A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z"]);
export const DocIcon = base(["M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8l-5-5Z", "M14 3v5h5", "M9 13h6", "M9 17h6"]);
export const LogoutIcon = base(["M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15", "M10 17l-5-5 5-5", "M5 12h11"]);
export const MenuIcon = base(["M4 6h16", "M4 12h16", "M4 18h16"]);
export const XIcon = base(["M6 6l12 12", "M18 6 6 18"]);
export const PlusIcon = base(["M12 5v14", "M5 12h14"]);
export const DownloadIcon = base(["M12 4v11", "m7 10 5 5 5-5", "M5 20h14"]);
export const SearchIcon = base(["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z", "m20 20-3.5-3.5"]);
export const CheckIcon = base(["m5 12.5 4.5 4.5L19 7.5"]);
export const AlertIcon = base(["M12 9v4", "M12 17h.01", "M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"]);
export const UserIcon = base(["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"]);
export const ChevronRight = base(["m9 6 6 6-6 6"]);
export const ChevronLeft = base(["m15 6-6 6 6 6"]);
export const BriefcaseIcon = base(["M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-10Z", "M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7", "M4 13h16"]);
export const UploadIcon = base(["M12 16V4", "m7 9 5-5 5 5", "M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16"]);
export const StarIcon = base("m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z");
export const GiftIcon = base(["M4 9.5A1.5 1.5 0 0 1 5.5 8h13A1.5 1.5 0 0 1 20 9.5V12H4V9.5Z", "M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12", "M12 8v13", "M12 8S10.5 3.5 8 4.5 9 8 12 8Z", "M12 8s1.5-4.5 4-3.5S15 8 12 8Z"]);
export const MegaphoneIcon = base(["M4 10v4a1 1 0 0 0 1 1h3l9 4.5v-15L8 9H5a1 1 0 0 0-1 1Z", "M8 15v4.5h3v-3", "M20 10v4"]);
