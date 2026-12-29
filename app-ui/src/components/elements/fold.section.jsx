import { useId, useState } from 'react';
import { Button } from 'primereact/button';

import { t } from '../../utils/i18n';

const storageKey = (id) => `darts-score.fold.${id}`;
const wasOpen = (id, defaultOpen) => {
    try {
        const stored = localStorage.getItem(storageKey(id));
        return stored ? stored === 'open' : defaultOpen;
    } catch {
        return defaultOpen;
    }
};

/**
 * A section of details under a page's main figures (the charts of a game):
 * its title with Show or Hide at the end of the line, and while closed a faint
 * line of what is in it. Closed at first (defaultOpen: open); open or closed,
 * it stays so on this device (by "id") the next time.
 */
const FoldSection = ({ id, title, hint, children, className = 'mb-4', defaultOpen = false }) => {
    const [open, setOpen] = useState(() => wasOpen(id, defaultOpen));
    const contentId = useId();
    const toggle = () => {
        const next = !open;
        try {
            localStorage.setItem(storageKey(id), next ? 'open' : 'closed');
        } catch {
            // without storage it stays so until the page is opened again
        }
        setOpen(next);
    };

    return (
        <section className={`fold-section ${open ? 'is-open' : ''} ${className}`}>
            <h2 className="stats-section-title fold-section-title">
                <span>{title}</span>
                <Button
                    type="button"
                    size="small"
                    text
                    className="fold-section-toggle"
                    icon={open ? 'pi pi-chevron-up' : 'pi pi-chevron-down'}
                    iconPos="right"
                    label={open ? t('Hide') : t('Show')}
                    aria-expanded={open}
                    aria-controls={contentId}
                    aria-label={`${open ? t('Hide') : t('Show')}: ${title}`}
                    onClick={toggle}
                />
            </h2>
            {!open && hint && <p className="text-faint fs-8 m-0">{hint}</p>}
            <div id={contentId} hidden={!open}>{open && children}</div>
        </section>
    );
};

export default FoldSection;
