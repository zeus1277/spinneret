/** Turn a node name into a valid class name: "my cube" → "MyCube". */
export function toClassName(name: string): string {
  const joined = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
  if (!joined) return "Script";
  return /^[0-9]/.test(joined) ? `_${joined}` : joined;
}

/** Starter code for a new script attached to a node of `baseType`. */
export function scriptTemplate(className: string, baseType: string): string {
  return `import { ${baseType} } from "@engine/runtime";

export default class ${className} extends ${baseType} {
  // Called once when the scene starts.
  _ready() {}

  // Called every frame. delta = seconds since the last frame.
  _process(delta: number) {}
}
`;
}
