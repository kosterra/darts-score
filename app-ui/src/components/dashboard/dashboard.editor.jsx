import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';

import { CLUB_WIDGETS, DASHBOARD_SECTIONS, DEFAULT_LAYOUT, SCOPES, SECTION_TITLE_MAX, WIDGET_SIZES, newSection, resolveLayout, scopeOf } from './dashboard.widgets';
import FilterPills from '../elements/filter.pills';
import useMediaQuery from '../../utils/use.media.query';
import { t } from '../../utils/i18n';

// a widget lies across (nearly) the whole row: it is moved before or after it by height, not by side
const FULL_ROW = 0.9;
// near the top or bottom of the window the page scrolls along while dragging, the closer the faster:
// from a third of the speed where the edge begins to all of it at the window's edge (pixels a frame)
const SCROLL_EDGE = 140;
const SCROLL_SPEED = 32;
const SCROLL_START = 1 / 3;
const edgeSpeed = (depth) => SCROLL_SPEED * (SCROLL_START + (1 - SCROLL_START) * Math.min(1, Math.max(0, depth / SCROLL_EDGE)));
// after a change of places the pointer moves this far before the next one: a widget does not
// flip back and forth when the pointer rests near the middle of the one beside it
const SETTLE_PX = 24;
// how long the widgets glide to their new place
const GLIDE_MS = 180;
// the copy that follows the pointer is at most this wide, so it never hides the dashboard
const GHOST_MAX_WIDTH = 360;
// how long a widget just added stands out
const NEW_MS = 1600;
// the names offered for a section's title
const SECTION_NAMES_ID = 'dashboard-section-names';

// a widget's content is drawn once: dragging moves it, but it is not drawn again
// (the charts and lists would make the dragging slow), only when its width changes
// whether a widget shows only the user's own figures or the whole club
const ScopeTag = ({ widget }) => {
    if (widget.section) return null;
    const scope = scopeOf(widget);
    return <span className={`dashboard-scope is-${scope}`} title={SCOPES[scope].hint}>{SCOPES[scope].label}</span>;
};

const TileContent = memo(
    function TileContent({ widget, renderWidget }) {
        return <div className="dashboard-tile-content" inert>{renderWidget(widget)}</div>;
    },
    (before, after) => before.widget.id === after.widget.id && before.widget.size === after.widget.size,
);

/**
 * The title of a section while arranging, typed in its heading: kept here as
 * typed (spaces too), each change passed on (rename). The names of the usual
 * sections are offered; empty, the section shows its name or "Section".
 */
const SectionTitle = ({ widget, actions, focusRef }) => {
    const [value, setValue] = useState(widget.typed ?? '');
    return (
        <InputText
            ref={focusRef}
            value={value}
            maxLength={SECTION_TITLE_MAX}
            list={SECTION_NAMES_ID}
            placeholder={widget.title}
            className="dashboard-section-title-input"
            aria-label={t('Name of the section')}
            onChange={(event) => { setValue(event.target.value); actions.current.rename(widget.id, event.target.value); }}
            onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
        />
    );
};

/**
 * One widget while the dashboard is arranged: the bar to drag it by, its
 * width and remove, over its content. Drawn again only when its width or
 * whether it is dragged changes, not each time the widgets change places.
 * actions: a ref with { start, key, resize, remove }, the same over time.
 */
