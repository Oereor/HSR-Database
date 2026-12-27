/** @typedef {{type: string, tagName?: string, properties?: Record<string, unknown>, children?: MarkdownNode[]}} MarkdownNode */

function scrollableTables() {
  /** @param {MarkdownNode} parent */
  function wrapTables(parent) {
    if (!parent.children) return;
    parent.children = parent.children.map((child) => {
      wrapTables(child);
      if (child.tagName !== 'table') return child;
      return {
        type: 'element',
        tagName: 'div',
        properties: { className: ['markdown-table-scroll'] },
        children: [child]
      };
    });
  }
  return wrapTables;
}

/** @type {import('mdsvex').MdsvexOptions} */
export const markdownOptions = {
  extensions: ['.svx'],
  rehypePlugins: [scrollableTables]
};
