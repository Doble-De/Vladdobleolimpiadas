export const POINTS_MULTIPLIER = 1000;

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

export function toArray(object) {
  return Object.entries(object || {}).map(([id, value]) => ({
    id,
    ...(value || {})
  }));
}

export function formatPoints(value) {
  const total = (Number(value) || 0) * POINTS_MULTIPLIER;

  return new Intl.NumberFormat("es-ES", {
    maximumFractionDigits: 0
  }).format(total);
}