const EditorTile = memo(
    function EditorTile({ widget, dragged, fresh, actions, renderWidget, tileRef, focusRef }) {
        return (
            <div className={widget.cols} ref={tileRef}>
                {/* with a mouse the whole widget is grabbed, not only its bar (on a touch screen the
                    bar alone, so the page still scrolls under a finger) */}
                <div
                    className={`dashboard-tile ${widget.section ? 'is-section' : ''} ${dragged ? 'is-dragged' : ''} ${fresh ? 'is-new' : ''}`}
                    onPointerDown={(event) => {
                        if (event.pointerType !== 'mouse' || event.button > 0 || event.target.closest('button, input, .p-selectbutton')) return;
                        actions.current.start(event, widget.id);
                    }}
                >
                    <div className="dashboard-tile-bar">
                        <button
                            type="button"
                            className={`dashboard-tile-handle ${widget.section ? 'is-icon' : ''}`}
                            aria-label={t('Move {{title}}: drag, or use the arrow keys', { title: widget.title })}
                            title={t('Drag to move')}
                            onPointerDown={(event) => actions.current.start(event, widget.id)}
                            onKeyDown={(event) => actions.current.key(event, widget.id)}
                        >
                            <i className="pi pi-arrows-alt" aria-hidden="true" />
                            {!widget.section && <span className="text-truncate">{widget.title}</span>}
                            <ScopeTag widget={widget} />
                        </button>
                        {widget.section && <SectionTitle widget={widget} actions={actions} focusRef={focusRef} />}
                        {!widget.section && <SelectButton
                            value={widget.size}
                            options={WIDGET_SIZES}
                            optionLabel="label"
                            optionValue="value"
                            itemTemplate={(option) => <span title={option.title}>{option.label}</span>}
                            onChange={(event) => event.value && actions.current.resize(widget.id, event.value)}
                            className="p-selectbutton-pills dashboard-tile-sizes"
                            aria-label={t('Width of {{title}}', { title: widget.title })}
                        />}
                        <Button type="button" icon="pi pi-times" text size="small" className="dashboard-tile-remove" aria-label={t('Remove {{title}}', { title: widget.title })} title={t('Remove')} onClick={() => actions.current.remove(widget.id)} />
                    </div>
                    {/* shown as it is, but it does not react while the dashboard is arranged; a section as its heading */}
                    {widget.section
                        ? <p className="dashboard-tile-section text-faint fs-8 m-0">{t('The widgets below it, up to the next section, are under this heading.')}</p>
                        : <TileContent widget={widget} renderWidget={renderWidget} />}
                </div>
            </div>
        );
    },
    (before, after) => before.widget.id === after.widget.id && before.widget.size === after.widget.size
        && before.widget.cols === after.widget.cols && before.widget.title === after.widget.title && before.dragged === after.dragged && before.fresh === after.fresh,
);

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The dashboard while it is arranged: each widget with a bar to drag it by
 * (mouse, pen or finger; or the arrow keys on the handle), its width (S, M,
 * L, Full) and a button to remove it; a section with its title to type. At
 * the bottom of the window a panel of what can be added (a section and the
 * widgets not shown yet), so the dashboard keeps its whole width: dragged
 * into the dashboard to its place (on a wide screen), or added at the top of
 * what is in view. layout: [{ id, size, title? }], onChange(layout). renderWidget(widget) draws a
 * widget as on the dashboard; it does not react while being arranged. pool:
 * the widgets that can be added; fallback: the layout of an empty one.
 *
 * While dragging, a copy of the widget's bar follows the pointer and the
 * widget itself shows where it will land; the others glide out of the way.
 * The places are worked out at most once a frame, from where the widgets
 * stand (not where they are gliding), so they never jump back and forth.
 */
