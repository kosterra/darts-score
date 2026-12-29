import { useEffect } from 'react';

import { BRAND } from './project';
import { usePageName } from './page.names';

/**
 * The title of a page in the browser's tab, as the server sends it for the
 * previews of public pages (app-api/src/utils/page.meta.js): "Darts A–Z –
 * Legmate". Back to "Legmate" when the page is left. full: the whole title as
 * it is. The title also names the page for the up links of the pages opened
 * from it (usePageName), unless "name" names it otherwise.
 */
const usePageTitle = (title, { full = false, name } = {}) => {
    usePageName(name ?? (full ? null : title));
    useEffect(() => {
        document.title = !title ? BRAND : full ? title : `${title} – ${BRAND}`;
        return () => { document.title = BRAND; };
    }, [title, full]);
};

export default usePageTitle;
