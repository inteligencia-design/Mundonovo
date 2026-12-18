// Use catalog relationships for each branch and retain the unassigned components.
export function buildBusinessHierarchy(graph, areas) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const links = new Map();
  const included = new Set(['brain']);
  for (const {from, to, type} of graph.edges) {
    if (type === 'agrupamento') continue;
    const [parent, child] = type === 'gera evidência' ? [from, to] : [to, from];
    if (!links.has(parent)) links.set(parent, new Set());
    links.get(parent).add(child);
  }

  function branch(id, ancestors = new Set()) {
    included.add(id);
    const visited = new Set([...ancestors, id]);
    const children = [...(links.get(id) ?? [])]
      .filter(child => nodes.has(child) && !visited.has(child))
      .map(child => branch(child, visited));
    return {node: nodes.get(id), children};
  }

  const businessAreas = areas.map(([id, name]) => {
    included.add(id);
    const modules = graph.nodes
      .filter(node => node.level === 3 && node.area === id)
      .map(node => branch(node.id));
    return {id, name, modules};
  });
  return {areas: businessAreas, shared: graph.nodes.filter(node => !included.has(node.id))};
}
