const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export const rupees = (n: number) => `₹${inr.format(n)}`;
export const num = (n: number) => inr.format(n);

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const periodLabel = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;

export const categoryLabel = (c: string) =>
  c === "field_helper" ? "Field helper" : "Office staff";

/** Days with at most one decimal: 28.5, 30 */
export const num1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
