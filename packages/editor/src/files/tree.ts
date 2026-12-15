export type TreeNode = {
  name: string;
  /** Project-relative path ("" for the project root). */
  path: string;
  kind: "dir" | "file";
  children?: TreeNode[];
};

/** Turn flat paths into a folder tree: folders first, then files, each alphabetical. */
export function buildTree(files: string[], dirs: string[] = []): TreeNode {
  const root: TreeNode = { name: "", path: "", kind: "dir", children: [] };
  const dirNode = (p: string): TreeNode => {
    if (!p) return root;
    const parts = p.split("/");
    let node = root;
    let sofar = "";
    for (const part of parts) {
      sofar = sofar ? `${sofar}/${part}` : part;
      let next = node.children!.find((c) => c.kind === "dir" && c.name === part);
      if (!next) {
        next = { name: part, path: sofar, kind: "dir", children: [] };
        node.children!.push(next);
      }
      node = next;
    }
    return node;
  };
  for (const d of dirs) dirNode(d);
  for (const f of files) {
    const i = f.lastIndexOf("/");
    const parent = dirNode(i === -1 ? "" : f.slice(0, i));
    parent.children!.push({ name: f.slice(i + 1), path: f, kind: "file" });
  }
  const sort = (n: TreeNode) => {
    n.children?.sort((a, b) => (a.kind !== b.kind ? (a.kind === "dir" ? -1 : 1) : a.name.localeCompare(b.name)));
    n.children?.forEach(sort);
  };
  sort(root);
  return root;
}

/** The folder a path lives in ("" for the root). */
export const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
