/** Translates the Kit Editor card of the Admin directory. */
import { languages, translate } from './kit-model.mjs';
const page = document.documentElement;
function paint() {
  const lang = languages.includes(page.lang) ? page.lang : 'en';
  for (const node of document.querySelectorAll('[data-admin-panel="kits"] [data-kit-copy]')) node.textContent = translate(lang, node.dataset.kitCopy);
}
new MutationObserver(paint).observe(page, { attributes: true, attributeFilter: ['lang'] });
paint();