const DashboardEditor = ({ layout, onChange, renderWidget, shameBadges = true, pool = CLUB_WIDGETS, fallback = DEFAULT_LAYOUT }) => {
    const gridRef = useRef(null);
    const ghostRef = useRef(null);
    const tileRefs = useRef(new Map());
    const refCallbacks = useRef(new Map());
    const [dragged, setDragged] = useState(null);
    // where the pointer is while dragging, and whether it moved since the last frame
    const pointer = useRef(null);
    // where the widgets stood before they changed places, to let them glide from there
    const before = useRef(null);
    // where the pointer was at the last change of places while dragging
    const settledAt = useRef(null);
    // where the widgets stand while dragging: measured at the start and after each change of
    // places, not on every move (that would lay the dashboard out again each frame)
    const stands = useRef(null);

    // while arranging each widget shows the width chosen for it, not the one filling its row
    const widgets = resolveLayout(layout, { shameBadges, fallback, fill: false });
    const ids = widgets.map(widget => widget.id);
    const shown = new Set(ids);
    const available = pool.filter(widget => !shown.has(widget.id) && (shameBadges || widget.kind !== 'hallOfShame'));
    // the widget just added stands out a moment; a section just added gets its title typed
    const [freshId, setFreshId] = useState(null);
    const focusId = useRef(null);
    const focusRef = useRef(null);
    // the panel of what can be added, at the bottom: folded to its title bar when wanted
    const dockRef = useRef(null);
    const overDock = (x, y) => {
        const dock = dockRef.current?.getBoundingClientRect();
        // the panel and the strip under it, down to the bottom of the window
        return Boolean(dock) && x >= dock.left && x <= dock.right && y >= dock.top;
    };
    const wide = useMediaQuery('(min-width: 768px)');
    // what is dragged in from the panel: { item, joined } (joined once it is over the dashboard)
    const incoming = useRef(null);

    // the place of each widget in the grid, without the gliding (offsets ignore transforms)
    const positions = () => new Map([...tileRefs.current].map(([id, element]) => [id, { left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight }]));

    // a section keeps the title typed for it
    const asLayout = (list) => list.map(widget => (widget.section && widget.typed ? { id: widget.id, size: widget.size, title: widget.typed } : { id: widget.id, size: widget.size }));
    const moveTo = (id, index) => {
        const moved = widgets.find(widget => widget.id === id);
        const rest = widgets.filter(widget => widget.id !== id);
        const at = Math.max(0, Math.min(index, rest.length));
        before.current = stands.current ?? positions();
        onChange(asLayout([...rest.slice(0, at), moved, ...rest.slice(at)]));
    };
    const resize = (id, size) => onChange(asLayout(widgets.map(widget => widget.id === id ? { ...widget, size } : widget)));
    const remove = (id) => onChange(asLayout(widgets.filter(widget => widget.id !== id)));
    const rename = (id, title) => onChange(asLayout(widgets.map(widget => widget.id === id ? { ...widget, typed: title.slice(0, SECTION_TITLE_MAX) } : widget)));
    const insert = (item, index) => {
        before.current = stands.current ?? positions();
        const list = asLayout(widgets);
        const at = Math.max(0, Math.min(index, list.length));
        onChange([...list.slice(0, at), item, ...list.slice(at)]);
    };
    // what was added stands out a moment; a section gets its title typed
    const welcome = (item) => {
        setFreshId(item.id);
        if (item.id.startsWith('section')) focusId.current = item.id;
    };
    // Add: at the top of what is in view, under the bar of arranging (at the end when the dashboard is above)
    const addInView = (item) => {
        const barBottom = document.querySelector('.dashboard-edit-bar')?.getBoundingClientRect().bottom ?? 0;
        const index = ids.findIndex(id => (tileRefs.current.get(id)?.getBoundingClientRect().bottom ?? 0) > barBottom + 48);
        insert(item, index < 0 ? ids.length : index);
        welcome(item);
    };
    const itemOf = (widget) => (widget.section ? newSection() : { id: widget.id, size: widget.size });

    // a widget just added: in view, standing out a moment; a section's title ready to type
    useEffect(() => {
        if (!freshId || dragged) return undefined;
        tileRefs.current.get(freshId)?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
        if (focusId.current === freshId) {
            focusId.current = null;
            focusRef.current?.focus();
        }
        const timer = setTimeout(() => setFreshId(null), NEW_MS);
        return () => clearTimeout(timer);
    }, [freshId, dragged]);

    // the widgets glide from where they stood to their new place
    useLayoutEffect(() => {
        const first = before.current;
        before.current = null;
        if (!first) return;
        // all read first, then all written: one layout for every widget, not one each
        const last = positions();
        if (stands.current) stands.current = last;
        if (reducedMotion()) return;
        const moving = [...tileRefs.current].flatMap(([id, element]) => {
            const from = first.get(id);
            const to = last.get(id);
            return from && to && (from.left !== to.left || from.top !== to.top) ? [[element, from.left - to.left, from.top - to.top]] : [];
        });
        if (!moving.length) return;
        for (const [element, dx, dy] of moving) {
            element.style.transition = 'none';
            element.style.transform = `translate(${dx}px, ${dy}px)`;
        }
        // the starting points are laid out once, then everything glides to its place
        gridRef.current?.getBoundingClientRect();
        for (const [element] of moving) {
            element.style.transition = `transform ${GLIDE_MS}ms ease-out`;
            element.style.transform = '';
        }
    });

    // the widget under the pointer: the dragged one goes before it or after it; below the last
    // one, at the end. One dragged in from the panel joins the dashboard there
    const place = (id, x, y) => {
        const grid = gridRef.current?.getBoundingClientRect();
        if (!grid) return;
        const inGrid = { x: x - grid.left, y: y - grid.top };
        // the panel at the bottom lies over the dashboard: over it is not on the dashboard
        const over = inGrid.x >= 0 && inGrid.x <= grid.width && inGrid.y >= 0 && inGrid.y <= grid.height + 48 && !overDock(x, y);
        // once on the dashboard it moves as the others (the dashboard may not be drawn again yet)
        const joining = incoming.current && !incoming.current.joined;
        if (joining && !over) return;
        // just moved: not again until the pointer went on a little
        const settled = settledAt.current;
        if (settled && Math.hypot(x - settled.x, y - settled.y) < SETTLE_PX) return;
        stands.current ??= positions();
        const where = stands.current;
        const others = ids.filter(other => other !== id);
        const to = (target) => {
            if (joining) {
                incoming.current.joined = true;
                insert(incoming.current.item, target);
                stands.current = null;
            } else if (ids.includes(id) && ids.indexOf(id) !== target) {
                settledAt.current = { x, y };
                moveTo(id, target);
            }
        };
        for (const [index, other] of others.entries()) {
            const rect = where.get(other);
            if (!rect || inGrid.x < rect.left || inGrid.x > rect.left + rect.width || inGrid.y < rect.top || inGrid.y > rect.top + rect.height) continue;
            const isBefore = rect.width >= grid.width * FULL_ROW ? inGrid.y < rect.top + rect.height / 2 : inGrid.x < rect.left + rect.width / 2;
            to(isBefore ? index : index + 1);
            return;
        }
        const lowest = Math.max(0, ...others.map(other => { const rect = where.get(other); return rect ? rect.top + rect.height : 0; }));
        if (over && inGrid.y > lowest) to(others.length);
    };

    // the drag follows the pointer on the whole window: moving the widget in the page
    // would drop a capture on its handle
    const start = (event, id) => {
        event.preventDefault();
        const rect = tileRefs.current.get(id)?.getBoundingClientRect();
        const width = Math.min(rect?.width ?? GHOST_MAX_WIDTH, GHOST_MAX_WIDTH);
        // the copy keeps the spot of the handle under the pointer
        pointer.current = { x: event.clientX, y: event.clientY, dx: Math.min(event.clientX - (rect?.left ?? event.clientX), width - 24), dy: event.clientY - (rect?.top ?? event.clientY), moved: false };
        setDragged({ id, width, title: widgets.find(widget => widget.id === id)?.title ?? '' });
    };
    // from the panel: what is added follows the pointer and joins the dashboard where it is let go
    const startNew = (event, widget) => {
        if (event.button > 0 || event.target.closest('button')) return;
        event.preventDefault();
        const item = itemOf(widget);
        incoming.current = { item, joined: false };
        const width = Math.min(event.currentTarget.getBoundingClientRect().width, GHOST_MAX_WIDTH);
        pointer.current = { x: event.clientX, y: event.clientY, dx: 24, dy: 18, moved: true };
        setDragged({ id: item.id, width, title: widget.title });
    };
    const key = (event, id) => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        moveTo(id, ids.indexOf(id) + step);
    };
    // the same object over time, with what the widgets call now: the tiles are not drawn again for it
    const actions = useRef(null);
    actions.current = { start, key, resize, remove, rename };
    const placeRef = useRef(place);
    placeRef.current = place;
    // a widget dragged in and let go outside the dashboard goes again
    const endOutside = useRef(null);
    endOutside.current = (id) => { if (ids.includes(id)) remove(id); };

    // a ref callback per widget that stays the same, so a tile is not drawn again for it
    const refOf = (id) => {
        if (!refCallbacks.current.has(id)) {
            refCallbacks.current.set(id, (element) => (element ? tileRefs.current.set(id, element) : tileRefs.current.delete(id)));
        }
        return refCallbacks.current.get(id);
    };

    const draggedId = dragged?.id ?? null;
    // while dragging: the copy follows the pointer at once; once a frame the places are worked
    // out, and near the top or bottom of the window the page scrolls along
    useEffect(() => {
        if (!draggedId) return undefined;
        const follow = () => {
            const at = pointer.current;
            if (at && ghostRef.current) ghostRef.current.style.transform = `translate(${at.x - at.dx}px, ${at.y - at.dy}px)`;
        };
        follow();
        const move = (event) => {
            pointer.current = { ...pointer.current, x: event.clientX, y: event.clientY, moved: true };
            follow();
        };
        const end = (event) => {
            pointer.current = null;
            settledAt.current = null;
            stands.current = null;
            const item = incoming.current?.joined ? incoming.current.item : null;
            incoming.current = null;
            if (item) {
                // let go outside the dashboard: not added
                const grid = gridRef.current?.getBoundingClientRect();
                const inside = grid && event.clientX >= grid.left && event.clientX <= grid.right && event.clientY >= grid.top && event.clientY <= grid.bottom + 48 && !overDock(event.clientX, event.clientY);
                if (!inside) endOutside.current(item.id);
                else welcome(item);
            }
            setDragged(null);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
        let frame;
        const step = () => {
            const at = pointer.current;
            if (at) {
                // the bottom edge is the top of the panel of what can be added
                const bottom = dockRef.current?.getBoundingClientRect().top ?? window.innerHeight;
                const speed = at.y < SCROLL_EDGE ? -edgeSpeed(SCROLL_EDGE - at.y)
                    : at.y > bottom - SCROLL_EDGE ? edgeSpeed(at.y - (bottom - SCROLL_EDGE)) : 0;
                // instantly: the page scrolls smoothly (Bootstrap), and a smooth scroll each frame, cut
                // short by the next, hardly moved the page at all
                if (speed) window.scrollBy({ top: speed, behavior: 'instant' });
                if (speed || at.moved) {
                    at.moved = false;
                    placeRef.current(draggedId, at.x, at.y);
                }
            }
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
        };
    }, [draggedId]);

    return (
        <div className="dashboard-arrange">
            {widgets.length === 0 && <p className="text-subtle fs-7">{t('No widgets on the dashboard yet. Drag some in from the panel at the bottom, or add them.')}</p>}
            <div className={`row g-4 dashboard-grid ${widgets.length === 0 ? 'is-empty' : ''}`} ref={gridRef}>
                {widgets.map(widget => (
                    <EditorTile
                        key={widget.id}
                        widget={widget}
                        dragged={draggedId === widget.id}
                        fresh={freshId === widget.id}
                        actions={actions}
                        renderWidget={renderWidget}
                        tileRef={refOf(widget.id)}
                        focusRef={widget.id === focusId.current ? focusRef : undefined}
                    />
                ))}
            </div>
            {/* the names offered for a section's title */}
            <datalist id={SECTION_NAMES_ID}>
                {DASHBOARD_SECTIONS.map(section => <option key={section.id} value={section.title} />)}
            </datalist>

            {/* what can be added, at the bottom of the window while the dashboard is in view */}
            <AddPanel dockRef={dockRef} available={available} onAdd={(widget) => addInView(itemOf(widget))} onDragStart={wide ? startNew : null} />

            {/* the copy of what is dragged, under the pointer */}
            {dragged &&
                <div className="dashboard-drag-ghost" ref={ghostRef} style={{ width: dragged.width }} aria-hidden="true">
                    <i className="pi pi-arrows-alt" />
                    <span className="text-truncate">{dragged.title}</span>
                </div>}
        </div>
    );
};

