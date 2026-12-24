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
            <div class="admin-licenses-actions photo-status"><p class="admin-licenses-message" data-photo="message" role="status"></p>${button('refresh')}</div>
            <div class="admin-licenses-field photo-queue" data-photo="queue" hidden><span class="admin-licenses-caption" id="photo-queue-label" data-photo="queue-label"></span><select data-photo="picker" aria-labelledby="photo-queue-label"></select></div>
            <div class="photo-layout" data-photo="review" hidden>
              <section class="app-panel photo-picture" aria-label="${t('photo')}" data-photo-aria="photo"><h2 data-photo="name"></h2><canvas data-photo="canvas" width="768" height="1024" role="img"></canvas><p class="photo-muted" data-photo="facts"></p>
                ${label('p', 'approveHint', ' class="photo-muted"')}
                <div class="admin-licenses-actions">${button('discard')}${button('approve', 'primary')}</div>
              </section>
              <section class="app-panel photo-details">
                ${label('h2', 'checks')}<ul class="photo-checks" data-photo="checks"></ul>
                ${label('h2', 'traits')}${label('p', 'compare', ' class="photo-muted" data-photo="compare"')}<ul class="photo-traits" lang="en" data-photo="traits"></ul>
              </section>
            </div>
          </div>
          </div>`
});
