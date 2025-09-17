const fs = require('fs')

const obj = JSON.parse(fs.readFileSync('data.json', 'utf-8'))

function generateCSV(data) {
  if (!data || !data.collection) throw new Error("Invalid data: missing collection");

  const collectionKey = Object.keys(data.collection)[0];
  const collectionEntry = data.collection[collectionKey];
  if (!collectionEntry || !collectionEntry.value) throw new Error("Invalid collection structure");
  const collection = collectionEntry.value;
  const schema = collection.schema || {};

  const formatProps = collection.format && collection.format.collection_page_properties;
  const orderFromFormat = Array.isArray(formatProps) ? formatProps.map(p => p.property) : [];
  const schemaKeys = Object.keys(schema);

  const columnIds = [
    ...new Set([...orderFromFormat.filter(Boolean), ...schemaKeys])
  ];

  const headers = columnIds.map(id => {
    const s = schema[id];
    if (!s) return id;
    if (typeof s.name === "string") return s.name;
    if (Array.isArray(s.name)) {
      const collected = [];
      (function walk(x){
        if (x == null) return;
        if (typeof x === "string") { collected.push(x); return; }
        if (Array.isArray(x)) x.forEach(walk);
        else if (typeof x === "object") Object.values(x).forEach(walk);
      })(s.name);
      return collected.join(" ");
    }
    return id;
  });

  function collectPrimitives(node, out = []) {
    if (node == null) return out;
    if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
      out.push(String(node));
      return out;
    }
    if (Array.isArray(node)) {
      for (const it of node) collectPrimitives(it, out);
      return out;
    }
    if (typeof node === "object") {
      if (node.type === "date" && (node.start_date || node.start)) {
        const start = node.start_date ?? node.start;
        const end = node.end_date ?? node.end;
        out.push(end ? `${start}/${end}` : start);
        return out;
      }
      if (typeof node.value === "string") { out.push(node.value); return out; }
      if (typeof node.name === "string") { out.push(node.name); return out; }
      for (const v of Object.values(node)) collectPrimitives(v, out);
      return out;
    }
    return out;
  }

  function sanitizeTokens(arr) {
    return arr
      .map(s => s.trim())
      .filter(s => s.length > 0 && s !== "‣" && s !== "fpp");
  }

  function formatPropertyValue(prop) {
    if (prop === undefined || prop === null) return "";
    const collected = collectPrimitives(prop);
    const cleaned = sanitizeTokens(collected);
    return cleaned.join(", ");
  }

  const rows = [];
  const collectionId = collection.id;
  if (!data.block) return "";
  for (const [blockKey, blockEntry] of Object.entries(data.block)) {
    if (!blockEntry || !blockEntry.value) continue;
    const block = blockEntry.value;
    if (block.parent_table !== "collection" || block.parent_id !== collectionId) continue;
    const props = block.properties || {};
    const row = columnIds.map(colId => {
      const raw = props[colId];
      return formatPropertyValue(raw);
    });
    rows.push(row);
  }

  function csvEscape(cell) {
    if (cell == null) return "";
    const s = String(cell);
    const escaped = s.replace(/"/g, '""');
    return `"${escaped}"`;
  }

  const csvLines = [];
  csvLines.push(headers.map(csvEscape).join(","));
  for (const r of rows) {
    csvLines.push(r.map(csvEscape).join(","));
  }
  return csvLines.join("\n");
}

const csv = generateCSV(obj);

fs.writeFileSync('data.csv', csv, 'utf-8')