// the section in the panel: a heading, its title typed once it is on the dashboard
const SECTION_ITEM = { id: 'section', section: true, size: 'F', title: t('Section'), description: t('A heading over the widgets that follow it; you type its name. Everyone can fold a section away.') };

// which widgets the panel offers: all, only the user's own or the whole club's
const SCOPE_FILTERS = [
    { label: t('All'), value: 'all' },
    { label: SCOPES.you.label, value: 'you', icon: 'pi pi-user' },
    { label: SCOPES.club.label, value: 'club', icon: 'pi pi-users' },
];

/**
 * What can be added to the dashboard, docked at the bottom of the window: a
 * section, then the widgets not shown yet, in a row that scrolls sideways,
 * filtered by whose they are and by a search; folded to its bar when wanted.
 * Each is dragged into the dashboard (onDragStart, on a wide screen) or
 * added at the top of what is in view (onAdd).
 */
const AddPanel = ({ dockRef, available, onAdd, onDragStart = null }) => {
    const [query, setQuery] = useState('');
    const [scope, setScope] = useState('all');
    // open at first on a wide screen; on a phone folded to its bar, so the dashboard keeps the height
    const [open, setOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 767.98px)').matches);
    const words = query.trim().toLowerCase();
    const matching = useMemo(() => available
        .filter(widget => scope === 'all' || scopeOf(widget) === scope)
        .filter(widget => !words || `${widget.title} ${widget.description}`.toLowerCase().includes(words)), [available, scope, words]);
    const withSection = scope === 'all' && (!words || SECTION_ITEM.title.toLowerCase().includes(words));
    const items = [...(withSection ? [SECTION_ITEM] : []), ...matching];
    return (
        <section className={`dashboard-dock ${open ? 'is-open' : ''}`} ref={dockRef} aria-label={t('Add to the dashboard')}>
            <div className="dashboard-dock-bar">
                <button type="button" className="dashboard-dock-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                    <i className={`pi pi-chevron-${open ? 'down' : 'up'}`} aria-hidden="true" />
                    <span className="fw-semibold text-default">{t('Add to the dashboard')}</span>
                    <span className="text-faint fs-8">{available.length}</span>
                </button>
                {open && <>
                    <FilterPills value={scope} options={SCOPE_FILTERS} onChange={setScope} ariaLabel={t('Whose widgets')} />
                    <span className="p-input-icon-left dashboard-dock-search">
                        <i className="pi pi-search" aria-hidden="true" />
                        <InputText value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search widgets')} aria-label={t('Search widgets')} className="w-100 p-inputtext-sm" />
                    </span>
                    <span className="text-faint fs-8 dashboard-dock-hint">{onDragStart ? t('Drag into the dashboard where it should go, or Add puts it at the top of what you see.') : t('Add puts it at the top of what you see.')}</span>
                </>}
            </div>
            {open &&
                <ul className="dashboard-add-list list-unstyled mb-0">
                    {items.map(widget => (
                        <li
                            key={widget.id}
                            className={`dashboard-add-item ${widget.section ? 'is-section' : ''} ${onDragStart ? 'is-draggable' : ''}`}
                            onPointerDown={onDragStart ? (event) => onDragStart(event, widget) : undefined}
                        >
                            <div className="d-flex flex-column flex-grow-1 min-w-0">
                                <span className="d-flex align-items-center gap-2 min-w-0">
                                    {onDragStart && <i className="pi pi-arrows-alt text-faint fs-8" aria-hidden="true" />}
                                    <span className="text-default fs-7 fw-semibold text-truncate">{widget.title}</span>
                                    <ScopeTag widget={widget} />
                                </span>
                                <span className="text-faint fs-8 dashboard-add-description">{widget.description}</span>
                            </div>
                            <Button type="button" icon="pi pi-plus" size="small" severity="secondary" onClick={() => onAdd(widget)} aria-label={t('Add {{title}}', { title: widget.title })} title={t('Add')} />
                        </li>
                    ))}
                    {items.length === 0 && <li className="text-faint fs-8 dashboard-add-none">{available.length ? t('No widget matches.') : t('Every widget is on the dashboard.')}</li>}
                </ul>}
        </section>
    );
};

export default DashboardEditor;
