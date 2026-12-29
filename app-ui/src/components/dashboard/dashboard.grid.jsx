import { useLayoutEffect, useRef, useState } from 'react';

import FoldSection from '../elements/fold.section';
import { inSections } from './dashboard.widgets';

// the grid's rows are this many pixels; a widget takes as many as its height and the gap under it
const ROW = 2;
const GAP = 24;
// until a widget is measured: about a panel's height
const FIRST_ROWS = 150;

// one widget: its columns at each breakpoint, its rows from its own height (measured as it changes)
const Cell = ({ spans, children }) => {
    const inner = useRef(null);
    const [rows, setRows] = useState(FIRST_ROWS);
    useLayoutEffect(() => {
        const element = inner.current;
        if (!element) return undefined;
        const measure = () => setRows(Math.max(1, Math.ceil((element.getBoundingClientRect().height + GAP) / ROW)));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    return (
        <div className="dashboard-cell" style={{ '--span-md': spans.md, '--span-lg': spans.lg, '--span-xl': spans.xl, gridRowEnd: `span ${rows}` }}>
            <div ref={inner}>{children}</div>
        </div>
    );
};

const FULL = { md: 12, lg: 12, xl: 12 };

/**
 * The widgets of a dashboard in their order and widths, each as tall as its
 * content: a widget goes into the first free place of its columns, so short
 * ones stack under each other instead of being stretched to the tallest of a
 * row. On a phone one under the other, in order. after: a line across the
 * end (the empty widgets).
 */
const DashboardGrid = ({ widgets, renderWidget, after = null }) => (
    <div className="dashboard-masonry">
        {widgets.map(widget => <Cell key={widget.id} spans={widget.spans ?? FULL}>{renderWidget(widget)}</Cell>)}
        {after && <Cell key="after" spans={FULL}>{after}</Cell>}
    </div>
);

/**
 * A dashboard in its sections: the widgets before the first heading as they
 * are, then each section under its title, foldable (open at first, kept on
 * this device per page: "page" names it), each packed on its own; while
 * folded, a faint line names its widgets. after: as in DashboardGrid.
 */
export const DashboardSections = ({ page, widgets, renderWidget, after = null }) => (
    <>
        {inSections(widgets).map(({ section, widgets: inside }) => (section
            ? (
                <FoldSection key={section.id} id={`dashboard.${page}.${section.id}`} title={section.title} hint={inside.map(widget => widget.title).join(' · ')} defaultOpen className="dashboard-section">
                    <DashboardGrid widgets={inside} renderWidget={renderWidget} />
                </FoldSection>
            )
            : <DashboardGrid key="top" widgets={inside} renderWidget={renderWidget} />))}
        {after && <DashboardGrid widgets={[]} renderWidget={renderWidget} after={after} />}
    </>
);

export default DashboardGrid;
