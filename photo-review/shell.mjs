/** Local-only Photo Review page: the shared Admin shell with the review body. */
import { translate } from './review-model.mjs';
import { renderLocalAdminShell } from '../kit-editor/local-shell.mjs';

const t = key => translate('en', key);
const label = (tag, key, attrs = '') => `<${tag}${attrs} data-photo-copy="${key}">${t(key)}</${tag}>`;
const button = (key, style = 'secondary', attrs = '') => label('button', key, ` class="app-link app-link-${style}" type="button" data-photo="${key}"${attrs}`);

export const renderPhotoReviewShell = html => renderLocalAdminShell(html, {
  title: t('title'), view: 'app-photo-review-view', style: '/__fc_photo_review__/photo-review/review.css', script: '/__fc_photo_review__/photo-review/review.mjs',
  body: `<div class="admin-licenses" data-admin-photo aria-busy="true">
          <p class="admin-licenses-message" data-photo="gate" role="status">${t('checking')}</p>${button('retry', 'secondary', ' hidden')}
          <div data-photo="content" hidden>
            <div class="photo-toolbar">
              <div class="admin-licenses-field" data-photo="queue"><select data-photo="picker" aria-labelledby="photo-queue-label"></select></div>
              <div class="photo-counts admin-licenses-caption"><span id="photo-queue-label" data-photo="queue-label"></span><span data-photo="pending" role="status"></span></div>
              ${button('refresh')}
            </div>
            <div class="photo-layout">
              <section class="app-panel photo-picture" aria-label="${t('photo')}" data-photo-aria="photo"><h2 data-photo="name"></h2><canvas data-photo="canvas" width="768" height="1024" role="img"></canvas>
                <div class="admin-licenses-actions">${button('discardOnly')}${button('discard')}${button('approve', 'primary')}</div>
                <p class="photo-message" data-photo="message" role="status"></p>
              </section>
              <section class="app-panel photo-details">
                ${label('h2', 'checks')}<ul class="photo-checks" data-photo="checks"></ul>
                ${label('h2', 'traits')}<ul class="photo-traits" lang="en" data-photo="traits" tabindex="0" aria-label="${t('traits')}" data-photo-aria="traits"></ul>
              </section>
            </div>
          </div>
          </div>`
});
