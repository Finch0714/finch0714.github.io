import MarkdownIt from './vendor/markdown-it-15.0.3.js';

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true });
const validate = markdown.validateLink.bind(markdown);
markdown.validateLink = (source) => {
  if (!validate(source)) return false;
  try {
    const url = new URL(source, document.baseURI);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol);
  } catch {
    return false;
  }
};

markdown.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
  const token = tokens[index];
  token.attrSet('rel', 'noopener noreferrer nofollow');
  const href = token.attrGet('href');
  try {
    const target = new URL(href, document.baseURI);
    if (target.origin !== location.origin && target.protocol !== 'mailto:') token.attrSet('target', '_blank');
  } catch { /* The validator already excludes malformed links. */ }
  return renderer.renderToken(tokens, index, options);
};

// Chat replies cannot initiate image/tracker requests merely by being shown.
markdown.renderer.rules.image = (tokens, index) =>
  markdown.utils.escapeHtml(tokens[index].content || '图片');
markdown.renderer.rules.table_open = () => '<div class="bot-markdown-table"><table>\n';
markdown.renderer.rules.table_close = () => '</table></div>\n';

export function renderMarkdown(container, source) {
  // HTML is exclusively produced by the configured renderer; raw model HTML is escaped.
  const template = document.createElement('template');
  template.innerHTML = markdown.render(source);
  container.replaceChildren(template.content);
}
