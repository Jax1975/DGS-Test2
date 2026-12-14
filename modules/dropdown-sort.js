// Shared DGS dropdown ordering. UK English, case-insensitive and natural
// numeric order (2 before 10). Only a leading number or reference code
// counts as a numbered label; digits inside ordinary names do not.
const collator = new Intl.Collator("en-GB", { numeric: true, sensitivity: "base" });
const clean = value => String(value ?? "").trim();
const leadingReference = value => clean(value).match(/^(?:[A-Z]+[-_/]?)?\d+(?:[-_/.]\d+)*(?=\b|[A-Z])/i)?.[0] || "";
const digits = value => clean(value).match(/\d+/g) || [];

// Compare reference number components without integer-size limitations.
function compareNumbers(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = collator.compare(a[i], b[i]);
    if (order) return order;
  }
  return a.length - b.length;
}
function compareNumbered(a, b) {
  if (Boolean(a.length) !== Boolean(b.length)) return a.length ? -1 : 1;
  return compareNumbers(a, b);
}
export function compareDropdown(a, b) {
  const left = clean(a), right = clean(b);
  return compareNumbered(digits(leadingReference(left)), digits(leadingReference(right))) || collator.compare(left, right);
}
export function sortedDropdown(items, label = item => item) {
  return [...(items || [])].sort((a, b) => compareDropdown(label(a), label(b)));
}
// Toolbox talks have an explicit reference field. Sort numbered references
// first, then use the title for entries without a number. Preserve IDs.
export function compareTalks(a, b) {
  const left = a || {}, right = b || {};
  const an = digits(left.reference), bn = digits(right.reference);
  return compareNumbered(an, bn)
    || collator.compare(clean(left.title), clean(right.title))
    || collator.compare(clean(left.reference), clean(right.reference))
    || collator.compare(clean(left.revision), clean(right.revision));
}
