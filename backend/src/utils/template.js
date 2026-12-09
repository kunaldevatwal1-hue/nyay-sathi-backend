import Handlebars from 'handlebars';

const placeholderPattern = /\{\{\{?\s*([a-zA-Z][a-zA-Z0-9_.]*)\s*\}?}}/g;

export function extractPlaceholders(content = '') {
  const found = new Set();
  for (const match of String(content).matchAll(placeholderPattern))
    found.add(match[1]);
  return [...found];
}

export function renderTemplate(content, values) {
  const safeValues = Object.fromEntries(
    Object.entries(values ?? {}).filter(([key]) => /^[a-zA-Z][a-zA-Z0-9_.]*$/.test(key))
  );
  const compiled = Handlebars.compile(String(content ?? ''), {
    noEscape: false,
    strict: false,
    preventIndent: true,
  });
  return compiled(safeValues);
}
